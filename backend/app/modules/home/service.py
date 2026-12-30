"""The family's home page and the lists around it (ADR-0042).

Everything is computed as the caller, through the same serialisers as the pages it links to, so a
count never includes a person, date or photo the caller could not open.
"""

from __future__ import annotations

import datetime as dt
import uuid
from collections import defaultdict
from zoneinfo import ZoneInfo

from sqlalchemy import ColumnElement, select

from app.authz.context import TreeContext
from app.authz.permissions import Permission
from app.authz.privacy import FieldGroup
from app.models import (
    Document,
    EventReminder,
    FamilyBranch,
    Household,
    Person,
    PhotoCollection,
    Place,
    ProfileClaim,
    ProfileClaimInvite,
    Property,
    Relationship,
    Source,
    TraditionEntry,
    TreeMembership,
    User,
)
from app.models.enums import (
    PARENT_TYPES,
    ClaimKind,
    ClaimStatus,
    DocumentCategory,
    EventType,
    EvidenceStatus,
    Lineage,
    ProfileStatus,
    RelationshipType,
    ReminderRecurrence,
    SexAtBirth,
)
from app.modules.documents import access
from app.modules.genealogy import lookup
from app.modules.genealogy.serialize import Serializer
from app.modules.home import portraits
from app.modules.home.schemas import (
    GAPS,
    Gap,
    GapCount,
    HomeOut,
    JoinedMember,
    Module,
    ModulesOut,
    NextDate,
    NotJoined,
    PeopleStats,
    RecentPhoto,
    SideProgress,
)

NEWS_DAYS = 14
DATES_AHEAD = 30
DATES_SHOWN = 5
PHOTOS_SHOWN = 8
MEMBERS_SHOWN = 6
MAX_GENERATION = 5  # great-great-great-grandparents are as far as the home page asks
_NOT_EVIDENCE = [EvidenceStatus.DISPROVEN, EvidenceStatus.SUPERSEDED]


def _live_person_ids(ctx: TreeContext) -> list[uuid.UUID]:
    return list(
        ctx.db.scalars(
            select(Person.id).where(
                Person.tree_id == ctx.tree_id, Person.deleted_at.is_(None), Person.erased_at.is_(None)
            )
        )
    )


def _parent_edges(ctx: TreeContext) -> dict[uuid.UUID, list[Relationship]]:
    """child → parent relationships, leaving out what the family has marked as wrong."""
    out: dict[uuid.UUID, list[Relationship]] = defaultdict(list)
    for r in ctx.db.scalars(
        select(Relationship).where(
            Relationship.tree_id == ctx.tree_id,
            Relationship.type.in_(list(PARENT_TYPES)),
            Relationship.evidence_status.not_in(_NOT_EVIDENCE),
        )
    ):
        out[r.person_b_id].append(r)
    return out


def missing(ctx: TreeContext) -> dict[Gap, set[uuid.UUID]]:
    """Which people the caller can see still lack a birth date, a photo, a place or parents.

    A detail that exists but is hidden from the caller is not reported as missing when they are
    already told it is hidden (``redacted_fields``); a photo they may not open is not mentioned.
    """
    subjects = lookup.visible_subjects(ctx, _live_person_ids(ctx))
    ids = list(subjects)
    births = Serializer(ctx).events_for(ids, subjects, {EventType.BIRTH})
    photos = portraits.visible_documents(
        ctx, {s.person.portrait_document_id for s in subjects.values() if s.person.portrait_document_id}
    )
    live = set(_live_person_ids(ctx))
    parents = _parent_edges(ctx)
    out: dict[Gap, set[uuid.UUID]] = {g: set() for g in GAPS}
    for pid, s in subjects.items():
        events = births.get(pid, [])
        if not any(e.date for e in events):
            out["birth_date"].add(pid)
        if not any(
            e.place_id
            or e.place_as_recorded
            or e.latitude is not None
            or FieldGroup.BIRTH_PLACE_DETAIL in (e.redacted_fields or [])
            for e in events
        ):
            out["place"].add(pid)
        if s.person.portrait_document_id not in photos:
            out["photo"].add(pid)
        if not any(r.person_a_id in live for r in parents.get(pid, [])):
            out["parents"].add(pid)
    return out


