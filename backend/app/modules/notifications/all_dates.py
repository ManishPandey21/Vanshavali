"""One switch for "all family birthdays and barsi" (ADR-0046 §2).

The choice is one flag on the member's ``notification_preference``; no reminder rows are made. Once
a day, at the member's send hour, the scheduler works out *as that member* which dates fall on one
of their lead days and creates one delivery per date and channel. So a relative added yesterday is
covered today, and a date that was hidden yesterday is not.

An event the member set their own reminder for is left to that reminder.
"""

from __future__ import annotations

import datetime as dt
import logging
import uuid

from sqlalchemy import select
from sqlalchemy.orm import Session, sessionmaker

from app.authz.context import TreeContext, load_tree_context
from app.core import audit
from app.core.db import bind_tree
from app.core.errors import NotFound, Unprocessable
from app.models import Event, EventReminder, NotificationDelivery, NotificationPreference, User
from app.models.enums import DeliverySource, NotificationChannel, ReminderRecurrence
from app.modules.notifications import channels as ch
from app.modules.notifications import schedule, service
from app.modules.notifications.family_dates import family_dates
from app.modules.notifications.schemas import AllRemindersIn, AllRemindersOut

log = logging.getLogger("app.notifications")


def is_on(pref: NotificationPreference | None) -> bool:
    return pref is not None and pref.enabled and pref.remind_all


def own_reminders(ctx: TreeContext) -> set[uuid.UUID]:
    """Events this member's own reminder speaks for: every yearly one, even paused (that is how one
    date is left out), and a one-time one until it has been sent."""
    return set(
        ctx.db.scalars(
            select(EventReminder.event_id).where(
                EventReminder.tree_id == ctx.tree_id,
                EventReminder.user_id == ctx.user_id,
                (EventReminder.recurrence == ReminderRecurrence.ANNUAL) | EventReminder.active.is_(True),
            )
        )
    )


def covered_events(ctx: TreeContext) -> set[uuid.UUID]:
    if not is_on(service.get_pref(ctx)):
        return set()
    return {d.event.id for d in family_dates(ctx)} - own_reminders(ctx)


def status(ctx: TreeContext) -> AllRemindersOut:
    service.require_member(ctx)
    pref = service.get_pref(ctx)
    shown = service.pref_out(pref)
    return AllRemindersOut(
        on=is_on(pref),
        dates=len(family_dates(ctx)),
        channels=shown.channels,
        lead_days=shown.default_lead_days,
        send_hour=shown.send_hour,
        timezone=shown.timezone,
    )


def set_all(ctx: TreeContext, body: AllRemindersIn) -> AllRemindersOut:
    service.lock_schedule_owner(ctx)
    pref = service.get_pref(ctx)
    was_on = is_on(pref)
    if body.on:
        if body.channels is not None:
            service.check_channels(ctx, body.channels)
        pref = pref or service.new_pref(ctx, body.timezone)
        usable = service.usable_channels(ctx, body.channels or pref.channels)
        pref.enabled = True
        if not usable and ctx.user is not None and ctx.user.email is None:
            raise Unprocessable(
                "Your account has no email address; add a phone number for reminders first",
                code="no_account_email",
            )
        pref.channels = [c.value for c in usable or [NotificationChannel.EMAIL]]
        if body.lead_days is not None:
            pref.default_lead_days = list(body.lead_days)
        pref.remind_all = True
        reschedule(pref, restart=not was_on)
    elif pref is not None:
        pref.remind_all, pref.remind_all_next_at = False, None
    ctx.db.flush()
    if pref is not None and body.on != was_on:
        audit.log(
            ctx,
            "notifications.all_dates_on" if body.on else "notifications.all_dates_off",
            target_type="notification_preference",
            target_id=pref.id,
            details={"channels": pref.channels, "lead_days": pref.default_lead_days} if body.on else {},
        )
    return status(ctx)


def reschedule(pref: NotificationPreference, *, restart: bool, now: dt.datetime | None = None) -> None:
    """Next daily look. ``restart``: just switched on, so nothing earlier than now is sent."""
    if not is_on(pref):
        pref.remind_all_next_at = None
        return
    now = now or dt.datetime.now(dt.UTC)
    if restart:
        pref.remind_all_last_at = now
    pref.remind_all_next_at = schedule.next_daily(pref.send_hour, pref.timezone, now)


