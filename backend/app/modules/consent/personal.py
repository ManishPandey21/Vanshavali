"""An account holder's own consents: the notice, the optional permissions, withdrawal and history (ADR-0054)."""

from __future__ import annotations

import datetime as dt
import uuid
from typing import Literal

from fastapi import APIRouter, Path, Query
from pydantic import Field
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.api.deps import CurrentUser, DbDep
from app.api.schemas import ApiModel, Message
from app.authz.consent import ConsentState, consent_state
from app.core import audit
from app.core.db import bind_tree, unbind_tree
from app.core.errors import NotFound, Unprocessable
from app.models import (
    CalendarFeed,
    ConsentRecord,
    FamilyDataAttestation,
    NotificationPreference,
    Person,
    ProfileClaimInvite,
    Tree,
    TreeMembership,
    User,
    UserConsent,
)
from app.models.enums import OPTIONAL_PURPOSES, ConsentBasis, ConsentPurpose
from app.modules.consent import statements
from app.modules.consent.statements import Notice

router = APIRouter(tags=["consent"])

Optional_ = Literal["contact", "birth_details", "community", "photo", "messages"]


class NoticeOption(ApiModel):
    purpose: Optional_
    title: str
    text: str


class NoticeOut(ApiModel):
    version: str
    language: str
    title: str
    paragraphs: list[str]
    accept_label: str
    options: list[NoticeOption]


class ConsentGiven(ApiModel):
    version: str = Field(min_length=1, max_length=40)
    language: str = Field(min_length=2, max_length=10)
    accept: bool
    purposes: list[Optional_] = Field(default_factory=list, max_length=5)


class PermissionIn(ApiModel):
    version: str = Field(min_length=1, max_length=40)
    language: str = Field(min_length=2, max_length=10)
    allow: bool


class ConsentHistoryRow(ApiModel):
    id: uuid.UUID
    purpose: ConsentPurpose
    notice_version: str
    language: str
    wording: str
    method: str
    granted_at: dt.datetime
    withdrawn_at: dt.datetime | None
    superseded_at: dt.datetime | None


class TreeStatementRow(ApiModel):
    tree_id: uuid.UUID
    tree_name: str
    version: str
    language: str
    wording: str | None
    accepted_at: dt.datetime
    withdrawn_at: dt.datetime | None


class ChildConsentRow(ApiModel):
    id: uuid.UUID
    tree_id: uuid.UUID
    tree_name: str
    child_name: str
    granted_at: dt.datetime
    withdrawn_at: dt.datetime | None


class MyConsents(ApiModel):
    state: ConsentState
    allowed: list[Optional_]
    history: list[ConsentHistoryRow]
    tree_statements: list[TreeStatementRow]
    children: list[ChildConsentRow]


def _active(db: Session, user: User) -> dict[ConsentPurpose, UserConsent]:
    rows = db.scalars(
        select(UserConsent).where(
            UserConsent.user_id == user.id,
            UserConsent.withdrawn_at.is_(None),
            UserConsent.superseded_at.is_(None),
        )
    )
    return {r.purpose: r for r in rows}


def _lock(db: Session, user: User) -> None:
    """Two taps at once must not leave two active rows: one account's answers are written in turn."""
    db.execute(select(User.id).where(User.id == user.id).with_for_update())


def _grant(db: Session, user: User, purpose: ConsentPurpose, shown: Notice, method: str) -> None:
    now = dt.datetime.now(dt.UTC)
    old = _active(db, user).get(purpose)
    if old is not None:
        if old.notice_version == shown.version:
            return
        old.superseded_at = now
        db.flush()
    wording = shown.wording(purpose)
    row = UserConsent(
        user_id=user.id,
        purpose=purpose,
        notice_version=shown.version,
        language=shown.language,
        wording=wording,
        wording_sha256=statements.digest(wording),
        method=method,
        granted_at=now,
    )
    db.add(row)
    db.flush()
    audit.record(
        db,
        action="personal_consent.given",
        actor_user_id=user.id,
        target_type="user",
        target_id=user.id,
        details={"purpose": purpose.value, "version": shown.version, "language": shown.language},
    )


def _withdraw(db: Session, user: User, purposes: set[ConsentPurpose]) -> None:
    now = dt.datetime.now(dt.UTC)
    for purpose, row in _active(db, user).items():
        if purpose not in purposes:
            continue
        row.withdrawn_at = now
        audit.record(
            db,
            action="personal_consent.withdrawn",
            actor_user_id=user.id,
            target_type="user",
            target_id=user.id,
            details={"purpose": purpose.value, "version": row.notice_version},
        )
    db.flush()


