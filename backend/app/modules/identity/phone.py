"""Sign in, register and link with a mobile number and a one-time code (ADR-0043).

Codes and full numbers never reach a log line, an audit record or an API response.
"""

from __future__ import annotations

import base64
import datetime as dt
import hashlib
import hmac
import logging
import re
import secrets
import unicodedata
import uuid
from dataclasses import dataclass

from sqlalchemy import delete, func, select, update
from sqlalchemy.orm import Session

from app.authz.context import RequestInfo
from app.core import audit, events, storage, totp
from app.core.config import get_settings
from app.core.db import get_sessionmaker
from app.core.errors import (
    ApiError,
    Conflict,
    Forbidden,
    NotFound,
    TooManyRequests,
    Unauthorized,
    Unprocessable,
)
from app.core.jobs import enqueue
from app.core.ratelimit import enforce, get_limiter
from app.core.security import hash_password, new_token, token_hash, verify_password
from app.models import PhoneCode, PhoneCodePurpose, User, UserPhone
from app.models.enums import NotificationChannel
from app.modules.identity import emails, service
from app.modules.notifications import channels

log = logging.getLogger("app.identity")

CODE_TTL = dt.timedelta(minutes=10)
MAX_ATTEMPTS = 5
PER_NUMBER_PER_HOUR = 5
PER_NUMBER_PER_DAY = 10
KEEP_EXPIRED = dt.timedelta(days=1)


def _now() -> dt.datetime:
    return dt.datetime.now(dt.UTC)


def require_enabled() -> None:
    if not get_settings().phone_enabled:
        raise NotFound("Signing in with a mobile number is not enabled on this server")


# ------------------------------------------------------------------ numbers


def normalise_phone(raw: str) -> str:
    """E.164 for what people type: ``98765 43210``, ``098765-43210``, ``+91 …``, ``९८७६५४३२१०``."""
    text = "".join(
        str(unicodedata.digit(c)) if c.isdigit() else c
        for c in raw.strip()
        if unicodedata.category(c) != "Cf"  # invisible marks that come along when a number is pasted
    )
    text = re.sub(r"[\s\-().]", "", text)
    if text.startswith("+"):
        digits = text[1:]
    elif text.startswith("00"):
        digits = text[2:]
    elif len(text) == 10:
        digits = f"91{text}"
    elif len(text) == 11 and text.startswith("0"):
        digits = f"91{text[1:]}"
    else:
        digits = text if len(text) == 12 and text.startswith("91") else ""
    if not re.fullmatch(r"[1-9][0-9]{7,14}", digits):
        raise Unprocessable("Enter a 10-digit mobile number", code="phone_invalid")
    if not any(digits.startswith(cc) for cc in get_settings().phone_country_codes):
        raise Unprocessable(
            "We can't send codes to numbers in this country yet", code="phone_country_unsupported"
        )
    if digits.startswith("91") and not re.fullmatch(r"91[6-9][0-9]{9}", digits):
        raise Unprocessable("Enter a 10-digit mobile number", code="phone_invalid")
    return f"+{digits}"


def phone_lookup(e164: str) -> str:
    """Keyed, so a leaked table cannot be reversed by trying every number. The key comes from the
    data key, not the signing key: rotating the signing key must not lock phone accounts out."""
    master = base64.b64decode(get_settings().standard_data_key)
    key = hmac.new(master, b"vanshavali:phone-lookup:v1", hashlib.sha256).digest()
    return hmac.new(key, e164.encode(), hashlib.sha256).hexdigest()


def _encrypt(e164: str, aad: str) -> str:
    return base64.b64encode(storage.encrypt(e164.encode(), "SYSTEM", aad)).decode()


def _decrypt(blob: str, aad: str) -> str:
    return storage.decrypt(base64.b64decode(blob), aad).decode()


def _lock_number(db: Session, lookup: str) -> None:
    """One request at a time per number, until the transaction ends."""
    db.execute(select(func.pg_advisory_xact_lock(func.hashtextextended(f"phone:{lookup}", 0))))


def phone_of(db: Session, user: User) -> UserPhone | None:
    return db.scalar(select(UserPhone).where(UserPhone.user_id == user.id))


def needs_recheck(p: UserPhone) -> bool:
    return p.confirmed_at < _now() - dt.timedelta(days=get_settings().phone_recheck_days)


# ------------------------------------------------------------------ sending a code


@dataclass(frozen=True)
class SentCode:
    challenge: str
    phone_hint: str
    resend_after_seconds: int
    expires_in_seconds: int = int(CODE_TTL.total_seconds())


