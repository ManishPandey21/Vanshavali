"""The weekly family letter, the "all family dates" switch and inviter reminders (ADR-0046)."""

from __future__ import annotations

import datetime as dt
from email import message_from_bytes
from pathlib import Path
from typing import Any

import pytest
from sqlalchemy import select, text

from app.core.config import get_settings
from app.core.security import sign_payload
from app.models import NotificationDelivery, TreeInvitation
from app.models.enums import DeliverySource, NotificationChannel
from app.modules.notifications import channels, schedule
from app.modules.notifications.service import tick
from tests.conftest import new_tree, owner_session
from tests.doc_fixtures import unique_png
from tests.helpers import create_person, exact, link
from tests.mail import all_mail, latest_mail
from tests.test_life_events import life_event
from tests.test_reminders import (
    TZ,
    birth_event_id,
    birth_on,
    day_in,
    fire_at,
    mock_sms,  # noqa: F401 - fixture
    outbox,
    remind,
    verified_phone,
)

MIN = dt.timedelta(minutes=1)


def living(client: Any, tid: str, given: str, on: dt.date, year: int = 1980, **kw: Any) -> dict[str, Any]:
    return create_person(client, tid, given, status="living", **birth_on(on, year), **kw)


def rows(source: DeliverySource) -> list[NotificationDelivery]:
    with owner_session() as db:
        return list(
            db.scalars(
                select(NotificationDelivery)
                .where(NotificationDelivery.source == source)
                .order_by(NotificationDelivery.created_at)
            )
        )


def subjects(client: Any, kind: str = "reminder") -> list[str]:
    return [m["subject"] for m in all_mail(client.user["email"]) if m["kind"] == kind]


def switch(client: Any, tid: str, on: bool = True, **body: Any) -> Any:
    return client.put(f"/trees/{tid}/all-reminders", json={"on": on, **body})


def letter_on(client: Any, tid: str, **body: Any) -> dict[str, Any]:
    r = client.put(f"/trees/{tid}/digest", json={"enabled": True, **body})
    assert r.status_code == 200, r.text
    return r.json()


def when(value: str) -> dt.datetime:
    return dt.datetime.fromisoformat(value)


def photo(client: Any, tid: str, n: int, level: str = "TREE_MEMBERS") -> None:
    r = client.post(
        f"/trees/{tid}/documents",
        data={"category": "photo", "title": f"Photo {n}", "privacy_level": level},
        files={"file": ("p.png", unique_png(n, "Family photo"), "image/png")},
    )
    assert r.status_code == 201, r.text


def _items(preview: dict[str, Any], kind: str) -> list[str]:
    return next((s["items"] for s in preview["sections"] if s["kind"] == kind), [])


# ---------------------------------------------------------------- schedule
def test_next_daily_and_weekly_times():
    thursday = dt.datetime(2026, 12, 24, 3, 0, tzinfo=dt.UTC)  # 08:30 in India
    assert schedule.next_daily(8, TZ, thursday) == dt.datetime(2026, 12, 25, 2, 30, tzinfo=dt.UTC)
    assert schedule.next_daily(9, TZ, thursday) == dt.datetime(2026, 12, 24, 3, 30, tzinfo=dt.UTC)
    assert schedule.next_weekly(6, 8, TZ, thursday) == dt.datetime(2026, 12, 27, 2, 30, tzinfo=dt.UTC)
    # the same weekday with the hour already past is next week
    assert schedule.next_weekly(3, 8, TZ, thursday) == dt.datetime(2026, 12, 31, 2, 30, tzinfo=dt.UTC)


# ---------------------------------------------------------------- one switch for every date
def test_all_dates_switch_covers_present_and_future_relatives(owner, tree):
    tid = tree["id"]
    occ = day_in(5)
    living(owner, tid, "Asha", occ)
    off = owner.get(f"/trees/{tid}/all-reminders").json()
    assert off["on"] is False and off["dates"] == 1
    tick(now=fire_at(occ) - dt.timedelta(days=1))
    assert rows(DeliverySource.ALL_DATES) == []  # nobody is sent anything until they ask

    on = switch(owner, tid, timezone=TZ).json()
    assert on["on"] is True and on["channels"] == ["email"] and on["lead_days"] == [0]
    up = owner.get(f"/trees/{tid}/reminders/upcoming?days=30").json()
    assert [u["covered"] for u in up] == [True] and up[0]["reminder_id"] is None
    # someone added later is covered without another choice; their barsi too
    create_person(
        owner,
        tid,
        "Kamla",
        death={"date": exact(2001, occ.month, occ.day)},
        birth={"date": exact(1930, 1, 2)},
    )
    tick(now=fire_at(occ) + MIN)
    assert sorted(subjects(owner)) == [
        "Reminder: Asha Iyer's birthday — today",
        "Reminder: Remembering Kamla Iyer — today",
    ]
    tick(now=fire_at(occ) + 2 * MIN)
    tick(now=fire_at(occ) + dt.timedelta(days=1))
    assert len(subjects(owner)) == 2
    history = owner.get(f"/trees/{tid}/notifications").json()["items"]
    assert {h["label"] for h in history} == {"Asha Iyer's birthday", "Remembering Kamla Iyer"}
    assert {h["source"] for h in history} == {"all_dates"}


