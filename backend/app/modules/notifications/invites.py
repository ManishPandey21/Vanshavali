"""Tell the inviter three days before an unanswered invitation ends (ADR-0046 §5).

Covers tree invitations and "claim your profile" links. The inviter gets one in-app notice per
expiry date and, if they receive reminder emails for the tree, one email. Nothing is sent to the
person who was invited. An inviter who has left, or may no longer invite, is not told anything.
"""

from __future__ import annotations

import datetime as dt
import logging
import uuid
from collections import defaultdict
from html import escape
from typing import cast
from zoneinfo import ZoneInfo

from sqlalchemy import select
from sqlalchemy.orm import Session, sessionmaker

from app.authz.context import TreeContext, load_tree_context
from app.authz.permissions import Permission
from app.core.config import get_settings
from app.core.db import bind_tree
from app.core.errors import Forbidden, NotFound
from app.models import (
    NotificationDelivery,
    NotificationPreference,
    ProfileClaimInvite,
    Tree,
    TreeInvitation,
    User,
    UserNotification,
)
from app.models.enums import DeliverySource, NotificationChannel, NotificationKind
from app.modules.genealogy import lookup
from app.modules.notifications import channels as ch
from app.modules.notifications import service

log = logging.getLogger("app.notifications")

NOTICE = dt.timedelta(days=3)
Invite = TreeInvitation | ProfileClaimInvite
KIND: dict[type[Invite], NotificationKind] = {
    TreeInvitation: NotificationKind.INVITATION_EXPIRING,
    ProfileClaimInvite: NotificationKind.CLAIM_INVITE_EXPIRING,
}
KINDS = frozenset(KIND.values())

_T = {
    "en": {
        "open": "Your invitation to {who} has not been answered yet. It ends on {date}. You can send it again.",
        "used": "{who} has answered your invitation.",
        "ended": "Your invitation to {who} has ended. You can send a new one.",
        "someone": "a relative",
        "subject": "Your invitation to {who} ends on {date}",
        "button": "Open invitations",
        "claim_button": "Open their page",
        "why": "You get this because you sent the invitation and receive reminder emails for {tree}. Change: {url}",
    },
    "hi": {
        "open": "{who} को भेजे आपके निमंत्रण का जवाब अभी नहीं आया है। यह {date} को समाप्त होगा। आप इसे फिर भेज सकते हैं।",
        "used": "{who} ने आपके निमंत्रण का जवाब दे दिया है।",
        "ended": "{who} को भेजा आपका निमंत्रण समाप्त हो गया है। आप नया भेज सकते हैं।",
        "someone": "एक परिजन",
        "subject": "{who} को भेजा आपका निमंत्रण {date} को समाप्त होगा",
        "button": "निमंत्रण खोलें",
        "claim_button": "उनका पृष्ठ खोलें",
        "why": "यह इसलिए आया क्योंकि निमंत्रण आपने भेजा था और आप {tree} के अनुस्मारक ईमेल लेते हैं। बदलें: {url}",
    },
}


def _open_clauses(model: type[Invite], now: dt.datetime) -> list[object]:
    done = (
        [TreeInvitation.accepted_at]
        if model is TreeInvitation
        else [ProfileClaimInvite.used_at, ProfileClaimInvite.declined_at]
    )
    return [model.revoked_at.is_(None), model.expires_at > now, *(c.is_(None) for c in done)]


def _is_open(inv: Invite, now: dt.datetime) -> bool:
    answered = inv.accepted_at if isinstance(inv, TreeInvitation) else (inv.used_at or inv.declined_at)
    return inv.revoked_at is None and answered is None and inv.expires_at > now


def _still_theirs(ctx: TreeContext, inv: Invite) -> bool:
    """May this member still make this very invitation?"""
    try:
        if isinstance(inv, TreeInvitation):
            ctx.require(Permission.MEMBERS_MANAGE)
            return ctx.branch_scope is None or inv.branch_id == ctx.branch_scope
        ctx.require(Permission.PERSON_WRITE, person_id=inv.person_id)
        return lookup.get_person(ctx, inv.person_id).claimed_by_user_id is None
    except (Forbidden, NotFound):
        return False


