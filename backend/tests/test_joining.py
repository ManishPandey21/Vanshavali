"""Joining a family (UX audit of 25 Dec 2026, items 4, 5 and 26): checking a link before asking for an
account, the "waiting for approval" card, and telling a phone-only relative that they are in."""

from __future__ import annotations

import datetime as dt
import json
import logging
import uuid
from pathlib import Path
from typing import Any

import pytest
from sqlalchemy import text

from app.core.config import get_settings
from app.core.ratelimit import get_limiter
from tests.conftest import new_tree, owner_session
from tests.test_onboarding import _accept, _invite, _living, _relative, _remove_me


def _check(client: Any, kind: str, token: str) -> Any:
    return client.post("/invite-links/check", json={"kind": kind, "token": token})


def _state(client: Any, kind: str, token: str) -> str:
    r = _check(client, kind, token)
    assert r.status_code == 200, r.text
    assert set(r.json()) == {"state"}  # one word, whatever the link is
    return str(r.json()["state"])


def _tree_invite(owner: Any, tree_id: str, email: str = "new@example.com") -> dict[str, Any]:
    r = owner.post(f"/trees/{tree_id}/invitations", json={"email": email, "roles": ["VIEWER"]})
    assert r.status_code == 201, r.text
    return dict(r.json())


def _waiting(client: Any) -> list[dict[str, Any]]:
    r = client.get("/me/waiting-requests")
    assert r.status_code == 200, r.text
    return list(r.json())


# ------------------------------------------------------------------ is this link still good?
def test_a_signed_out_visitor_learns_only_whether_a_link_works(owner, tree, make_client):
    t = tree["id"]
    anon = make_client()
    claim = _invite(owner, t, _living(owner, t)["id"]).json()["token"]
    invited = _tree_invite(owner, t)
    assert _state(anon, "profile", claim) == "valid"
    assert _state(anon, "tree", invited["token"]) == "valid"
    # a token only answers for its own kind, and an invented one answers like a used one
    assert _state(anon, "tree", claim) == "used"
    assert _state(anon, "profile", "x" * 43) == "used"
    assert "Iyer" not in _check(anon, "profile", claim).text

    owner.delete(f"/trees/{t}/invitations/{invited['id']}")
    assert _state(anon, "tree", invited["token"]) == "used"
    assert _accept(_relative(make_client), claim).status_code == 201
    assert _state(anon, "profile", claim) == "used"


def test_expired_links_and_links_to_deleted_trees(owner, tree, make_client):
    t = tree["id"]
    anon = make_client()
    claim = _invite(owner, t, _living(owner, t)["id"]).json()["token"]
    invited = _tree_invite(owner, t)["token"]
    with owner_session() as db:
        for table in ("profile_claim_invite", "tree_invitation"):
            db.execute(text(f"UPDATE {table} SET expires_at = now() - interval '1 day'"))
        db.commit()
    assert _state(anon, "profile", claim) == "expired"
    assert _state(anon, "tree", invited) == "expired"
    with owner_session() as db:
        db.execute(text("UPDATE tree SET deleted_at = :n"), {"n": dt.datetime.now(dt.UTC)})
        db.commit()
    assert _state(anon, "profile", claim) == "used"
    assert _state(anon, "tree", invited) == "used"


def test_checking_a_link_does_not_use_it_and_is_rate_limited(owner, tree, make_client):
    t = tree["id"]
    anon = make_client()
    token = _invite(owner, t, _living(owner, t)["id"]).json()["token"]
    assert _check(anon, "other", token).status_code == 422
    assert _check(anon, "profile", "short").status_code == 422
    codes = [_check(anon, "profile", token).status_code for _ in range(70)]  # two windows at most
    assert codes[0] == 200 and 429 in codes
    get_limiter().reset()
    assert _accept(_relative(make_client), token).status_code == 201


# ------------------------------------------------------------------ waiting for approval
def test_a_waiting_relative_sees_who_they_wait_for_and_nothing_else(owner, tree, make_client):
    t = tree["id"]
    rel = _relative(make_client)
    assert _waiting(rel) == []
    _accept(rel, _invite(owner, t, _living(owner, t)["id"]).json()["token"])
    (row,) = _waiting(rel)
    assert set(row) == {"invited_by", "requested_at"} and row["invited_by"] == "Tree Owner"
    # it is theirs alone: neither the owner nor another account sees it
    assert _waiting(owner) == [] and _waiting(_relative(make_client, "Someone Else")) == []
    assert make_client().get("/me/waiting-requests").status_code == 401
    assert rel.get(f"/trees/{t}").status_code == 404 and rel.get("/trees").json() == []


@pytest.mark.parametrize("answer", ["approve", "reject"])
def test_the_card_goes_away_once_answered(owner, tree, make_client, answer):
    t = tree["id"]
    rel = _relative(make_client)
    _accept(rel, _invite(owner, t, _living(owner, t)["id"]).json()["token"])
    claim = owner.get(f"/trees/{t}/claims").json()[0]
    assert owner.post(f"/trees/{t}/claims/{claim['id']}/{answer}", json={}).status_code == 200
    assert _waiting(rel) == []
    if answer == "reject":  # a refused claimant still learns nothing about the tree
        assert rel.get("/trees").json() == [] and rel.get(f"/trees/{t}").status_code == 404


