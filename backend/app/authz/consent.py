"""What a person's consent lets others see and whether an account may work in a tree (ADR-0054).

Consent only ever narrows. It is read when a page is read, so taking it back works at once and giving
it again restores exactly what the family's privacy settings already allowed.
"""

from __future__ import annotations

import datetime as dt
import uuid
from collections.abc import Iterable
from typing import TYPE_CHECKING, Literal

from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.core.errors import Forbidden
from app.models import ConsentRecord, User, UserConsent
from app.models.enums import ConsentBasis, ConsentPurpose, PrivacyLevel

if TYPE_CHECKING:
    from app.authz.context import TreeContext
    from app.authz.privacy import Subject

ConsentState = Literal["given", "due", "required", "withdrawn"]


def consent_state(db: Session, user: User) -> ConsentState:
    from app.modules.consent.statements import NOTICE_VERSION

    last = db.scalar(
        select(UserConsent)
        .where(UserConsent.user_id == user.id, UserConsent.purpose == ConsentPurpose.CORE)
        .order_by(UserConsent.granted_at.desc(), UserConsent.id.desc())
        .limit(1)
    )
    if last is None:
        return "due" if user.predates_notice else "required"
    if last.withdrawn_at is not None:
        return "withdrawn"
    return "given" if last.notice_version == NOTICE_VERSION else "due"


def require_consent(db: Session, user: User) -> None:
    """No family tree opens for a new account that has not answered, or one that withdrew."""
    if consent_state(db, user) in ("required", "withdrawn"):
        raise Forbidden("Please read and confirm the personal-data notice first", code="consent_required")


def _groups() -> dict[ConsentPurpose, tuple[str, ...]]:
    from app.authz.privacy import FieldGroup as F

    return {
        ConsentPurpose.CONTACT: (F.CONTACT, F.ADDRESS),
        ConsentPurpose.BIRTH_DETAILS: (F.BIRTH_DATE_FULL, F.BIRTH_TIME, F.BIRTH_PLACE_DETAIL, F.ASTROLOGY),
        ConsentPurpose.COMMUNITY: (F.COMMUNITY, F.JATI, F.RELIGION, F.GOVERNMENT_CATEGORY, F.HERITAGE),
    }


def allowed_purposes(db: Session, user_ids: Iterable[uuid.UUID]) -> dict[uuid.UUID, set[ConsentPurpose]]:
    """Active purposes of every account that has answered the notice; accounts never asked are absent."""
    ids = set(user_ids)
    if not ids:
        return {}
    rows = db.execute(
        select(
            UserConsent.user_id,
            UserConsent.purpose,
            UserConsent.withdrawn_at.is_(None) & UserConsent.superseded_at.is_(None),
        ).where(UserConsent.user_id.in_(ids))
    ).all()
    # turning a reminder on records ``messages`` even for someone not asked yet: that is not an answer
    out: dict[uuid.UUID, set[ConsentPurpose]] = {
        uid: set() for uid, purpose, _ in rows if purpose == ConsentPurpose.CORE
    }
    for uid, purpose, active in rows:
        if active and uid in out:
            out[uid].add(purpose)
    return out


def guarded_children(ctx: TreeContext, child_ids: Iterable[uuid.UUID]) -> set[uuid.UUID]:
    """Those children for whom a parent or guardian's consent stands today."""
    ids = list(child_ids)
    if not ids:
        return set()
    now = dt.datetime.now(dt.UTC)
    return set(
        ctx.db.scalars(
            select(ConsentRecord.subject_person_id).where(
                ConsentRecord.tree_id == ctx.tree_id,
                ConsentRecord.subject_person_id.in_(ids),
                ConsentRecord.authority_basis.in_(
                    (ConsentBasis.PARENT_GUARDIAN, ConsentBasis.LEGAL_REPRESENTATIVE)
                ),
                ConsentRecord.withdrawn_at.is_(None),
                or_(ConsentRecord.expires_at.is_(None), ConsentRecord.expires_at > now),
            )
        )
    )


def apply_consent(ctx: TreeContext, subjects: dict[uuid.UUID, Subject]) -> None:
    from app.authz.privacy import FieldGroup

    children = [s for s in subjects.values() if s.is_minor]
    guarded = guarded_children(ctx, [s.id for s in children])
    for s in children:
        if s.id not in guarded:
            s.withheld = dict.fromkeys(FieldGroup.ALL, PrivacyLevel.PRIVATE_TREE_ADMINS)
            s.awaits_guardian = True
    claimed = [s for s in subjects.values() if s.person.claimed_by_user_id is not None and s.is_protected]
    answers = allowed_purposes(ctx.db, {s.person.claimed_by_user_id for s in claimed})  # type: ignore[misc]
    for s in claimed:
        allowed = answers.get(s.person.claimed_by_user_id)  # type: ignore[arg-type]
        if allowed is None:
            continue
        for purpose, groups in _groups().items():
            if purpose not in allowed:
                s.withheld.update(dict.fromkeys(groups, PrivacyLevel.PRIVATE_SELF))
        s.photo_withheld = ConsentPurpose.PHOTO not in allowed


def photo_allowed(ctx: TreeContext, subject: Subject) -> bool:
    """Whether this viewer may see the photo beside the person's name (never decides about the photo itself)."""
    if not details_allowed(ctx, subject):
        return False
    return not subject.photo_withheld or subject.person.claimed_by_user_id == ctx.user_id


def details_allowed(ctx: TreeContext, subject: Subject) -> bool:
    """Whether this viewer may see a person's work, schooling and other life events. Closed only for a child
    whose parent or guardian has not agreed, and then open to tree admins."""
    return not subject.awaits_guardian or ctx.is_admin
