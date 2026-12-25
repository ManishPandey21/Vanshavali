"""Who someone is, at a glance: parents, partner, place and what they are to the reader (ADR-0050).

Read-only and computed as the caller, through the same serialisers as the person's own page: a name,
place or relation the caller could not open there is never sent here.
"""

from __future__ import annotations

import uuid
from collections import Counter
from collections.abc import Sequence

from sqlalchemy import select

from app.authz.context import TreeContext
from app.authz.privacy import FieldGroup
from app.models import Person, Relationship
from app.models.enums import EventType, EvidenceStatus
from app.modules.genealogy import engine, lookup
from app.modules.genealogy.serialize import Serializer
from app.modules.home.schemas import PersonContext, RelationToMe, StartPerson
from app.modules.kinship.service import terms_for
from app.modules.questions.service import close_relatives

_NOT_EVIDENCE = [EvidenceStatus.DISPROVEN, EvidenceStatus.SUPERSEDED]


def _me(ctx: TreeContext) -> uuid.UUID | None:
    me = ctx.membership.linked_person_id if ctx.membership else None
    return me if me is not None and lookup.visible_subjects(ctx, [me]) else None


def start_person(ctx: TreeContext) -> StartPerson:
    me = _me(ctx)
    if me is not None:
        return StartPerson(
            person=Serializer(ctx).summaries(lookup.visible_subjects(ctx, [me]))[me], is_me=True
        )
    ties: Counter[uuid.UUID] = Counter()
    for a, b in ctx.db.execute(
        select(Relationship.person_a_id, Relationship.person_b_id).where(
            Relationship.tree_id == ctx.tree_id, Relationship.evidence_status.not_in(_NOT_EVIDENCE)
        )
    ):
        ties[a] += 1
        ties[b] += 1
    # the most relatives first; the id settles a draw, so the page opens on the same person each time
    order = sorted(ties, key=lambda p: (-ties[p], str(p)))
    for i in range(0, len(order), 50):
        seen = lookup.visible_subjects(ctx, order[i : i + 50])
        first = next((p for p in order[i : i + 50] if p in seen), None)
        if first is not None:
            return StartPerson(person=Serializer(ctx).summaries({first: seen[first]})[first])
    # nobody is related to anybody yet: the first person the reader may see
    oldest = select(Person.id).where(
        Person.tree_id == ctx.tree_id, Person.deleted_at.is_(None), Person.erased_at.is_(None)
    )
    seen = lookup.visible_subjects(ctx, ctx.db.scalars(oldest.order_by(Person.created_at).limit(50)))
    if not seen:
        return StartPerson(person=None)
    first = min(seen, key=lambda p: (seen[p].person.created_at, str(p)))
    return StartPerson(person=Serializer(ctx).summaries({first: seen[first]})[first])


def people_context(
    ctx: TreeContext, person_ids: Sequence[uuid.UUID], lang: str | None
) -> list[PersonContext]:
    ids = list(dict.fromkeys(person_ids))
    subjects = lookup.visible_subjects(ctx, ids)
    ids = [i for i in ids if i in subjects]
    parents, partners, _ = close_relatives(ctx, ids)
    near = {p for i in ids for p in (*parents[i], *partners[i])}
    serializer = Serializer(ctx)
    names = {
        pid: s.display_name for pid, s in serializer.summaries(lookup.visible_subjects(ctx, near)).items()
    }
    births = serializer.events_for(ids, subjects, {EventType.BIRTH})
    me = _me(ctx)
    lazy = engine._LazyGraph(ctx, None)

    def place(pid: uuid.UUID) -> str | None:
        for e in births.get(pid, []):
            if FieldGroup.BIRTH_PLACE_DETAIL not in (e.redacted_fields or []) and (
                name := e.place_name or e.place_as_recorded
            ):
                return name.split(",")[0].strip() or None
        return None

    def relation(pid: uuid.UUID) -> RelationToMe | None:
        if me is None or pid == me:
            return None
        out = engine.relationship_path(ctx, me, pid, lazy=lazy)
        if not out.found:
            return None
        return RelationToMe(
            label=out.label, chain=out.chain, terms=terms_for(ctx, me, out.chain, out.age_orders, lang)
        )

    return [
        PersonContext(
            person_id=pid,
            relation=relation(pid),
            parents=[names[p] for p in parents[pid] if p in names][:2],
            partner=next((names[p] for p in partners[pid] if p in names), None),
            place=place(pid),
        )
        for pid in ids
    ]
