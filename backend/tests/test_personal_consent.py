"""The personal-data notice, optional permissions, withdrawal and guardians' consent (ADR-0051)."""

from __future__ import annotations

import datetime as dt
import hashlib
import uuid
from typing import Any

import pytest
from sqlalchemy import select, text

from app.core.db import get_sessionmaker
from app.models import User, UserConsent
from tests.conftest import attest, join_tree, new_tree
from tests.doc_fixtures import unique_png, upload
from tests.helpers import create_person, exact, link

ALL = ["contact", "birth_details", "community", "photo", "messages"]


def _notice(client: Any, lang: str = "en") -> dict[str, Any]:
    return client.get(f"/consent-notice?lang={lang}").json()


def _give(client: Any, purposes: list[str], lang: str = "en", **over: Any) -> Any:
    n = _notice(client, lang)
    body = {"version": n["version"], "language": lang, "accept": True, "purposes": purposes, **over}
    return client.post("/me/consents", json=body)


def _switch(client: Any, purpose: str, allow: bool) -> Any:
    return client.put(
        f"/me/consents/{purpose}",
        json={"version": _notice(client)["version"], "language": "en", "allow": allow},
    )


def _state(client: Any) -> str:
    return client.get("/auth/me").json()["consent_state"]


def _new(make_client: Any, **kw: Any) -> Any:
    c = make_client()
    c.register(**kw)
    return c


def _person(client: Any, tree_id: str, given: str, **kw: Any) -> dict[str, Any]:
    return create_person(client, tree_id, given, status="living", **kw)


def _born(years: int) -> dict[str, Any]:
    return {"birth": {"date": exact(dt.date.today().year - years, 1, 15)}}


def _child(client: Any, tree_id: str, given: str = "Anaya", **kw: Any) -> dict[str, Any]:
    return _person(client, tree_id, given, **_born(7), **kw)


def _get(client: Any, tree_id: str, pid: str) -> dict[str, Any]:
    r = client.get(f"/trees/{tree_id}/people/{pid}")
    assert r.status_code == 200, r.text
    return r.json()


# ------------------------------------------------------------------ the notice
def test_notice_is_the_owners_wording_in_both_languages(client):
    en, hi = _notice(client), _notice(client, "hi")
    assert en["title"] == "Consent to Personal Data Processing"
    assert hi["title"] == "व्यक्तिगत जानकारी के उपयोग हेतु सहमति"
    assert len(en["paragraphs"]) == len(hi["paragraphs"]) == 5
    assert en["paragraphs"][0].startswith("I voluntarily consent to Vanshavali collecting, storing")
    assert en["accept_label"].startswith("I have read and understood the above consent notice")
    assert hi["accept_label"].startswith("मैंने उपरोक्त सहमति सूचना पढ़ और समझ ली है")
    assert [o["purpose"] for o in en["options"]] == [o["purpose"] for o in hi["options"]] == ALL
    assert _notice(client, "ta")["language"] == "en"


def test_a_new_account_must_answer_before_any_tree(make_client):
    c = _new(make_client, consent=False)
    assert _state(c) == "required"
    r = c.post("/trees", json={"name": "Too early"})
    assert (r.status_code, r.json()["error"]["code"]) == (403, "consent_required")
    # the account itself, its consents and its closing stay reachable
    assert c.get("/me/consents").json() == {
        "state": "required",
        "allowed": [],
        "history": [],
        "tree_statements": [],
        "children": [],
    }
    assert _give(c, []).status_code == 200
    assert _state(c) == "given"
    assert c.post("/trees", json={"name": "Now"}).status_code == 201


