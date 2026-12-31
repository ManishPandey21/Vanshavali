from __future__ import annotations

import datetime as dt

from fastapi import APIRouter, Query, Request, Response, status
from fastapi.responses import RedirectResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import CurrentUser, CurrentUserPendingPassword, DbDep, optional_user, request_info
from app.api.schemas import Message
from app.authz import platform
from app.authz.consent import consent_state
from app.core import audit
from app.core.config import get_settings
from app.core.errors import NotFound, Unauthorized
from app.core.ratelimit import enforce
from app.models import PhoneCodePurpose, User, UserSession
from app.modules.identity import google, phone, service
from app.modules.identity.schemas import (
    EmailIn,
    FreshProofIn,
    LoginIn,
    MfaCodeIn,
    MfaDisableIn,
    MfaSetupOut,
    PasswordChangeIn,
    PasswordResetConfirmIn,
    PhoneCodeIn,
    PhoneCodeOut,
    PhoneCodeRequestIn,
    PhoneLinkIn,
    PhoneSignInIn,
    PhoneUnlinkIn,
    ProfileUpdateIn,
    ProvidersOut,
    RegisterIn,
    SessionOut,
    StepUpOut,
    TokenIn,
    UserOut,
)

router = APIRouter(prefix="/auth", tags=["auth"])


def _user_out(user: User, db: Session) -> UserOut:
    """Includes the caller's own platform capabilities, only to show or hide the console link: the
    server checks every console request itself (ADR-0028 §7)."""
    caps: list[str] = []
    if get_settings().masterdata_console_enabled:
        caps = sorted(c.value for c in platform.capabilities(db, user))
    own_phone = phone.phone_of(db, user)
    return UserOut.model_validate(user).model_copy(
        update={
            "mfa_enabled": user.mfa_enabled_at is not None,
            "email_verified": user.email_verified_at is not None,
            "consent_state": consent_state(db, user),
            "platform_capabilities": caps,
            "phone_hint": own_phone.phone_hint if own_phone else None,
            "phone_recheck": own_phone is not None and phone.needs_recheck(own_phone),
        }
    )


@router.post("/register", response_model=Message, status_code=status.HTTP_202_ACCEPTED)
def register(body: RegisterIn, request: Request, db: DbDep) -> Message:
    """Always answers 202 with the same body, whether or not the email has an account (SEC-12).

    A new email gets a verification link; an existing account's owner gets a notice instead.
    Nobody is signed in until the link is opened (``POST /auth/verify-email``).
    """
    service.register(
        db,
        email=body.email,
        password=body.password,
        display_name=body.display_name,
        language=body.preferred_language,
        info=request_info(request),
        next_path=body.next,
        source="draft" if body.from_draft else None,
    )
    return Message(message=service.REGISTER_ACCEPTED)


@router.post("/verify-email", response_model=UserOut)
def verify_email(body: TokenIn, request: Request, response: Response, db: DbDep) -> UserOut:
    """Consume a verification link (single use), mark the email verified and sign the user in."""
    info = request_info(request)
    user = service.verify_email(db, body.token, info)
    service.start_session(db, user, response, info)
    return _user_out(user, db)


@router.post("/resend-verification", response_model=Message, status_code=status.HTTP_202_ACCEPTED)
def resend_verification(body: EmailIn, request: Request, db: DbDep) -> Message:
    service.resend_verification(db, body.email, request_info(request))
    return Message(message=service.EMAIL_SENT_IF_ACCOUNT)


@router.post("/password-reset/request", response_model=Message, status_code=status.HTTP_202_ACCEPTED)
def password_reset_request(body: EmailIn, request: Request, db: DbDep) -> Message:
    service.request_password_reset(db, body.email, request_info(request))
    return Message(message=service.EMAIL_SENT_IF_ACCOUNT)


@router.post("/password-reset/confirm", response_model=Message)
def password_reset_confirm(
    body: PasswordResetConfirmIn, request: Request, response: Response, db: DbDep
) -> Message:
    """Set a new password from a reset link; every session is revoked, so the user signs in again."""
    service.confirm_password_reset(db, body.token, body.new_password, request_info(request))
    service.clear_auth_cookies(response)
    return Message(message="Your password has been reset. Sign in with your new password.")


