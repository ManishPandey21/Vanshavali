"""UX audit items 15 and 50: births in the future, children older than parents, and activity that
names people only to readers who may see them."""

from __future__ import annotations

import datetime as dt
from typing import Any

import pytest

from app.core.dates import GenealogicalDate
from tests.helpers import create_person, exact, link, person_body

YEAR = dt.date.today().year


def _g(**kw: Any) -> GenealogicalDate:
    return GenealogicalDate.model_validate(kw)


@pytest.mark.parametrize(
    "date",
    [
        {"precision": "exact", "year": 2030, "month": 1, "day": 1},
        {"precision": "day_unknown", "year": 2026, "month": 7},
        {"precision": "exact", "year": 2026, "month": 6, "day": 16},
        {"precision": "year_only", "year": 2027},
        {"precision": "circa", "year": 2030},
        {"precision": "before", "year": 2090},
        {"precision": "after", "year": 2027},
        {"precision": "month_unknown", "year": 2027},
        {"precision": "range", "year": 2020, "end_year": 2040},
        {"precision": "year_only", "calendar": "vikram_samvat", "year": 2084},
        {"precision": "year_only", "calendar": "shaka", "year": 1949},
        {"precision": "year_only", "calendar": "hijri", "year": 1449},
    ],
)
def test_future_dates_are_recognised_in_every_precision_and_calendar(date: dict[str, Any]) -> None:
    assert _g(**date).starts_after(dt.date(2026, 6, 15))


@pytest.mark.parametrize(
    "date",
    [
        {"precision": "exact", "year": 2026, "month": 6, "day": 15},
        {"precision": "day_unknown", "year": 2026, "month": 6},
        {"precision": "year_only", "year": 2026},
        {"precision": "circa", "year": 2026},
        {"precision": "after", "year": 2025},
        {"precision": "unknown"},
        {"precision": "range", "year": 1990, "end_year": 2026},
        {"precision": "year_only", "calendar": "vikram_samvat", "year": 2083},
        {"precision": "year_only", "calendar": "shaka", "year": 1948},
        {"precision": "year_only", "calendar": "hijri", "year": 1448},
        {"precision": "year_only", "calendar": "other", "year": 9999},
        {"precision": "exact", "calendar": "vikram_samvat", "year": 2045, "month": 2, "day": 30},
    ],
)
def test_past_and_uncertain_dates_are_never_called_future(date: dict[str, Any]) -> None:
    assert not _g(**date).starts_after(dt.date(2026, 6, 15))


def test_a_birth_in_the_future_is_refused_everywhere(owner: Any, tree: dict[str, Any]) -> None:
    t = tree["id"]
    future = {"precision": "year_only", "year": YEAR + 5}
    r = owner.post(f"/trees/{t}/people", json=person_body("Kal", birth={"date": future}))
    assert (r.status_code, r.json()["error"]["code"]) == (422, "birth_in_future")
    asha = create_person(owner, t, "Asha", birth={"date": exact(1950, 1, 2)})
    r = owner.post(
        f"/trees/{t}/people/{asha['id']}/relatives",
        json={
            "relation": "child",
            "relationship_type": "biological_parent",
            "new_person": person_body("Kal", birth={"date": future}),
        },
    )
    assert r.json()["error"]["code"] == "birth_in_future"
    birth = next(
        e for e in owner.get(f"/trees/{t}/people/{asha['id']}/events").json() if e["type"] == "birth"
    )
    r = owner.patch(f"/trees/{t}/events/{birth['id']}", json={"date": future})
    assert (r.status_code, r.json()["error"]["code"]) == (422, "birth_in_future")
    body = {"type": "birth", "date": future, "participants": [{"person_id": asha["id"], "role": "principal"}]}
    assert owner.post(f"/trees/{t}/events", json=body).json()["error"]["code"] == "birth_in_future"
    # other events may still be planned ahead, and the stored birth is untouched
    wedding = body | {"type": "marriage"}
    assert owner.post(f"/trees/{t}/events", json=wedding).status_code == 201
    assert owner.get(f"/trees/{t}/people/{asha['id']}").json()["birth"]["date"]["year"] == 1950