def _digits(raw: str) -> str:
    """ASCII digits only: codes are typed with spaces, or on a Hindi keyboard."""
    return "".join(str(unicodedata.digit(c)) for c in raw if c.isdigit())


def _code_hash(code_id: uuid.UUID, code: str) -> str:
    key = get_settings().signing_key.encode()
    return hmac.new(key, f"phone_code:{code_id}:{code}".encode(), hashlib.sha256).hexdigest()


def _message(code: str, language: str) -> str:
    # These two texts are what the operator registers as DLT templates (notification-providers.md).
    if language.lower().startswith("hi"):
        return f"{code} आपका वंशावली कोड है। यह 10 मिनट तक चलेगा। इसे किसी को न बताएँ।"
    return f"{code} is your Vanshavali code. It works for 10 minutes. Do not share it with anyone."


def _deliver(e164: str, code: str, language: str) -> None:
    sms = channels.channel_available(NotificationChannel.SMS)
    channel = NotificationChannel.SMS if sms else NotificationChannel.WHATSAPP
    channels.provider_for(channel).send(
        channels.OutboundMessage(
            channel=channel,
            to=e164,
            subject="",
            text=_message(code, language),
            kind="phone_code",
            template_params=[code],
        )
    )


def _enforce_send_limits(db: Session, lookup: str, info: RequestInfo, now: dt.datetime) -> None:
    s = get_settings()
    resend_after = dt.timedelta(seconds=s.phone_code_resend_seconds)
    enforce(f"phone-ip:{info.ip}", s.phone_codes_per_ip_per_hour, 3600)
    last = db.scalar(
        select(func.max(PhoneCode.created_at)).where(
            PhoneCode.phone_lookup == lookup, PhoneCode.created_at > now - resend_after
        )
    )
    if last is not None:
        wait = max(1, int((last + resend_after - now).total_seconds()))
        raise TooManyRequests(
            "A code was just sent. Please wait a moment before asking for another.",
            code="phone_code_wait",
            details={"retry_after_seconds": wait},
        )
    limiter = get_limiter()
    if not limiter.hit(f"phone-num-h:{lookup}", PER_NUMBER_PER_HOUR, 3600) or not limiter.hit(
        f"phone-num-d:{lookup}", PER_NUMBER_PER_DAY, 86400
    ):
        raise TooManyRequests(
            "Too many codes were sent to this number. Please try again later.", code="phone_code_limit"
        )
    if not limiter.hit("phone-all", s.phone_codes_per_day, 86400):
        log.error("daily limit of phone sign-in codes reached (VSH_PHONE_CODES_PER_DAY)")
        events.record("phone_code_daily_cap")
        raise _not_sent()


def _not_sent() -> ApiError:
    return ApiError(
        "We couldn't send a code just now. Please try again later or use your email.",
        code="phone_code_not_sent",
        status_code=503,
    )


def send_code(
    db: Session,
    *,
    e164: str,
    purpose: PhoneCodePurpose,
    language: str,
    info: RequestInfo,
    user_id: uuid.UUID | None = None,
) -> SentCode:
    """Send a code. Never looks at accounts, so the answer cannot say whether a number has one."""
    now = _now()
    lookup = phone_lookup(e164)
    _lock_number(db, lookup)
    _enforce_send_limits(db, lookup, info, now)
    db.execute(delete(PhoneCode).where(PhoneCode.expires_at < now - KEEP_EXPIRED))
    code = f"{secrets.randbelow(1_000_000):06d}"
    challenge = new_token()
    code_id = uuid.uuid4()
    db.add(
        PhoneCode(
            id=code_id,
            purpose=purpose,
            user_id=user_id,
            challenge_hash=token_hash(challenge),
            phone_enc=_encrypt(e164, f"phone_code:{code_id}"),
            phone_lookup=lookup,
            code_hash=_code_hash(code_id, code),
            created_at=now,
            expires_at=now + CODE_TTL,
        )
    )
    db.commit()  # release the lock and the connection's transaction before the provider call
    try:
        _deliver(e164, code, language)
    except channels.ProviderError as exc:
        log.warning("phone code could not be sent: %s", exc.code)
        events.record("phone_code_failed")
        db.execute(delete(PhoneCode).where(PhoneCode.id == code_id))
        db.commit()
        raise _not_sent() from None
    events.record("phone_code_sent")
    return SentCode(
        challenge=challenge,
        phone_hint=channels.mask_phone(e164),
        resend_after_seconds=get_settings().phone_code_resend_seconds,
    )


