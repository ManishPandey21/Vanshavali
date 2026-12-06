import uuid

from app.models import RecordRevision
from tests.conftest import owner_session
from tests.helpers import create_person, link


def test_residence_markers_preserve_history_and_one_primary(owner, tree):
    t = tree["id"]
    p = create_person(owner, t, "Resident", status="living")
    path = f"/trees/{t}/events"

    def residence(place, primary):
        return owner.post(
            path,
            json={
                "type": "residence",
                "participants": [{"person_id": p["id"]}],
                "place_as_recorded": place,
                "is_current_residence": True,
                "is_primary_residence": primary,
            },
        )

    old = residence("Pune", True)
    assert old.status_code == 201, old.text
    new = residence("Delhi", True)
    assert new.status_code == 201, new.text
    events = owner.get(f"/trees/{t}/people/{p['id']}/events").json()
    assert len(events) == 2
    assert {e["place_as_recorded"] for e in events} == {"Pune", "Delhi"}
    assert [e["id"] for e in events if e["is_primary_residence"]] == [new.json()["id"]]
    invalid = owner.patch(f"{path}/{new.json()['id']}", json={"is_current_residence": False})
    assert invalid.status_code == 422


def test_atomic_relationship_correction_and_stale_edit(owner, tree):
    t = tree["id"]
    a, b, c = [create_person(owner, t, name) for name in ["Parent", "Child", "Correct parent"]]
    edge = link(owner, t, a["id"], b["id"], "biological_parent")
    path = f"/trees/{t}/relationships/{edge['id']}"
    body = {
        "person_a_id": b["id"],
        "person_b_id": a["id"],
        "type": "biological_parent",
        "expected_revision": edge["revision"],
    }
    # A reverse link on its own is valid; a self-link must leave the original intact.
    body["person_a_id"] = a["id"]
    body["person_b_id"] = a["id"]
    failed = owner.post(path + "/correct", json=body)
    assert failed.status_code == 422, failed.text
    assert owner.get(path).json()["person_b_id"] == b["id"]
    body.update(person_a_id=c["id"], person_b_id=b["id"])
    changed = owner.post(path + "/correct", json=body)
    assert changed.status_code == 200, changed.text
    assert changed.json()["id"] == edge["id"]
    assert changed.json()["person_a_id"] == c["id"]
    assert owner.post(path + "/correct", json=body).status_code == 409


def test_connection_recovery_through_protected_history(owner, tree, member_factory):
    t = tree["id"]
    a, b = [create_person(owner, t, name) for name in ["Parent", "Child"]]
    edge = link(owner, t, a["id"], b["id"], "adoptive_parent", notes="Family record")
    path = f"/trees/{t}/relationships/{edge['id']}"
    assert owner.delete(path).status_code == 200
    history = owner.get(f"/trees/{t}/people/{a['id']}/history").json()["items"]
    deleted = next(r for r in history if r["record_id"] == edge["id"] and r["op"] == "delete")
    assert deleted["revertible"]
    assert all(not c["field"].startswith("_") for c in deleted["changes"])
    revert = f"/trees/{t}/revisions/{deleted['id']}/revert"
    viewer = member_factory(["VIEWER"])
    assert viewer.post(revert, json={}).status_code == 403
    restored = owner.post(revert, json={})
    assert restored.status_code == 200, restored.text
    assert owner.get(path).json()["notes"] == "Family record"
    assert owner.post(revert, json={}).status_code == 409


def test_complete_graph_hides_private_disconnected_people(owner, tree, member_factory):
    t = tree["id"]
    visible = create_person(owner, t, "Visible")
    private = create_person(owner, t, "Secret", privacy_level="PRIVATE_TREE_ADMINS")
    viewer = member_factory(["VIEWER"])
    path = f"/trees/{t}/people/{visible['id']}/complete-graph"
    r = viewer.get(path)
    assert r.status_code == 200, r.text
    assert [n["id"] for n in r.json()["nodes"]] == [visible["id"]]
    assert private["id"] not in r.text
    assert not r.json()["truncated"]
    assert viewer.get(f"/trees/{t}/people/{private['id']}/family-graph").status_code == 404