def _refuse(db: Session, user: User) -> None:
    """Somebody asked who says no, never having said yes. The row keeps what they refused; it was never
    active and is marked ``refused`` so that it cannot be read as a consent."""
    shown = statements.notice(user.preferred_language)
    wording = shown.wording(ConsentPurpose.CORE)
    now = dt.datetime.now(dt.UTC)
    db.add(
        UserConsent(
            user_id=user.id,
            purpose=ConsentPurpose.CORE,
            notice_version=shown.version,
            language=shown.language,
            wording=wording,
            wording_sha256=statements.digest(wording),
            method="refused",
            granted_at=now,
            withdrawn_at=now,
        )
    )
    audit.record(
        db,
        action="personal_consent.refused",
        actor_user_id=user.id,
        target_type="user",
        target_id=user.id,
        details={"version": shown.version},
    )
    db.flush()


def withdraw_on_closing(db: Session, user: User) -> None:
    """Closing the account ends its consents; the dated rows stay with the anonymised account."""
    _withdraw(db, user, set(ConsentPurpose))


def _my_trees(db: Session, user: User) -> list[uuid.UUID]:
    return list(db.scalars(select(TreeMembership.tree_id).where(TreeMembership.user_id == user.id)))


def _stop_messages(db: Session, user: User) -> None:
    """Reminders, the "all dates" switch and the letter are off in every tree until turned on again."""
    for tree_id in _my_trees(db, user):
        bind_tree(db, tree_id)
        db.execute(
            update(NotificationPreference)
            .where(NotificationPreference.tree_id == tree_id, NotificationPreference.user_id == user.id)
            .values(
                enabled=False,
                remind_all=False,
                remind_all_next_at=None,
                digest_enabled=False,
                digest_next_at=None,
            )
        )
    unbind_tree(db)


def note_messages_on(db: Session, user: User | None, language: str | None = None) -> None:
    """Turning a reminder or the letter on is a clear act of consent for ``messages`` (ADR-0054 §1)."""
    if user is None or ConsentPurpose.MESSAGES in _active(db, user):
        return
    _lock(db, user)
    _grant(
        db,
        user,
        ConsentPurpose.MESSAGES,
        statements.notice(language or user.preferred_language),
        "reminder_on",
    )


@router.get("/consent-notice", response_model=NoticeOut)
def get_notice(lang: str = Query(default="en", max_length=10)) -> NoticeOut:
    """The personal-data notice. Public, so that it can be read before an account is made."""
    n = statements.notice(lang)
    return NoticeOut(
        version=n.version,
        language=n.language,
        title=n.title,
        paragraphs=list(n.paragraphs),
        accept_label=n.accept_label,
        options=[
            NoticeOption(purpose=p.value, title=title, text=text)  # type: ignore[arg-type]
            for p, (title, text) in n.options.items()
        ],
    )


def _children(db: Session, user: User, tree_ids: set[uuid.UUID]) -> list[ChildConsentRow]:
    out: list[ChildConsentRow] = []
    for tree_id in tree_ids:
        tree = db.get(Tree, tree_id)
        if tree is None or tree.deleted_at is not None:
            continue
        bind_tree(db, tree_id)
        for c, person in db.execute(
            select(ConsentRecord, Person)
            .join(Person, (Person.id == ConsentRecord.subject_person_id) & (Person.tree_id == tree_id))
            .where(
                ConsentRecord.tree_id == tree_id,
                ConsentRecord.granted_by_user_id == user.id,
                ConsentRecord.authority_basis == ConsentBasis.PARENT_GUARDIAN,
                ConsentRecord.statement_text.is_not(None),
                Person.erased_at.is_(None),
            )
            .order_by(ConsentRecord.granted_at.desc())
        ):
            out.append(
                ChildConsentRow(
                    id=c.id,
                    tree_id=tree_id,
                    tree_name=tree.name,
                    child_name=person.preferred_display_name,
                    granted_at=c.granted_at,
                    withdrawn_at=c.withdrawn_at,
                )
            )
    unbind_tree(db)
    return out


def _guardian_trees(db: Session, user: User) -> set[uuid.UUID]:
    """Trees where this account may have consented for a child: its own, and those of links it used."""
    links = db.scalars(
        select(ProfileClaimInvite.tree_id).where(
            ProfileClaimInvite.used_by == user.id, ProfileClaimInvite.for_guardian.is_(True)
        )
    )
    return {*links, *_my_trees(db, user)}