# ------------------------------------------------------------------ answering a code


def _wrong_answer(db: Session, row: PhoneCode, error: ApiError) -> ApiError:
    """Count a wrong answer durably (the request's own transaction is rolled back) and return the
    error to raise."""
    row.attempts += 1
    left = MAX_ATTEMPTS - row.attempts
    db.commit()
    if left <= 0:
        return _too_many_answers()
    error.details = {"attempts_left": left}
    return error


def _too_many_answers() -> ApiError:
    return ApiError(
        "Too many wrong answers. Please ask for a new code.", code="phone_code_attempts", status_code=400
    )


def _check_code(
    db: Session,
    challenge: str,
    code: str,
    purpose: PhoneCodePurpose,
    info: RequestInfo,
    user_id: uuid.UUID | None = None,
) -> PhoneCode:
    """The locked row for a right answer. The caller marks it used once everything else is right, so
    the same code can be sent again with a missing name or authenticator code."""
    enforce(f"token-ip:{info.ip}", get_settings().token_rate_limit_per_minute)
    mine = PhoneCode.challenge_hash == token_hash(challenge)
    lookup = db.scalar(select(PhoneCode.phone_lookup).where(mine))
    if lookup is not None:
        _lock_number(db, lookup)  # before the row lock, so two codes for one number cannot deadlock
    row = db.scalar(select(PhoneCode).where(mine).with_for_update())
    if (
        row is None
        or row.purpose != purpose
        or row.user_id != user_id
        or row.used_at is not None
        or row.expires_at <= _now()
    ):
        raise ApiError(
            "This code has expired. Please ask for a new one.", code="phone_code_expired", status_code=400
        )
    if row.attempts >= MAX_ATTEMPTS:
        raise _too_many_answers()
    if not hmac.compare_digest(row.code_hash, _code_hash(row.id, _digits(code))):
        audit.record_detached(
            action="user.phone_code_failed",
            actor_user_id=user_id,
            target_type="user",
            target_id=user_id,
            details={"purpose": purpose.value},
            ip=info.ip,
            user_agent=info.user_agent,
        )
        raise _wrong_answer(
            db, row, ApiError("That code is not right.", code="phone_code_invalid", status_code=400)
        )
    return row


def _use_codes(db: Session, row: PhoneCode) -> None:
    """Single use: this code and any other waiting for the same number and purpose."""
    db.execute(
        update(PhoneCode)
        .where(
            PhoneCode.phone_lookup == row.phone_lookup,
            PhoneCode.purpose == row.purpose,
            PhoneCode.used_at.is_(None),
        )
        .values(used_at=_now())
    )


def _same_name(a: str, b: str) -> bool:
    def fold(v: str) -> str:
        return " ".join(unicodedata.normalize("NFKC", v).casefold().split())

    return fold(a) == fold(b)


def sign_in(
    db: Session,
    *,
    challenge: str,
    code: str,
    language: str,
    info: RequestInfo,
    display_name: str | None = None,
    mfa_code: str | None = None,
    account_name: str | None = None,
    new_owner: bool = False,
    from_draft: bool = False,
) -> User:
    """The account for a proven number: the linked one, or a new one once a name is given."""
    row = _check_code(db, challenge, code, PhoneCodePurpose.SIGN_IN, info)
    link = db.scalar(select(UserPhone).where(UserPhone.phone_lookup == row.phone_lookup))
    name = (display_name or "").strip()
    if link is not None and needs_recheck(link):
        if new_owner:
            _require_name(name)
            _release(db, link, info)
            link = None
        else:
            _recheck(db, row, link, account_name)
    if link is None:
        _require_name(name)
        user = _create_account(db, row, name, language, info, source="draft" if from_draft else None)
    else:
        user = db.get_one(User, link.user_id)
        if not user.can_hold_session:
            raise Forbidden("This account is not active.", code="account_inactive")
        _check_totp(db, row, user, mfa_code, info)
        link.confirmed_at = _now()
    _use_codes(db, row)
    return user


def _require_name(name: str) -> None:
    if not name:
        raise Conflict("Tell us your name to finish creating your account", code="phone_name_required")


