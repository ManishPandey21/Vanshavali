from __future__ import annotations

import uuid
from typing import Annotated

from fastapi import APIRouter, Path, Query, status
from fastapi.responses import RedirectResponse

from app.api.deps import CurrentUser, DbDep, TreeCtx
from app.api.schemas import Message, Page, decode_cursor, encode_cursor
from app.core.config import get_settings
from app.core.ratelimit import enforce
from app.models.enums import NotificationChannel
from app.modules.consent.personal import note_messages_on
from app.modules.notifications import all_dates, digest, service
from app.modules.notifications import channels as ch
from app.modules.notifications.schemas import (
    AllRemindersIn,
    AllRemindersOut,
    ChannelsOut,
    ContactIn,
    ContactOut,
    DeliveryOut,
    DigestIn,
    DigestOut,
    DigestPreviewOut,
    PreferenceIn,
    PreferenceOut,
    ReminderIn,
    ReminderOut,
    ReminderUpdate,
    UnsubscribeOut,
    UpcomingOut,
    VerifyIn,
)

router = APIRouter(prefix="/trees/{tree_id}", tags=["reminders"])
user_router = APIRouter(tags=["reminders"])


# ---------------------------------------------------------------- per tree (always "mine")
@router.get("/notification-preferences", response_model=PreferenceOut)
def get_preferences(ctx: TreeCtx) -> PreferenceOut:
    return service.get_preferences(ctx)


@router.put("/notification-preferences", response_model=PreferenceOut)
def set_preferences(body: PreferenceIn, ctx: TreeCtx) -> PreferenceOut:
    if body.enabled:
        note_messages_on(ctx.db, ctx.user)
    return service.set_preferences(ctx, body)


@router.get("/all-reminders", response_model=AllRemindersOut)
def get_all_reminders(ctx: TreeCtx) -> AllRemindersOut:
    """Your "all family birthdays and barsi" switch, and how many dates it covers for you today."""
    return all_dates.status(ctx)


@router.put("/all-reminders", response_model=AllRemindersOut)
def set_all_reminders(body: AllRemindersIn, ctx: TreeCtx) -> AllRemindersOut:
    """Every birthday, wedding anniversary and death anniversary you may see, now and later."""
    if body.on:
        note_messages_on(ctx.db, ctx.user)
    return all_dates.set_all(ctx, body)


@router.get("/digest", response_model=DigestOut)
def get_digest(ctx: TreeCtx) -> DigestOut:
    """Your weekly family letter (off until you ask for it)."""
    return digest.get_digest(ctx)


@router.put("/digest", response_model=DigestOut)
def set_digest(body: DigestIn, ctx: TreeCtx) -> DigestOut:
    if body.enabled:
        note_messages_on(ctx.db, ctx.user)
    return digest.set_digest(ctx, body)


@router.get("/digest/preview", response_model=DigestPreviewOut)
def preview_digest(
    ctx: TreeCtx, lang: str | None = Query(default=None, pattern="^(en|hi)$")
) -> DigestPreviewOut:
    """What your letter would say now. Nothing is sent or stored."""
    return digest.preview(ctx, lang)


@router.get("/reminders", response_model=list[ReminderOut])
def list_reminders(ctx: TreeCtx, event_id: uuid.UUID | None = None) -> list[ReminderOut]:
    """Your own reminders in this tree."""
    return service.list_reminders(ctx, event_id)


@router.post("/reminders", response_model=ReminderOut, status_code=status.HTTP_201_CREATED)
def create_reminder(body: ReminderIn, ctx: TreeCtx) -> ReminderOut:
    note_messages_on(ctx.db, ctx.user)
    return service.reminder_out(ctx, service.create_reminder(ctx, body))


@router.get("/reminders/upcoming", response_model=list[UpcomingOut])
def upcoming(
    ctx: TreeCtx,
    days: int = Query(default=30, ge=1, le=366),
    scope: str = Query(default="tree", pattern="^(tree|mine)$"),
) -> list[UpcomingOut]:
    """Upcoming birthdays, anniversaries and remembrance days you may see (``tree``), or only the
    events you have reminders for (``mine``)."""
    return service.upcoming(ctx, days, scope)


