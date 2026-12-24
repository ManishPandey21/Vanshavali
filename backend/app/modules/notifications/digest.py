"""The weekly family letter (ADR-0046 §1): birthdays and barsi, new people and photos, one question.

Off until a member asks for it. It is composed when it is sent, as the member it goes to, through
the same serialisers as the pages they can open, so it never says more than they could read in the
tree; nothing of it is stored. A week with nothing to tell sends nothing, and a question alone is
not news. Email carries names; WhatsApp goes through a third party and carries only counts and a
link (ADR-0016 §8).
"""

from __future__ import annotations

import datetime as dt
import hashlib
import logging
import uuid
from collections import Counter
from collections.abc import Iterable
from html import escape
from typing import Any
from zoneinfo import ZoneInfo

from sqlalchemy import select
from sqlalchemy.orm import Session, sessionmaker

from app.authz.context import TreeContext
from app.authz.privacy import FieldGroup, can_view_field
from app.core import audit
from app.core.config import get_settings
from app.core.db import bind_tree
from app.core.errors import NotFound
from app.core.security import sign_payload, verify_signed
from app.models import (
    Document,
    Event,
    EventParticipant,
    NotificationDelivery,
    NotificationPreference,
    Person,
    TreeMembership,
    User,
)
from app.models.enums import (
    DeliverySource,
    DocumentCategory,
    EventType,
    NotificationChannel,
    ParticipantRole,
    ProfileStatus,
    ReminderKind,
    ScanStatus,
)
from app.modules.genealogy import lookup
from app.modules.notifications import channels as ch
from app.modules.notifications import schedule, service
from app.modules.notifications.family_dates import FamilyDate, family_dates
from app.modules.notifications.schemas import (
    DigestIn,
    DigestOut,
    DigestPreviewOut,
    DigestQuestion,
    DigestSection,
)

log = logging.getLogger("app.notifications")

NEWS_DAYS = 7  # what happened since the last letter
AHEAD_DAYS = 14  # this week and next week
NAMES_SHOWN = 6
QUESTION_SAMPLE = 40
UNSUBSCRIBE_TTL_S = 400 * 24 * 3600  # an old letter's link must still work; it can only switch it off
_PURPOSE = "digest-off"

