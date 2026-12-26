"""Privacy evaluation and field redaction (PRS §6, §30, §32; ADR-0006).

Levels are ordered from most open to most restricted:
PUBLIC_DECEASED_ONLY ⊇ INVITED_RESEARCHER ⊇ TREE_MEMBERS ⊇ FAMILY_BRANCH ⊇ PRIVATE_TREE_ADMINS ⊇
PRIVATE_SELF. CUSTOM = admins + explicit grants.

Shareable records (documents today; ADR-0027) are evaluated by ``record_allows``: the record's owner
always, ``ONLY_ME`` nobody else, ``SELECTED_MEMBERS`` grantees only, "Selected branch" the members of
that branch, and every other level exactly as ``level_allows``. The two private audiences give
**no** role-based visibility.
"""

from __future__ import annotations

import datetime as dt
import uuid
from collections.abc import Iterable
from dataclasses import dataclass, field

from sqlalchemy import select

from app.authz.context import TreeContext
from app.core.dates import GenealogicalDate
from app.models import BranchMembership, Event, EventParticipant, Person, TreeMembership, User
from app.models.enums import (
    PRIVATE_RECORD_LEVELS,
    EventType,
    GrantPermission,
    GrantResource,
    ParticipantRole,
    PrivacyLevel,
    ProfileStatus,
    RecordPrivacyLevel,
    Role,
)

MINOR_AGE = 18
PRESUMED_DECEASED_AFTER_YEARS = 110


class FieldGroup:
    BIRTH_DATE_FULL = "birth_date_full"
    BIRTH_TIME = "birth_time"
    BIRTH_PLACE_DETAIL = "birth_place_detail"
    CONTACT = "contact"
    ADDRESS = "address"
    GENDER_IDENTITY = "gender_identity"
    COMMUNITY = "community"
    JATI = "jati"
    RELIGION = "religion"
    GOVERNMENT_CATEGORY = "government_category"  # ADR-0036
    HERITAGE = "heritage"
    ASTROLOGY = "astrology"
    NOTES = "notes"

    ALL = (
        BIRTH_DATE_FULL,
        BIRTH_TIME,
        BIRTH_PLACE_DETAIL,
        CONTACT,
        ADDRESS,
        GENDER_IDENTITY,
        COMMUNITY,
        JATI,
        RELIGION,
        GOVERNMENT_CATEGORY,
        HERITAGE,
        ASTROLOGY,
        NOTES,
    )


INHERIT = "INHERIT"  # use the person's own privacy level

# Defaults for protected subjects (living / unknown-status / minors): PRS §6 "always restricted".
PROTECTED_DEFAULTS: dict[str, str] = {
    FieldGroup.BIRTH_DATE_FULL: PrivacyLevel.PRIVATE_TREE_ADMINS,
    FieldGroup.BIRTH_TIME: PrivacyLevel.PRIVATE_TREE_ADMINS,
    FieldGroup.BIRTH_PLACE_DETAIL: PrivacyLevel.FAMILY_BRANCH,
    FieldGroup.CONTACT: PrivacyLevel.PRIVATE_TREE_ADMINS,
    FieldGroup.ADDRESS: PrivacyLevel.PRIVATE_TREE_ADMINS,
    FieldGroup.GENDER_IDENTITY: PrivacyLevel.PRIVATE_SELF,
    FieldGroup.COMMUNITY: PrivacyLevel.TREE_MEMBERS,
    FieldGroup.JATI: PrivacyLevel.PRIVATE_TREE_ADMINS,
    FieldGroup.RELIGION: PrivacyLevel.TREE_MEMBERS,
    FieldGroup.GOVERNMENT_CATEGORY: PrivacyLevel.PRIVATE_SELF,
    FieldGroup.HERITAGE: INHERIT,
    FieldGroup.ASTROLOGY: PrivacyLevel.PRIVATE_TREE_ADMINS,
    FieldGroup.NOTES: INHERIT,
}

