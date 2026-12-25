"""The birthdays, wedding anniversaries and death anniversaries a member may see (ADR-0046 §2, §3).

Used for what nobody picked one by one: the "all family birthdays and barsi" switch and the weekly
family letter. Everything is read as the member, so a date they may not see in full never appears,
not even as a cancelled delivery. Because nobody chose these dates, the ones that would hurt or
puzzle are left out: the birthday of someone who has died, and the wedding anniversary of a couple
where a partner has died or who have parted. A member can still set a reminder for any of them.
"""

from __future__ import annotations

import uuid
from collections import defaultdict
from dataclasses import dataclass

from sqlalchemy import select

from app.authz.context import TreeContext
from app.models import Event, EventParticipant, Person, Relationship
from app.models.enums import (
    UNION_TYPES,
    EventType,
    EvidenceStatus,
    ParticipantRole,
    ProfileStatus,
    RelationshipType,
    ReminderKind,
    ReminderRecurrence,
)
from app.modules.genealogy import lookup
from app.modules.genealogy.schemas import EventOut
from app.modules.notifications import schedule

KINDS = {
    EventType.BIRTH: ReminderKind.BIRTHDAY,
    EventType.MARRIAGE: ReminderKind.ANNIVERSARY,
    EventType.DEATH: ReminderKind.MEMORIAL,
}
MAX_EVENTS = 20_000
_COUPLE = (ParticipantRole.PRINCIPAL, ParticipantRole.SPOUSE)
_PARTED = (RelationshipType.DIVORCED_SPOUSE, RelationshipType.SEPARATED_SPOUSE)


@dataclass(frozen=True)
class FamilyDate:
    event: EventOut
    kind: ReminderKind
    anchor: schedule.Anchor
    person_ids: tuple[uuid.UUID, ...]
    names: tuple[str, ...]  # one person, or the visible partners of a couple


def _ended_weddings(ctx: TreeContext, couples: dict[uuid.UUID, set[uuid.UUID]]) -> set[uuid.UUID]:
    """Marriage events of a couple where a partner has died or been removed, or who have parted.

    A wedding is often recorded on one person's page only. Then their recorded partners decide: the
    anniversary is kept while one of them is living and still their husband, wife or partner.
    """
    people = {p for c in couples.values() for p in c}
    if not people:
        return set()
    unions = ctx.db.execute(
        select(Relationship.person_a_id, Relationship.person_b_id, Relationship.type).where(
            Relationship.tree_id == ctx.tree_id,
            Relationship.type.in_(list(UNION_TYPES)),
            Relationship.person_a_id.in_(people) | Relationship.person_b_id.in_(people),
        )
    ).all()
    everyone = people | {p for a, b, _ in unions for p in (a, b)}
    gone = set(
        ctx.db.scalars(
            select(Person.id).where(
                Person.tree_id == ctx.tree_id,
                Person.id.in_(everyone),
                (Person.profile_status == ProfileStatus.DECEASED) | Person.deleted_at.is_not(None),
            )
        )
    )
    known: dict[uuid.UUID, dict[uuid.UUID, bool]] = defaultdict(dict)  # person → partner → together
    for a, b, kind in unions:
        together = kind not in _PARTED and not {a, b} & gone
        known[a][b] = known[b][a] = known[a].get(b, True) and together
    ended = set()
    for event_id, couple in couples.items():
        if couple & gone:
            ended.add(event_id)
        elif len(couple) == 1:
            partners = known[next(iter(couple))]
            if partners and not any(partners.values()):
                ended.add(event_id)
        elif any(known[a].get(b) is False for a in couple for b in couple):
            ended.add(event_id)
    return ended


def family_dates(ctx: TreeContext) -> list[FamilyDate]:
    from app.modules.lifeevents.service import serialize_events

    rows = list(
        ctx.db.scalars(
            select(Event)
            .where(
                Event.tree_id == ctx.tree_id,
                Event.type.in_(list(KINDS)),
                Event.date.is_not(None),
                Event.evidence_status.not_in([EvidenceStatus.DISPROVEN, EvidenceStatus.SUPERSEDED]),
            )
            # the family's preferred record first, so each person has one birthday and one barsi
            .order_by(Event.is_preferred.desc(), Event.created_at, Event.id)
            .limit(MAX_EVENTS)
        )
    )
    if not rows:
        return []
    couples: dict[uuid.UUID, set[uuid.UUID]] = defaultdict(set)
    for event_id, person_id in ctx.db.execute(
        select(EventParticipant.event_id, EventParticipant.person_id).where(
            EventParticipant.tree_id == ctx.tree_id,
            EventParticipant.event_id.in_([e.id for e in rows if e.type == EventType.MARRIAGE]),
            EventParticipant.role.in_(_COUPLE),
        )
    ).all():
        couples[event_id].add(person_id)
    ended = _ended_weddings(ctx, couples)

    events = serialize_events(ctx, rows)
    principals = {p.person_id for eo in events for p in eo.participants if p.role in _COUPLE}
    subjects = lookup.visible_subjects(ctx, principals)
    out: list[FamilyDate] = []
    seen: set[tuple[object, ...]] = set()
    for eo in events:
        kind = KINDS[eo.type]
        roles = _COUPLE if kind == ReminderKind.ANNIVERSARY else (ParticipantRole.PRINCIPAL,)
        who = [p for p in eo.participants if p.role in roles and p.person_id in subjects]
        if not who:
            continue
        key: tuple[object, ...]
        if kind == ReminderKind.ANNIVERSARY:
            if eo.id in ended:
                continue
            key = ()
        else:
            who = who[:1]
            key = (kind, who[0].person_id)
            if key in seen:
                continue
            seen.add(key)
            if kind == ReminderKind.BIRTHDAY and not subjects[who[0].person_id].is_protected:
                continue  # has died, or was born too long ago to be living
        try:
            anchor = schedule.anchor_from_date(eo.date, ReminderRecurrence.ANNUAL)
        except schedule.NotSchedulable:
            continue  # no full day and month that this member may see
        if kind == ReminderKind.ANNIVERSARY:
            # the same wedding recorded from both sides is one anniversary
            key = (kind, frozenset(couples[eo.id]), anchor.month, anchor.day)
            if key in seen:
                continue
            seen.add(key)
        out.append(
            FamilyDate(
                event=eo,
                kind=kind,
                anchor=anchor,
                person_ids=tuple(p.person_id for p in who),
                names=tuple(p.display_name for p in who if p.display_name),
            )
        )
    return out