_T: dict[str, dict[str, Any]] = {
    "en": {
        "subject": "This week in {tree}",
        "greeting": "Namaste {name},",
        "intro": "Here is this week's news from {tree}.",
        "this_week": "This week",
        "next_week": "Next week",
        "people": "New in the family tree",
        "photos": "New photos",
        "members": "Joined the family tree",
        "question": "Can you help?",
        "answer": "Tell us what you know",
        "open": "Open the family tree",
        "today": "Today",
        "tomorrow": "Tomorrow",
        "day": "{weekday}, {day} {month}",
        "couple": "{a} and {b}",
        ReminderKind.BIRTHDAY: "{name}'s birthday",
        ReminderKind.ANNIVERSARY: "{name}'s wedding anniversary",
        ReminderKind.MEMORIAL: "Remembering {name}",
        "someone": "a family member",
        "years_one": "{n} year",
        "years": "{n} years",
        "more": "and {n} more",
        "photo_one": "{name} added 1 photo",
        "photo_many": "{name} added {n} photos",
        "q_birth": "When was {name} born?",
        "q_birth_place": "Where was {name} born?",
        "q_death": "When did {name} pass away?",
        "why": "You asked for this letter once a week.",
        "stop": "Stop this letter",
        "change": "Change the day or your reminders",
        "short": "Vanshavali: this week in your family: {what}. {url} To stop: {manage}",
        "wa_kind": "weekly family news",
        "n_dates": ("{n} family date", "{n} family dates"),
        "n_people": ("{n} new person", "{n} new people"),
        "n_photos": ("{n} new photo", "{n} new photos"),
        "n_members": ("{n} new member", "{n} new members"),
        "weekdays": ("Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"),
        "months": (
            "January",
            "February",
            "March",
            "April",
            "May",
            "June",
            "July",
            "August",
            "September",
            "October",
            "November",
            "December",
        ),
    },
    "hi": {
        "subject": "इस सप्ताह {tree} में",
        "greeting": "नमस्ते {name},",
        "intro": "{tree} के इस सप्ताह के समाचार।",
        "this_week": "इस सप्ताह",
        "next_week": "अगले सप्ताह",
        "people": "वंशवृक्ष में नए लोग",
        "photos": "नई तस्वीरें",
        "members": "परिवार से जुड़े",
        "question": "क्या आप बता सकते हैं?",
        "answer": "जो पता हो, बताइए",
        "open": "वंशवृक्ष खोलें",
        "today": "आज",
        "tomorrow": "कल",
        "day": "{weekday}, {day} {month}",
        "couple": "{a} और {b}",
        ReminderKind.BIRTHDAY: "{name} का जन्मदिन",
        ReminderKind.ANNIVERSARY: "{name} की विवाह वर्षगाँठ",
        ReminderKind.MEMORIAL: "{name} की बरसी (पुण्यतिथि)",
        "someone": "परिवार के एक सदस्य",
        "years_one": "{n} वर्ष",
        "years": "{n} वर्ष",
        "more": "और {n} अन्य",
        "photo_one": "{name} ने 1 तस्वीर जोड़ी",
        "photo_many": "{name} ने {n} तस्वीरें जोड़ीं",
        "q_birth": "{name} का जन्म कब हुआ था?",
        "q_birth_place": "{name} का जन्म कहाँ हुआ था?",
        "q_death": "{name} का देहांत कब हुआ था?",
        "why": "आपने यह चिट्ठी हर सप्ताह मँगवाई है।",
        "stop": "यह चिट्ठी बंद करें",
        "change": "दिन या अनुस्मारक बदलें",
        "short": "वंशावली: इस सप्ताह आपके परिवार में: {what}। {url} बंद करने के लिए: {manage}",
        "wa_kind": "परिवार के साप्ताहिक समाचार",
        "n_dates": ("{n} पारिवारिक तिथि", "{n} पारिवारिक तिथियाँ"),
        "n_people": ("{n} नया व्यक्ति", "{n} नए लोग"),
        "n_photos": ("{n} नई तस्वीर", "{n} नई तस्वीरें"),
        "n_members": ("{n} नया सदस्य", "{n} नए सदस्य"),
        "weekdays": ("सोमवार", "मंगलवार", "बुधवार", "गुरुवार", "शुक्रवार", "शनिवार", "रविवार"),
        "months": (
            "जनवरी",
            "फ़रवरी",
            "मार्च",
            "अप्रैल",
            "मई",
            "जून",
            "जुलाई",
            "अगस्त",
            "सितंबर",
            "अक्टूबर",
            "नवंबर",
            "दिसंबर",
        ),
    },
}


# ---------------------------------------------------------------- the member's choice
def _out(ctx: TreeContext, p: NotificationPreference | None) -> DigestOut:
    shown = service.pref_out(p)
    return DigestOut(
        enabled=bool(p and p.digest_enabled),
        weekday=p.digest_weekday if p else 6,
        channels=list(p.digest_channels) if p else ["email"],  # type: ignore[arg-type]
        timezone=shown.timezone,
        send_hour=shown.send_hour,
        next_at=p.digest_next_at if p else None,
    )


def get_digest(ctx: TreeContext) -> DigestOut:
    service.require_member(ctx)
    return _out(ctx, service.get_pref(ctx))


def set_digest(ctx: TreeContext, body: DigestIn) -> DigestOut:
    service.lock_schedule_owner(ctx)
    channels = [NotificationChannel(c) for c in body.channels]
    if body.enabled:
        service.check_channels(ctx, channels)
    p = service.get_pref(ctx)
    if p is None:
        if not body.enabled:
            return _out(ctx, None)
        # "enabled" only means not paused: with no reminder chosen, no reminder is sent, and a
        # reminder they set later works at once
        p = service.new_pref(ctx, body.timezone)
    before = p.digest_enabled
    p.digest_enabled = body.enabled
    p.digest_weekday = body.weekday
    p.digest_channels = [c.value for c in channels]
    reschedule(p)
    ctx.db.flush()
    if body.enabled or before:
        audit.log(
            ctx,
            "notifications.digest_changed",
            target_type="notification_preference",
            target_id=p.id,
            details={
                "enabled": p.digest_enabled,
                "weekday": p.digest_weekday,
                "channels": p.digest_channels,
            },
        )
    return _out(ctx, p)