DECEASED_DEFAULTS: dict[str, str] = {
    FieldGroup.BIRTH_DATE_FULL: INHERIT,
    FieldGroup.BIRTH_TIME: INHERIT,
    FieldGroup.BIRTH_PLACE_DETAIL: INHERIT,
    FieldGroup.CONTACT: PrivacyLevel.PRIVATE_TREE_ADMINS,
    FieldGroup.ADDRESS: PrivacyLevel.PRIVATE_TREE_ADMINS,
    FieldGroup.GENDER_IDENTITY: PrivacyLevel.PRIVATE_TREE_ADMINS,
    FieldGroup.COMMUNITY: INHERIT,
    FieldGroup.JATI: PrivacyLevel.PRIVATE_TREE_ADMINS,
    FieldGroup.RELIGION: INHERIT,
    # nobody can be "self" for a deceased person: tree admins keep the record (ADR-0036 §4)
    FieldGroup.GOVERNMENT_CATEGORY: PrivacyLevel.PRIVATE_TREE_ADMINS,
    FieldGroup.HERITAGE: INHERIT,
    FieldGroup.ASTROLOGY: INHERIT,
    FieldGroup.NOTES: INHERIT,
}

# Groups that may appear on a public (deceased-only) page. Everything else is withheld publicly.
PUBLIC_SAFE_GROUPS = frozenset({FieldGroup.BIRTH_DATE_FULL, FieldGroup.HERITAGE})

_RANK = {
    PrivacyLevel.PUBLIC_DECEASED_ONLY: 0,
    PrivacyLevel.INVITED_RESEARCHER: 1,
    PrivacyLevel.TREE_MEMBERS: 2,
    PrivacyLevel.FAMILY_BRANCH: 3,
    PrivacyLevel.PRIVATE_TREE_ADMINS: 4,
    PrivacyLevel.PRIVATE_SELF: 5,
}


@dataclass
class Subject:
    """What privacy evaluation needs to know about a person."""

    person: Person
    birth_date: GenealogicalDate | None = None
    branch_ids: set[uuid.UUID] = field(default_factory=set)
    # field groups this person (or a child's guardian) has not agreed to share, and at which level they
    # are kept instead (ADR-0051); only ever narrows
    withheld: dict[str, PrivacyLevel] = field(default_factory=dict)
    photo_withheld: bool = False
    # a child whose parent or guardian has not agreed: only admins see more than the name, sex, year of
    # birth and place in the tree
    awaits_guardian: bool = False

    @property
    def id(self) -> uuid.UUID:
        return self.person.id

    def age_years(self, today: dt.date | None = None) -> int | None:
        if self.birth_date is None or self.birth_date.year is None:
            return None
        lo, hi = self.birth_date.sort_range()
        today = today or dt.date.today()
        # the *youngest* possible age decides minor status (be conservative)
        latest_birth = hi or lo
        if latest_birth is None:
            return None
        years = (
            today.year
            - latest_birth.year
            - ((today.month, today.day) < (latest_birth.month, latest_birth.day))
        )
        return max(0, years)

    @property
    def is_minor(self) -> bool:
        if self.person.profile_status == ProfileStatus.DECEASED:
            return False
        age = self.age_years()
        return age is not None and age < MINOR_AGE

    @property
    def is_protected(self) -> bool:
        """Living, unknown-status (unless born >110 years ago) or minor → protected."""
        status = self.person.profile_status
        if status == ProfileStatus.LIVING:
            return True
        if status == ProfileStatus.UNKNOWN:
            age = self.age_years()
            return age is None or age < PRESUMED_DECEASED_AFTER_YEARS
        return False


def load_subjects(ctx: TreeContext, persons: Iterable[Person]) -> dict[uuid.UUID, Subject]:
    """Batch-load birth dates and branch memberships for privacy decisions."""
    persons = list(persons)
    ids = [p.id for p in persons]
    subjects = {p.id: Subject(person=p) for p in persons}
    if not ids:
        return subjects
    rows = ctx.db.execute(
        select(EventParticipant.person_id, Event.date, Event.is_preferred)
        .join(Event, (Event.id == EventParticipant.event_id) & (Event.tree_id == EventParticipant.tree_id))
        .where(
            EventParticipant.tree_id == ctx.tree_id,
            EventParticipant.person_id.in_(ids),
            EventParticipant.role == ParticipantRole.PRINCIPAL,
            Event.type == EventType.BIRTH,
        )
        .order_by(Event.is_preferred.desc())
    ).all()
    for pid, raw_date, _pref in rows:
        s = subjects[pid]
        if s.birth_date is None and raw_date:
            s.birth_date = GenealogicalDate.model_validate(raw_date)
    for pid, bid in ctx.db.execute(
        select(BranchMembership.person_id, BranchMembership.branch_id).where(
            BranchMembership.tree_id == ctx.tree_id, BranchMembership.person_id.in_(ids)
        )
    ).all():
        subjects[pid].branch_ids.add(bid)
    if not ctx.public:
        from app.authz.consent import apply_consent

        apply_consent(ctx, subjects)
    return subjects