# ---------------------------------------------------------------- scheduler
def tick(maker: sessionmaker[Session], now: dt.datetime) -> dict[uuid.UUID, list[str]]:
    """Notices for every invitation inside its last three days; email deliveries by tree."""
    out: dict[uuid.UUID, list[str]] = defaultdict(list)
    due: list[tuple[type[Invite], uuid.UUID, uuid.UUID]] = []
    with maker() as db:  # the invitation tables are read before a tree is known (app/models/rls.py)
        for model in (TreeInvitation, ProfileClaimInvite):
            due += [
                (model, i, t)
                for i, t in db.execute(
                    select(model.id, model.tree_id)
                    .join(Tree, Tree.id == model.tree_id)
                    .where(
                        *_open_clauses(model, now),  # type: ignore[arg-type]
                        model.expires_at <= now + NOTICE,
                        model.expiry_reminded_for.is_distinct_from(model.expires_at),
                        model.created_by.is_not(None),
                        # a guardian's link brings nobody in: the family permissions page shows it (ADR-0051)
                        *([model.for_guardian.is_(False)] if model is ProfileClaimInvite else []),
                        Tree.deleted_at.is_(None),
                    )
                ).all()
            ]
    for model, invite_id, tree_id in due:
        try:
            with maker() as db:
                out[tree_id] += _notify(db, model, invite_id, tree_id, now)
                db.commit()
        except Exception:
            log.exception("invitation reminder failed for %s", invite_id)
    return out


def _notify(
    db: Session, model: type[Invite], invite_id: uuid.UUID, tree_id: uuid.UUID, now: dt.datetime
) -> list[str]:
    bind_tree(db, tree_id)
    inv = cast(
        "Invite | None",
        db.scalar(select(model).where(model.id == invite_id).with_for_update(skip_locked=True)),
    )
    if inv is None or not _is_open(inv, now) or inv.expiry_reminded_for == inv.expires_at:
        return []
    user = db.get(User, inv.created_by) if inv.created_by else None
    if user is None or not user.is_active:
        return []
    try:
        ctx = load_tree_context(db, tree_id, user)
    except NotFound:
        return []
    if not _still_theirs(ctx, inv):
        return []  # looked at again next time, in case the permission comes back
    inv.expiry_reminded_for = inv.expires_at
    db.add(UserNotification(tree_id=tree_id, user_id=user.id, kind=KIND[model], subject_id=inv.id))
    pref = service.get_pref(ctx)
    if not _wants_email(pref):
        return []
    day = _expiry_day(inv, pref)
    exists = db.scalar(
        select(NotificationDelivery.id).where(
            NotificationDelivery.tree_id == tree_id,
            NotificationDelivery.source == DeliverySource.INVITATION,
            NotificationDelivery.subject_id == inv.id,
            NotificationDelivery.occurrence_date == day,
        )
    )
    if exists is not None:
        return []
    d = NotificationDelivery(
        tree_id=tree_id,
        source=DeliverySource.INVITATION,
        subject_id=inv.id,
        user_id=user.id,
        channel=NotificationChannel.EMAIL,
        occurrence_date=day,
        scheduled_for=now,
    )
    db.add(d)
    db.flush()
    return [str(d.id)]


def _wants_email(pref: NotificationPreference | None) -> bool:
    return pref is not None and pref.enabled and NotificationChannel.EMAIL.value in pref.channels


def _expiry_day(inv: Invite, pref: NotificationPreference | None) -> dt.date:
    return inv.expires_at.astimezone(ZoneInfo(pref.timezone if pref else "Asia/Kolkata")).date()


# ---------------------------------------------------------------- words (built when read or sent)
def _who(ctx: TreeContext, inv: Invite, lang: str) -> str:
    if isinstance(inv, TreeInvitation):
        # the invitations page shows this address to the same people
        return inv.email if ctx.has(Permission.MEMBERS_MANAGE) else _T[lang]["someone"]
    visible = lookup.visible_subjects(ctx, [inv.person_id])
    name = visible[inv.person_id].person.preferred_display_name if inv.person_id in visible else None
    return name or _T[lang]["someone"]