def stats(ctx: TreeContext) -> PeopleStats:
    subjects = lookup.visible_subjects(ctx, _live_person_ids(ctx))
    status = [s.person.profile_status for s in subjects.values()]
    gaps = missing(ctx)
    return PeopleStats(
        total=len(subjects),
        living=status.count(ProfileStatus.LIVING),
        deceased=status.count(ProfileStatus.DECEASED),
        gaps=[GapCount(gap=g, count=len(gaps[g])) for g in GAPS],
    )


def generations(ctx: TreeContext) -> int:
    """How many generations the longest recorded line has, counting only people the caller can see."""
    seen = set(lookup.visible_subjects(ctx, _live_person_ids(ctx)))
    parents = {
        c: {r.person_a_id for r in rels if r.person_a_id in seen}
        for c, rels in _parent_edges(ctx).items()
        if c in seen
    }
    level = set(seen)
    count = 0
    # each round keeps whoever has a parent in the round before; a line cannot be longer than the tree
    while level and count < len(seen):
        count += 1
        level = {c for c, above in parents.items() if above & level}
    return count


def progress(ctx: TreeContext) -> list[SideProgress]:
    """ "Your father's side: 3 of 4 great-grandparents named". Only the caller's own birth family,
    only from the profile linked to them, and only the nearest generation with a gap."""
    me = ctx.membership.linked_person_id if ctx.membership else None
    if me is None:
        return []
    edges = _parent_edges(ctx)
    subjects = lookup.visible_subjects(ctx, _live_person_ids(ctx))

    def parents_of(pid: uuid.UUID) -> list[uuid.UUID]:
        born = [
            r.person_a_id
            for r in edges.get(pid, [])
            if r.lineage == Lineage.BIOLOGICAL or r.type == RelationshipType.BIOLOGICAL_PARENT
        ]
        return [p for p in dict.fromkeys(born) if p in subjects][:2]

    out = []
    sides = {
        SexAtBirth.MALE: "father",
        SexAtBirth.FEMALE: "mother",
    }
    known = {sides[sex]: p for p in parents_of(me) if (sex := subjects[p].person.sex_at_birth) in sides}
    for side in ("father", "mother"):
        generation, row = 1, [known[side]] if side in known else []
        while len(row) == 2 ** (generation - 1) and generation < MAX_GENERATION:
            generation += 1
            row = [p for child in row for p in parents_of(child)]
        out.append(
            SideProgress(
                side=side,  # type: ignore[arg-type]
                generation=generation,
                named=len(set(row)),
                of=2 ** (generation - 1),
            )
        )
    return out


def new_photos(ctx: TreeContext, since: dt.datetime) -> list[RecentPhoto]:
    rows = ctx.db.scalars(
        select(Document)
        .where(
            Document.tree_id == ctx.tree_id,
            Document.category == DocumentCategory.PHOTO,
            Document.deleted_at.is_(None),
            Document.created_at >= since,
        )
        .order_by(Document.created_at.desc())
        .limit(100)
    )
    seen = [d for d in rows if access.can_access_content(ctx, d)]
    return [RecentPhoto(document_id=d.id, title=d.title, added_at=d.created_at) for d in seen[:PHOTOS_SHOWN]]


def joined(ctx: TreeContext, since: dt.datetime) -> list[JoinedMember]:
    rows = ctx.db.execute(
        select(User.display_name, TreeMembership.created_at)
        .join(User, User.id == TreeMembership.user_id)
        .where(
            TreeMembership.tree_id == ctx.tree_id,
            TreeMembership.created_at >= since,
            TreeMembership.user_id != ctx.user_id,
            TreeMembership.user_id != ctx.tree.created_by,
        )
        .order_by(TreeMembership.created_at.desc())
        .limit(MEMBERS_SHOWN)
    )
    return [JoinedMember(display_name=n, joined_at=at) for n, at in rows]


def next_dates(ctx: TreeContext, today: dt.date) -> list[NextDate]:
    """The coming days, soonest first. The same rules as the family letter (ADR-0046): nothing the
    caller may not see in full, no birthday of someone who has died, no anniversary of a couple who
    have parted."""
    from app.modules.notifications import schedule
    from app.modules.notifications.family_dates import family_dates

    out = []
    for d in family_dates(ctx):
        day = schedule.next_occurrence(d.anchor, ReminderRecurrence.ANNUAL, today)
        if day is None or (day - today).days > DATES_AHEAD or not d.names:
            continue
        years = day.year - d.anchor.year if d.anchor.year else None
        out.append(
            NextDate(
                kind=d.kind,
                date=day,
                days_until=(day - today).days,
                names=list(d.names),
                person_id=d.person_ids[0],
                years=years if years and years > 0 else None,
            )
        )
    return sorted(out, key=lambda n: (n.date, n.names))[:DATES_SHOWN]