def test_current_residence_rejects_shared_principals_and_redacts_markers(owner, tree, member_factory):
    t = tree["id"]
    a, b = [create_person(owner, t, name, status="living") for name in ["Resident A", "Resident B"]]
    path = f"/trees/{t}/events"
    body = {
        "type": "residence",
        "participants": [{"person_id": p["id"]} for p in [a, b]],
        "is_current_residence": True,
        "is_primary_residence": True,
        "place_as_recorded": "Private house",
    }
    assert owner.post(path, json=body).status_code == 422
    body["participants"] = [{"person_id": a["id"]}]
    created = owner.post(path, json=body)
    assert created.status_code == 201, created.text
    viewer = member_factory(["VIEWER"])
    event = viewer.get(f"/trees/{t}/people/{a['id']}/events").json()[0]
    assert event["is_current_residence"] is False
    assert event["is_primary_residence"] is False
    assert event["place_as_recorded"] is None
    assert "address" in event["redacted_fields"]


def test_everyday_edits_reject_stale_revisions(owner, tree):
    t = tree["id"]
    person = create_person(owner, t, "Original", birth={"date": {"precision": "year_only", "year": 1990}})
    person_path = f"/trees/{t}/people/{person['id']}"
    body = {"expected_revision": person["revision"], "occupation": "Teacher"}
    assert owner.patch(person_path, json=body).status_code == 200
    assert owner.patch(person_path, json={**body, "occupation": "Doctor"}).status_code == 409
    assert owner.get(person_path).json()["occupation"] == "Teacher"
    name = person["names"][0]
    name_path = f"{person_path}/names/{name['id']}"
    body = {"expected_revision": name["revision"], "given_name": "Corrected"}
    assert owner.patch(name_path, json=body).status_code == 200
    assert owner.patch(name_path, json={**body, "given_name": "Stale"}).status_code == 409
    event = owner.get(f"{person_path}/events").json()[0]
    event_path = f"/trees/{t}/events/{event['id']}"
    body = {"expected_revision": event["revision"], "date": {"precision": "year_only", "year": 1989}}
    assert owner.patch(event_path, json=body).status_code == 200
    assert owner.patch(event_path, json={**body, "date": None}).status_code == 409
    assert owner.get(event_path).json()["date"]["year"] == 1989


def test_union_recovery_preserves_grouping_and_refuses_hidden_child(owner, tree, member_factory):
    t = tree["id"]
    a, b, c = [create_person(owner, t, name) for name in ["Partner A", "Partner B", "Child"]]
    union = link(owner, t, a["id"], b["id"], "spouse")
    child = link(owner, t, a["id"], c["id"], "biological_parent", union_id=union["id"])
    path = f"/trees/{t}/relationships/{union['id']}"
    assert owner.delete(path).status_code == 200
    history = owner.get(f"/trees/{t}/people/{a['id']}/history").json()["items"]
    deleted = next(r for r in history if r["record_id"] == union["id"] and r["op"] == "delete")
    revert = f"/trees/{t}/revisions/{deleted['id']}/revert"
    assert (
        owner.put(
            f"/trees/{t}/people/{c['id']}/privacy", json={"privacy_level": "PRIVATE_TREE_ADMINS"}
        ).status_code
        == 200
    )
    with owner_session() as db:
        revision = db.get(RecordRevision, uuid.UUID(deleted["id"]))
        assert revision.after["_recovery"]["children"] == [child["id"]], revision.after
    contributor = member_factory(["CONTRIBUTOR"])
    denied = contributor.post(revert, json={})
    assert denied.status_code == 404, denied.text
    assert owner.get(path).status_code == 404
    assert owner.get(f"/trees/{t}/relationships/{child['id']}").json()["union_id"] is None
    restored = owner.post(revert, json={})
    assert restored.status_code == 200, restored.text
    assert owner.get(f"/trees/{t}/relationships/{child['id']}").json()["union_id"] == union["id"]