def _is_self(ctx: TreeContext, subject: Subject | None) -> bool:
    if subject is None or ctx.user is None:
        return False
    # Only an admin-approved profile claim makes someone "self" (SEC-3); a membership link does not.
    return subject.person.claimed_by_user_id == ctx.user.id


def level_allows(
    ctx: TreeContext,
    level: PrivacyLevel | str,
    *,
    subject: Subject | None = None,
    grant: tuple[GrantResource, uuid.UUID] | None = None,
) -> bool:
    """Can the viewer see something protected at ``level`` about ``subject``?"""
    if str(level) in {lv.value for lv in PRIVATE_RECORD_LEVELS}:
        return False  # record-only audiences are evaluated by record_allows, never here
    level = PrivacyLevel(level)
    if ctx.public:
        return (
            level == PrivacyLevel.PUBLIC_DECEASED_ONLY
            and subject is not None
            and subject.person.profile_status == ProfileStatus.DECEASED
            and not subject.is_protected
            and subject.person.privacy_level == PrivacyLevel.PUBLIC_DECEASED_ONLY
        )
    if not ctx.is_member:
        return False
    if _is_self(ctx, subject):
        return True
    if level == PrivacyLevel.CUSTOM:
        return ctx.is_admin or (grant is not None and ctx.has_grant(grant[0], grant[1], GrantPermission.VIEW))
    if level == PrivacyLevel.PRIVATE_SELF:
        return ctx.is_owner
    if ctx.is_admin:
        return True
    if grant is not None and ctx.has_grant(grant[0], grant[1], GrantPermission.VIEW):
        return True
    if level == PrivacyLevel.PRIVATE_TREE_ADMINS:
        return False
    if level == PrivacyLevel.FAMILY_BRANCH:
        if subject is None:
            return False
        return bool(subject.branch_ids & ctx.viewer_branch_ids())
    if level == PrivacyLevel.TREE_MEMBERS:
        return not ctx.is_researcher_only
    if level in (PrivacyLevel.INVITED_RESEARCHER, PrivacyLevel.PUBLIC_DECEASED_ONLY):
        return True  # any member
    return False  # deny by default: a level added later must be handled above


# ---------------------------------------------------------------- shareable records (ADR-0027)
# Openness of a record audience: higher is more restricted. Legacy levels keep their place.
RECORD_RANK: dict[str, int] = {
    RecordPrivacyLevel.PUBLIC_DECEASED_ONLY: 0,
    RecordPrivacyLevel.INVITED_RESEARCHER: 1,
    RecordPrivacyLevel.TREE_MEMBERS: 2,
    RecordPrivacyLevel.FAMILY_BRANCH: 3,
    RecordPrivacyLevel.PRIVATE_TREE_ADMINS: 4,
    RecordPrivacyLevel.CUSTOM: 4,
    RecordPrivacyLevel.SELECTED_MEMBERS: 4,
    RecordPrivacyLevel.PRIVATE_SELF: 5,
    RecordPrivacyLevel.ONLY_ME: 6,
}


def is_record_owner(ctx: TreeContext, owner_membership_id: uuid.UUID | None) -> bool:
    """The viewer's *current* membership owns the record (a re-invited person does not)."""
    return owner_membership_id is not None and ctx.membership_id == owner_membership_id