def reschedule(p: NotificationPreference, now: dt.datetime | None = None) -> None:
    now = now or dt.datetime.now(dt.UTC)
    p.digest_next_at = (
        schedule.next_weekly(p.digest_weekday, p.send_hour, p.timezone, now) if p.digest_enabled else None
    )


# ---------------------------------------------------------------- unsubscribe without signing in
def unsubscribe_token(p: NotificationPreference) -> str:
    return sign_payload({"p": _PURPOSE, "t": p.tree_id.hex, "u": p.user_id.hex}, UNSUBSCRIBE_TTL_S)


def unsubscribe(db: Session, token: str) -> uuid.UUID:
    """Switch the letter off for the one membership the link was made for. It can do nothing else:
    it reads nothing, signs nobody in and cannot switch the letter on."""
    body = verify_signed(token)
    if body is None or body.get("p") != _PURPOSE:
        raise NotFound("This link is not valid any more")
    try:
        tree_id, user_id = uuid.UUID(hex=str(body["t"])), uuid.UUID(hex=str(body["u"]))
    except (KeyError, ValueError):
        raise NotFound("This link is not valid any more") from None
    bind_tree(db, tree_id)
    p = db.scalar(
        select(NotificationPreference)
        .where(NotificationPreference.tree_id == tree_id, NotificationPreference.user_id == user_id)
        .with_for_update()
    )
    if p is not None and p.digest_enabled:
        p.digest_enabled, p.digest_next_at = False, None
        audit.record(
            db,
            action="notifications.digest_unsubscribed",
            actor_user_id=user_id,
            tree_id=tree_id,
            target_type="notification_preference",
            target_id=p.id,
            details={"via": "email_link"},
        )
    return tree_id


# ---------------------------------------------------------------- scheduler
def tick(
    maker: sessionmaker[Session], tree_id: uuid.UUID, now: dt.datetime, grace: dt.timedelta
) -> list[str]:
    created: list[str] = []
    with maker() as db:
        bind_tree(db, tree_id)
        for p in db.scalars(
            select(NotificationPreference)
            .where(
                NotificationPreference.tree_id == tree_id,
                NotificationPreference.digest_enabled.is_(True),
                NotificationPreference.digest_next_at <= now,
            )
            .with_for_update(skip_locked=True)
        ):
            due = p.digest_next_at
            if not _is_member(db, p):
                # they left the tree: an opt-in does not outlive the membership
                p.digest_enabled, p.digest_next_at = False, None
                continue
            reschedule(p, now)
            if due is None or now - due > grace:
                continue  # the scheduler was down too long: last week's letter is not sent late
            day = due.astimezone(ZoneInfo(p.timezone)).date()
            for c in p.digest_channels:
                if not ch.channel_available(NotificationChannel(c)):
                    continue
                exists = db.scalar(
                    select(NotificationDelivery.id).where(
                        NotificationDelivery.tree_id == tree_id,
                        NotificationDelivery.source == DeliverySource.DIGEST,
                        NotificationDelivery.user_id == p.user_id,
                        NotificationDelivery.channel == c,
                        NotificationDelivery.occurrence_date == day,
                    )
                )
                if exists is not None:
                    continue
                d = NotificationDelivery(
                    tree_id=tree_id,
                    source=DeliverySource.DIGEST,
                    user_id=p.user_id,
                    channel=NotificationChannel(c),
                    occurrence_date=day,
                    scheduled_for=due,
                )
                db.add(d)
                db.flush()
                created.append(str(d.id))
        db.commit()
    return created


def _is_member(db: Session, p: NotificationPreference) -> bool:
    found = db.scalar(
        select(TreeMembership.id)
        .join(User, User.id == TreeMembership.user_id)
        .where(
            TreeMembership.tree_id == p.tree_id,
            TreeMembership.user_id == p.user_id,
            User.is_active.is_(True),
        )
    )
    return found is not None


# ---------------------------------------------------------------- what the letter says
def _day_text(day: dt.date, today: dt.date, lang: str) -> str:
    t = _T[lang]
    text = t["day"].format(
        weekday=t["weekdays"][day.weekday()], day=day.day, month=t["months"][day.month - 1]
    )
    near = {0: t["today"], 1: t["tomorrow"]}.get((day - today).days)
    return f"{near} ({text})" if near else str(text)


