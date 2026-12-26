"""A parent or guardian's consent for a child, and the tree admins' overview (ADR-0054 §5, §6)."""

from __future__ import annotations

import datetime as dt
import uuid
from typing import Literal

from fastapi import APIRouter, status
from pydantic import Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import CurrentUser, DbDep, TreeCtx
from app.api.schemas import ApiModel
from app.authz.consent import guarded_children
from app.authz.context import TreeContext
from app.authz.permissions import Permission
from app.authz.privacy import Subject
from app.core import audit
from app.core.config import get_settings
from app.core.errors import Conflict, Forbidden, Unprocessable
from app.core.ratelimit import enforce
from app.core.security import new_token, token_hash
from app.models import ConsentRecord, Person, ProfileClaim, ProfileClaimInvite, Relationship, Tree, User
from app.models.enums import (
    ClaimKind,
    ClaimStatus,
    ConsentBasis,
    ConsentVerification,
    ProfileStatus,
    RelationshipType,
    Role,
)
from app.modules.consent import claim_invites, claim_notices, statements
from app.modules.consent.statements import StatementKind
from app.modules.genealogy import lookup

router = APIRouter(tags=["consent"])

# A step or foster parent is not by that fact a lawful guardian: an admin confirms them.
_LAWFUL = (
    RelationshipType.BIOLOGICAL_PARENT,
    RelationshipType.ADOPTIVE_PARENT,
    RelationshipType.GUARDIAN,
)

GuardianState = Literal["not_a_child", "missing", "asked", "waiting", "given"]


class GuardianConsentIn(ApiModel):
    version: str = Field(min_length=1, max_length=40)
    language: str = Field(min_length=2, max_length=10)
    confirm_guardian: bool
    confirm_adult: bool


class GuardianStatus(ApiModel):
    state: GuardianState
    given_by: str | None = None
    given_at: dt.datetime | None = None
    verification: ConsentVerification | None = None
    # the caller is recorded as this child's parent, so their consent counts at once
    recorded_parent: bool = False
    may_ask: bool = False


class GuardianLink(ApiModel):
    id: uuid.UUID
    url: str
    expires_at: dt.datetime


class GuardianPreview(ApiModel):
    child_name: str
    tree_name: str
    invited_by: str | None
    expires_at: dt.datetime
    state: claim_invites.InviteState
    claim_kind: ClaimKind | None = None


class GuardianAnswer(ApiModel):
    status: Literal["given", "waiting"]


PermissionState = Literal["own", "recorded", "given", "waiting", "asked", "missing"]


class FamilyPermissionRow(ApiModel):
    person_id: uuid.UUID
    name: str
    is_child: bool
    state: PermissionState


def _child(subject: Subject) -> Person:
    if not subject.is_minor:
        raise Unprocessable("This person is not recorded as a child", code="not_a_child")
    return subject.person


def _checked(body: GuardianConsentIn) -> statements.Statement:
    stmt = statements.verify(StatementKind.GUARDIAN, body.version, body.language)
    if not body.confirm_guardian:
        raise Unprocessable("Confirm that you are the parent or lawful guardian", code="guardian_required")
    if not body.confirm_adult:
        raise Unprocessable("You must be 18 or older", code="guardian_adult_required")
    return stmt


def _is_recorded_parent(ctx: TreeContext, child_id: uuid.UUID) -> bool:
    """The caller's own approved profile is the child's parent, in a link they did not simply add
    themselves for the purpose (unless they run the tree)."""
    q = (
        select(Relationship.id)
        .join(Person, (Person.id == Relationship.person_a_id) & (Person.tree_id == Relationship.tree_id))
        .where(
            Relationship.tree_id == ctx.tree_id,
            Relationship.person_b_id == child_id,
            Relationship.type.in_(_LAWFUL),
            Person.claimed_by_user_id == ctx.user_id,
            Person.deleted_at.is_(None),
        )
    )
    if not ctx.is_admin:
        q = q.where(Relationship.created_by.is_distinct_from(ctx.user_id))
    return ctx.db.scalar(q.limit(1)) is not None


