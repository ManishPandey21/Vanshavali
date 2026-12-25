"""Which question would help most next (ADR-0044 §7).

Starts from the member's own profile and works outwards: parents, grandparents, great-grandparents,
then other close family. Only people the member may see and edit, and only details they may see, are
looked at, so a suggestion never reveals that something hidden is or is not recorded.
"""

from __future__ import annotations

import uuid
from collections.abc import Iterable
from dataclasses import dataclass

from sqlalchemy import select

from app.authz.context import TreeContext
from app.authz.permissions import Permission
from app.authz.privacy import Subject, can_view_field, level_allows
from app.models import Assertion, Event, EventParticipant, Person, RelativeQuestion
from app.models.enums import (
    EventType,
    HeritageAttribute,
    ParticipantRole,
    ProfileStatus,
    QuestionKind,
    QuestionStatus,
    SexAtBirth,
)
from app.modules.consent.claim_invites import pending_removal
from app.modules.genealogy import engine, lookup, provisional
from app.modules.genealogy.schemas import RelationshipPathOut
from app.modules.genealogy.serialize import Serializer
from app.modules.kinship.service import deciding_age, terms_for
from app.modules.questions import service
from app.modules.questions.schemas import QuestionSuggestion

ANCESTOR_LEVELS = 3
OTHER_LEVELS = 3
MAX_PEOPLE = 200
# most useful first; one person's second question waits behind the next person's first
ORDER = (
    QuestionKind.BIRTH_DATE,
    QuestionKind.FATHER_NAME,
    QuestionKind.MOTHER_NAME,
    QuestionKind.NATIVE_VILLAGE,
    QuestionKind.BIRTH_PLACE,
    QuestionKind.DEATH_DATE,
    QuestionKind.OCCUPATION,
)
NEXT_FACT = 0.8  # generations a further fact about the same person is worth


@dataclass
class _Found:
    level: int
    via: uuid.UUID | None  # the relative through whom the member reaches this person


def _start(ctx: TreeContext) -> uuid.UUID | None:
    """The member's own profile, if it is in the tree and visible to them."""
    ids = [ctx.membership.linked_person_id] if ctx.membership and ctx.membership.linked_person_id else []
    ids += ctx.db.scalars(
        select(Person.id).where(Person.tree_id == ctx.tree_id, Person.claimed_by_user_id == ctx.user_id)
    )
    visible = lookup.visible_subjects(ctx, ids)
    return next((i for i in ids if i in visible), None)


def _nearby(ctx: TreeContext, me: uuid.UUID | None) -> dict[uuid.UUID, _Found]:
    found: dict[uuid.UUID, _Found] = {}
    if me is None:
        absent = engine.absent_ids(ctx)
        for pid in ctx.db.scalars(
            select(Person.id)
            .where(Person.tree_id == ctx.tree_id, Person.deleted_at.is_(None))
            .order_by(Person.created_at, Person.id)
            .limit(MAX_PEOPLE)
        ):
            if pid not in absent:
                found[pid] = _Found(0, None)
        return found
    found[me] = _Found(0, None)
    frontier = [me]
    for level in range(1, ANCESTOR_LEVELS + 1):
        parents, _, _ = service.close_relatives(ctx, frontier)
        nxt = []
        for child in frontier:
            for p in parents[child]:
                if p not in found:
                    found[p] = _Found(level, child)
                    nxt.append(p)
        frontier = nxt
    frontier = list(found)
    for level in range(ANCESTOR_LEVELS + 1, ANCESTOR_LEVELS + OTHER_LEVELS + 1):
        rows = service.close_relatives(ctx, frontier)
        nxt = []
        for pid in frontier:
            for group in rows:
                for other in group[pid]:
                    if other not in found and len(found) < MAX_PEOPLE:
                        found[other] = _Found(level, pid)
                        nxt.append(other)
        frontier = nxt
    return found