def test_joining_a_tree_does_not_get_around_the_notice(owner, tree, make_client):
    c = _new(make_client, consent=False)
    inv = owner.post(
        f"/trees/{tree['id']}/invitations", json={"email": c.user["email"], "roles": ["FAMILY_ADMIN"]}
    ).json()
    assert c.post(f"/invitations/{inv['token']}/accept").status_code == 200
    for path in ("", "/people", "/chart", "/attestation"):
        r = c.get(f"/trees/{tree['id']}{path}")
        assert r.status_code in (403, 404), path
        if r.status_code == 403:
            assert r.json()["error"]["code"] == "consent_required"


def test_consent_needs_the_tick_the_current_wording_and_a_known_language(make_client):
    c = _new(make_client, consent=False)
    assert _give(c, [], accept=False).json()["error"]["code"] == "consent_not_given"
    r = _give(c, [], version="2020-01-v1")
    assert (r.status_code, r.json()["error"]["code"]) == (409, "statement_outdated")
    assert _give(c, [], language="ta").json()["error"]["code"] == "unsupported_language"
    assert _give(c, ["marketing"]).status_code == 422
    assert _state(c) == "required"


def test_the_record_keeps_the_wording_language_version_and_time(make_client):
    c = _new(make_client, consent=False)
    n = _notice(c, "hi")
    got = _give(c, ["photo"], "hi").json()
    core = next(h for h in got["history"] if h["purpose"] == "core")
    assert core["language"] == "hi" and core["notice_version"] == n["version"]
    for part in (n["title"], *n["paragraphs"], n["accept_label"]):
        assert part in core["wording"]
    photo = next(h for h in got["history"] if h["purpose"] == "photo")
    assert n["options"][3]["text"] in photo["wording"]
    with get_sessionmaker()() as db:
        row = db.scalar(select(UserConsent).where(UserConsent.id == uuid.UUID(core["id"])))
        assert row.wording_sha256 == hashlib.sha256(core["wording"].encode()).hexdigest()
        assert str(row.user_id) == c.user["id"] and row.granted_at is not None


def test_nothing_is_allowed_that_was_not_ticked(make_client):
    c = _new(make_client, consent=False)
    assert _give(c, []).json()["allowed"] == []
    assert _give(c, ["contact"]).json()["allowed"] == ["contact"]
    # answering again without the tick takes it back
    assert _give(c, []).json()["allowed"] == []


def test_answering_twice_adds_no_second_record(make_client):
    c = _new(make_client)
    before = len(c.get("/me/consents").json()["history"])
    assert _give(c, ALL).status_code == 200
    assert len(c.get("/me/consents").json()["history"]) == before


# ------------------------------------------------------------------ existing members, new wording
def _predates(client: Any) -> None:
    with get_sessionmaker()() as db:
        db.get(User, uuid.UUID(client.user["id"])).predates_notice = True
        db.commit()


def test_existing_members_are_asked_but_not_locked_out(make_client):
    c = _new(make_client, consent=False)
    _predates(c)
    assert _state(c) == "due"
    t = new_tree(c, "Older family")
    assert c.get(f"/trees/{t['id']}/people").status_code == 200
    _give(c, [])
    assert _state(c) == "given"


def test_an_existing_member_who_has_not_answered_keeps_their_profile_as_it_was(owner, tree, member_factory):
    m = member_factory(["CONTRIBUTOR"])
    pid = _claimed(owner, tree, m)
    with get_sessionmaker()() as db:
        db.execute(text("DELETE FROM user_consent WHERE user_id = :u"), {"u": m.user["id"]})
        db.commit()
    _predates(m)
    other = member_factory(["VIEWER"], name="Other")
    assert "birth_date_full" not in _get(other, tree["id"], pid)["redacted_fields"]


def test_a_newer_wording_is_asked_again_and_both_records_stay(make_client, monkeypatch):
    c = _new(make_client)
    from app.modules.consent import statements

    monkeypatch.setattr(statements, "NOTICE_VERSION", "2027-01-v1")
    assert _state(c) == "due"
    got = _give(c, ["photo"]).json()
    assert got["state"] == "given"
    core = [h for h in got["history"] if h["purpose"] == "core"]
    assert [h["notice_version"] for h in core] == ["2027-01-v1", "2026-12-v1"]
    assert core[1]["superseded_at"] and not core[1]["withdrawn_at"]


