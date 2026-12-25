from __future__ import annotations

import uuid
from typing import Literal

from app.api.schemas import ApiModel
from app.modules.genealogy.schemas import PersonSummary


class SearchHit(ApiModel):
    kind: str  # person | place | document | property | branch | household | collection
    id: uuid.UUID
    title: str
    subtitle: str | None = None
    score: float
    match_tier: str
    match_reason: str
    person: PersonSummary | None = None


class SearchOut(ApiModel):
    query: str
    hits: list[SearchHit]


class DuplicateReason(ApiModel):
    """Why two people may be the same, for the page to say in the reader's language."""

    code: Literal[
        "same_name", "similar_name", "birth_year", "birth_years", "same_parent", "same_spouse", "same_village"
    ]
    a: int | None = None
    b: int | None = None


class DuplicateCandidate(ApiModel):
    person_a: PersonSummary
    person_b: PersonSummary
    score: float
    outcome: str  # possible | probable
    reasons: list[DuplicateReason]