# ---------------------------------------------------------------- scheduler
def tick(
    maker: sessionmaker[Session], tree_id: uuid.UUID, now: dt.datetime, grace: dt.timedelta
) -> list[str]:
    """Create today's deliveries for the members of one tree who have the switch on."""
    with maker() as db:
        bind_tree(db, tree_id)
        members = list(
            db.scalars(
                select(NotificationPreference.user_id).where(
                    NotificationPreference.tree_id == tree_id,
                    NotificationPreference.enabled.is_(True),
                    NotificationPreference.remind_all.is_(True),
                    NotificationPreference.remind_all_next_at <= now,
                )
            )
        )
    created: list[str] = []
    for user_id in members:
        try:
            with maker() as db:
                created += _member(db, tree_id, user_id, now, grace)
                db.commit()
        except Exception:  # one member's problem must not stop everyone else's reminders
            log.exception("all-dates reminders failed for a member of tree %s", tree_id)
    return created


def _member(
    db: Session, tree_id: uuid.UUID, user_id: uuid.UUID, now: dt.datetime, grace: dt.timedelta
) -> list[str]:
    bind_tree(db, tree_id)
    user = db.get(User, user_id)
    ctx: TreeContext | None = None
    if user is not None and user.is_active:
        try:
            ctx = load_tree_context(db, tree_id, user)
        except NotFound:
            ctx = None
    pref = _pref(db, tree_id, user_id)
    if pref is None:
        return []
    fires: list[tuple[uuid.UUID, schedule.Fire]] = []
    if ctx is not None:
        own = own_reminders(ctx)
        start = max(pref.remind_all_last_at or now - grace, now - grace)
        fires = [
            (d.event.id, f)
            for d in family_dates(ctx)
            if d.event.id not in own
            for f in schedule.due_fires(
                d.anchor,
                ReminderRecurrence.ANNUAL,
                pref.default_lead_days,
                pref.send_hour,
                pref.timezone,
                start,
                now,
            )
        ]
        # same lock order as every other schedule writer: events first, then dependent rows
        present = set(
            db.scalars(
                select(Event.id)
                .where(Event.tree_id == tree_id, Event.id.in_({e for e, _ in fires}))
                .order_by(Event.id)
                .with_for_update(key_share=True, read=True)
            )
        )
        fires = [(e, f) for e, f in fires if e in present]
    pref = _pref(db, tree_id, user_id, lock=True)
    if pref is None or not is_on(pref) or pref.remind_all_next_at is None or pref.remind_all_next_at > now:
        return []  # switched off, or another scheduler was here first
    if ctx is None:
        # they left the tree (or the account is closed): an opt-in does not outlive the membership
        pref.remind_all, pref.remind_all_next_at = False, None
        return []
    channels = [NotificationChannel(c) for c in pref.channels if ch.channel_available(NotificationChannel(c))]
    out = []
    for event_id, f in fires:
        for channel in channels:
            exists = db.scalar(
                select(NotificationDelivery.id).where(
                    NotificationDelivery.tree_id == tree_id,
                    NotificationDelivery.source == DeliverySource.ALL_DATES,
                    NotificationDelivery.user_id == user_id,
                    NotificationDelivery.event_id == event_id,
                    NotificationDelivery.channel == channel,
                    NotificationDelivery.occurrence_date == f.occurrence,
                    NotificationDelivery.lead_days == f.lead_days,
                )
            )
            if exists is not None:
                continue
            d = NotificationDelivery(
                tree_id=tree_id,
                source=DeliverySource.ALL_DATES,
                event_id=event_id,
                user_id=user_id,
                channel=channel,
                occurrence_date=f.occurrence,
                lead_days=f.lead_days,
                scheduled_for=f.at,
            )
            db.add(d)
            db.flush()
            out.append(str(d.id))
    pref.remind_all_last_at = now
    pref.remind_all_next_at = schedule.next_daily(pref.send_hour, pref.timezone, now)
    return out


def _pref(
    db: Session, tree_id: uuid.UUID, user_id: uuid.UUID, *, lock: bool = False
) -> NotificationPreference | None:
    stmt = select(NotificationPreference).where(
        NotificationPreference.tree_id == tree_id, NotificationPreference.user_id == user_id
    )
    if lock:
        stmt = stmt.with_for_update().execution_options(populate_existing=True)
    return db.scalar(stmt)


# ---------------------------------------------------------------- at send time
def refusal(ctx: TreeContext, pref: NotificationPreference | None, d: NotificationDelivery) -> str | None:
    """Why this delivery must not go out any more (checked as the recipient), or None."""
    if not is_on(pref) or pref is None:
        return "all_dates_off"
    if d.event_id in own_reminders(ctx):
        return "own_reminder"
    date = next((x for x in family_dates(ctx) if x.event.id == d.event_id), None)
    if date is None:
        return "date_hidden"
    if schedule.occurrence_in(date.anchor, d.occurrence_date.year) != d.occurrence_date:
        return "event_date_changed"
    if d.lead_days not in pref.default_lead_days:
        return "all_dates_off"
    return None