# ------------------------------------------------------------------ optional permissions have effects
def _claimed(owner: Any, tree: dict[str, Any], member: Any) -> str:
    """An adult whose profile is ``member``'s and open to every tree member."""
    p = _person(
        owner,
        tree["id"],
        "Meera",
        **_born(40),
        mother_tongue="hi",
        contact_info="Ask Ravi",
        residential_address="12 Temple Road",
    )
    claim = member.post(f"/trees/{tree['id']}/people/{p['id']}/claims", json={}).json()
    assert owner.post(f"/trees/{tree['id']}/claims/{claim['id']}/approve", json={}).status_code == 200
    groups = ("birth_date_full", "contact", "address", "community", "heritage")
    r = member.put(
        f"/trees/{tree['id']}/people/{p['id']}/privacy",
        json={"privacy_level": "TREE_MEMBERS", "field_privacy": dict.fromkeys(groups, "TREE_MEMBERS")},
    )
    assert r.status_code == 200, r.text
    return p["id"]


@pytest.mark.parametrize(
    ("purpose", "groups"),
    [
        ("birth_details", {"birth_date_full"}),
        ("contact", {"contact", "address"}),
        ("community", {"heritage"}),
    ],
)
def test_a_permission_taken_back_hides_those_details_from_relatives(
    owner, tree, member_factory, purpose, groups
):
    me = member_factory(["CONTRIBUTOR"])
    pid = _claimed(owner, tree, me)
    relative = member_factory(["FAMILY_ADMIN"], name="Relative")

    def hidden(c: Any) -> set[str]:
        return set(_get(c, tree["id"], pid)["redacted_fields"])

    assert not groups & hidden(relative)
    assert _switch(me, purpose, False).status_code == 200
    assert groups <= hidden(relative)  # also from a family admin
    assert not groups & hidden(me)
    assert not groups & hidden(owner)
    _switch(me, purpose, True)
    assert not groups & hidden(relative)


def _photo_of(client: Any, tree_id: str, pid: str) -> str:
    """A profile photo that every tree member may open."""
    doc = upload(client, tree_id, unique_png(7), category="photo", title="Portrait").json()["id"]
    r = client.put(f"/trees/{tree_id}/people/{pid}/portrait", json={"document_id": doc})
    assert r.status_code == 200, r.text
    r = client.put(
        f"/trees/{tree_id}/documents/{doc}/sharing",
        json={"privacy_level": "TREE_MEMBERS", "confirm_wider": True},
    )
    assert r.status_code == 200, r.text
    return doc


def test_the_photo_permission_hides_the_photo_beside_the_name(owner, tree, member_factory):
    me = member_factory(["CONTRIBUTOR"])
    pid = _claimed(owner, tree, me)
    photo = _photo_of(owner, tree["id"], pid)
    relative = member_factory(["VIEWER"], name="Relative")

    def beside_name(c: Any) -> list[str | None]:
        listed = c.get(f"/trees/{tree['id']}/people").json()["items"]
        return [
            _get(c, tree["id"], pid)["portrait_document_id"],
            next(p["portrait_document_id"] for p in listed if p["id"] == pid),
        ]

    assert beside_name(relative) == [photo, photo]
    _switch(me, "photo", False)
    assert beside_name(relative) == [None, None]
    assert beside_name(me) == [photo, photo]
    _switch(me, "photo", True)
    assert beside_name(relative) == [photo, photo]