def home(ctx: TreeContext) -> HomeOut:
    since = dt.datetime.now(dt.UTC) - dt.timedelta(days=NEWS_DAYS)
    return HomeOut(
        people=stats(ctx),
        generations=generations(ctx),
        next_dates=next_dates(ctx, dt.datetime.now(ZoneInfo("Asia/Kolkata")).date()),
        progress=progress(ctx),
        new_photos=new_photos(ctx, since),
        joined=joined(ctx, since),
    )


def not_joined(ctx: TreeContext) -> list[NotJoined]:
    """Living adults in the tree who have no account linked to them: the people to invite.

    The same rules as making an invite link (ADR-0011), so every name listed can be invited.
    """
    ctx.require(Permission.PERSON_WRITE)
    subjects = lookup.visible_subjects(ctx, _live_person_ids(ctx))
    linked = set(
        ctx.db.scalars(
            select(TreeMembership.linked_person_id).where(
                TreeMembership.tree_id == ctx.tree_id, TreeMembership.linked_person_id.is_not(None)
            )
        )
    )
    waiting = set(
        ctx.db.scalars(
            select(ProfileClaim.person_id).where(
                ProfileClaim.tree_id == ctx.tree_id,
                ProfileClaim.status == ClaimStatus.REQUESTED,
                ProfileClaim.kind != ClaimKind.GUARDIAN,
            )
        )
    )
    now = dt.datetime.now(dt.UTC)
    active: dict[uuid.UUID, dt.datetime] = {}
    for inv in ctx.db.scalars(
        select(ProfileClaimInvite).where(
            ProfileClaimInvite.tree_id == ctx.tree_id,
            ProfileClaimInvite.for_guardian.is_(False),
            ProfileClaimInvite.used_at.is_(None),
            ProfileClaimInvite.revoked_at.is_(None),
            ProfileClaimInvite.declined_at.is_(None),
            ProfileClaimInvite.expires_at > now,
        )
    ):
        active[inv.person_id] = max(inv.expires_at, active.get(inv.person_id, inv.expires_at))
    scope = ctx.branch_people() if ctx.branch_scope is not None else None
    chosen = {
        pid: s
        for pid, s in subjects.items()
        if s.person.profile_status == ProfileStatus.LIVING
        and s.is_protected
        and not s.is_minor
        and s.person.claimed_by_user_id is None
        and pid not in linked
        and pid not in waiting
        and (scope is None or pid in scope)
        and s.person.preferred_display_name.strip()
    }
    summaries = Serializer(ctx).summaries(chosen)
    return [
        NotJoined(person=p, invited_until=active.get(p.id))
        for p in sorted(summaries.values(), key=lambda p: p.display_name.casefold())
        if p.provisional_state != "needs_details"
    ][:200]


def modules(ctx: TreeContext) -> ModulesOut:
    """Optional sections that already hold something the caller may see (UX audit B11)."""
    from app.modules.collections.service import collection_allows
    from app.modules.property.service import visible_properties
    from app.modules.traditions.service import may_read

    db, tree_id = ctx.db, ctx.tree_id

    def any_of(model: type, *where: ColumnElement[bool]) -> bool:
        return db.scalar(select(model.id).where(model.tree_id == tree_id, *where).limit(1)) is not None  # type: ignore[attr-defined]

    used: list[Module] = []
    if any_of(FamilyBranch):
        used.append("branches")
    if any_of(Household):
        used.append("households")
    entries = db.scalars(
        select(TraditionEntry).where(TraditionEntry.tree_id == tree_id, TraditionEntry.withdrawn_at.is_(None))
    )
    if any(may_read(ctx, e) for e in entries):
        used.append("traditions")
    if any(
        collection_allows(ctx, c)
        for c in db.scalars(select(PhotoCollection).where(PhotoCollection.tree_id == tree_id))
    ):
        used.append("collections")
    if (ctx.has(Permission.PROPERTY_READ) or ctx.has(Permission.PROPERTY_WRITE)) and visible_properties(
        ctx, db.scalars(select(Property).where(Property.tree_id == tree_id))
    ):
        used.append("property")
    if any_of(Place):
        used.append("places")
    if any_of(Source):
        used.append("sources")
    if any_of(EventReminder, EventReminder.user_id == ctx.user_id):
        used.append("reminders")
    return ModulesOut(used=used)
