"""ADR-0042: profile photos, the family home, list filters, and renewing an invitation."""

from __future__ import annotations

import datetime as dt
import uuid
from typing import Any
from zoneinfo import ZoneInfo

from tests.conftest import new_tree
from tests.doc_fixtures import unique_png, upload
from tests.helpers import create_person, exact, link
from tests.mail import all_mail, latest_mail


def _photo(client: Any, tree_id: str, n: int = 1, person_id: str | None = None, **kw: Any) -> dict[str, Any]:
    extra = {"link_target_type": "person", "link_target_id": person_id} if person_id else {}
    r = upload(client, tree_id, unique_png(n), category="photo", title=f"Photo {n}", **extra, **kw)
    assert r.status_code == 201, r.text
    return r.json()


def _portrait(client: Any, tree_id: str, person_id: str, doc_id: str | None) -> Any:
    return client.put(f"/trees/{tree_id}/people/{person_id}/portrait", json={"document_id": doc_id})


# ------------------------------------------------------------------ portraits
def test_portrait_appears_everywhere_a_person_does_and_can_be_cleared(owner, tree):
    tid = tree["id"]
    p = create_person(owner, tid, "Suresh")
    child = create_person(owner, tid, "Ramesh")
    link(owner, tid, p["id"], child["id"], "biological_parent")
    doc = _photo(owner, tid)
    r = _portrait(owner, tid, p["id"], doc["id"])
    assert r.status_code == 200 and r.json()["portrait_document_id"] == doc["id"]
    # choosing a photo tags the person in it
    tagged = owner.get(
        f"/trees/{tid}/documents", params={"target_type": "person", "target_id": p["id"]}
    ).json()
    assert [d["id"] for d in tagged["items"]] == [doc["id"]]
    people = owner.get(f"/trees/{tid}/people").json()["items"]
    assert {x["display_name"]: x["portrait_document_id"] for x in people} == {
        "Suresh Iyer": doc["id"],
        "Ramesh Iyer": None,
    }
    graph = owner.get(f"/trees/{tid}/people/{child['id']}/family-graph").json()
    shown = {n["person"]["id"]: n["person"]["portrait_document_id"] for n in graph["nodes"] if n["person"]}
    assert shown[p["id"]] == doc["id"]
    assert _portrait(owner, tid, p["id"], None).json()["portrait_document_id"] is None


def test_a_portrait_the_viewer_may_not_open_is_not_mentioned(owner, tree, member_factory):
    tid = tree["id"]
    p = create_person(owner, tid, "Suresh")
    doc = _photo(owner, tid, privacy_level="ONLY_ME")
    assert _portrait(owner, tid, p["id"], doc["id"]).status_code == 200
    viewer = member_factory(["VIEWER"])
    assert viewer.get(f"/trees/{tid}/people/{p['id']}").json()["portrait_document_id"] is None
    assert viewer.get(f"/trees/{tid}/people").json()["items"][0]["portrait_document_id"] is None
    assert (
        viewer.post(f"/trees/{tid}/photo-thumbnails", json={"document_ids": [doc["id"]]}).json()["urls"] == {}
    )


def test_only_editors_choose_portraits_and_only_from_photos_they_can_open(
    owner, tree, member_factory, make_client
):
    tid = tree["id"]
    p = create_person(owner, tid, "Suresh")
    doc = _photo(owner, tid)
    private = _photo(owner, tid, 2, privacy_level="ONLY_ME")
    assert _portrait(member_factory(["VIEWER"]), tid, p["id"], doc["id"]).status_code == 403
    contributor = member_factory(["CONTRIBUTOR"], name="Contributor")
    assert _portrait(contributor, tid, p["id"], private["id"]).status_code == 404
    paper = upload(owner, tid, unique_png(3), category="letter", title="Letter").json()
    assert _portrait(owner, tid, p["id"], paper["id"]).json()["error"]["code"] == "not_a_photo"
    # a photo of another tree is unknown here, even to the same owner
    other = new_tree(owner, "Other")
    foreign = _photo(owner, other["id"], 4)
    assert _portrait(owner, tid, p["id"], foreign["id"]).status_code == 404
    stranger = make_client()
    stranger.register()
    assert _portrait(stranger, tid, p["id"], doc["id"]).status_code == 404