def test_a_permission_never_opens_what_the_privacy_settings_close(owner, tree, member_factory):
    me = member_factory(["CONTRIBUTOR"])
    pid = _claimed(owner, tree, me)
    me.put(
        f"/trees/{tree['id']}/people/{pid}/privacy",
        json={"privacy_level": "TREE_MEMBERS", "field_privacy": {"contact": "PRIVATE_SELF"}},
    )
    _switch(me, "contact", True)
    assert "contact" in _get(member_factory(["VIEWER"], name="R"), tree["id"], pid)["redacted_fields"]


def test_a_permission_needs_the_main_consent_and_a_known_name(make_client):
    c = _new(make_client, consent=False)
    assert _switch(c, "photo", True).json()["error"]["code"] == "consent_required"
    assert _switch(c, "core", False).status_code == 422


def _prefs(client: Any, tree_id: str) -> dict[str, Any]:
    return client.get(f"/trees/{tree_id}/notification-preferences").json()


def test_refusing_messages_turns_reminders_off_and_turning_one_on_records_consent(owner, tree):
    url = f"/trees/{tree['id']}/notification-preferences"
    now = _prefs(owner, tree["id"])
    body = {k: v for k, v in now.items() if k != "exists"}
    r = owner.put(url, json={**body, "enabled": True})
    assert r.status_code == 200, r.text
    _switch(owner, "messages", False)
    assert _prefs(owner, tree["id"])["enabled"] is False
    assert owner.put(url, json={**body, "enabled": True}).status_code == 200
    mine = owner.get("/me/consents").json()
    assert "messages" in mine["allowed"]
    assert mine["history"][0]["method"] == "reminder_on"


# ------------------------------------------------------------------ withdrawal
def test_withdrawing_closes_the_trees_and_keeps_the_record(owner, tree):
    r = owner.post("/me/consents/withdraw")
    assert r.status_code == 200
    got = r.json()
    assert got["state"] == "withdrawn" and got["allowed"] == []
    assert all(h["withdrawn_at"] for h in got["history"])
    assert owner.get(f"/trees/{tree['id']}/people").json()["error"]["code"] == "consent_required"
    assert owner.post("/trees", json={"name": "x"}).status_code == 403
    assert owner.get("/me/consents").status_code == 200  # the history is still theirs to read
    _give(owner, [])
    assert owner.get(f"/trees/{tree['id']}/people").status_code == 200
    assert len([h for h in owner.get("/me/consents").json()["history"] if h["purpose"] == "core"]) == 2


def test_someone_never_asked_can_refuse_and_it_is_not_stored_as_a_consent(make_client):
    c = _new(make_client, consent=False)
    _predates(c)
    got = c.post("/me/consents/withdraw").json()
    assert got["state"] == "withdrawn"
    assert [h["method"] for h in got["history"]] == ["refused"]


def test_withdrawing_stops_calendar_links(owner, tree):
    r = owner.post(f"/trees/{tree['id']}/calendar-feed", json={})
    with get_sessionmaker()() as db:
        live = "SELECT count(*) FROM calendar_feed WHERE revoked_at IS NULL AND user_id = :u"
        if r.status_code == 200:
            assert db.scalar(text(live), {"u": owner.user["id"]}) == 1
        owner.post("/me/consents/withdraw")
        db.rollback()
        assert db.scalar(text(live), {"u": owner.user["id"]}) == 0
    assert r.status_code == 200, r.text


def test_one_persons_consents_are_nobody_elses(owner, make_client, client):
    assert client.get("/me/consents").status_code == 401
    assert client.post("/me/consents/withdraw").status_code == 401
    other = _new(make_client)
    mine = {h["id"] for h in owner.get("/me/consents").json()["history"]}
    assert mine.isdisjoint(h["id"] for h in other.get("/me/consents").json()["history"])
    other.post("/me/consents/withdraw")
    assert owner.get("/me/consents").json()["state"] == "given"


