"""Who an activity entry is about, by name, for the reader (UX audit item 50).

The audit log stores ids only. Names are looked up when it is read, with the reader's *current*
permissions: a person the reader may not see is never named, and a link between two people is only
described when the reader may see both. Tree admins, who can already list removed people, also see
the names of removed (restorable) people; permanently deleted people are never named.
"""

from __future__ import annotations

import uuid
from collections.abc import Sequence

from sqlalchemy import select

from app.authz.context import TreeContext
from app.authz.permissions import Permission
from app.authz.privacy import load_subjects
from app.models import Event, EventParticipant, Person, RecordRevision, Relationship
from app.models.enums import ParticipantRole, ReviewTarget
from app.modules.genealogy import lookup
from app.modules.genealogy.serialize import Serializer
from app.modules.trees.schemas import AuditEventOut, AuditPersonOut

# their entries carry the person in ``details`` (ids only, never values)
_PERSON_IN_DETAILS = ("person_address", "person_contact")


def _of_records(ctx: TreeContext, kind: ReviewTarget, ids: set[uuid.UUID]) -> dict[uuid.UUID, set[uuid.UUID]]:
    """Record id → its people. Deleted records are found through their revisions."""
    if not ids:
        return {}
    out: dict[uuid.UUID, set[uuid.UUID]] = {}
    if kind == ReviewTarget.EVENT:
        rows = ctx.db.execute(
            select(EventParticipant.event_id, EventParticipant.person_id)
            .join(
                Event, (Event.id == EventParticipant.event_id) & (Event.tree_id == EventParticipant.tree_id)
            )
            .where(
                EventParticipant.tree_id == ctx.tree_id,
                EventParticipant.event_id.in_(ids),
                EventParticipant.role == ParticipantRole.PRINCIPAL,
            )
        ).all()
        for eid, pid in rows:
            out.setdefault(eid, set()).add(pid)
    else:
        for rel in ctx.db.scalars(
            select(Relationship).where(Relationship.tree_id == ctx.tree_id, Relationship.id.in_(ids))
        ):
            out[rel.id] = {rel.person_a_id, rel.person_b_id}
    gone = ids - out.keys()
    if gone:
        for rec, a, b in ctx.db.execute(
            select(RecordRevision.record_id, RecordRevision.person_id, RecordRevision.person_b_id).where(
                RecordRevision.tree_id == ctx.tree_id,
                RecordRevision.record_type == kind,
                RecordRevision.record_id.in_(gone),
            )
        ).all():
            out.setdefault(rec, set()).update(p for p in (a, b) if p is not None)
    return out


def _names(ctx: TreeContext, ids: set[uuid.UUID]) -> dict[uuid.UUID, AuditPersonOut]:
    ser = Serializer(ctx)
    out = {
        pid: AuditPersonOut(id=pid, display_name=s.display_name)
        for pid, s in ser.summaries(lookup.visible_subjects(ctx, ids)).items()
    }
    rest = ids - out.keys()
    if rest and ctx.has(Permission.TREE_MANAGE):  # the same rule as GET /people/deleted
        rows = ctx.db.scalars(
            select(Person).where(
                Person.tree_id == ctx.tree_id,
                Person.id.in_(rest),
                Person.deleted_at.is_not(None),
                Person.erased_at.is_(None),
                Person.merged_into_id.is_(None),
            )
        ).all()
        subjects = load_subjects(ctx, rows)
        for p in rows:
            name = ser.summary(subjects[p.id]).display_name
            out[p.id] = AuditPersonOut(id=p.id, display_name=name, removed=True)
    return out


def add_people(ctx: TreeContext, items: Sequence[AuditEventOut]) -> list[AuditEventOut]:
    targets = {
        kind: {i.target_id for i in items if i.target_type == kind.value and i.target_id is not None}
        for kind in (ReviewTarget.EVENT, ReviewTarget.RELATIONSHIP)
    }
    records = {kind: _of_records(ctx, kind, ids) for kind, ids in targets.items()}

    def ids_of(i: AuditEventOut) -> set[uuid.UUID]:
        if i.target_id is None:
            return set()
        if i.target_type == "person":
            return {i.target_id}
        if i.target_type in _PERSON_IN_DETAILS:
            try:
                return {uuid.UUID(str((i.details or {}).get("person_id")))}
            except ValueError:
                return set()
        for kind, found in records.items():
            if i.target_type == kind.value:
                return found.get(i.target_id, set())
        return set()

    per_item = [ids_of(i) for i in items]
    names = _names(ctx, set().union(*per_item)) if items else {}
    out = []
    for i, ids in zip(items, per_item, strict=True):
        # all or nothing: "a link with Asha" must not hint at a relative the reader may not see
        people = [names[p] for p in ids] if ids and ids <= names.keys() else []
        out.append(i.model_copy(update={"people": sorted(people, key=lambda p: p.display_name)}))
    return out