def test_an_individual_reminder_wins_and_can_leave_one_date_out(owner, tree):
    tid = tree["id"]
    occ = day_in(5)
    a, b = living(owner, tid, "Asha", occ), living(owner, tid, "Bela", occ)
    switch(owner, tid)
    remind(owner, tid, birth_event_id(owner, tid, a["id"]))
    quiet = remind(owner, tid, birth_event_id(owner, tid, b["id"])).json()
    owner.patch(f"/trees/{tid}/reminders/{quiet['id']}", json={"active": False})
    tick(now=fire_at(occ) + MIN)
    assert subjects(owner) == ["Reminder: Asha Iyer's birthday — today"]
    assert rows(DeliverySource.ALL_DATES) == []


def test_lead_days_pause_and_switching_off(owner, tree):
    tid = tree["id"]
    occ = day_in(10)
    living(owner, tid, "Asha", occ)
    assert switch(owner, tid, lead_days=[0, 7]).json()["lead_days"] == [0, 7]
    tick(now=fire_at(occ, 7) + MIN)
    assert subjects(owner) == ["Reminder: Asha Iyer's birthday — in 7 days"]
    pref = owner.get(f"/trees/{tid}/notification-preferences").json()
    pref.pop("exists")
    owner.put(f"/trees/{tid}/notification-preferences", json={**pref, "enabled": False})
    assert owner.get(f"/trees/{tid}/all-reminders").json()["on"] is False
    tick(now=fire_at(occ) + MIN)
    assert len(subjects(owner)) == 1
    switch(owner, tid)
    assert switch(owner, tid, on=False).json()["on"] is False
    tick(now=fire_at(occ) + 2 * MIN)
    assert len(subjects(owner)) == 1


def test_hidden_dates_leave_no_trace_for_a_viewer(owner, tree, member_factory):
    tid = tree["id"]
    occ = day_in(5)
    living(owner, tid, "Asha", occ)  # full birth date of a living person: admins only by default
    viewer = member_factory(["VIEWER"])
    assert switch(viewer, tid).json() == {
        "on": True,
        "dates": 0,
        "channels": ["email"],
        "lead_days": [0],
        "send_hour": 8,
        "timezone": "Asia/Kolkata",
    }
    tick(now=fire_at(occ) + MIN)
    assert subjects(viewer) == []
    # not even a "cancelled" row, which would tell them the day
    assert viewer.get(f"/trees/{tid}/notifications").json()["items"] == []
    # one member's switch is their own
    assert owner.get(f"/trees/{tid}/all-reminders").json()["on"] is False


def test_painful_or_puzzling_dates_are_not_sent_unasked(owner, tree):
    tid = tree["id"]
    occ = day_in(5)
    create_person(owner, tid, "Kamla", **birth_on(occ, 1930))  # has died: no birthday greeting
    ram, sita = (create_person(owner, tid, n, status="living") for n in ("Ram", "Sita"))
    gopal = create_person(owner, tid, "Gopal", status="living")
    link(owner, tid, ram["id"], sita["id"], "spouse")
    kamala = create_person(owner, tid, "Kamala")
    link(owner, tid, gopal["id"], kamala["id"], "spouse")
    wedding = {"category": "marriage", "date": exact(2001, occ.month, occ.day)}
    life_event(owner, tid, ram["id"], **wedding)
    life_event(owner, tid, gopal["id"], **wedding)  # his wife has died
    assert switch(owner, tid).json()["dates"] == 1
    tick(now=fire_at(occ) + MIN)
    assert len(subjects(owner)) == 1 and "Ram Iyer" in subjects(owner)[0]