def _recheck(db: Session, row: PhoneCode, link: UserPhone, account_name: str | None) -> None:
    """A number unproven for months may belong to somebody else now (ADR-0043, recycled numbers)."""
    owner = db.get_one(User, link.user_id)
    if owner.email is not None or not (account_name or "").strip():
        raise Conflict(
            "This number has not been used here for a long time. Please confirm the account is yours.",
            code="phone_recheck_required",
            details={"has_email": owner.email is not None},
        )
    if not _same_name(account_name or "", owner.display_name):
        raise _wrong_answer(
            db,
            row,
            ApiError("That is not the name on this account.", code="account_name_wrong", status_code=400),
        )


def _check_totp(db: Session, row: PhoneCode, user: User, mfa_code: str | None, info: RequestInfo) -> None:
    if user.mfa_enabled_at is None:
        return
    if not mfa_code:
        raise Unauthorized("Enter the 6-digit code from your authenticator app", code="mfa_required")
    enforce(f"mfa:{user.id}", 10)
    if not totp.verify(service.mfa_secret(user), mfa_code):
        service.audit_mfa_failure(user, info)
        raise _wrong_answer(db, row, Unauthorized("Invalid authentication code", code="mfa_invalid"))


def _create_account(
    db: Session, row: PhoneCode, name: str, language: str, info: RequestInfo, source: str | None
) -> User:
    user = User(
        email=None,
        password_hash=hash_password(new_token()),  # unusable
        display_name=name,
        preferred_language=language,
        signup_source=source,
    )
    db.add(user)
    db.flush()
    _attach(db, user, row)
    audit.record(
        db,
        action="user.registered",
        actor_user_id=user.id,
        target_type="user",
        target_id=user.id,
        details={"method": "phone"},
        ip=info.ip,
        user_agent=info.user_agent,
    )
    return user


def _attach(db: Session, user: User, row: PhoneCode) -> None:
    e164 = _decrypt(row.phone_enc, f"phone_code:{row.id}")
    link = phone_of(db, user)
    if link is None:
        link = UserPhone(user_id=user.id)
        db.add(link)
    link.phone_enc = _encrypt(e164, f"user_phone:{user.id}")
    link.phone_lookup = row.phone_lookup
    link.phone_hint = channels.mask_phone(e164)
    link.confirmed_at = _now()
    db.flush()


def _release(db: Session, link: UserPhone, info: RequestInfo) -> None:
    """The number now belongs to someone else: take it off its old account, which stays as it was."""
    owner = db.get_one(User, link.user_id)
    db.delete(link)
    db.flush()
    audit.record(
        db,
        action="user.phone_released",
        actor_user_id=None,
        target_type="user",
        target_id=owner.id,
        ip=info.ip,
        user_agent=info.user_agent,
    )
    _notify_change(owner)


def _notify_change(user: User) -> None:
    if user.email is not None and user.email_verified_at is not None and user.is_active:
        emails.send_phone_changed(user.email, user.display_name, user.preferred_language)


# ------------------------------------------------------------------ one notice

APPROVED_TEXTS_PER_DAY = 3


def _approved_message(language: str) -> str:
    # Registered as DLT templates, like the codes (notification-providers.md). No name, no tree.
    url = emails.link("/")
    if language.lower().startswith("hi"):
        return f"आपका अनुरोध स्वीकार हो गया है। अपना वंशवृक्ष यहाँ खोलें: {url} - वंशावली"
    return f"Your request to join was approved. Open your family tree: {url} - Vanshavali"


def deliver_claim_approved(user_id: str) -> None:
    """Background job. It takes the account's id only: the number never reaches the job queue."""
    with get_sessionmaker()() as db:
        user = db.get(User, uuid.UUID(user_id))
        link = phone_of(db, user) if user is not None and user.is_active else None
        if user is None or link is None or needs_recheck(link):
            return  # a number unproven for months may belong to somebody else now
        number = _decrypt(link.phone_enc, f"user_phone:{user.id}")
        text = _approved_message(user.preferred_language)
    try:
        channels.provider_for(NotificationChannel.SMS).send(
            channels.OutboundMessage(
                channel=NotificationChannel.SMS, to=number, subject="", text=text, kind="claim_approved"
            )
        )
    except channels.ProviderError as exc:
        events.record("claim_approved_sms_failed")
        log.warning("claim approval text could not be sent: %s", exc.code)
        if exc.retryable:
            raise
        return
    events.record("claim_approved_sms_sent")