def test_the_tree_statement_is_listed_with_its_wording_and_can_be_withdrawn(owner, tree):
    row = owner.get("/me/consents").json()["tree_statements"][0]
    assert row["tree_name"] == tree["name"]
    assert row["wording"].startswith("I confirm that, when providing information about other individuals")
    assert owner.post(f"/trees/{tree['id']}/attestation/withdraw").status_code == 200
    assert owner.get("/me/consents").json()["tree_statements"][0]["withdrawn_at"]


# ------------------------------------------------------------------ children
def _guardian_body(client: Any, **over: Any) -> dict[str, Any]:
    s = client.get("/consent-statements/guardian?lang=en").json()
    return {
        "version": s["version"],
        "language": "en",
        "confirm_guardian": True,
        "confirm_adult": True,
        **over,
    }


def _open_child(owner: Any, tree: dict[str, Any]) -> str:
    """A child whose details the family opened to all members: only consent is missing."""
    c = _child(owner, tree["id"], mother_tongue="hi")
    r = owner.put(
        f"/trees/{tree['id']}/people/{c['id']}/privacy",
        json={
            "privacy_level": "TREE_MEMBERS",
            "field_privacy": {"birth_date_full": "TREE_MEMBERS", "heritage": "TREE_MEMBERS"},
        },
    )
    assert r.status_code == 200, r.text
    return c["id"]


def _link(owner: Any, tree_id: str, pid: str) -> str:
    r = owner.post(f"/trees/{tree_id}/people/{pid}/guardian-links")
    assert r.status_code == 201, r.text
    url = r.json()["url"]
    assert "/guardian#" in url
    return url.split("#")[1]


def _status(client: Any, tree_id: str, pid: str) -> dict[str, Any]:
    return client.get(f"/trees/{tree_id}/people/{pid}/guardian-consent").json()


def test_a_childs_details_stay_with_the_admins_until_a_guardian_agrees(owner, tree, member_factory):
    pid = _open_child(owner, tree)
    viewer = member_factory(["VIEWER"])
    child = _get(viewer, tree["id"], pid)
    assert child["display_name"]  # the name and the place in the tree stay
    assert {"birth_date_full", "heritage"} <= set(child["redacted_fields"])
    assert "birth_date_full" not in _get(owner, tree["id"], pid)["redacted_fields"]

    # a member who is not recorded as the parent: an admin has to confirm
    r = viewer.post(f"/trees/{tree['id']}/people/{pid}/guardian-consent", json=_guardian_body(viewer))
    assert r.json() == {"status": "waiting"}
    assert _status(owner, tree["id"], pid)["state"] == "waiting"
    assert "heritage" in _get(viewer, tree["id"], pid)["redacted_fields"]
    claim = owner.get(f"/trees/{tree['id']}/claims").json()[0]
    assert claim["kind"] == "guardian"
    assert owner.post(f"/trees/{tree['id']}/claims/{claim['id']}/approve", json={}).status_code == 200

    got = _status(owner, tree["id"], pid)
    assert got["state"] == "given" and got["verification"] == "admin_confirmed"
    assert not {"birth_date_full", "heritage"} & set(_get(viewer, tree["id"], pid)["redacted_fields"])
    # approving gives the guardian no profile
    assert _get(owner, tree["id"], pid)["claimed_by_user_id"] is None

    mine = viewer.get("/me/consents").json()["children"]
    assert len(mine) == 1
    w = viewer.post(f"/me/child-consents/{tree['id']}/{mine[0]['id']}/withdraw")
    assert w.status_code == 200
    assert "heritage" in _get(viewer, tree["id"], pid)["redacted_fields"]


def test_a_recorded_parent_is_accepted_at_once(owner, tree, member_factory):
    parent = member_factory(["CONTRIBUTOR"])
    parent_id = _claimed(owner, tree, parent)
    pid = _open_child(owner, tree)
    link(owner, tree["id"], parent_id, pid, "biological_parent")
    assert _status(parent, tree["id"], pid)["recorded_parent"] is True
    r = parent.post(f"/trees/{tree['id']}/people/{pid}/guardian-consent", json=_guardian_body(parent))
    assert r.json() == {"status": "given"}
    assert _status(parent, tree["id"], pid)["verification"] == "recorded_parent"