def test_birth_check_warns_without_blocking(owner: Any, tree: dict[str, Any]) -> None:
    t = tree["id"]
    father = create_person(owner, t, "Ramesh", birth={"date": exact(1950, 1, 2)})
    son = create_person(owner, t, "Aarav", birth={"date": exact(1975, 1, 2)})
    link(owner, t, father["id"], son["id"], "biological_parent")

    def check(pid: str, **body: Any) -> list[tuple[str, str]]:
        r = owner.post(f"/trees/{t}/people/{pid}/birth-check", json=body)
        assert r.status_code == 200, r.text
        return [(c["person"]["id"], c["role"]) for c in r.json()["child_older_than_parent"]]

    y = lambda n: {"precision": "year_only", "year": n}
    assert check(son["id"], date=y(1940)) == [(father["id"], "parent")]
    assert check(father["id"], date=y(1980)) == [(son["id"], "child")]
    assert check(son["id"], date=y(1950)) == []  # overlapping dates never warn
    assert check(son["id"], date={"precision": "before", "year": 1940}) == []
    assert check(father["id"], subject="child", date=y(1930)) == [(father["id"], "parent")]
    assert check(father["id"], subject="parent", date=y(1960)) == [(father["id"], "child")]
    # linking someone who is already in the tree
    assert check(son["id"], subject="child", other_person_id=father["id"]) == [(son["id"], "parent")]
    # it only warns: the family may still save it
    birth = next(e for e in owner.get(f"/trees/{t}/people/{son['id']}/events").json() if e["type"] == "birth")
    assert owner.patch(f"/trees/{t}/events/{birth['id']}", json={"date": y(1940)}).status_code == 200


def test_birth_check_reveals_no_hidden_relative_and_stays_in_its_tree(
    owner: Any, tree: dict[str, Any], member_factory: Any, make_client: Any
) -> None:
    t = tree["id"]
    father = create_person(
        owner, t, "Ramesh", birth={"date": exact(1950, 1, 2)}, privacy_level="PRIVATE_TREE_ADMINS"
    )
    son = create_person(owner, t, "Aarav", birth={"date": exact(1975, 1, 2)})
    link(owner, t, father["id"], son["id"], "biological_parent")
    viewer = member_factory(["CONTRIBUTOR"])
    body = {"date": {"precision": "year_only", "year": 1940}}
    r = viewer.post(f"/trees/{t}/people/{son['id']}/birth-check", json=body)
    assert (r.status_code, r.json()) == (200, {"child_older_than_parent": []})
    assert viewer.post(f"/trees/{t}/people/{father['id']}/birth-check", json=body).status_code == 404
    r = viewer.post(f"/trees/{t}/people/{son['id']}/birth-check", json={"other_person_id": father["id"]})
    assert r.status_code == 404
    stranger = make_client()
    stranger.register()
    assert stranger.post(f"/trees/{t}/people/{son['id']}/birth-check", json=body).status_code == 404


def test_activity_names_people_the_reader_may_see(owner: Any, tree: dict[str, Any]) -> None:
    t = tree["id"]
    asha = create_person(owner, t, "Asha", birth={"date": exact(1950, 1, 2)})
    ravi = create_person(owner, t, "Ravi")
    rel = link(owner, t, asha["id"], ravi["id"], "biological_parent")
    owner.patch(f"/trees/{t}/people/{asha['id']}", json={"occupation": "Teacher"})
    assert owner.delete(f"/trees/{t}/relationships/{rel['id']}").status_code == 200
    assert owner.delete(f"/trees/{t}/people/{ravi['id']}").status_code == 200

    def people(action: str) -> list[tuple[str, bool]]:
        items = owner.get(f"/trees/{t}/audit", params={"action": action}).json()["items"]
        return [(p["display_name"], p["removed"]) for p in items[0]["people"]]

    assert people("person.changed") == [("Asha Iyer", False)]
    assert people("person.deleted") == [("Ravi Iyer", True)]
    # a link that is gone is still described by the two people it joined
    assert people("relationship.removed") == [("Asha Iyer", False), ("Ravi Iyer", True)]
    r = owner.post(f"/trees/{t}/people/{ravi['id']}/erase", json={"reason": "family asked", "confirm": True})
    assert r.status_code == 200, r.text
    assert people("person.erased") == []
    assert people("relationship.added") == []  # all or nothing
    assert "Ravi" not in owner.get(f"/trees/{t}/audit", params={"limit": 200}).text