@router.post("/login", response_model=UserOut)
def login(body: LoginIn, request: Request, response: Response, db: DbDep) -> UserOut:
    info = request_info(request)
    user = service.authenticate(
        db, email=body.email, password=body.password, info=info, mfa_code=body.mfa_code
    )
    # authenticate() has checked the TOTP code whenever two-step sign-in is on
    service.start_session(db, user, response, info, mfa_verified=user.mfa_enabled_at is not None)
    return _user_out(user, db)


@router.post("/logout", response_model=Message)
def logout(request: Request, response: Response, db: DbDep, user: CurrentUserPendingPassword) -> Message:
    sid = getattr(request.state, "session_id", None)
    if sid:
        service.revoke_session(db, sid)
    service.clear_auth_cookies(response)
    audit.record(db, action="user.logout", actor_user_id=user.id, target_type="user", target_id=user.id)
    return Message(message="Signed out")


@router.get("/me", response_model=UserOut)
def me(request: Request, db: DbDep) -> UserOut:
    user = optional_user(request, db)
    if user is None:
        raise Unauthorized()
    return _user_out(user, db)


@router.patch("/me", response_model=UserOut)
def update_me(body: ProfileUpdateIn, user: CurrentUser, db: DbDep) -> UserOut:
    if body.display_name is not None:
        user.display_name = body.display_name.strip()
    if body.preferred_language is not None:
        user.preferred_language = body.preferred_language
    return _user_out(user, db)


@router.get("/sessions", response_model=list[SessionOut])
def list_sessions(request: Request, user: CurrentUser, db: DbDep) -> list[SessionOut]:
    now = dt.datetime.now(dt.UTC)
    rows = db.scalars(
        select(UserSession)
        .where(
            UserSession.user_id == user.id,
            UserSession.revoked_at.is_(None),
            UserSession.absolute_expires_at > now,
        )
        .order_by(UserSession.created_at.desc())
    ).all()
    sid = getattr(request.state, "session_id", None)
    return [SessionOut.model_validate(s).model_copy(update={"current": s.id == sid}) for s in rows]


@router.post("/sessions/revoke-others", response_model=Message)
def revoke_others(request: Request, user: CurrentUser, db: DbDep) -> Message:
    n = service.revoke_all(db, user.id, except_session=getattr(request.state, "session_id", None))
    audit.record(
        db,
        action="user.sessions_revoked",
        actor_user_id=user.id,
        target_type="user",
        target_id=user.id,
        details={"count": n},
    )
    return Message(message=f"Revoked {n} other session(s)")


@router.post("/password", response_model=Message)
def change_password(
    body: PasswordChangeIn, request: Request, user: CurrentUserPendingPassword, db: DbDep
) -> Message:
    """Change the password; also the only way out of a forced change (``must_change_password``)."""
    service.change_password(
        db, user, body.current_password, body.new_password, getattr(request.state, "session_id", None)
    )
    return Message(message="Password changed; other sessions were signed out")


@router.post("/mfa/setup", response_model=MfaSetupOut)
def mfa_setup(user: CurrentUser, db: DbDep) -> MfaSetupOut:
    secret, uri = service.mfa_begin(db, user)
    return MfaSetupOut(secret=secret, otpauth_uri=uri)


@router.post("/mfa/enable", response_model=UserOut)
def mfa_enable(body: MfaCodeIn, user: CurrentUser, db: DbDep) -> UserOut:
    service.mfa_enable(db, user, body.code)
    return _user_out(user, db)


@router.post("/step-up", response_model=StepUpOut)
def step_up(body: MfaCodeIn, request: Request, user: CurrentUser, db: DbDep) -> StepUpOut:
    """Re-enter a TOTP code on this session, as administration writes require (ADR-0028 §7)."""
    sid = getattr(request.state, "session_id", None)
    sess = db.get(UserSession, sid) if sid is not None else None
    if sess is None:
        raise Unauthorized()
    at = service.step_up(db, user, sess, body.code, request_info(request))
    minutes = get_settings().platform_step_up_max_age_minutes
    return StepUpOut(step_up_valid_until=at + dt.timedelta(minutes=minutes))