@router.patch("/reminders/{reminder_id}", response_model=ReminderOut)
def update_reminder(reminder_id: uuid.UUID, body: ReminderUpdate, ctx: TreeCtx) -> ReminderOut:
    return service.reminder_out(ctx, service.update_reminder(ctx, reminder_id, body))


@router.delete("/reminders/{reminder_id}", response_model=Message)
def delete_reminder(reminder_id: uuid.UUID, ctx: TreeCtx) -> Message:
    service.delete_reminder(ctx, reminder_id)
    return Message(message="Reminder removed")


@router.post("/reminders/{reminder_id}/test", response_model=list[DeliveryOut])
def test_reminder(reminder_id: uuid.UUID, ctx: TreeCtx) -> list[DeliveryOut]:
    """Send this reminder to yourself now on its channels (marked as a test; rate limited)."""
    return [DeliveryOut.model_validate(d) for d in service.send_test(ctx, reminder_id)]


@router.get("/notifications", response_model=Page[DeliveryOut])
def notification_history(
    ctx: TreeCtx, cursor: str | None = None, limit: int = Query(default=50, ge=1, le=200)
) -> Page[DeliveryOut]:
    """Your reminder deliveries in this tree, newest first (status, attempts, errors; no message text)."""
    offset = decode_cursor(cursor)
    items, more = service.history(ctx, limit, offset)
    return Page(items=items, next_cursor=encode_cursor(offset + limit) if more else None)


# ---------------------------------------------------------------- user level
@user_router.get("/notification-channels", response_model=ChannelsOut)
def notification_channels(user: CurrentUser) -> ChannelsOut:
    """Which reminder channels this server can deliver."""
    offered = {c.value: ch.channel_available(c) for c in NotificationChannel}
    offered["email"] = offered["email"] and user.email is not None  # phone-only accounts (ADR-0043)
    return ChannelsOut(**offered)


@user_router.get("/me/notification-contacts", response_model=list[ContactOut])
def list_contacts(user: CurrentUser, db: DbDep) -> list[ContactOut]:
    return service.list_contacts(db, user)


@user_router.post("/me/notification-contacts", response_model=ContactOut, status_code=status.HTTP_201_CREATED)
def add_contact(body: ContactIn, user: CurrentUser, db: DbDep) -> ContactOut:
    """Add (or replace) your phone number for SMS or WhatsApp; a 6-digit code is sent to it."""
    return service.contact_out(service.add_contact(db, user, body))


@user_router.post("/me/notification-contacts/{contact_id}/verify", response_model=ContactOut)
def verify_contact(contact_id: uuid.UUID, body: VerifyIn, user: CurrentUser, db: DbDep) -> ContactOut:
    return service.contact_out(service.verify_contact(db, user, contact_id, body.code))


@user_router.delete("/me/notification-contacts/{contact_id}", response_model=Message)
def delete_contact(contact_id: uuid.UUID, user: CurrentUser, db: DbDep) -> Message:
    service.delete_contact(db, user, contact_id)
    return Message(message="Contact removed; no more messages will be sent to it")


# ---------------------------------------------------------------- from the letter, without signing in
SignedToken = Annotated[str, Path(min_length=20, max_length=600, pattern=r"^[A-Za-z0-9_.-]+$")]


@user_router.post("/digest/unsubscribe/{token}", response_model=UnsubscribeOut)
def unsubscribe(token: SignedToken, db: DbDep) -> UnsubscribeOut:
    """Stop the weekly letter this link came in. The signed token is the credential: no session, no
    CSRF header (mail programs post here themselves, RFC 8058). It can only switch the letter off."""
    enforce(f"digest-off:{token[-20:]}", 30)
    return UnsubscribeOut(tree_id=digest.unsubscribe(db, token))


@user_router.get("/digest/unsubscribe/{token}", include_in_schema=False)
def unsubscribe_page(token: SignedToken) -> RedirectResponse:
    """A mail program that opens the address instead of posting to it lands on the page that does.
    Opening it changes nothing, so link scanners cannot unsubscribe anyone."""
    return RedirectResponse(f"{get_settings().public_base_url}/unsubscribe#{token}", status_code=303)