def _get(ctx: TreeContext, invite_id: uuid.UUID | None, model: type[Invite]) -> Invite | None:
    if invite_id is None:
        return None
    row = ctx.db.scalar(
        select(model).where(
            model.tree_id == ctx.tree_id, model.id == invite_id, model.created_by == ctx.user_id
        )
    )
    return cast("Invite | None", row)


def _date(day: dt.date, lang: str) -> str:
    from app.modules.notifications.digest import _T as words

    return f"{day.day} {words[lang]['months'][day.month - 1]}"


def notice_text(ctx: TreeContext, n: UserNotification) -> str:
    lang = service.lang_of(ctx.user) if ctx.user else "en"
    model = TreeInvitation if n.kind == NotificationKind.INVITATION_EXPIRING else ProfileClaimInvite
    inv = _get(ctx, n.subject_id, model)
    if inv is None:
        return _T[lang]["ended"].format(who=_T[lang]["someone"])
    now = dt.datetime.now(dt.UTC)
    if _is_open(inv, now):
        state = "open"
    elif inv.revoked_at is None and (
        inv.accepted_at if isinstance(inv, TreeInvitation) else (inv.used_at or inv.declined_at)
    ):
        state = "used"
    else:
        state = "ended"
    date = _date(_expiry_day(inv, service.get_pref(ctx)), lang)
    return _T[lang][state].format(who=_who(ctx, inv, lang), date=date)


def person_for(ctx: TreeContext, n: UserNotification) -> uuid.UUID | None:
    """Whose page a claim-link notice opens (the link is made again there), while it is visible."""
    inv = _get(ctx, n.subject_id, ProfileClaimInvite)
    if not isinstance(inv, ProfileClaimInvite):
        return None
    return inv.person_id if lookup.visible_subjects(ctx, [inv.person_id]) else None


def compose(
    ctx: TreeContext, user: User, pref: NotificationPreference | None, d: NotificationDelivery
) -> ch.OutboundMessage | None:
    """The email, or None when the invitation was answered, cancelled or is no longer theirs."""
    inv = _get(ctx, d.subject_id, TreeInvitation) or _get(ctx, d.subject_id, ProfileClaimInvite)
    now = dt.datetime.now(dt.UTC)
    if inv is None or not _wants_email(pref) or not _is_open(inv, now) or not _still_theirs(ctx, inv):
        return None
    if user.email is None:  # phone-only accounts (ADR-0043)
        raise ch.ProviderError("no_account_email", retryable=False)
    lang = service.lang_of(user)
    t = _T[lang]
    who, date = _who(ctx, inv, lang), _date(_expiry_day(inv, pref), lang)
    base = f"{get_settings().public_base_url}/t/{d.tree_id}"
    if isinstance(inv, TreeInvitation):
        url, button = f"{base}/admin/invitations", t["button"]
    else:
        url, button = f"{base}/people/{inv.person_id}", t["claim_button"]
    line = t["open"].format(who=who, date=date)
    why = t["why"].format(tree=ctx.tree.name, url=f"{base}/reminders")
    html = (
        f'<!doctype html><html lang="{lang}"><body style="font-family:sans-serif;font-size:18px;line-height:1.5;color:#1f1a17">'
        f'<p>{escape(line)}</p><p><a href="{escape(url)}">{escape(button)}</a></p>'
        f'<p style="font-size:15px;color:#555">{escape(why)}</p><p>— Vanshavali</p></body></html>'
    )
    return ch.OutboundMessage(
        channel=d.channel,
        to=user.email,
        subject=" ".join(t["subject"].format(who=who, date=date).split()),
        text="\n\n".join([line, f"{button}: {url}", why, "— Vanshavali"]),
        html=html,
        kind="invitation_expiring",
    )