def record_for_child(
    db: Session,
    *,
    tree_id: uuid.UUID,
    child_id: uuid.UUID,
    guardian: User | None,
    guardian_id: uuid.UUID,
    version: str,
    language: str,
    text: str,
    granted_at: dt.datetime,
    verification: ConsentVerification,
    verified_by: uuid.UUID | None,
) -> ConsentRecord:
    c = ConsentRecord(
        tree_id=tree_id,
        subject_person_id=child_id,
        granted_by_user_id=guardian_id,
        granted_by_name=guardian.display_name if guardian else "Parent or guardian",
        authority_basis=ConsentBasis.PARENT_GUARDIAN,
        purpose="Keep this child's details in the private family tree",
        data_categories=["profile", "photos", "birth_date_full", "heritage"],
        granted_at=granted_at,
        statement_version=version,
        statement_language=language,
        statement_text=text,
        verification=verification,
        verified_by=verified_by,
        created_by=guardian_id,
    )
    db.add(c)
    db.flush()
    audit.record(
        db,
        action="consent.granted",
        actor_user_id=guardian_id,
        tree_id=tree_id,
        target_type="person",
        target_id=child_id,
        details={"basis": ConsentBasis.PARENT_GUARDIAN.value, "verification": verification.value},
    )
    return c


def _waiting(db: Session, tree_id: uuid.UUID, child_id: uuid.UUID, user_id: uuid.UUID | None = None) -> bool:
    q = select(ProfileClaim.id).where(
        ProfileClaim.tree_id == tree_id,
        ProfileClaim.person_id == child_id,
        ProfileClaim.kind == ClaimKind.GUARDIAN,
        ProfileClaim.status == ClaimStatus.REQUESTED,
    )
    if user_id is not None:
        q = q.where(ProfileClaim.user_id == user_id)
    return db.scalar(q.limit(1)) is not None


def _file(
    db: Session,
    *,
    tree_id: uuid.UUID,
    child_id: uuid.UUID,
    user_id: uuid.UUID,
    stmt: statements.Statement,
    invite_id: uuid.UUID | None,
) -> None:
    claim = ProfileClaim(
        tree_id=tree_id,
        person_id=child_id,
        user_id=user_id,
        kind=ClaimKind.GUARDIAN,
        invite_id=invite_id,
        consent_version=stmt.version,
        consent_language=stmt.language,
        consent_sha256=stmt.sha256,
        consent_text=stmt.text,
        consent_at=dt.datetime.now(dt.UTC),
        created_by=user_id,
    )
    db.add(claim)
    db.flush()
    audit.record(
        db,
        action="consent.guardian_requested",
        actor_user_id=user_id,
        tree_id=tree_id,
        target_type="person",
        target_id=child_id,
        details={"via": "invite" if invite_id else "tree"},
    )
    claim_notices.waiting(db, claim)


# -------------------------------------------------------------------- in the tree
@router.get("/trees/{tree_id}/people/{person_id}/guardian-consent", response_model=GuardianStatus)
def guardian_status(person_id: uuid.UUID, ctx: TreeCtx) -> GuardianStatus:
    subject = lookup.get_person_subject(ctx, person_id)
    if not subject.is_minor:
        return GuardianStatus(state="not_a_child")
    may_ask = ctx.has(Permission.PERSON_WRITE) and (
        ctx.branch_scope is None or person_id in ctx.branch_people()
    )
    parent = _is_recorded_parent(ctx, person_id)
    base = {"recorded_parent": parent, "may_ask": may_ask}
    if person_id in guarded_children(ctx, [person_id]):
        c = ctx.db.scalars(
            select(ConsentRecord)
            .where(
                ConsentRecord.tree_id == ctx.tree_id,
                ConsentRecord.subject_person_id == person_id,
                ConsentRecord.withdrawn_at.is_(None),
                ConsentRecord.authority_basis != ConsentBasis.SELF,
            )
            .order_by(ConsentRecord.granted_at.desc())
        ).first()
        return GuardianStatus(
            state="given",
            given_by=c.granted_by_name if c and (may_ask or parent) else None,
            given_at=c.granted_at if c else None,
            verification=c.verification if c else None,
            **base,
        )
    if _waiting(ctx.db, ctx.tree_id, person_id):
        return GuardianStatus(state="waiting", **base)
    asked = may_ask and ctx.db.scalar(
        select(ProfileClaimInvite.id)
        .where(
            ProfileClaimInvite.tree_id == ctx.tree_id,
            ProfileClaimInvite.person_id == person_id,
            ProfileClaimInvite.for_guardian.is_(True),
            ProfileClaimInvite.used_at.is_(None),
            ProfileClaimInvite.revoked_at.is_(None),
            ProfileClaimInvite.expires_at > dt.datetime.now(dt.UTC),
        )
        .limit(1)
    )
    return GuardianStatus(state="asked" if asked else "missing", **base)