def test_a_member_who_left_loses_the_opt_ins(owner, tree, member_factory):
    tid = tree["id"]
    member = member_factory(["VIEWER"])
    switch(member, tid)
    letter_on(member, tid)
    mid = next(
        m["id"] for m in owner.get(f"/trees/{tid}/members").json() if m["user_id"] == member.user["id"]
    )
    assert owner.delete(f"/trees/{tid}/members/{mid}").status_code == 200
    tick(now=dt.datetime.now(dt.UTC) + dt.timedelta(days=8))
    assert rows(DeliverySource.ALL_DATES) == rows(DeliverySource.DIGEST) == []
    with owner_session() as db:
        left = db.execute(text("SELECT remind_all, digest_enabled FROM notification_preference")).all()
    assert left in ([], [(False, False)])


# ---------------------------------------------------------------- the weekly letter
def test_letter_is_off_by_default_and_tells_the_weeks_news_once(owner, tree, member_factory):
    tid = tree["id"]
    member = member_factory(["CONTRIBUTOR"], name="Meera")
    assert owner.get(f"/trees/{tid}/digest").json()["enabled"] is False
    letter = letter_on(owner, tid, weekday=6)
    assert letter["enabled"] and letter["channels"] == ["email"] and when(letter["next_at"]).weekday() == 6
    # asking for the letter does not switch reminders on
    assert owner.get(f"/trees/{tid}/all-reminders").json()["on"] is False
    assert owner.get(f"/trees/{tid}/reminders").json() == []

    at = when(letter["next_at"])
    today = at.date()
    living(owner, tid, "Asha", today + dt.timedelta(days=2), year=1980)
    create_person(owner, tid, "Kamla", death={"date": exact(2001, *_md(today + dt.timedelta(days=9)))})
    create_person(member, tid, "Bhola", birth={"date": exact(1931, 1, 2)})
    photo(member, tid, 1)
    photo(member, tid, 2)
    preview = owner.get(f"/trees/{tid}/digest/preview").json()
    assert preview["nothing_to_say"] is False
    assert _items(preview, "people") == ["Bhola Iyer"]  # not the two people the owner added
    assert _items(preview, "photos") == ["Meera added 2 photos"]
    assert _items(preview, "members") == ["Meera"]
    assert preview["question"]["text"].endswith("?")
    hindi = owner.get(f"/trees/{tid}/digest/preview?lang=hi").json()
    assert _items(hindi, "photos") == ["Meera ने 2 तस्वीरें जोड़ीं"]
    assert all_mail(owner.user["email"])[-1]["kind"] != "digest"  # a preview sends nothing

    with owner_session() as db:  # these all happened within the week before the letter
        for table in ("person", "document", "tree_membership"):
            db.execute(text(f"UPDATE {table} SET created_at = :a"), {"a": at - dt.timedelta(days=1)})
        db.commit()
    tick(now=at + MIN)
    mail = latest_mail(owner.user["email"], "digest")
    assert mail["subject"] == "This week in Iyer Family"
    assert "Bhola Iyer" in mail["text"] and "Meera added 2 photos" in mail["text"]
    assert "<img" not in mail["html"]
    tick(now=at + 2 * MIN)
    assert len(subjects(owner, "digest")) == 1
    assert [d.status.value for d in rows(DeliverySource.DIGEST)] == ["sent"]
    assert when(owner.get(f"/trees/{tid}/digest").json()["next_at"]) == at + dt.timedelta(days=7)
    # nobody else was sent one
    assert subjects(member, "digest") == []


def test_a_reminder_set_after_the_letter_is_sent(owner, tree):
    tid = tree["id"]
    letter_on(owner, tid)
    occ = day_in(5)
    p = living(owner, tid, "Asha", occ)
    remind(owner, tid, birth_event_id(owner, tid, p["id"]))
    tick(now=fire_at(occ) + MIN)
    assert subjects(owner) == ["Reminder: Asha Iyer's birthday — today"]


def _md(d: dt.date) -> tuple[int, int]:
    return d.month, d.day


def test_letter_lists_dates_of_this_and_next_week(owner, tree):
    tid = tree["id"]
    today = dt.datetime.now(schedule.ZoneInfo(TZ)).date()
    living(owner, tid, "Asha", today, year=today.year - 40)
    living(owner, tid, "Bela", today + dt.timedelta(days=13), year=1980)
    living(owner, tid, "Chitra", today + dt.timedelta(days=14), year=1980)
    p = owner.get(f"/trees/{tid}/digest/preview").json()
    this_week, next_week = _items(p, "this_week"), _items(p, "next_week")
    assert len(this_week) == 1 and this_week[0].startswith("Today (") and "(40 years)" in this_week[0]
    assert len(next_week) == 1 and "Bela Iyer's birthday" in next_week[0]