@router.post("/mfa/disable", response_model=UserOut)
def mfa_disable(body: MfaDisableIn, request: Request, user: CurrentUser, db: DbDep) -> UserOut:
    service.mfa_disable(db, user, body, request_info(request))
    return _user_out(user, db)


class CloseAccountIn(FreshProofIn):
    pass


@router.post("/close-account", response_model=Message)
def close_account(
    body: CloseAccountIn, request: Request, response: Response, user: CurrentUser, db: DbDep
) -> Message:
    """Close the account (PRS §54): deactivate, sign out everywhere, leave all trees.

    Refused while the user is the only owner of a tree (transfer ownership or delete the tree first).
    Family data the user added stays with the tree (it belongs to the family archive).
    """
    service.close_account(db, user, body, request_info(request))
    service.clear_auth_cookies(response)
    return Message(message="Account closed")


# ------------------------------------------------------------------ Sign in with Google (ADR-0012)


@router.get("/providers", response_model=ProvidersOut)
def providers() -> ProvidersOut:
    """Which external sign-in options this server offers (the SPA shows only these)."""
    s = get_settings()
    return ProvidersOut(google=s.google_enabled, phone=s.phone_enabled)


def _require_google() -> None:
    if not get_settings().google_enabled:
        raise NotFound("Sign in with Google is not enabled on this server")


def _login_error(code: str) -> RedirectResponse:
    resp = RedirectResponse(f"/login?oauth_error={code}", status_code=status.HTTP_303_SEE_OTHER)
    resp.delete_cookie(google.STATE_COOKIE, path=google.callback_path())
    return resp


@router.get("/google/start", response_class=RedirectResponse, status_code=status.HTTP_303_SEE_OTHER)
def google_start(
    request: Request, next_path: str | None = Query(default=None, alias="next", max_length=2000)
) -> RedirectResponse:
    _require_google()
    enforce(f"oidc-start:{request_info(request).ip}", 20)
    url, cookie = google.begin(next_path)
    s = get_settings()
    resp = RedirectResponse(url, status_code=status.HTTP_303_SEE_OTHER)
    resp.set_cookie(
        google.STATE_COOKIE,
        cookie,
        max_age=s.oidc_state_ttl_seconds,
        httponly=True,
        secure=s.cookie_secure,
        samesite="lax",
        path=google.callback_path(),
    )
    return resp


@router.get("/google/callback", response_class=RedirectResponse, status_code=status.HTTP_303_SEE_OTHER)
def google_callback(
    request: Request,
    db: DbDep,
    code: str | None = Query(default=None, max_length=2000),
    state: str | None = Query(default=None, max_length=200),
    error: str | None = Query(default=None, max_length=200),
) -> RedirectResponse:
    """Finish the Google flow: check state + nonce, exchange the code, then find/link/create the account."""
    _require_google()
    info = request_info(request)
    enforce(f"oidc-callback:{info.ip}", 20)
    try:
        if error:
            raise google.OidcError("oauth_failed", "provider returned an error")
        body = google.read_state(request.cookies.get(google.STATE_COOKIE), state)
        if not code:
            raise google.OidcError("oauth_failed", "missing code")
        claims = google.validate_id_token(google.exchange_code(code, body["v"]), body["nonce"])
        user = google.resolve_user(db, claims, info)
    except google.OidcError as e:
        db.rollback()
        audit.record_detached(
            action="user.oauth_failed",
            actor_user_id=None,
            target_type="user",
            target_id=None,
            details={"provider": google.PROVIDER, "reason": e.code},
            ip=info.ip,
            user_agent=info.user_agent,
        )
        return _login_error(e.code)
    resp = RedirectResponse(google.safe_next(body.get("next")), status_code=status.HTTP_303_SEE_OTHER)
    resp.delete_cookie(google.STATE_COOKIE, path=google.callback_path())
    service.start_session(db, user, resp, info, method=google.PROVIDER)
    return resp