@router.post("/trees/{tree_id}/people/{person_id}/guardian-consent", response_model=GuardianAnswer)
def give_guardian_consent(person_id: uuid.UUID, body: GuardianConsentIn, ctx: TreeCtx) -> GuardianAnswer:
    """A member of the tree consents for their child."""
    child = _child(lookup.get_person_subject(ctx, person_id))
    stmt = _checked(body)
    if ctx.user is None:
        raise Forbidden()
    if guarded_children(ctx, [child.id]):
        return GuardianAnswer(status="given")
    if claim_invites.pending_removal(ctx.db, ctx.tree_id, child.id):
        raise Conflict("The child's details are waiting to be removed", code="removal_pending")
    if _is_recorded_parent(ctx, child.id):
        record_for_child(
            ctx.db,
            tree_id=ctx.tree_id,
            child_id=child.id,
            guardian=ctx.user,
            guardian_id=ctx.user.id,
            version=stmt.version,
            language=stmt.language,
            text=stmt.text,
            granted_at=dt.datetime.now(dt.UTC),
            verification=ConsentVerification.RECORDED_PARENT,
            verified_by=None,
        )
        return GuardianAnswer(status="given")
    if not _waiting(ctx.db, ctx.tree_id, child.id, ctx.user.id):
        _file(ctx.db, tree_id=ctx.tree_id, child_id=child.id, user_id=ctx.user.id, stmt=stmt, invite_id=None)
    return GuardianAnswer(status="waiting")


@router.post(
    "/trees/{tree_id}/people/{person_id}/guardian-links",
    response_model=GuardianLink,
    status_code=status.HTTP_201_CREATED,
)
def ask_guardian(person_id: uuid.UUID, ctx: TreeCtx) -> GuardianLink:
    """A private link for the child's parent or guardian. Asking again ends the earlier link."""
    child = _child(lookup.get_person_subject(ctx, person_id))
    ctx.require(Permission.PERSON_WRITE, person_id=child.id)
    if claim_invites.pending_removal(ctx.db, ctx.tree_id, child.id):
        raise Conflict("The child's details are waiting to be removed", code="removal_pending")
    enforce(f"claim-invite:create:{ctx.user_id}", 30, 3600)
    now = dt.datetime.now(dt.UTC)
    for old in ctx.db.scalars(
        select(ProfileClaimInvite).where(
            ProfileClaimInvite.tree_id == ctx.tree_id,
            ProfileClaimInvite.person_id == child.id,
            ProfileClaimInvite.for_guardian.is_(True),
            ProfileClaimInvite.created_by == ctx.user_id,
            ProfileClaimInvite.used_at.is_(None),
            ProfileClaimInvite.revoked_at.is_(None),
        )
    ):
        old.revoked_at = now
    token = new_token()
    inv = ProfileClaimInvite(
        tree_id=ctx.tree_id,
        person_id=child.id,
        token_hash=token_hash(token),
        for_guardian=True,
        offered_role=Role.VIEWER,  # never used: a guardian link lets nobody in
        expires_at=now + dt.timedelta(days=claim_invites.CLAIM_INVITE_TTL_DAYS),
        created_by=ctx.user_id,
    )
    ctx.db.add(inv)
    ctx.db.flush()
    audit.log(ctx, "consent.guardian_asked", target_type="person", target_id=child.id)
    # fragment, not path: it reaches no server, log or link preview (ADR-0011)
    url = f"{get_settings().public_base_url.rstrip('/')}/guardian#{token}"
    return GuardianLink(id=inv.id, url=url, expires_at=inv.expires_at)