def test_activity_never_names_a_person_hidden_from_the_reader(
    owner: Any, tree: dict[str, Any], member_factory: Any
) -> None:

    t = tree["id"]
    asha = create_person(owner, t, "Asha")
    secret = create_person(owner, t, "Gupt")
    link(owner, t, asha["id"], secret["id"], "biological_parent")
    admin = member_factory(["FAMILY_ADMIN"])
    before = admin.get(f"/trees/{t}/audit", params={"limit": 200})
    assert before.status_code == 200 and "Gupt" in before.text
    r = owner.put(f"/trees/{t}/people/{secret['id']}/privacy", json={"privacy_level": "PRIVATE_SELF"})
    assert r.status_code == 200, r.text
    assert admin.get(f"/trees/{t}/people/{secret['id']}").status_code == 404
    after = admin.get(f"/trees/{t}/audit", params={"limit": 200})
    assert "Gupt" not in after.text
    added = next(e for e in after.json()["items"] if e["action"] == "relationship.added")
    assert added["people"] == []


def test_history_says_which_relative_and_which_event(owner: Any, tree: dict[str, Any]) -> None:
    t = tree["id"]
    asha = create_person(owner, t, "Asha", birth={"date": exact(1950, 1, 2)})
    ravi = create_person(owner, t, "Ravi")
    link(owner, t, asha["id"], ravi["id"], "biological_parent")

    def rows(pid: str) -> list[dict[str, Any]]:
        return owner.get(f"/trees/{t}/people/{pid}/history").json()["items"]

    mine = next(r for r in rows(asha["id"]) if r["record_type"] == "relationship")
    assert (mine["relative"]["display_name"], mine["relative_is"]) == ("Ravi Iyer", "child")
    his = next(r for r in rows(ravi["id"]) if r["record_type"] == "relationship")
    assert (his["relative"]["display_name"], his["relative_is"]) == ("Asha Iyer", "parent")
    assert "birth" in [r["event_type"] for r in rows(asha["id"])]


def test_a_gedcom_file_with_a_future_birth_still_imports_with_a_warning(
    owner: Any, tree: dict[str, Any]
) -> None:
    from tests.test_gedcom import _import

    ged = f"0 HEAD\n1 GEDC\n2 VERS 7.0\n0 @I1@ INDI\n1 NAME Kal /Iyer/\n1 BIRT\n2 DATE {YEAR + 5}\n0 TRLR\n"
    _import(owner, tree["id"], ged)
    job = owner.get(f"/trees/{tree['id']}/imports").json()[0]
    report = owner.get(f"/trees/{tree['id']}/imports/{job['id']}").json()["report"]
    assert "birth_in_future" in [w["code"] for w in report["warnings"]]
    kal = owner.get(f"/trees/{tree['id']}/people").json()["items"][0]
    assert kal["birth_year"] == YEAR + 5  # kept as recorded, never silently changed
    birth = owner.get(f"/trees/{tree['id']}/people/{kal['id']}/events").json()[0]
    # other details of an imported birth can still be corrected
    body = {"date": birth["date"], "place_as_recorded": "Kashi"}
    assert owner.patch(f"/trees/{tree['id']}/events/{birth['id']}", json=body).status_code == 200