def test_a_quiet_week_sends_nothing(owner, tree):
    tid = tree["id"]
    create_person(owner, tid, "Kamla")  # leaves an open question, which alone is not news
    letter = letter_on(owner, tid)
    preview = owner.get(f"/trees/{tid}/digest/preview").json()
    assert preview["nothing_to_say"] is True and preview["question"] is not None
    tick(now=when(letter["next_at"]) + MIN)
    assert subjects(owner, "digest") == []
    assert [(d.status.value, d.cancelled_reason) for d in rows(DeliverySource.DIGEST)] == [
        ("cancelled", "nothing_to_say")
    ]


def test_a_letter_missed_by_days_is_not_sent_late(owner, tree):
    letter = letter_on(owner, tree["id"])
    tick(now=when(letter["next_at"]) + dt.timedelta(days=3))
    assert rows(DeliverySource.DIGEST) == []


def test_letter_never_says_more_than_the_member_may_see(owner, tree, member_factory, make_client):
    tid = tree["id"]
    viewer = member_factory(["VIEWER"])
    today = dt.datetime.now(schedule.ZoneInfo(TZ)).date()
    living(owner, tid, "Asha", today + dt.timedelta(days=1))  # date hidden from a viewer
    hidden = create_person(owner, tid, "Secret", privacy_level="PRIVATE_TREE_ADMINS")
    photo(owner, tid, 1, "ONLY_ME")
    p = viewer.get(f"/trees/{tid}/digest/preview").json()
    assert _items(p, "this_week") == [] and _items(p, "photos") == []
    assert _items(p, "people") == ["Asha Iyer"]
    assert "Secret" not in str(p) and hidden["id"] not in str(p)
    # a hidden fact is not asked for as if it were missing
    assert p["question"] is None or "Asha" not in p["question"]["text"]
    # another tree's news never appears
    other = make_client()
    other.register()
    foreign = new_tree(other, "Other family")
    create_person(other, foreign["id"], "Stranger")
    assert "Stranger" not in str(viewer.get(f"/trees/{tid}/digest/preview").json())
    assert other.get(f"/trees/{tid}/digest/preview").status_code == 404
    assert other.put(f"/trees/{tid}/digest", json={"enabled": True}).status_code == 404
    assert other.put(f"/trees/{tid}/all-reminders", json={"on": True}).status_code == 404


def test_a_question_is_not_asked_about_a_private_event(owner, tree, member_factory):
    tid = tree["id"]
    p = create_person(owner, tid, "Kamla", **birth_on(dt.date(1930, 2, 3), 1930))
    with owner_session() as db:
        db.execute(text("UPDATE event SET privacy_level = 'PRIVATE_TREE_ADMINS'"))
        db.commit()
    viewer = member_factory(["VIEWER"])
    assert viewer.get(f"/trees/{tid}/people/{p['id']}").json()["birth"] is None
    assert viewer.get(f"/trees/{tid}/digest/preview").json()["question"] is None


def test_never_asks_when_someone_died_unless_the_family_recorded_it(owner, tree):
    tid = tree["id"]
    create_person(owner, tid, "Bhola", status="unknown", birth={"date": exact(1900, 1, 2)})
    question = owner.get(f"/trees/{tid}/digest/preview").json()["question"]
    assert question["text"] == "Where was Bhola Iyer born?"


# ---------------------------------------------------------------- unsubscribe
def _sent_letter(owner: Any, member: Any, tid: str) -> dict[str, Any]:
    letter = letter_on(owner, tid)
    at = when(letter["next_at"])
    create_person(member, tid, "Bhola")
    with owner_session() as db:
        db.execute(text("UPDATE person SET created_at = :a"), {"a": at - dt.timedelta(days=1)})
        db.commit()
    tick(now=at + MIN)
    return latest_mail(owner.user["email"], "digest")


