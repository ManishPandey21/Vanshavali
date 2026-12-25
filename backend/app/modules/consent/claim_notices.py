"""Telling people about a claim (ADR-0011, amendment of 24 Dec 2026).

A relative who answers a private link waits for an admin, so the admins are told at once, in the app
and by email, and the relative is told when the tree is open to them. Notices hold ids only; emails
name nobody and no tree. An account without an email gets one text message instead, as bare as the email.
"""

from __future__ import annotations

import uuid

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import ProfileClaim, TreeMembership, User, UserNotification
from app.models.enums import NotificationKind, Role
from app.modules.identity import emails, phone

_ADMIN = {Role.OWNER.value, Role.FAMILY_ADMIN.value}


def _notice(
    db: Session, claim: ProfileClaim, user_id: uuid.UUID, kind: NotificationKind, actor: uuid.UUID | None
) -> None:
    db.add(
        UserNotification(
            tree_id=claim.tree_id,
            user_id=user_id,
            kind=kind,
            subject_id=claim.id,
            actor_id=actor,
            created_by=actor,
        )
    )


def waiting(db: Session, claim: ProfileClaim) -> None:
    """To every owner and family admin except the claimant, once per request."""
    rows = db.execute(
        select(TreeMembership, User)
        .join(User, User.id == TreeMembership.user_id)
        .where(TreeMembership.tree_id == claim.tree_id, User.id != claim.user_id)
    ).all()
    for m, user in rows:
        if not _ADMIN & set(m.roles):
            continue
        _notice(db, claim, user.id, NotificationKind.CLAIM_WAITING, claim.user_id)
        if user.email:
            emails.send_claim_waiting(user.email, user.display_name, user.preferred_language, claim.tree_id)


def approved(db: Session, claim: ProfileClaim, reviewer: uuid.UUID | None) -> None:
    """To the claimant, unless an admin linked their own profile."""
    if claim.user_id == reviewer:
        return
    _notice(db, claim, claim.user_id, NotificationKind.CLAIM_APPROVED, reviewer)
    user = db.get(User, claim.user_id)
    if user is None:
        return
    if user.email:
        emails.send_claim_approved(user.email, user.display_name, user.preferred_language, claim.tree_id)
    else:
        phone.send_claim_approved(db, user)