# ------------------------------------------------------------------ Mobile number and code (ADR-0043)


def _code_out(sent: phone.SentCode) -> PhoneCodeOut:
    return PhoneCodeOut(
        challenge=sent.challenge,
        phone_hint=sent.phone_hint,
        expires_in_seconds=sent.expires_in_seconds,
        resend_after_seconds=sent.resend_after_seconds,
    )


@router.post("/phone/start", response_model=PhoneCodeOut, status_code=status.HTTP_202_ACCEPTED)
def phone_start(body: PhoneCodeRequestIn, request: Request, db: DbDep) -> PhoneCodeOut:
    """Send a code to sign in or register. The answer is the same whether or not the number has an
    account."""
    phone.require_enabled()
    return _code_out(
        phone.send_code(
            db,
            e164=phone.normalise_phone(body.phone),
            purpose=PhoneCodePurpose.SIGN_IN,
            language=body.language,
            info=request_info(request),
        )
    )


@router.post("/phone/verify", response_model=UserOut)
def phone_verify(body: PhoneSignInIn, request: Request, response: Response, db: DbDep) -> UserOut:
    """Answer the code and sign in, creating the account when the number has none.

    ``409 phone_name_required``, ``401 mfa_required`` and ``409 phone_recheck_required`` keep the
    code: send it again with the missing answer.
    """
    phone.require_enabled()
    info = request_info(request)
    user = phone.sign_in(
        db,
        challenge=body.challenge,
        code=body.code,
        language=body.language,
        info=info,
        display_name=body.display_name,
        mfa_code=body.mfa_code,
        account_name=body.account_name,
        new_owner=body.new_owner,
        from_draft=body.from_draft,
    )
    # mfa_verified stays unset even after a TOTP code: a phone session never opens the console
    service.start_session(db, user, response, info, method="phone")
    return _user_out(user, db)


@router.post("/phone/confirm-code", response_model=PhoneCodeOut, status_code=status.HTTP_202_ACCEPTED)
def phone_confirm_code(request: Request, user: CurrentUser, db: DbDep) -> PhoneCodeOut:
    """Send a code to the account's own number, as fresh proof for a sensitive change."""
    phone.require_enabled()
    return _code_out(phone.send_confirm_code(db, user, request_info(request)))


@router.post("/phone/link", response_model=PhoneCodeOut, status_code=status.HTTP_202_ACCEPTED)
def phone_link(body: PhoneLinkIn, request: Request, user: CurrentUser, db: DbDep) -> PhoneCodeOut:
    """Add, replace or re-confirm the account's number: fresh proof, then a code to that number."""
    phone.require_enabled()
    info = request_info(request)
    e164 = phone.normalise_phone(body.phone)
    phone.prove_totp(user, body.mfa_code, info)
    phone.prove_identity(db, user, info, **body.proof())
    return _code_out(
        phone.send_code(
            db,
            e164=e164,
            purpose=PhoneCodePurpose.LINK,
            language=user.preferred_language,
            info=info,
            user_id=user.id,
        )
    )


@router.post("/phone/link/verify", response_model=UserOut)
def phone_link_verify(body: PhoneCodeIn, request: Request, user: CurrentUser, db: DbDep) -> UserOut:
    phone.require_enabled()
    phone.link_confirm(db, user, body.challenge, body.code, request_info(request))
    return _user_out(user, db)


@router.post("/phone/unlink", response_model=UserOut)
def phone_unlink(body: PhoneUnlinkIn, request: Request, user: CurrentUser, db: DbDep) -> UserOut:
    """Stop signing in with the number. Works even when phone sign-in is switched off."""
    info = request_info(request)
    phone.prove_totp(user, body.mfa_code, info)
    phone.prove_identity(db, user, info, **body.proof())
    phone.unlink(db, user, info)
    return _user_out(user, db)