def test_one_click_unsubscribe_without_signing_in(owner, tree, member_factory, make_client):
    tid = tree["id"]
    member = member_factory(["CONTRIBUTOR"])
    mail = _sent_letter(owner, member, tid)
    letter_on(member, tid)
    # RFC 8058 headers survive on one line each, with a plain (not encoded) address
    eml = sorted(Path(get_settings().mail_file_dir).glob("*.eml"))[-1].read_bytes()
    assert (
        b"List-Unsubscribe-Post: List-Unsubscribe=One-Click" in eml
        and b"=?utf-8?" not in eml.split(b"\n\n")[0]
    )
    header = str(message_from_bytes(eml)["List-Unsubscribe"]).strip()
    token = header.strip("<>").rsplit("/", 1)[1]
    assert f"/unsubscribe#{token}" in mail["text"]

    nobody = make_client()
    # opening the address (a link scanner, an old mail program) changes nothing
    r = nobody.client.get(f"/api/v1/digest/unsubscribe/{token}", follow_redirects=False)
    assert r.status_code == 303 and r.headers["location"].endswith(f"/unsubscribe#{token}")
    assert owner.get(f"/trees/{tid}/digest").json()["enabled"] is True
    # posting to it does, with no session or CSRF header, and again without harm
    for _ in range(2):
        r = nobody.client.post(f"/api/v1/digest/unsubscribe/{token}", data={"List-Unsubscribe": "One-Click"})
        assert r.status_code == 200 and r.json() == {"tree_id": tid}
        assert "set-cookie" not in r.headers
    assert owner.get(f"/trees/{tid}/digest").json()["enabled"] is False
    assert member.get(f"/trees/{tid}/digest").json()["enabled"] is True  # only the one it was made for
    assert nobody.get(f"/trees/{tid}/digest").status_code == 401  # and it opens nothing


def test_unsubscribe_refuses_forged_expired_and_borrowed_tokens(owner, tree, make_client):
    tid, uid = tree["id"], owner.user["id"]
    letter_on(owner, tid)
    claims = {"p": "digest-off", "t": tid.replace("-", ""), "u": uid.replace("-", "")}
    good = sign_payload(claims, 60)
    bad = [
        good[:-4] + ("AAAA" if good[-4:] != "AAAA" else "BBBB"),
        sign_payload(claims, -10),  # expired
        sign_payload({**claims, "p": "dl"}, 60),  # a token made for something else
        sign_payload({"p": "digest-off", "t": "not-a-tree", "u": claims["u"]}, 60),
        "x" * 40,
    ]
    nobody = make_client()
    for token in bad:
        assert nobody.post(f"/digest/unsubscribe/{token}").status_code == 404, token
    assert owner.get(f"/trees/{tid}/digest").json()["enabled"] is True


# ---------------------------------------------------------------- channels
def test_whatsapp_letter_carries_counts_but_no_names(owner, tree, member_factory, mock_sms):  # noqa: F811
    tid = tree["id"]
    r = owner.put(f"/trees/{tid}/digest", json={"enabled": True, "channels": ["whatsapp"]})
    assert r.status_code == 422 and r.json()["error"]["code"] == "contact_not_verified"
    r = owner.put(f"/trees/{tid}/digest", json={"enabled": True, "channels": ["sms"]})
    assert r.status_code == 422  # email or WhatsApp only
    verified_phone(owner, "whatsapp")
    letter = letter_on(owner, tid, channels=["whatsapp"])
    member = member_factory(["CONTRIBUTOR"], name="Meera")
    create_person(member, tid, "Bhola")
    at = when(letter["next_at"])
    with owner_session() as db:
        for table in ("person", "tree_membership"):
            db.execute(text(f"UPDATE {table} SET created_at = :a"), {"a": at - dt.timedelta(days=1)})
        db.commit()
    tick(now=at + MIN)
    message = outbox("whatsapp")[-1]
    assert "1 new person" in message["text"] and "/reminders" in message["text"]
    for private in ("Bhola", "Meera", "Iyer"):
        assert private not in message["text"]


def test_a_channel_without_working_settings_is_not_offered(owner, monkeypatch):
    s = get_settings()
    monkeypatch.setattr(s, "sms_backend", "twilio")
    monkeypatch.setattr(s, "whatsapp_backend", "meta")
    assert channels.channel_available(NotificationChannel.EMAIL)
    assert owner.get("/notification-channels").json() == {"email": True, "sms": False, "whatsapp": False}
    monkeypatch.setattr(s, "whatsapp_meta_token", "t")
    monkeypatch.setattr(s, "whatsapp_meta_phone_number_id", "1")
    assert owner.get("/notification-channels").json()["whatsapp"] is True