@router.get("/trees/{tree_id}/family-permissions", response_model=list[FamilyPermissionRow])
def family_permissions(ctx: TreeCtx) -> list[FamilyPermissionRow]:
    """For tree admins: which living relatives have answered, were asked, or were not asked yet."""
    if not ctx.is_admin:
        raise Forbidden("Only tree admins can see the family's permissions")
    ids = list(
        ctx.db.scalars(
            select(Person.id).where(
                Person.tree_id == ctx.tree_id,
                Person.deleted_at.is_(None),
                Person.erased_at.is_(None),
                Person.is_provisional.is_(False),
                Person.profile_status != ProfileStatus.DECEASED,
            )
        )
    )
    subjects = {i: s for i, s in lookup.visible_subjects(ctx, ids).items() if s.is_protected}
    now = dt.datetime.now(dt.UTC)
    recorded = {
        c.subject_person_id
        for c in ctx.db.scalars(
            select(ConsentRecord).where(
                ConsentRecord.tree_id == ctx.tree_id, ConsentRecord.withdrawn_at.is_(None)
            )
        )
        if c.expires_at is None or c.expires_at > now
    }
    guarded = guarded_children(ctx, [i for i, s in subjects.items() if s.is_minor])
    waiting = set(
        ctx.db.scalars(
            select(ProfileClaim.person_id).where(
                ProfileClaim.tree_id == ctx.tree_id, ProfileClaim.status == ClaimStatus.REQUESTED
            )
        )
    )
    asked = set(
        ctx.db.scalars(
            select(ProfileClaimInvite.person_id).where(
                ProfileClaimInvite.tree_id == ctx.tree_id,
                ProfileClaimInvite.used_at.is_(None),
                ProfileClaimInvite.revoked_at.is_(None),
                ProfileClaimInvite.expires_at > now,
            )
        )
    )

    def state(pid: uuid.UUID, s: Subject) -> PermissionState:
        if s.person.claimed_by_user_id is not None:
            return "own"
        if s.is_minor and pid in guarded:
            return "given"
        if not s.is_minor and pid in recorded:
            return "recorded"
        return "waiting" if pid in waiting else "asked" if pid in asked else "missing"

    rows = [
        FamilyPermissionRow(
            person_id=pid, name=s.person.preferred_display_name, is_child=s.is_minor, state=state(pid, s)
        )
        for pid, s in subjects.items()
    ]
    order = ("waiting", "missing", "asked", "given", "recorded", "own")
    return sorted(rows, key=lambda r: (order.index(r.state), not r.is_child, r.name.casefold()))


# -------------------------------------------------------------------- whoever holds the link
@router.get("/guardian-links/{token}", response_model=GuardianPreview)
def preview_guardian_link(token: str, user: CurrentUser, db: DbDep) -> GuardianPreview:
    enforce(f"claim-invite:open:{user.id}", 30, 60)
    inv = claim_invites._find(db, token, for_guardian=True)
    claim_invites._gone(inv, user)
    child = claim_invites._live_person(db, inv)
    tree = db.get(Tree, inv.tree_id)
    inviter = db.get(User, inv.created_by) if inv.created_by else None
    claim = db.scalar(select(ProfileClaim).where(ProfileClaim.invite_id == inv.id))
    return GuardianPreview(
        child_name=child.preferred_display_name,
        tree_name=tree.name if tree else "",
        invited_by=inviter.display_name if inviter else None,
        expires_at=inv.expires_at,
        state=claim_invites._state(inv),
        claim_kind=claim.kind if claim else None,
    )


@router.post("/guardian-links/{token}/accept", response_model=GuardianAnswer)
def accept_guardian_link(token: str, body: GuardianConsentIn, user: CurrentUser, db: DbDep) -> GuardianAnswer:
    """Always waits for a tree admin: holding a link proves nothing about who somebody is."""
    enforce(f"claim-invite:open:{user.id}", 30, 60)
    inv = claim_invites._find(db, token, lock=True, for_guardian=True)
    claim_invites._gone(inv, user)
    if user.id == inv.created_by:
        raise Conflict("Send this link to the child's parent or guardian", code="own_link")
    stmt = _checked(body)
    child = claim_invites._live_person(db, inv)
    if claim_invites.pending_removal(db, inv.tree_id, child.id):
        raise Conflict("The child's details are waiting to be removed", code="removal_pending")
    claim_invites._use(inv, user)
    _file(db, tree_id=inv.tree_id, child_id=child.id, user_id=user.id, stmt=stmt, invite_id=inv.id)
    return GuardianAnswer(status="waiting")