def test_no_card_for_removal_declined_links_or_deleted_trees(owner, tree, make_client):
    t = tree["id"]
    gone = _relative(make_client)
    _remove_me(gone, _invite(owner, t, _living(owner, t)["id"]).json()["token"])
    assert _waiting(gone) == []
    wrong = _relative(make_client, "Wrong Person")
    link = _invite(owner, t, _living(owner, t, "Kamala")["id"]).json()["token"]
    assert wrong.post(f"/claim-invites/{link}/decline").status_code == 200
    assert _waiting(wrong) == []
    rel = _relative(make_client, "Lata Iyer")
    _accept(rel, _invite(owner, t, _living(owner, t, "Lata")["id"]).json()["token"])
    assert len(_waiting(rel)) == 1
    with owner_session() as db:
        db.execute(text("UPDATE tree SET deleted_at = now()"))
        db.commit()
    assert _waiting(rel) == []


def test_requests_in_two_families_are_both_listed(owner, tree, make_client):
    other = make_client()
    other.register(name="Kamala Rao")
    t2 = new_tree(other, "Rao Family")["id"]
    rel = _relative(make_client)
    _accept(rel, _invite(owner, tree["id"], _living(owner, tree["id"])["id"]).json()["token"])
    _accept(rel, _invite(other, t2, _living(other, t2)["id"]).json()["token"])
    assert {w["invited_by"] for w in _waiting(rel)} == {"Tree Owner", "Kamala Rao"}


# ------------------------------------------------------------------ "you're in" by text message
@pytest.fixture
def sms(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> Any:
    s = get_settings()
    monkeypatch.setattr(s, "sms_backend", "mock")
    monkeypatch.setattr(s, "notification_outbox_dir", str(tmp_path))
    return lambda: [
        json.loads(f.read_text(encoding="utf-8")) for f in sorted((tmp_path / "sms").glob("*.json"))
    ]


def _phone_relative(make_client: Any, sms: Any, language: str = "en") -> Any:
    c = make_client()
    r = c.post("/auth/phone/start", json={"phone": "98765 43210", "language": language})
    assert r.status_code == 202, r.text
    body = {
        "challenge": r.json()["challenge"],
        "code": sms()[-1]["text"][:6],
        "display_name": "Meera Iyer",
        "language": language,
    }
    r = c.post("/auth/phone/verify", json=body)
    assert r.status_code == 200, r.text
    return c


def _approve(owner: Any, tree_id: str, rel: Any, answer: str = "approve") -> None:
    token = _invite(owner, tree_id, _living(owner, tree_id)["id"]).json()["token"]
    assert _accept(rel, token).status_code == 201
    claim = next(c for c in owner.get(f"/trees/{tree_id}/claims").json() if c["status"] == "requested")
    r = owner.post(f"/trees/{tree_id}/claims/{claim['id']}/{answer}", json={})
    assert r.status_code == 200, r.text


@pytest.mark.parametrize(("language", "words"), [("en", "was approved"), ("hi", "स्वीकार हो गया")])
def test_a_phone_only_relative_is_texted_on_approval(owner, tree, make_client, sms, language, words):
    rel = _phone_relative(make_client, sms, language)
    before = len(sms())
    _approve(owner, tree["id"], rel)
    (msg,) = sms()[before:]
    assert msg["to"] == "+919876543210" and msg["kind"] == "claim_approved" and words in msg["text"]
    # nothing about the family: no person, no tree, no id
    for secret in ("Meera", "Iyer", tree["name"], tree["id"], "Owner"):
        assert secret not in msg["text"]


def test_a_refused_relative_is_texted_nothing(owner, tree, make_client, sms):
    rel = _phone_relative(make_client, sms)
    before = len(sms())
    _approve(owner, tree["id"], rel, "reject")
    assert len(sms()) == before


def test_an_email_account_gets_an_email_and_no_text(owner, tree, make_client, sms):
    _approve(owner, tree["id"], _relative(make_client))
    assert sms() == []


def test_a_failing_provider_never_stops_the_approval_nor_logs_the_number(
    owner, tree, make_client, sms, monkeypatch, caplog
):
    rel = _phone_relative(make_client, sms)
    monkeypatch.setenv("VSH_NOTIFICATION_MOCK_FAIL", "sms")
    with caplog.at_level(logging.DEBUG):
        _approve(owner, tree["id"], rel)
    assert len(rel.get("/trees").json()) == 1
    assert "9876543210" not in caplog.text


def test_a_number_unproven_for_long_is_not_texted(owner, tree, make_client, sms):
    rel = _phone_relative(make_client, sms)
    before = len(sms())
    with owner_session() as db:
        db.execute(text("UPDATE user_phone SET confirmed_at = now() - interval '3 years'"))
        db.commit()
    _approve(owner, tree["id"], rel)
    assert len(sms()) == before


def test_the_job_ignores_unknown_accounts(sms):
    from app.modules.identity import phone

    phone.deliver_claim_approved(str(uuid.uuid4()))
    assert sms() == []