# ---------------------------------------------------------------- the inviter
def _invite(client: Any, tid: str, email: str = "bua@example.com") -> dict[str, Any]:
    r = client.post(f"/trees/{tid}/invitations", json={"email": email, "roles": ["VIEWER"]})
    assert r.status_code == 201, r.text
    return r.json()


def inbox(client: Any, tid: str) -> list[dict[str, Any]]:
    return client.get(f"/trees/{tid}/inbox").json()["items"]


def test_inviter_is_told_once_three_days_before(owner, tree):
    tid = tree["id"]
    inv = _invite(owner, tid)
    ends = when(inv["expires_at"])
    tick(now=ends - dt.timedelta(days=3, minutes=5))
    assert inbox(owner, tid) == []
    tick(now=ends - dt.timedelta(days=3) + MIN)
    tick(now=ends - dt.timedelta(days=2))
    notes = inbox(owner, tid)
    assert [n["kind"] for n in notes] == ["invitation_expiring"]
    assert "bua@example.com" in notes[0]["text"] and "send it again" in notes[0]["text"]
    assert subjects(owner, "invitation_expiring") == []  # no reminder emails chosen: in the app only
    # an invitation renewed later is a new date, so one new notice
    with owner_session() as db:
        db.execute(text("UPDATE tree_invitation SET expires_at = expires_at + interval '14 days'"))
        db.commit()
    tick(now=ends + dt.timedelta(days=5))
    assert len(inbox(owner, tid)) == 1
    tick(now=ends + dt.timedelta(days=12))
    assert len(inbox(owner, tid)) == 2


def test_inviter_with_reminder_emails_also_gets_one_email(owner, tree):
    tid = tree["id"]
    switch(owner, tid)
    inv = _invite(owner, tid)
    tick(now=when(inv["expires_at"]) - dt.timedelta(days=2))
    tick(now=when(inv["expires_at"]) - dt.timedelta(days=1))
    mails = [m for m in all_mail(owner.user["email"]) if m["kind"] == "invitation_expiring"]
    assert len(mails) == 1 and f"/t/{tid}/admin/invitations" in mails[0]["text"]
    # the person invited got the invitation itself, never a reminder
    assert {m["kind"] for m in all_mail("bua@example.com")} == {"tree_invitation"}


@pytest.mark.parametrize("change", ["accepted_at", "revoked_at"])
def test_no_reminder_for_a_closed_invitation(owner, tree, change):
    tid = tree["id"]
    inv = _invite(owner, tid)
    with owner_session() as db:
        db.execute(text(f"UPDATE tree_invitation SET {change} = now()"))
        db.commit()
    tick(now=when(inv["expires_at"]) - dt.timedelta(days=2))
    assert inbox(owner, tid) == []


def test_no_reminder_once_the_inviter_may_not_invite(owner, tree, member_factory):
    tid = tree["id"]
    admin = member_factory(["FAMILY_ADMIN"])
    inv = _invite(admin, tid)
    with owner_session() as db:
        db.execute(
            text("UPDATE tree_membership SET roles = '{VIEWER}' WHERE user_id = :u"), {"u": admin.user["id"]}
        )
        db.commit()
    tick(now=when(inv["expires_at"]) - dt.timedelta(days=2))
    assert inbox(admin, tid) == [] and inbox(owner, tid) == []
    with owner_session() as db:
        assert db.scalar(select(TreeInvitation)).expiry_reminded_for is None


def test_claim_link_reminder_names_the_person_and_opens_their_page(owner, tree, member_factory):
    tid = tree["id"]
    contributor = member_factory(["CONTRIBUTOR"])
    asha = create_person(contributor, tid, "Asha", status="living")
    r = contributor.post(f"/trees/{tid}/people/{asha['id']}/claim-invites", json={"offered_role": "VIEWER"})
    assert r.status_code == 201, r.text
    tick(now=when(r.json()["expires_at"]) - dt.timedelta(days=2))
    notes = inbox(contributor, tid)
    assert [n["kind"] for n in notes] == ["claim_invite_expiring"]
    assert "Asha Iyer" in notes[0]["text"] and notes[0]["subject_id"] == asha["id"]
    assert inbox(owner, tid) == []
    # once the profile is hidden from the inviter, neither the name nor the page is given
    r = owner.put(f"/trees/{tid}/people/{asha['id']}/privacy", json={"privacy_level": "PRIVATE_TREE_ADMINS"})
    assert r.status_code == 200, r.text
    note = inbox(contributor, tid)[0]
    assert "Asha" not in note["text"] and note["subject_id"] is None