def test_untagging_or_deleting_the_photo_removes_the_portrait(owner, tree):
    tid = tree["id"]
    p = create_person(owner, tid, "Suresh")
    doc = _photo(owner, tid)
    _portrait(owner, tid, p["id"], doc["id"])
    tag = next(x for x in owner.get(f"/trees/{tid}/documents/{doc['id']}").json()["links"])
    assert owner.delete(f"/trees/{tid}/documents/{doc['id']}/links/{tag['id']}").status_code == 200
    assert owner.get(f"/trees/{tid}/people/{p['id']}").json()["portrait_document_id"] is None
    _portrait(owner, tid, p["id"], doc["id"])
    owner.delete(f"/trees/{tid}/documents/{doc['id']}")
    assert owner.get(f"/trees/{tid}/people/{p['id']}").json()["portrait_document_id"] is None


def test_thumbnails_come_in_one_request_and_open(owner, tree):
    tid = tree["id"]
    a, b = _photo(owner, tid, 1), _photo(owner, tid, 2)
    r = owner.post(
        f"/trees/{tid}/photo-thumbnails", json={"document_ids": [a["id"], b["id"], str(uuid.uuid4())]}
    )
    urls = r.json()["urls"]
    assert set(urls) == {a["id"], b["id"]}
    got = owner.get(urls[a["id"]].replace("/api/v1", ""))
    assert got.status_code == 200 and got.headers["content-type"] == "image/jpeg"


# ------------------------------------------------------------------ filters and home
def test_missing_filters_and_counts_agree(owner, tree):
    tid = tree["id"]
    father = create_person(
        owner, tid, "Suresh", birth={"date": exact(1938, 4, 2), "place_as_recorded": "Pune"}
    )
    son = create_person(owner, tid, "Ramesh")
    link(owner, tid, father["id"], son["id"], "biological_parent")
    _portrait(owner, tid, father["id"], _photo(owner, tid)["id"])
    stats = owner.get(f"/trees/{tid}/people-stats").json()
    assert stats["total"] == 2 and stats["deceased"] == 2
    assert {g["gap"]: g["count"] for g in stats["gaps"]} == {
        "birth_date": 1,
        "photo": 1,
        "place": 1,
        "parents": 1,
    }

    def names(gap: str) -> list[str]:
        r = owner.get(f"/trees/{tid}/people", params={"missing": gap})
        return [p["display_name"] for p in r.json()["items"]]

    assert names("birth_date") == names("photo") == names("place") == ["Ramesh Iyer"]
    assert names("parents") == ["Suresh Iyer"]
    assert owner.get(f"/trees/{tid}/people", params={"missing": "notes"}).status_code == 422
    picked = owner.get(f"/trees/{tid}/people", params={"ids": [son["id"], str(uuid.uuid4())]}).json()["items"]
    assert [p["id"] for p in picked] == [son["id"]]


def test_a_hidden_birth_place_is_not_reported_as_missing(owner, tree, member_factory):
    tid = tree["id"]
    create_person(
        owner, tid, "Meera", status="living", birth={"date": exact(1980, 4, 2), "place_as_recorded": "Pune"}
    )
    viewer = member_factory(["VIEWER"])
    gaps = {g["gap"]: g["count"] for g in viewer.get(f"/trees/{tid}/people-stats").json()["gaps"]}
    assert gaps["place"] == 0 and gaps["birth_date"] == 0


