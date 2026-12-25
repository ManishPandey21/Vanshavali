"""A claim tells the people it waits for (ADR-0011, amendment of 24 Dec 2026)."""

from __future__ import annotations

from typing import Any

from app.models.enums import NotificationKind
from app.modules.review import notify
from tests.test_onboarding import _accept, _invite, _living, _relative, _remove_me


def _notes(client: Any, tree_id: str) -> list[dict[str, Any]]:
    r = client.get(f"/trees/{tree_id}/inbox")
    assert r.status_code == 200, r.text
    return r.json()["items"]


def _sent(monkeypatch: Any) -> list[dict[str, Any]]:
    sent: list[dict[str, Any]] = []
    from app.core import mailer

    real = mailer.send

    def spy(to: str, subject: str, text: str, html: str, **kw: Any) -> None:
        sent.append({"to": to, "subject": subject, "text": text, "html": html, **kw})
        real(to, subject, text, html, **kw)

    monkeypatch.setattr(mailer, "send", spy)
    return sent


def test_claim_is_announced_to_admins_and_its_approval_to_the_relative(
    owner, tree, member_factory, make_client, monkeypatch
):
    t = tree["id"]
    contrib, viewer = member_factory(["CONTRIBUTOR"]), member_factory(["VIEWER"])
    meera = _living(owner, t)
    rel = _relative(make_client)
    sent = _sent(monkeypatch)
    assert _accept(rel, _invite(owner, t, meera["id"]).json()["token"]).status_code == 201

    (note,) = [n for n in _notes(owner, t) if n["kind"] == "claim_waiting"]
    assert note["text"] == "Meera Iyer says the profile of Meera Iyer is theirs. Please look at the request."
    # only those who can decide are told, and only they learn who asked
    assert not [n for c in (contrib, viewer) for n in _notes(c, t) if n["kind"].startswith("claim_")]
    waiting = [m for m in sent if m["kind"] == "claim_waiting"]
    assert len(waiting) == 1 and f"/t/{t}/admin/claims" in waiting[0]["text"]
    assert "Meera" not in waiting[0]["text"] + waiting[0]["html"] + waiting[0]["subject"]
    assert tree["name"] not in waiting[0]["text"]

    claim = owner.get(f"/trees/{t}/claims").json()[0]
    assert owner.post(f"/trees/{t}/claims/{claim['id']}/approve", json={}).status_code == 200
    (yes,) = _notes(rel, t)
    assert yes["kind"] == "claim_approved" and "Meera Iyer" in yes["text"]
    assert [m["kind"] for m in sent][-1] == "claim_approved"
    assert rel.patch("/auth/me", json={"preferred_language": "hi"}).status_code == 200
    assert _notes(rel, t)[0]["text"] == "आपका अनुरोध स्वीकार हुआ। Meera Iyer की प्रोफ़ाइल अब आपकी है।"


def test_a_rejected_claim_tells_the_relative_nothing_about_the_tree(owner, tree, make_client, monkeypatch):
    t = tree["id"]
    rel = _relative(make_client)
    _accept(rel, _invite(owner, t, _living(owner, t)["id"]).json()["token"])
    sent = _sent(monkeypatch)
    claim = owner.get(f"/trees/{t}/claims").json()[0]
    assert owner.post(f"/trees/{t}/claims/{claim['id']}/reject", json={}).status_code == 200
    assert sent == []
    assert rel.get(f"/trees/{t}/inbox").status_code == 404


def test_removal_request_is_worded_apart(owner, tree, make_client):
    t = tree["id"]
    _remove_me(_relative(make_client), _invite(owner, t, _living(owner, t)["id"]).json()["token"])
    (note,) = [n for n in _notes(owner, t) if n["kind"] == "claim_waiting"]
    assert note["text"] == "Meera Iyer asked to be removed from the tree. Please look at the request."


def test_an_owner_linking_themselves_is_not_notified(owner, tree, monkeypatch):
    t = tree["id"]
    sent = _sent(monkeypatch)
    me = _living(owner, t, "Owner")
    claim = owner.post(f"/trees/{t}/people/{me['id']}/claims", json={}).json()
    assert owner.post(f"/trees/{t}/claims/{claim['id']}/approve", json={}).status_code == 200
    assert _notes(owner, t) == [] and sent == []


def test_every_notice_is_written_in_both_languages():
    kinds = set(NotificationKind) - notify.INVITE_KINDS
    assert set(notify.TEXT) == kinds and set(notify.TEXT_HI) == kinds