@router.get("/me/consents", response_model=MyConsents)
def my_consents(user: CurrentUser, db: DbDep) -> MyConsents:
    history = db.scalars(
        select(UserConsent)
        .where(UserConsent.user_id == user.id)
        .order_by(UserConsent.granted_at.desc(), UserConsent.id.desc())
    ).all()
    tree_rows: list[TreeStatementRow] = []
    for tree_id in _my_trees(db, user):
        tree = db.get(Tree, tree_id)
        if tree is None or tree.deleted_at is not None:
            continue
        bind_tree(db, tree_id)
        for a in db.scalars(
            select(FamilyDataAttestation)
            .where(FamilyDataAttestation.tree_id == tree_id, FamilyDataAttestation.user_id == user.id)
            .order_by(FamilyDataAttestation.accepted_at.desc())
        ):
            tree_rows.append(
                TreeStatementRow(
                    tree_id=tree_id,
                    tree_name=tree.name,
                    version=a.statement_version,
                    language=a.language,
                    wording=a.statement_text,
                    accepted_at=a.accepted_at,
                    withdrawn_at=a.withdrawn_at,
                )
            )
    unbind_tree(db)
    active = _active(db, user)
    return MyConsents(
        state=consent_state(db, user),
        allowed=[p.value for p in OPTIONAL_PURPOSES if p in active],  # type: ignore[misc]
        history=[ConsentHistoryRow.model_validate(r) for r in history],
        tree_statements=tree_rows,
        children=_children(db, user, _guardian_trees(db, user)),
    )


@router.post("/me/consents", response_model=MyConsents)
def give_consent(body: ConsentGiven, user: CurrentUser, db: DbDep) -> MyConsents:
    """Accept the notice, with exactly the optional permissions that were ticked. A box left empty is a
    "no", also for a permission given earlier."""
    shown = statements.verify_notice(body.version, body.language)
    if not body.accept:
        raise Unprocessable("Tick the box to consent", code="consent_not_given")
    _lock(db, user)
    ticked = {ConsentPurpose(p) for p in body.purposes}
    _grant(db, user, ConsentPurpose.CORE, shown, "notice")
    for p in OPTIONAL_PURPOSES:
        if p in ticked:
            _grant(db, user, p, shown, "notice")
    refused: set[ConsentPurpose] = {p for p in OPTIONAL_PURPOSES if p not in ticked}
    _withdraw(db, user, refused)
    if ConsentPurpose.MESSAGES in refused:
        _stop_messages(db, user)
    return my_consents(user, db)


@router.put("/me/consents/{purpose}", response_model=MyConsents)
def set_permission(
    body: PermissionIn, user: CurrentUser, db: DbDep, purpose: Optional_ = Path()
) -> MyConsents:
    """Turn one optional permission on or off. Turning off needs no current wording and no reason."""
    p = ConsentPurpose(purpose)
    _lock(db, user)
    if body.allow:
        shown = statements.verify_notice(body.version, body.language)
        if ConsentPurpose.CORE not in _active(db, user):
            raise Unprocessable("Confirm the personal-data notice first", code="consent_required")
        _grant(db, user, p, shown, "account")
    else:
        _withdraw(db, user, {p})
        if p == ConsentPurpose.MESSAGES:
            _stop_messages(db, user)
    return my_consents(user, db)


@router.post("/me/consents/withdraw", response_model=MyConsents)
def withdraw_all(user: CurrentUser, db: DbDep) -> MyConsents:
    """Withdraw the main consent, and with it every permission. Family trees close to this account at
    once; nothing is erased by this call (ADR-0054 §4)."""
    _lock(db, user)
    if ConsentPurpose.CORE not in _active(db, user):
        _refuse(db, user)
    _withdraw(db, user, set(ConsentPurpose))
    _stop_messages(db, user)
    db.execute(
        update(CalendarFeed)
        .where(CalendarFeed.user_id == user.id, CalendarFeed.revoked_at.is_(None))
        .values(revoked_at=dt.datetime.now(dt.UTC))
    )
    return my_consents(user, db)


@router.post("/me/child-consents/{tree_id}/{consent_id}/withdraw", response_model=Message)
def withdraw_child_consent(
    tree_id: uuid.UUID, consent_id: uuid.UUID, user: CurrentUser, db: DbDep
) -> Message:
    """Whoever consented for a child can take it back, member of the tree or not."""
    if tree_id not in _guardian_trees(db, user):
        raise NotFound("Consent not found")
    bind_tree(db, tree_id)
    c = db.scalar(
        select(ConsentRecord).where(
            ConsentRecord.tree_id == tree_id,
            ConsentRecord.id == consent_id,
            ConsentRecord.granted_by_user_id == user.id,
            ConsentRecord.authority_basis == ConsentBasis.PARENT_GUARDIAN,
        )
    )
    if c is None:
        raise NotFound("Consent not found")
    if c.withdrawn_at is None:
        c.withdrawn_at = dt.datetime.now(dt.UTC)
        audit.record(
            db,
            action="consent.withdrawn",
            actor_user_id=user.id,
            tree_id=tree_id,
            target_type="person",
            target_id=c.subject_person_id,
            details={"purpose": c.purpose, "by": "guardian"},
        )
    db.flush()
    unbind_tree(db)
    return Message(message="Consent withdrawn")