def test_home_counts_only_what_the_member_sees(owner, tree, member_factory):
    tid = tree["id"]
    father = create_person(owner, tid, "Suresh")
    hidden = create_person(owner, tid, "Hidden", status="living")
    link(owner, tid, father["id"], hidden["id"], "biological_parent")
    owner.put(f"/trees/{tid}/people/{hidden['id']}/privacy", json={"privacy_level": "PRIVATE_TREE_ADMINS"})
    _photo(owner, tid, 1)
    _photo(owner, tid, 2, privacy_level="ONLY_ME")
    viewer = member_factory(["VIEWER"], name="Asha")
    seen = viewer.get(f"/trees/{tid}/home").json()
    assert seen["people"]["total"] == 1 and [p["title"] for p in seen["new_photos"]] == ["Photo 1"]
    mine = owner.get(f"/trees/{tid}/home").json()
    assert mine["people"]["total"] == 2 and len(mine["new_photos"]) == 2
    # a generation nobody but the admins can see is not hinted at
    assert (seen["generations"], mine["generations"]) == (1, 2)
    assert [m["display_name"] for m in mine["joined"]] == ["Asha"]


def test_home_lists_the_next_dates_a_member_may_see(owner, tree, member_factory):
    tid = tree["id"]
    today = dt.datetime.now(ZoneInfo("Asia/Kolkata")).date()
    near, far = today + dt.timedelta(days=3), today + dt.timedelta(days=60)
    create_person(
        owner, tid, "Kamla", status="living", birth={"date": exact(near.year - 80, near.month, near.day)}
    )
    create_person(
        owner, tid, "Later", status="living", birth={"date": exact(far.year - 50, far.month, far.day)}
    )
    # nobody is congratulated on the birthday of someone who has died
    create_person(
        owner, tid, "Gone", status="deceased", birth={"date": exact(near.year - 90, near.month, near.day)}
    )
    dates = owner.get(f"/trees/{tid}/home").json()["next_dates"]
    assert [(d["kind"], d["names"], d["days_until"], d["years"]) for d in dates] == [
        ("birthday", ["Kamla Iyer"], 3, 80)
    ]
    # a living person's full birth date is hidden from a viewer, so the day is not given away here
    viewer = member_factory(["VIEWER"])
    seen = viewer.get(f"/trees/{tid}/people").json()["items"]
    kamla = next(p["id"] for p in seen if p["display_name"].startswith("Kamla"))
    birth = viewer.get(f"/trees/{tid}/people/{kamla}").json()["birth"]
    hidden = not (birth and (birth.get("date") or {}).get("day"))
    assert (viewer.get(f"/trees/{tid}/home").json()["next_dates"] == []) is hidden


def test_progress_names_the_nearest_open_generation_on_each_side(owner, tree):
    tid = tree["id"]
    me = create_person(owner, tid, "Aarav", status="living")
    assert owner.get(f"/trees/{tid}/home").json()["progress"] == []
    owner.post(f"/trees/{tid}/people/{me['id']}/claims", json={})
    member = owner.get(f"/trees/{tid}/members").json()[0]
    linked = owner.get(f"/trees/{tid}").json()["my_linked_person_id"]
    if linked is None:
        from sqlalchemy import text

        from tests.conftest import owner_session

        with owner_session() as db:
            db.execute(
                text("UPDATE tree_membership SET linked_person_id = :p WHERE id = :m"),
                {"p": me["id"], "m": member["id"]},
            )
            db.commit()
    father = create_person(owner, tid, "Ramesh", sex="male")
    link(owner, tid, father["id"], me["id"], "biological_parent")
    grandfather = create_person(owner, tid, "Suresh", sex="male")
    link(owner, tid, grandfather["id"], father["id"], "biological_parent")
    sides = {s["side"]: s for s in owner.get(f"/trees/{tid}/home").json()["progress"]}
    assert (sides["father"]["generation"], sides["father"]["named"], sides["father"]["of"]) == (2, 1, 2)
    assert (sides["mother"]["generation"], sides["mother"]["named"], sides["mother"]["of"]) == (1, 0, 1)
    assert owner.get(f"/trees/{tid}/home").json()["generations"] == 3


def test_not_joined_lists_only_people_who_can_be_invited(owner, tree, member_factory):
    tid = tree["id"]
    create_person(owner, tid, "Suresh")
    meera = create_person(owner, tid, "Meera", status="living")
    create_person(owner, tid, "Child", status="living", birth={"date": exact(2020, 1, 1)})
    create_person(owner, tid, "Asha", status="living")
    r = owner.post(f"/trees/{tid}/people/{meera['id']}/claim-invites", json={"offered_role": "VIEWER"})
    assert r.status_code == 201
    rows = owner.get(f"/trees/{tid}/not-joined").json()
    assert [(x["person"]["display_name"], bool(x["invited_until"])) for x in rows] == [
        ("Asha Iyer", False),
        ("Meera Iyer", True),
    ]
    assert member_factory(["VIEWER"]).get(f"/trees/{tid}/not-joined").status_code == 403