def test_a_member_cannot_make_themselves_the_recorded_parent(owner, tree, member_factory):
    schemer = member_factory(["CONTRIBUTOR"])
    self_id = _claimed(owner, tree, schemer)
    pid = _open_child(owner, tree)
    r = schemer.post(
        f"/trees/{tree['id']}/relationships",
        json={"person_a_id": self_id, "person_b_id": pid, "type": "biological_parent"},
    )
    assert r.status_code < 500
    r = schemer.post(f"/trees/{tree['id']}/people/{pid}/guardian-consent", json=_guardian_body(schemer))
    assert r.json() == {"status": "waiting"}


def test_an_admin_cannot_confirm_themselves(owner, tree):
    pid = _open_child(owner, tree)
    owner.post(f"/trees/{tree['id']}/people/{pid}/guardian-consent", json=_guardian_body(owner))
    claim = owner.get(f"/trees/{tree['id']}/claims").json()[0]
    r = owner.post(f"/trees/{tree['id']}/claims/{claim['id']}/approve", json={})
    assert (r.status_code, r.json()["error"]["code"]) == (403, "self_review")
    assert _status(owner, tree["id"], pid)["state"] == "waiting"


@pytest.mark.parametrize(
    ("over", "code"),
    [
        ({"confirm_adult": False}, "guardian_adult_required"),
        ({"confirm_guardian": False}, "guardian_required"),
        ({"version": "old"}, "statement_outdated"),
    ],
)
def test_guardian_consent_needs_every_confirmation(owner, tree, over, code):
    pid = _open_child(owner, tree)
    url = f"/trees/{tree['id']}/people/{pid}/guardian-consent"
    assert owner.post(url, json=_guardian_body(owner, **over)).json()["error"]["code"] == code


def test_guardian_links_are_only_for_children(owner, tree):
    adult = _person(owner, tree["id"], "Ravi", **_born(40))
    r = owner.post(f"/trees/{tree['id']}/people/{adult['id']}/guardian-links")
    assert r.json()["error"]["code"] == "not_a_child"


def test_a_guardian_outside_the_tree_answers_by_link_and_gains_no_access(owner, tree, make_client):
    pid = _open_child(owner, tree)
    token = _link(owner, tree["id"], pid)
    mother = _new(make_client, name="Mother")
    seen = mother.get(f"/guardian-links/{token}").json()
    assert seen["state"] == "active" and "Anaya" in seen["child_name"]
    r = mother.post(f"/guardian-links/{token}/accept", json=_guardian_body(mother))
    assert r.json() == {"status": "waiting"}
    claim = owner.get(f"/trees/{tree['id']}/claims").json()[0]
    owner.post(f"/trees/{tree['id']}/claims/{claim['id']}/approve", json={})
    assert _status(owner, tree["id"], pid)["state"] == "given"
    assert mother.get(f"/trees/{tree['id']}").status_code == 404
    assert mother.get("/trees").json() == []
    # not a member, and still able to take it back
    c = mother.get("/me/consents").json()["children"][0]
    assert mother.post(f"/me/child-consents/{tree['id']}/{c['id']}/withdraw").status_code == 200
    assert _status(owner, tree["id"], pid)["state"] == "missing"


def test_a_forwarded_or_used_link_tells_a_stranger_nothing(owner, tree, make_client):
    pid = _open_child(owner, tree)
    token = _link(owner, tree["id"], pid)
    mother = _new(make_client)
    mother.post(f"/guardian-links/{token}/accept", json=_guardian_body(mother))
    stranger = _new(make_client)
    r = stranger.get(f"/guardian-links/{token}")
    assert r.status_code == 410 and "Anaya" not in r.text
    assert stranger.post(f"/guardian-links/{token}/accept", json=_guardian_body(stranger)).status_code == 410