def _date_item(d: FamilyDate, day: dt.date, today: dt.date, lang: str) -> str:
    t = _T[lang]
    name = t["couple"].format(a=d.names[0], b=d.names[1]) if len(d.names) > 1 else None
    label = t[d.kind].format(name=name or (d.names[0] if d.names else t["someone"]))
    n = day.year - d.anchor.year if d.anchor.year else 0
    years = f" ({t['years_one' if n == 1 else 'years'].format(n=n)})" if n > 0 else ""
    return f"{_day_text(day, today, lang)}: {label}{years}"


def _names(names: list[str], lang: str) -> list[str]:
    extra = len(names) - NAMES_SHOWN
    return names if extra <= 0 else [*names[:NAMES_SHOWN], _T[lang]["more"].format(n=extra)]


def _new_people(ctx: TreeContext, since: dt.datetime, until: dt.datetime) -> list[str]:
    ids = list(
        ctx.db.scalars(
            select(Person.id)
            .where(
                Person.tree_id == ctx.tree_id,
                Person.created_at > since,
                Person.created_at <= until,
                Person.created_by.is_distinct_from(ctx.user_id),  # what you added is not news to you
                Person.is_provisional.is_(False),
                Person.deleted_at.is_(None),
            )
            .order_by(Person.created_at, Person.id)
        )
    )
    visible = lookup.visible_subjects(ctx, ids)
    names = [visible[i].person.preferred_display_name for i in ids if i in visible]
    return [n for n in names if n]


def _new_photos(ctx: TreeContext, since: dt.datetime, until: dt.datetime) -> Counter[uuid.UUID | None]:
    from app.modules.documents.access import can_access_content

    docs = ctx.db.scalars(
        select(Document).where(
            Document.tree_id == ctx.tree_id,
            Document.category == DocumentCategory.PHOTO,
            Document.scan_status == ScanStatus.CLEAN,
            Document.deleted_at.is_(None),
            Document.created_at > since,
            Document.created_at <= until,
            Document.created_by.is_distinct_from(ctx.user_id),
        )
    )
    return Counter(d.created_by for d in docs if can_access_content(ctx, d))


def _member_names(ctx: TreeContext) -> dict[uuid.UUID, tuple[str, dt.datetime]]:
    """Everyone in the tree's member list (which every member may open), with when they joined."""
    return {
        uid: (name, joined)
        for uid, name, joined in ctx.db.execute(
            select(User.id, User.display_name, TreeMembership.created_at)
            .join(TreeMembership, TreeMembership.user_id == User.id)
            .where(TreeMembership.tree_id == ctx.tree_id)
            .order_by(TreeMembership.created_at)
        ).all()
    }


def _question(ctx: TreeContext, today: dt.date, lang: str) -> DigestQuestion | None:
    """One missing fact about someone the member can see. The same one all week, another next week.

    A fact that is recorded but hidden from the member is never asked for: that would tell them
    something about it, and they may not be the person to answer.
    """
    from app.modules.genealogy.serialize import Serializer, _pick_vitals

    ids = list(
        ctx.db.scalars(
            select(Person.id).where(
                Person.tree_id == ctx.tree_id,
                Person.deleted_at.is_(None),
                Person.erased_at.is_(None),
                Person.is_provisional.is_(False),
            )
        )
    )
    year, week, _ = today.isocalendar()

    def rank(pid: uuid.UUID) -> str:
        return hashlib.sha256(f"{ctx.user_id}:{year}:{week}:{pid}".encode()).hexdigest()

    sample = sorted(ids, key=rank)[:QUESTION_SAMPLE]
    subjects = lookup.visible_subjects(ctx, sample)
    events = Serializer(ctx).events_for(list(subjects), subjects, {EventType.BIRTH, EventType.DEATH})
    shown = {e.id for es in events.values() for e in es}
    hidden = {
        (pid, kind)
        for pid, kind, event_id in ctx.db.execute(
            select(EventParticipant.person_id, Event.type, Event.id)
            .join(
                Event, (Event.id == EventParticipant.event_id) & (Event.tree_id == EventParticipant.tree_id)
            )
            .where(
                EventParticipant.tree_id == ctx.tree_id,
                EventParticipant.person_id.in_(list(subjects)),
                EventParticipant.role == ParticipantRole.PRINCIPAL,
                Event.type.in_([EventType.BIRTH, EventType.DEATH]),
            )
        ).all()
        if event_id not in shown
    }
    t = _T[lang]
    for pid in sample:
        s = subjects.get(pid)
        name = s.person.preferred_display_name if s else None
        if s is None or not name or s.is_minor:
            continue
        vitals = _pick_vitals(events.get(pid, []), pid)
        birth, death = vitals["birth"], vitals["death"]
        may_see_date = can_view_field(ctx, s, FieldGroup.BIRTH_DATE_FULL)
        may_see_place = can_view_field(ctx, s, FieldGroup.BIRTH_PLACE_DETAIL)
        if (pid, EventType.BIRTH) in hidden or (pid, EventType.DEATH) in hidden:
            continue
        # only when the family has recorded the death, never because someone would be very old
        recorded_death = s.person.profile_status == ProfileStatus.DECEASED
        if recorded_death and not s.is_protected and _unknown(death.date if death else None):
            return DigestQuestion(text=t["q_death"].format(name=name), person_id=pid)
        if may_see_date and _unknown(birth.date if birth else None):
            return DigestQuestion(text=t["q_birth"].format(name=name), person_id=pid)
        if may_see_place and not (birth and (birth.place_id or birth.place_as_recorded)):
            return DigestQuestion(text=t["q_birth_place"].format(name=name), person_id=pid)
    return None