def test_modules_lists_only_sections_holding_something_the_member_sees(owner, tree, member_factory):
    tid = tree["id"]
    assert owner.get(f"/trees/{tid}/modules").json() == {"used": []}
    owner.post(f"/trees/{tid}/households", json={"name": "Pune house"})
    r = owner.post(f"/trees/{tid}/collections", json={"title": "Private", "privacy_level": "ONLY_ME"})
    assert r.status_code == 201, r.text
    assert owner.get(f"/trees/{tid}/modules").json()["used"] == ["households", "collections"]
    assert member_factory(["VIEWER"]).get(f"/trees/{tid}/modules").json()["used"] == ["households"]


# ------------------------------------------------------------------ invitations
def _invite(client: Any, tid: str, email: str = "asha@example.org", **kw: Any) -> dict[str, Any]:
    r = client.post(f"/trees/{tid}/invitations", json={"email": email, "roles": ["VIEWER"], **kw})
    assert r.status_code == 201, r.text
    return r.json()


def test_an_invitation_is_emailed_in_both_languages(owner, tree):
    inv = _invite(owner, tree["id"])
    mail = latest_mail("asha@example.org", "tree_invitation")
    assert inv["token"] in mail["text"] and "Join the family tree" in mail["text"]
    assert "वंशवृक्ष से जुड़ें" in mail["text"]
    _invite(owner, tree["id"], "quiet@example.org", send_email=False)
    assert all_mail("quiet@example.org") == []


def test_renewing_replaces_the_link_and_can_send_it_again(owner, tree, make_client):
    tid = tree["id"]
    inv = _invite(owner, tid)
    r = owner.post(f"/trees/{tid}/invitations/{inv['id']}/renew", json={"send_email": True})
    assert r.status_code == 200 and r.json()["token"] != inv["token"]
    assert r.json()["token"] in latest_mail("asha@example.org", "tree_invitation")["text"]
    asha = make_client()
    asha.register(email="asha@example.org")
    assert asha.post(f"/invitations/{inv['token']}/accept").status_code == 404  # the old link is dead
    assert asha.post(f"/invitations/{r.json()['token']}/accept").status_code == 200
    again = owner.post(f"/trees/{tid}/invitations/{inv['id']}/renew", json={"send_email": False})
    assert again.json()["error"]["code"] == "invitation_used"


def test_renewing_needs_the_right_to_invite_and_never_revives_a_cancelled_one(owner, tree, member_factory):
    tid = tree["id"]
    inv = _invite(owner, tid)
    url = f"/trees/{tid}/invitations/{inv['id']}/renew"
    assert member_factory(["CONTRIBUTOR"]).post(url, json={}).status_code == 403
    other = new_tree(owner, "Other")
    assert owner.post(f"/trees/{other['id']}/invitations/{inv['id']}/renew", json={}).status_code == 404
    owner_role = owner.post(f"/trees/{tid}/invitations", json={"email": "co@example.org", "roles": ["OWNER"]})
    admin = member_factory(["FAMILY_ADMIN"], name="Admin")
    denied = admin.post(f"/trees/{tid}/invitations/{owner_role.json()['id']}/renew", json={})
    assert denied.status_code == 403  # an admin cannot re-issue a role they may not grant
    owner.delete(f"/trees/{tid}/invitations/{inv['id']}")
    assert owner.post(url, json={}).status_code == 404


def test_invitation_mail_is_limited_per_member(owner, tree):
    codes = [
        owner.post(
            f"/trees/{tree['id']}/invitations", json={"email": f"r{i}@example.org", "roles": ["VIEWER"]}
        ).status_code
        for i in range(32)
    ]
    assert codes[:30] == [201] * 30 and codes[30:] == [429, 429]