def test_guardian_and_claim_links_do_not_open_each_other(owner, tree, make_client):
    pid = _open_child(owner, tree)
    token = _link(owner, tree["id"], pid)
    adult = _person(owner, tree["id"], "Ravi")
    claim = owner.post(f"/trees/{tree['id']}/people/{adult['id']}/claim-invites", json={}).json()
    claim_token = claim["url"].split("#")[1]
    c = _new(make_client)
    assert c.get(f"/claim-invites/{token}").status_code == 404
    s = c.get("/consent-statements/profile_claim").json()
    body = {"consent_version": s["version"], "language": "en", "confirm_adult": True}
    assert c.post(f"/claim-invites/{token}/accept", json=body).status_code == 404
    assert c.get(f"/guardian-links/{claim_token}").status_code == 404
    assert c.post(f"/guardian-links/{claim_token}/accept", json=_guardian_body(c)).status_code == 404


def test_a_guardian_can_ask_for_the_child_to_be_removed(owner, tree, make_client):
    pid = _open_child(owner, tree)
    token = _link(owner, tree["id"], pid)
    mother = _new(make_client)
    r = mother.post(f"/claim-invites/{token}/request-removal", json={"confirm_is_me": True})
    assert r.status_code in (200, 201), r.text
    claim = owner.get(f"/trees/{tree['id']}/claims").json()[0]
    assert claim["kind"] == "removal"
    r = owner.post(f"/trees/{tree['id']}/people/{pid}/guardian-links")
    assert r.json()["error"]["code"] == "removal_pending"


def test_only_those_who_may_edit_the_child_can_make_a_link(owner, tree, member_factory, make_client):
    pid = _open_child(owner, tree)
    assert (
        member_factory(["VIEWER"]).post(f"/trees/{tree['id']}/people/{pid}/guardian-links").status_code == 403
    )
    stranger = _new(make_client)
    base = f"/trees/{tree['id']}/people/{pid}"
    assert stranger.post(f"{base}/guardian-links").status_code == 404
    assert stranger.get(f"{base}/guardian-consent").status_code == 404
    assert stranger.post(f"{base}/guardian-consent", json=_guardian_body(stranger)).status_code == 404
    other = new_tree(stranger, "Another family")
    assert stranger.get(f"/trees/{other['id']}/people/{pid}/guardian-consent").status_code == 404


def test_nobody_can_withdraw_another_guardians_consent(owner, tree, member_factory, make_client):
    pid = _open_child(owner, tree)
    m = member_factory(["CONTRIBUTOR"])
    m.post(f"/trees/{tree['id']}/people/{pid}/guardian-consent", json=_guardian_body(m))
    claim = owner.get(f"/trees/{tree['id']}/claims").json()[0]
    owner.post(f"/trees/{tree['id']}/claims/{claim['id']}/approve", json={})
    cid = m.get("/me/consents").json()["children"][0]["id"]
    for who in (member_factory(["VIEWER"], name="V"), _new(make_client)):
        assert who.post(f"/me/child-consents/{tree['id']}/{cid}/withdraw").status_code == 404
    assert _status(owner, tree["id"], pid)["state"] == "given"


def test_a_guardian_consent_already_in_the_ledger_counts(owner, tree, member_factory):
    pid = _open_child(owner, tree)
    r = owner.post(
        f"/trees/{tree['id']}/people/{pid}/consents",
        json={
            "granted_by_name": "Lakshmi Iyer",
            "authority_basis": "parent_guardian",
            "purpose": "Signed form",
            "data_categories": ["profile"],
        },
    )
    assert r.status_code == 201, r.text
    assert _status(owner, tree["id"], pid)["state"] == "given"
    assert "heritage" not in _get(member_factory(["VIEWER"]), tree["id"], pid)["redacted_fields"]