def _unknown(date: dict[str, Any] | None) -> bool:
    return not date or (date.get("year") is None and not date.get("lunar"))


class Letter:
    """What one member's letter says, in one language, before it becomes an email or a page."""

    def __init__(self, ctx: TreeContext, now: dt.datetime, until: dt.datetime, tz: str, lang: str) -> None:
        t = _T[lang]
        self.ctx, self.lang = ctx, lang
        today = now.astimezone(ZoneInfo(tz)).date()
        since = until - dt.timedelta(days=NEWS_DAYS)
        dated = sorted(
            (
                (day, _date_item(d, day, today, lang))
                for d in family_dates(ctx)
                for day in _days_ahead(d, today)
            ),
        )
        people = _new_people(ctx, since, until)
        photos = _new_photos(ctx, since, until)
        members = _member_names(ctx)
        joined = [n for uid, (n, at) in members.items() if since < at <= until and uid != ctx.user_id]
        next_week = today + dt.timedelta(days=7)
        groups: list[tuple[str, list[str]]] = [
            ("this_week", [x for day, x in dated if day < next_week]),
            ("next_week", [x for day, x in dated if day >= next_week]),
            ("people", _names(people, lang)),
            (
                "photos",
                [
                    t["photo_one" if n == 1 else "photo_many"].format(
                        n=n, name=members[uid][0] if uid in members else t["someone"]
                    )
                    for uid, n in _merge_unknown(photos, members).most_common()
                ],
            ),
            ("members", _names(joined, lang)),
        ]
        self.sections = [
            DigestSection(kind=kind, title=t[kind], items=items)  # type: ignore[arg-type]
            for kind, items in groups
            if items
        ]
        self.counts = {
            "n_dates": len(dated),
            "n_people": len(people),
            "n_photos": sum(photos.values()),
            "n_members": len(joined),
        }
        self.question = _question(ctx, today, lang)
        self.subject = t["subject"].format(tree=" ".join(ctx.tree.name.split()))
        self.greeting = (
            t["greeting"].format(name=ctx.user.display_name if ctx.user else "").replace(" ,", ",")
        )

    @property
    def empty(self) -> bool:
        return not self.sections


def _days_ahead(d: FamilyDate, today: dt.date) -> Iterable[dt.date]:
    end = today + dt.timedelta(days=AHEAD_DAYS)
    for year in {today.year, end.year}:
        day = schedule.occurrence_in(d.anchor, year)
        if today <= day < end and (d.anchor.year is None or year > d.anchor.year):
            yield day


def _merge_unknown(
    photos: Counter[uuid.UUID | None], members: dict[uuid.UUID, tuple[str, dt.datetime]]
) -> Counter[uuid.UUID | None]:
    out: Counter[uuid.UUID | None] = Counter()
    for uid, n in photos.items():
        out[uid if uid in members else None] += n
    return out


def preview(ctx: TreeContext, lang: str | None) -> DigestPreviewOut:
    service.require_member(ctx)
    now = dt.datetime.now(dt.UTC)
    shown = service.pref_out(service.get_pref(ctx))
    own = service.lang_of(ctx.user) if ctx.user else "en"
    letter = Letter(ctx, now, now, shown.timezone, lang if lang in _T else own)
    return DigestPreviewOut(
        subject=letter.subject,
        greeting=letter.greeting,
        sections=letter.sections,
        question=letter.question,
        nothing_to_say=letter.empty,
    )