def send_claim_approved(db: Session, user: User) -> None:
    """Tell a phone-only account that the family tree is open to it. Never fails the approval; without
    SMS on this server the notice in the app is all there is."""
    if phone_of(db, user) is None or not channels.channel_available(NotificationChannel.SMS):
        return
    if not get_limiter().hit(f"claim-approved-sms:{user.id}", APPROVED_TEXTS_PER_DAY, 86400):
        return
    try:
        enqueue(deliver_claim_approved, str(user.id), retry_intervals=(60, 600))
    except Exception as exc:
        log.error("claim approval text could not be queued: %s", type(exc).__name__)


# ------------------------------------------------------------------ inside an account


def prove_identity(
    db: Session,
    user: User,
    info: RequestInfo,
    *,
    password: str | None = None,
    phone_challenge: str | None = None,
    phone_code: str | None = None,
) -> None:
    """Fresh proof before a sensitive change: the password, or for an account without an email (whose
    password nobody knows) a code just sent to its own number."""
    enforce(f"fresh-auth:{user.id}", 10)
    if user.email is not None:
        if not password or not verify_password(user.password_hash, password):
            raise ApiError("Password is incorrect", code="invalid_credentials", status_code=400)
        return
    if not phone_challenge or not phone_code:
        raise ApiError(
            "Enter the code we send to your mobile number", code="phone_proof_required", status_code=400
        )
    row = _check_code(db, phone_challenge, phone_code, PhoneCodePurpose.CONFIRM, info, user.id)
    link = phone_of(db, user)
    if link is None or link.phone_lookup != row.phone_lookup:  # the number changed since it was sent
        raise ApiError(
            "This code has expired. Please ask for a new one.", code="phone_code_expired", status_code=400
        )
    link.confirmed_at = _now()
    _use_codes(db, row)


def prove_totp(user: User, mfa_code: str | None, info: RequestInfo) -> None:
    """The second half of fresh proof when two-step is on. 400, not 401: the session is still valid."""
    if user.mfa_enabled_at is None:
        return
    if not mfa_code:
        raise ApiError(
            "Enter the 6-digit code from your authenticator app", code="mfa_required", status_code=400
        )
    enforce(f"mfa:{user.id}", 10)
    if not totp.verify(service.mfa_secret(user), mfa_code):
        service.audit_mfa_failure(user, info)
        raise ApiError("Invalid authentication code", code="mfa_invalid", status_code=400)


def send_confirm_code(db: Session, user: User, info: RequestInfo) -> SentCode:
    link = phone_of(db, user)
    if link is None:
        raise ApiError("This account has no mobile number", code="phone_not_linked", status_code=400)
    return send_code(
        db,
        e164=_decrypt(link.phone_enc, f"user_phone:{user.id}"),
        purpose=PhoneCodePurpose.CONFIRM,
        language=user.preferred_language,
        info=info,
        user_id=user.id,
    )


def link_confirm(db: Session, user: User, challenge: str, code: str, info: RequestInfo) -> None:
    row = _check_code(db, challenge, code, PhoneCodePurpose.LINK, info, user.id)
    db.refresh(user, with_for_update=True)  # one number change at a time per account
    taken = db.scalar(
        select(UserPhone.id).where(UserPhone.phone_lookup == row.phone_lookup, UserPhone.user_id != user.id)
    )
    if taken is not None:
        raise Conflict("Another account already signs in with this number", code="phone_in_use")
    replaced = phone_of(db, user) is not None
    _attach(db, user, row)
    _use_codes(db, row)
    audit.record(
        db,
        action="user.phone_linked",
        actor_user_id=user.id,
        target_type="user",
        target_id=user.id,
        details={"replaced": replaced},
        ip=info.ip,
        user_agent=info.user_agent,
    )
    _notify_change(user)


def unlink(db: Session, user: User, info: RequestInfo) -> None:
    link = phone_of(db, user)
    if link is None:
        raise ApiError("This account has no mobile number", code="phone_not_linked", status_code=400)
    if user.email is None:
        raise Conflict("This number is the only way into your account", code="phone_only_sign_in")
    db.delete(link)
    audit.record(
        db,
        action="user.phone_unlinked",
        actor_user_id=user.id,
        target_type="user",
        target_id=user.id,
        ip=info.ip,
        user_agent=info.user_agent,
    )
    _notify_change(user)


def forget_phone(db: Session, user: User) -> None:
    """Closing the account erases the number and frees it for a new account."""
    link = phone_of(db, user)
    if link is not None:
        db.execute(delete(PhoneCode).where(PhoneCode.phone_lookup == link.phone_lookup))
        db.delete(link)
    db.execute(delete(PhoneCode).where(PhoneCode.user_id == user.id))