# ------------------------------------------------------------------ the admins' overview
def test_the_family_overview_is_for_admins_and_says_who_was_asked(owner, tree, member_factory):
    asked, missing = _open_child(owner, tree), _child(owner, tree["id"], "Kabir")["id"]
    _link(owner, tree["id"], asked)
    me = member_factory(["CONTRIBUTOR"])
    own = _claimed(owner, tree, me)
    rows = {
        r["person_id"]: (r["is_child"], r["state"])
        for r in owner.get(f"/trees/{tree['id']}/family-permissions").json()
    }
    assert rows[asked] == (True, "asked")
    assert rows[missing] == (True, "missing")
    assert rows[own] == (False, "own")
    assert me.get(f"/trees/{tree['id']}/family-permissions").status_code == 403


def test_attesting_again_after_the_wording_changed(owner, tree, member_factory):
    m = member_factory(["CONTRIBUTOR"])
    attest(m, tree["id"], "hi")
    row = m.get("/me/consents").json()["tree_statements"][0]
    assert row["version"] == "2026-12-v2" and row["wording"]


def test_join_helper_member_can_withdraw_and_leave_no_trace_of_access(owner, tree, make_client):
    c = _new(make_client)
    join_tree(owner, c, tree["id"], ["VIEWER"])
    c.post("/me/consents/withdraw")
    assert c.get(f"/trees/{tree['id']}/people").status_code == 403


def test_a_childs_photo_work_and_events_wait_for_the_guardian_too(owner, tree, member_factory):
    """Found while writing the legal review: these three stayed open to every member."""
    base = f"/trees/{tree['id']}"
    pid = _open_child(owner, tree)
    owner.patch(f"{base}/people/{pid}", json={"occupation": "Student"})
    school = {
        "type": "education",
        "title": "Joined school",
        "date": {"precision": "year_only", "year": 2024},
        "participants": [{"person_id": pid, "role": "principal"}],
    }
    r = owner.post(f"{base}/events", json=school)
    assert r.status_code == 201, r.text
    event = r.json()["id"]
    photo = _photo_of(owner, tree["id"], pid)

    member = member_factory(["CONTRIBUTOR"])
    child = _get(member, tree["id"], pid)
    assert child["occupation"] is None and "occupation" in child["redacted_fields"]
    assert child["portrait_document_id"] is None
    assert child["birth_year"] and child["display_name"]
    assert [e["type"] for e in member.get(f"{base}/people/{pid}/events").json()] == ["birth"]
    assert member.get(f"{base}/events/{event}").status_code == 404
    assert member.patch(f"{base}/events/{event}", json={"title": "x"}).status_code == 404
    # what cannot be seen cannot be overwritten, and nothing new is collected before the answer
    r = member.patch(f"{base}/people/{pid}", json={"occupation": None})
    assert (r.status_code, r.json()["error"]["code"]) == (403, "field_hidden")
    r = member.post(f"{base}/events", json=school)
    assert (r.status_code, r.json()["error"]["code"]) == (403, "guardian_consent_needed")

    def in_history(c: Any) -> str:
        return str(
            [(i["event_type"], i["changes"]) for i in c.get(f"{base}/people/{pid}/history").json()["items"]]
        )

    for word in ("Student", "Joined school", "education", photo):
        assert word not in in_history(member)
        assert word in in_history(owner)

    seen = _get(owner, tree["id"], pid)
    assert seen["occupation"] == "Student" and seen["portrait_document_id"] == photo

    member.post(f"{base}/people/{pid}/guardian-consent", json=_guardian_body(member))
    claim = owner.get(f"{base}/claims").json()[0]
    assert owner.post(f"{base}/claims/{claim['id']}/approve", json={}).status_code == 200
    child = _get(member, tree["id"], pid)
    assert child["occupation"] == "Student" and child["portrait_document_id"] == photo
    assert len(member.get(f"{base}/people/{pid}/events").json()) == 2
