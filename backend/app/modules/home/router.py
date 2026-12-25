from __future__ import annotations

import datetime as dt
import uuid

from fastapi import APIRouter

from app.api.deps import TreeCtx
from app.core.config import get_settings
from app.modules.documents import service as documents
from app.modules.genealogy import lookup
from app.modules.genealogy.schemas import PersonOut
from app.modules.genealogy.serialize import Serializer
from app.modules.home import context, portraits, service
from app.modules.home.schemas import (
    HomeOut,
    ModulesOut,
    NotJoined,
    PeopleContextIn,
    PeopleStats,
    PersonContext,
    PortraitIn,
    StartPerson,
    ThumbnailsIn,
    ThumbnailsOut,
)

router = APIRouter(prefix="/trees/{tree_id}", tags=["home"])


@router.get("/home", response_model=HomeOut)
def family_home(ctx: TreeCtx) -> HomeOut:
    """What the family's home page shows, in one request."""
    return service.home(ctx)


@router.get("/people-stats", response_model=PeopleStats)
def people_stats(ctx: TreeCtx) -> PeopleStats:
    """How many people the caller can see, and how many still lack a date, photo, place or parents."""
    return service.stats(ctx)


@router.get("/start-person", response_model=StartPerson)
def start_person(ctx: TreeCtx, for_poster: bool = False) -> StartPerson:
    """Whose family the tree opens on when no person is named (audit items 29 and 64). For the printed
    five-generation sheet: the reader, else the person with the most recorded ancestors."""
    return context.start_person(ctx, for_poster)


@router.post("/people-context", response_model=list[PersonContext])
def people_context(body: PeopleContextIn, ctx: TreeCtx) -> list[PersonContext]:
    """Parents, partner, place and relation to the reader for a page of people, in one request.
    People the caller may not see are simply absent."""
    return context.people_context(ctx, body.person_ids, body.lang)


@router.get("/modules", response_model=ModulesOut)
def modules(ctx: TreeCtx) -> ModulesOut:
    """Which optional sections are in use, so the menu need not list empty ones."""
    return service.modules(ctx)


@router.get("/not-joined", response_model=list[NotJoined])
def not_joined(ctx: TreeCtx) -> list[NotJoined]:
    """Living relatives who can be invited and have not joined yet."""
    return service.not_joined(ctx)


@router.put("/people/{person_id}/portrait", response_model=PersonOut)
def set_portrait(person_id: uuid.UUID, body: PortraitIn, ctx: TreeCtx) -> PersonOut:
    """Choose a photo from the vault as the profile photo, or clear it."""
    portraits.set_portrait(ctx, person_id, body.document_id)
    return Serializer(ctx).person_out(lookup.get_person_subject(ctx, person_id))


@router.post("/photo-thumbnails", response_model=ThumbnailsOut)
def photo_thumbnails(body: ThumbnailsIn, ctx: TreeCtx) -> ThumbnailsOut:
    """Short-lived thumbnail links for a page of photos, in one request."""
    urls = documents.issue_thumbnail_urls(ctx, body.document_ids)
    ttl = min(get_settings().download_url_ttl_seconds, 300)
    return ThumbnailsOut(urls=urls, expires_at=dt.datetime.now(dt.UTC) + dt.timedelta(seconds=ttl))
