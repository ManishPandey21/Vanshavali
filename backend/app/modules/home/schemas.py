from __future__ import annotations

import datetime as dt
import uuid
from typing import Literal

from pydantic import Field

from app.api.schemas import ApiModel
from app.models.enums import ReminderKind
from app.modules.genealogy.schemas import PersonSummary
from app.modules.kinship.schemas import KinshipTermOut

Gap = Literal["birth_date", "photo", "place", "parents"]
GAPS: tuple[Gap, ...] = ("birth_date", "photo", "place", "parents")


class PortraitIn(ApiModel):
    document_id: uuid.UUID | None = None


class ThumbnailsIn(ApiModel):
    document_ids: list[uuid.UUID] = Field(min_length=1, max_length=100)


class ThumbnailsOut(ApiModel):
    # only photos the caller may open, by document id; the others are simply absent
    urls: dict[uuid.UUID, str]
    expires_at: dt.datetime


class GapCount(ApiModel):
    gap: Gap
    count: int


class PeopleStats(ApiModel):
    total: int
    living: int
    deceased: int
    gaps: list[GapCount]


class SideProgress(ApiModel):
    """How much of one side of the caller's own family is named, at the nearest open generation."""

    side: Literal["father", "mother"]
    generation: int  # 1 = the parent, 2 = grandparents, 3 = great-grandparents …
    named: int
    of: int


class RecentPhoto(ApiModel):
    document_id: uuid.UUID
    title: str
    added_at: dt.datetime


class JoinedMember(ApiModel):
    display_name: str
    joined_at: dt.datetime


class NextDate(ApiModel):
    """A birthday, wedding anniversary or barsi in the coming weeks that the caller may see in full."""

    kind: ReminderKind
    date: dt.date
    days_until: int
    names: list[str]
    person_id: uuid.UUID
    years: int | None = None  # 80th birthday, 25 years of marriage; only when the year is known


class HomeOut(ApiModel):
    people: PeopleStats
    # how many generations the longest line of descent has, among the people the caller can see
    generations: int = 0
    next_dates: list[NextDate]
    progress: list[SideProgress]
    new_photos: list[RecentPhoto]
    joined: list[JoinedMember]


class NotJoined(ApiModel):
    person: PersonSummary
    # a WhatsApp link already sent and still working until then
    invited_until: dt.datetime | None = None


Module = Literal[
    "branches", "households", "traditions", "collections", "property", "places", "sources", "reminders"
]


class ModulesOut(ApiModel):
    """Which optional sections already hold something the caller can see. The menu offers the others
    as things to start, instead of listing empty pages."""

    used: list[Module]


class PeopleContextIn(ApiModel):
    person_ids: list[uuid.UUID] = Field(min_length=1, max_length=60)
    lang: str | None = Field(default=None, pattern=r"^[a-z]{2,3}(-[A-Za-z]{2,4})?$")


class RelationToMe(ApiModel):
    """What the person is to the reader ("grandfather", दादा), from the profile linked to them."""

    label: str | None
    chain: list[str] = []
    terms: list[KinshipTermOut] = []


class PersonContext(ApiModel):
    """What tells one Deepak Joshi from another: their parents, partner and place, and what they are
    to the reader. Only what the reader may already see on the person's own page (ADR-0050)."""

    person_id: uuid.UUID
    relation: RelationToMe | None = None
    parents: list[str] = []
    partner: str | None = None
    place: str | None = None


class StartPerson(ApiModel):
    """Whose family the tree opens on: the reader, else the person with the most recorded relatives."""

    person: PersonSummary | None
    is_me: bool = False