def record_allows(
    ctx: TreeContext,
    level: RecordPrivacyLevel | PrivacyLevel | str,
    *,
    owner_membership_id: uuid.UUID | None,
    audience_branch_id: uuid.UUID | None = None,
    grant: tuple[GrantResource, uuid.UUID] | None = None,
    viewer_membership_id: uuid.UUID | None = None,
) -> bool:
    """Can the viewer see a record kept at ``level``? (ADR-0027 §1)"""
    if viewer_membership_id is not None and viewer_membership_id != ctx.membership_id:
        membership = ctx.db.scalar(
            select(TreeMembership).where(
                TreeMembership.tree_id == ctx.tree_id,
                TreeMembership.id == viewer_membership_id,
            )
        )
        if membership is None:
            return False
        user = ctx.db.scalar(select(User).where(User.id == membership.user_id))
        if user is None:
            return False
        viewer_ctx = TreeContext(
            db=ctx.db,
            tree=ctx.tree,
            user=user,
            membership=membership,
            roles=frozenset(Role(role) for role in membership.roles),
            permissions=frozenset(),
            request=ctx.request,
        )
        return record_allows(
            viewer_ctx,
            level,
            owner_membership_id=owner_membership_id,
            audience_branch_id=audience_branch_id,
            grant=grant,
        )
    if ctx.public or not ctx.is_member:
        return False  # no public records in v1 (ADR-0027, open point 4)
    if is_record_owner(ctx, owner_membership_id):
        return True
    level = RecordPrivacyLevel(level)
    granted = grant is not None and ctx.has_grant(grant[0], grant[1], GrantPermission.VIEW)
    if level == RecordPrivacyLevel.ONLY_ME:
        return False
    if level == RecordPrivacyLevel.SELECTED_MEMBERS:
        return granted
    if level == RecordPrivacyLevel.FAMILY_BRANCH and audience_branch_id is not None:
        # ADR-0006 meaning kept: admins included (ADR-0027, open point 1)
        return ctx.is_admin or granted or audience_branch_id in ctx.viewer_branch_ids()
    return level_allows(ctx, PrivacyLevel(level), grant=grant)


def is_private_record_level(level: RecordPrivacyLevel | str) -> bool:
    return RecordPrivacyLevel(level) in PRIVATE_RECORD_LEVELS


def can_view_person(ctx: TreeContext, subject: Subject) -> bool:
    if subject.person.deleted_at is not None or subject.person.erased_at is not None:
        return False  # removed or permanently deleted: absent for everyone (ADR-0034)
    return level_allows(
        ctx, subject.person.privacy_level, subject=subject, grant=(GrantResource.PERSON, subject.id)
    )


def field_level(subject: Subject, group: str) -> PrivacyLevel:
    """The level of one field group: the family's setting, never wider than consent allows (ADR-0051)."""
    level = _configured_level(subject, group)
    kept = subject.withheld.get(group)
    if kept is None or _RANK.get(level, 0) >= _RANK[kept]:
        return level
    return kept


def _configured_level(subject: Subject, group: str) -> PrivacyLevel:
    override = (subject.person.field_privacy or {}).get(group)
    if override:
        return PrivacyLevel(override)
    defaults = PROTECTED_DEFAULTS if subject.is_protected else DECEASED_DEFAULTS
    value = defaults[group]
    if value == INHERIT:
        return PrivacyLevel(subject.person.privacy_level)
    # never *less* private than the person as a whole
    level = PrivacyLevel(value)
    person_level = PrivacyLevel(subject.person.privacy_level)
    if person_level in _RANK and level in _RANK and _RANK[person_level] > _RANK[level]:
        return person_level
    return level


def can_view_field(ctx: TreeContext, subject: Subject, group: str) -> bool:
    if ctx.public:
        return (
            group in PUBLIC_SAFE_GROUPS
            and group != FieldGroup.BIRTH_DATE_FULL
            and can_view_person(ctx, subject)
        )
    return level_allows(
        ctx, field_level(subject, group), subject=subject, grant=(GrantResource.PERSON, subject.id)
    )


def visible_field_groups(ctx: TreeContext, subject: Subject) -> set[str]:
    return {g for g in FieldGroup.ALL if can_view_field(ctx, subject, g)}


def require_birth_fields_visible(ctx: TreeContext, subject: Subject, fields: set[str]) -> None:
    """A general genealogy editor cannot overwrite a birth field hidden from them.

    This adds a write ceiling without changing legacy audiences (ADR-0031 staged rollout).
    Callers still require PERSON_WRITE and the normal review checks.
    """
    from app.core.errors import Forbidden

    groups = {
        FieldGroup.BIRTH_DATE_FULL: {"date"},
        FieldGroup.BIRTH_TIME: {"time", "timezone_id", "utc_offset_minutes"},
        FieldGroup.BIRTH_PLACE_DETAIL: {
            "place_id",
            "place_as_recorded",
            "latitude",
            "longitude",
            "location_precision",
        },
    }
    for group, keys in groups.items():
        if fields & keys and not can_view_field(ctx, subject, group):
            raise Forbidden("You cannot change a hidden birth field", code="field_hidden")


def roles_can_manage_privacy(roles: frozenset[Role]) -> bool:
    return bool(roles & {Role.OWNER, Role.FAMILY_ADMIN})