def _missing(ctx: TreeContext, subjects: dict[uuid.UUID, Subject]) -> dict[uuid.UUID, list[QuestionKind]]:
    ids = list(subjects)
    parents, _, _ = service.close_relatives(ctx, ids)
    parent_ids = {p for ps in parents.values() for p in ps}
    sexes = dict(
        ctx.db.execute(
            select(Person.id, Person.sex_at_birth).where(
                Person.tree_id == ctx.tree_id, Person.id.in_(parent_ids)
            )
        )
        .tuples()
        .all()
    )
    known: dict[uuid.UUID, set[QuestionKind]] = {i: set() for i in ids}
    # an event this member may not see still counts as recorded: it is never offered as a gap
    for pid, e in ctx.db.execute(
        select(EventParticipant.person_id, Event)
        .join(Event, (Event.id == EventParticipant.event_id) & (Event.tree_id == EventParticipant.tree_id))
        .where(
            Event.tree_id == ctx.tree_id,
            EventParticipant.person_id.in_(ids),
            EventParticipant.role == ParticipantRole.PRINCIPAL,
            Event.type.in_([EventType.BIRTH, EventType.DEATH]),
        )
    ).tuples():
        hidden = e.privacy_level is not None and not level_allows(ctx, e.privacy_level, subject=subjects[pid])
        if e.type == EventType.DEATH:
            if hidden or service.has_value(e, QuestionKind.DEATH_DATE):
                known[pid].add(QuestionKind.DEATH_DATE)
            continue
        for kind in (QuestionKind.BIRTH_DATE, QuestionKind.BIRTH_PLACE):
            if hidden or service.has_value(e, kind):
                known[pid].add(kind)
    for owner_id in ctx.db.scalars(
        select(Assertion.person_id).where(
            Assertion.tree_id == ctx.tree_id,
            Assertion.person_id.in_(ids),
            Assertion.attribute == HeritageAttribute.ANCESTRAL_VILLAGE.value,
        )
    ):
        if owner_id is not None:
            known[owner_id].add(QuestionKind.NATIVE_VILLAGE)
    # already asked and not finished with, by anyone
    for pid, kind in ctx.db.execute(
        select(RelativeQuestion.person_id, RelativeQuestion.kind).where(
            RelativeQuestion.tree_id == ctx.tree_id,
            RelativeQuestion.person_id.in_(ids),
            RelativeQuestion.status.in_([QuestionStatus.OPEN, QuestionStatus.ANSWERED]),
        )
    ).tuples():
        known[pid].add(kind)
    out: dict[uuid.UUID, list[QuestionKind]] = {}
    for pid, s in subjects.items():
        recorded = parents[pid]
        have = {sexes.get(p) for p in recorded}
        unsure = len(recorded) >= 2 or any(sexes.get(p) is None for p in recorded)
        if unsure or SexAtBirth.MALE in have:
            known[pid].add(QuestionKind.FATHER_NAME)
        if unsure or SexAtBirth.FEMALE in have:
            known[pid].add(QuestionKind.MOTHER_NAME)
        if s.person.occupation:
            known[pid].add(QuestionKind.OCCUPATION)
        if s.person.profile_status != ProfileStatus.DECEASED:
            known[pid].add(QuestionKind.DEATH_DATE)
        out[pid] = [
            k
            for k in ORDER
            if k not in known[pid]
            and (service.FIELD_GROUP.get(k) is None or can_view_field(ctx, s, service.FIELD_GROUP[k]))
        ]
    return out


def _living(s: Subject | None) -> bool:
    return s is not None and s.person.profile_status == ProfileStatus.LIVING and not s.is_minor


def _recipient(
    ctx: TreeContext, pid: uuid.UUID, me: uuid.UUID | None, found: dict[uuid.UUID, _Found]
) -> uuid.UUID | None:
    """A living relative likely to know: the person themselves, then whoever links the member to
    them ("ask Papa about Dada"), their partner and children, then the member's own elders."""
    parents, partners, children = service.close_relatives(ctx, [pid])
    via = found[pid].via
    elders = sorted(
        (p for p, f in found.items() if 0 < f.level <= ANCESTOR_LEVELS), key=lambda p: found[p].level
    )
    order = [pid, *([via] if via else []), *partners[pid], *children[pid], *parents[pid], *elders]
    visible = lookup.visible_subjects(ctx, order)
    return next((p for p in order if p != me and _living(visible.get(p))), None)


def _relationship(
    ctx: TreeContext, me: uuid.UUID | None, other: uuid.UUID | None, lang: str | None
) -> RelationshipPathOut | None:
    if me is None or other is None or me == other:
        return None
    out = engine.relationship_path(ctx, me, other)
    if not out.found:
        return None
    return out.model_copy(
        update={
            "terms": terms_for(ctx, me, out.chain, out.age_orders, lang),
            "age_decision": deciding_age(ctx, out.chain, out.age_orders, lang),
        }
    )


def _editable(ctx: TreeContext, ids: Iterable[uuid.UUID]) -> list[uuid.UUID]:
    if ctx.branch_scope is None:
        return list(ids)
    branch = ctx.branch_people()
    return [i for i in ids if i in branch]


def suggestions(ctx: TreeContext, limit: int, lang: str | None) -> list[QuestionSuggestion]:
    if not ctx.has(Permission.PERSON_WRITE):
        return []
    me = _start(ctx)
    found = _nearby(ctx, me)
    pending = provisional.pending_ids(ctx)
    subjects = {
        pid: s
        for pid, s in lookup.visible_subjects(ctx, _editable(ctx, found)).items()
        # not the member themselves (they know), a child, or someone who still has no name to ask by
        if pid != me and not s.is_minor and pid not in pending
    }
    missing = _missing(ctx, subjects)
    order = {pid: i for i, pid in enumerate(found)}
    ranked = sorted(
        (
            (found[pid].level + NEXT_FACT * i, order[pid], i, pid, k)
            for pid, ks in missing.items()
            for i, k in enumerate(ks)
        ),
        key=lambda r: r[:3],
    )
    chosen: list[tuple[uuid.UUID, QuestionKind, uuid.UUID | None]] = []
    for _score, _n, _i, pid, kind in ranked:
        if len(chosen) >= limit:
            break
        if pending_removal(ctx.db, ctx.tree_id, pid):
            continue
        chosen.append((pid, kind, _recipient(ctx, pid, me, found)))
    people = Serializer(ctx).summaries(
        lookup.visible_subjects(ctx, {i for pid, _, r in chosen for i in (pid, r) if i})
    )
    words = {i: _relationship(ctx, me, i, lang) for i in {i for pid, _, r in chosen for i in (pid, r) if i}}
    return [
        QuestionSuggestion(
            person=people[pid],
            kind=kind,
            relationship=words[pid],
            suggested_recipient=people[r] if r else None,
            recipient_relationship=words[r] if r else None,
            about_recipient=r == pid,
        )
        for pid, kind, r in chosen
    ]