# ---------------------------------------------------------------- one message
def compose(
    db: Session, ctx: TreeContext, user: User, p: NotificationPreference, d: NotificationDelivery
) -> ch.OutboundMessage | None:
    """The message for this delivery, or None when there is nothing to say."""
    letter = Letter(ctx, dt.datetime.now(dt.UTC), d.scheduled_for, p.timezone, service.lang_of(user))
    if letter.empty:
        return None
    base = f"{get_settings().public_base_url}/t/{d.tree_id}"
    manage = f"{base}/reminders"
    t = _T[letter.lang]
    if d.channel != NotificationChannel.EMAIL:
        what = ", ".join(t[k][0 if n == 1 else 1].format(n=n) for k, n in letter.counts.items() if n)
        return ch.OutboundMessage(
            channel=d.channel,
            to=service.phone_for(db, user.id, d.channel),
            subject="",
            text=t["short"].format(what=what, url=base, manage=manage),
            kind="digest",
            template_params=[t["wa_kind"], what, base],
        )
    if user.email is None:  # phone-only accounts (ADR-0043)
        raise ch.ProviderError("no_account_email", retryable=False)
    token = unsubscribe_token(p)
    stop = f"{get_settings().public_base_url}/unsubscribe#{token}"
    text, html = _render(letter, base, manage, stop, ctx.tree.name)
    return ch.OutboundMessage(
        channel=d.channel,
        to=user.email,
        subject=letter.subject,
        text=text,
        html=html,
        kind="digest",
        sensitive=[token],
        # RFC 2369 / RFC 8058: the mail program's own "unsubscribe" button
        headers={
            "List-Unsubscribe": f"<{get_settings().public_base_url}{get_settings().api_prefix}/digest/unsubscribe/{token}>",
            "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
        },
    )


def _render(letter: Letter, base: str, manage: str, stop: str, tree: str) -> tuple[str, str]:
    t = _T[letter.lang]
    intro = t["intro"].format(tree=tree)
    q = letter.question
    text = [letter.greeting, intro]
    text += [f"{s.title}\n" + "\n".join(f"- {i}" for i in s.items) for s in letter.sections]
    if q:
        text.append(f"{t['question']}\n{q.text}\n{t['answer']}: {base}/people/{q.person_id}")
    text += [
        f"{t['open']}: {base}",
        f"{t['why']}\n{t['stop']}: {stop}\n{t['change']}: {manage}",
        "— Vanshavali",
    ]

    h2 = '<h2 style="font-size:20px;margin:24px 0 8px;color:#7a1f1f">'
    button = (
        "display:inline-block;padding:12px 20px;background:#8f2525;color:#ffffff;"
        "text-decoration:none;border-radius:8px;font-size:18px"
    )
    parts = [f"<p>{escape(letter.greeting)}</p><p>{escape(intro)}</p>"]
    for s in letter.sections:
        items = "".join(f'<li style="margin:6px 0">{escape(i)}</li>' for i in s.items)
        parts.append(f'{h2}{escape(s.title)}</h2><ul style="padding-left:22px;margin:0">{items}</ul>')
    if q:
        parts.append(
            f"{h2}{escape(t['question'])}</h2><p>{escape(q.text)}<br>"
            f'<a href="{escape(base)}/people/{q.person_id}">{escape(t["answer"])}</a></p>'
        )
    parts.append(
        f'<p style="margin:28px 0"><a href="{escape(base)}" style="{button}">{escape(t["open"])}</a></p>'
    )
    parts.append(
        f'<p style="font-size:15px;color:#555">{escape(t["why"])}<br>'
        f'<a href="{escape(stop)}">{escape(t["stop"])}</a> · '
        f'<a href="{escape(manage)}">{escape(t["change"])}</a></p><p>— Vanshavali</p>'
    )
    html = (
        f'<!doctype html><html lang="{letter.lang}"><body style="font-family:sans-serif;font-size:18px;'
        'line-height:1.5;color:#1f1a17;max-width:600px;margin:0 auto;padding:16px">'
        + "".join(parts)
        + "</body></html>"
    )
    return "\n\n".join(text), html
