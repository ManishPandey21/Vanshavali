"""Unauthenticated read-only views of trees whose owners enabled public mode (deceased-only).

Every response goes through the same privacy evaluation with ``ctx.public=True``: living,
unknown-status and minor people are never returned, and only public-safe fields are included.
"""

from __future__ import annotations

import uuid
from collections import Counter

from fastapi import APIRouter, Query
from sqlalchemy import select

from app.api.deps import PublicCtx
from app.api.schemas import ApiModel, Page, decode_cursor, encode_cursor
from app.authz.context import TreeContext
from app.authz.privacy import Subject, can_view_person, load_subjects
from app.models import Person, Relationship
from app.models.enums import EvidenceStatus, ProfileStatus
from app.modules.genealogy import engine, lookup
from app.modules.genealogy.schemas import FamilyOut, GraphOut, PersonOut, PersonSummary
from app.modules.genealogy.serialize import Serializer

router = APIRouter(prefix="/public/trees/{slug}", tags=["public"])


class PublicTreeOut(ApiModel):
    name: str
    description: str | None
    slug: str
    # whose small tree the page opens with: the listed person with the most listed relatives
    start_person_id: uuid.UUID | None = None


def _listed(ctx: TreeContext) -> list[Subject]:
    rows = ctx.db.scalars(
        select(Person)
        .where(
            Person.tree_id == ctx.tree_id,
            Person.deleted_at.is_(None),
            Person.profile_status == ProfileStatus.DECEASED,
        )
        .order_by(Person.preferred_display_name, Person.id)
    ).all()
    subjects = load_subjects(ctx, rows)
    return [subjects[p.id] for p in rows if can_view_person(ctx, subjects[p.id])]


def _start_person(ctx: TreeContext) -> uuid.UUID | None:
    """Counts only ties between two listed people, so the choice says nothing about anyone else."""
    listed = {s.id for s in _listed(ctx)}
    ties: Counter[uuid.UUID] = Counter()
    for a, b in ctx.db.execute(
        select(Relationship.person_a_id, Relationship.person_b_id).where(
            Relationship.tree_id == ctx.tree_id,
            Relationship.evidence_status.not_in([EvidenceStatus.DISPROVEN, EvidenceStatus.SUPERSEDED]),
        )
    ):
        if a in listed and b in listed:
            ties[a] += 1
            ties[b] += 1
    return min(ties, key=lambda p: (-ties[p], str(p))) if ties else None


@router.get("", response_model=PublicTreeOut)
def public_tree(ctx: PublicCtx) -> PublicTreeOut:
    return PublicTreeOut(
        name=ctx.tree.name,
        description=ctx.tree.description,
        slug=ctx.tree.slug,
        start_person_id=_start_person(ctx),
    )


@router.get("/people", response_model=Page[PersonSummary])
def public_people(
    ctx: PublicCtx, cursor: str | None = None, limit: int = Query(default=50, ge=1, le=200)
) -> Page[PersonSummary]:
    offset = decode_cursor(cursor)
    visible = _listed(ctx)
    page = visible[offset : offset + limit]
    summaries = Serializer(ctx).summaries({s.id: s for s in page})
    return Page(
        items=[summaries[s.id] for s in page],
        next_cursor=encode_cursor(offset + limit) if len(visible) > offset + limit else None,
    )


@router.get("/people/{person_id}", response_model=PersonOut)
def public_person(person_id: uuid.UUID, ctx: PublicCtx) -> PersonOut:
    return Serializer(ctx).person_out(lookup.get_person_subject(ctx, person_id))


@router.get("/people/{person_id}/family", response_model=FamilyOut)
def public_family(person_id: uuid.UUID, ctx: PublicCtx) -> FamilyOut:
    return engine.family(ctx, person_id)


@router.get("/people/{person_id}/ancestors", response_model=GraphOut)
def public_ancestors(
    person_id: uuid.UUID, ctx: PublicCtx, depth: int = Query(default=4, ge=1, le=10)
) -> GraphOut:
    return engine.graph(ctx, person_id, "ancestors", depth, None)
