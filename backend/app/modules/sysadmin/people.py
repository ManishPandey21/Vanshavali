"""One account, and what administrators did (ADR-0057 §6 and §8). Reads only."""

from __future__ import annotations

import datetime as dt
import uuid
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.schemas import decode_cursor, encode_cursor
from app.authz.consent import ConsentState, consent_state
from app.models import (
    AuditEvent,
    Base,
    ExternalIdentity,
    PlatformCapability,
    PlatformCapabilityGrant,
    User,
    UserConsent,
    UserPhone,
    UserSession,
)
from app.models.enums import ConsentPurpose
from app.modules.identity import service as identity
from app.modules.sysadmin.schemas import (
    AccountOut,
    ActivityAction,
    ActivityOut,
    ActivityPageOut,
    AdministratorOut,
)


def find_user(db: Session, email: str) -> User | None:
    """By the whole address only: there is no part, pattern or list to look through."""
    return db.scalar(select(User).where(User.email == identity.normalise_email(email)))


def _reason(user: User, *, password: bool, consent: ConsentState) -> str:
    if not user.is_active:
        return "switched_off"
    if user.email_verified_at is None:
        return "email_unconfirmed"
    if user.must_change_password:
        return "temporary_password"
    if user.mfa_enabled_at is not None:
        return "two_step"
    if not password:
        return "no_password"
    return "consent" if consent in ("required", "withdrawn") else "none"


def account(db: Session, user: User) -> AccountOut:
    now = dt.datetime.now(dt.UTC)
    seen = db.scalar(select(func.max(UserSession.last_seen_at)).where(UserSession.user_id == user.id))
    open_sessions = db.scalar(
        select(func.count())
        .select_from(UserSession)
        .where(
            UserSession.user_id == user.id,
            UserSession.revoked_at.is_(None),
            UserSession.idle_expires_at > now,
            UserSession.absolute_expires_at > now,
        )
    )
    given = db.scalar(
        select(UserConsent)
        .where(UserConsent.user_id == user.id, UserConsent.purpose == ConsentPurpose.CORE)
        .order_by(UserConsent.granted_at.desc(), UserConsent.id.desc())
        .limit(1)
    )
    consent = consent_state(db, user)
    password = identity.password_was_set(db, user)
    return AccountOut.model_validate(
        {
            "email": user.email,
            "active": user.is_active,
            "email_confirmed": user.email_verified_at is not None,
            "password": password,
            "google": _exists(db, ExternalIdentity, user),
            "phone": _exists(db, UserPhone, user),
            "two_step": user.mfa_enabled_at is not None,
            "language": user.preferred_language,
            "joined_on": user.created_at.date(),
            "last_seen_on": seen.date() if seen else None,
            "open_sessions": open_sessions or 0,
            "consent": consent,
            "consent_on": given.granted_at.date() if given else None,
            "consent_version": given.notice_version if given else None,
            "families": identity.families_joined(db, user),
            "reason": _reason(user, password=password, consent=consent),
        }
    )


def _exists(db: Session, model: type[ExternalIdentity] | type[UserPhone], user: User) -> bool:
    return db.scalar(select(model.id).where(model.user_id == user.id).limit(1)) is not None


# The only entries Activity ever shows; anything else stays out until it is listed here.
ACTIONS: dict[str, ActivityAction] = {
    "sysadmin.opened": "opened",
    "sysadmin.rows_viewed": "rows_viewed",
    "sysadmin.account_opened": "account_opened",
    "sysadmin.account_not_found": "account_not_found",
    "platform.capability_granted": "capability_granted",
    "platform.capability_revoked": "capability_revoked",
}


def was_opened(db: Session, session_id: uuid.UUID) -> bool:
    return (
        db.scalar(
            select(AuditEvent.id)
            .where(
                AuditEvent.target_type == "session",
                AuditEvent.target_id == session_id,
                AuditEvent.action == "sysadmin.opened",
            )
            .limit(1)
        )
        is not None
    )


def _known(value: Any, known: Any) -> str | None:
    """``details`` are free-form, so only a value from a fixed list is ever repeated."""
    return value if isinstance(value, str) and value in known else None


def activity(
    db: Session, *, administrator: uuid.UUID | None, days: int, cursor: str | None, limit: int
) -> ActivityPageOut:
    grants = db.scalars(select(PlatformCapabilityGrant).order_by(PlatformCapabilityGrant.granted_at)).all()
    names = {g.user_id: g.holder_name for g in grants}
    holder = {str(g.id): g.holder_name for g in grants}
    offset = decode_cursor(cursor)
    # named columns: network addresses, summaries and account ids are not even read
    stmt = (
        select(AuditEvent.created_at, AuditEvent.actor_user_id, AuditEvent.action, AuditEvent.details)
        .where(
            AuditEvent.tree_id.is_(None),
            AuditEvent.action.in_(ACTIONS),
            AuditEvent.created_at > dt.datetime.now(dt.UTC) - dt.timedelta(days=days),
        )
        .order_by(AuditEvent.created_at.desc(), AuditEvent.id.desc())
        .offset(offset)
        .limit(limit + 1)
    )
    if administrator is not None:
        stmt = stmt.where(AuditEvent.actor_user_id == administrator)
    rows = db.execute(stmt).all()
    return ActivityPageOut(
        items=[
            ActivityOut(
                at=at,
                who=names.get(actor, "?") if actor else None,
                action=ACTIONS[action],
                subject=_known(details.get("table"), Base.metadata.tables)
                or holder.get(str(details.get("grant_id"))),
                capability=_known(details.get("capability"), {c.value for c in PlatformCapability}),
            )
            for at, actor, action, details in rows[:limit]
        ],
        next_cursor=encode_cursor(offset + limit) if len(rows) > limit else None,
        administrators=[
            AdministratorOut(id=uid, name=name) for uid, name in sorted(names.items(), key=lambda x: x[1])
        ],
    )
