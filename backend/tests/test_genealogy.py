from __future__ import annotations

from itertools import pairwise

from tests.helpers import create_person, exact, link, person_body


def test_core_flow_add_parents_spouse_child_and_view_tree(owner, tree):
    t = tree["id"]
    me = create_person(
        owner,
        t,
        "Krishnan",
        sex="male",
        status="living",
        birth={
            "date": exact(1950, 6, 12),
            "time": {"value": "05:30", "precision": "approximate", "source": "verbal"},
            "place_as_recorded": "Kanchipuram, Madras Presidency",
        },
    )
    assert me["birth"]["time_display"] == "05:30 (approximate)"
    # parents
    r = owner.post(
        f"/trees/{t}/people/{me['id']}/relatives",
        json={"relation": "parent", "new_person": person_body("Ramaswamy", sex="male")},
    )
    assert r.status_code == 201, r.text
    father = r.json()["person"]
    r = owner.post(
        f"/trees/{t}/people/{me['id']}/relatives",
        json={"relation": "parent", "new_person": person_body("Lakshmi", sex="female")},
    )
    mother = r.json()["person"]
    # spouse
    r = owner.post(
        f"/trees/{t}/people/{me['id']}/relatives",
        json={
            "relation": "spouse",
            "new_person": person_body("Meena", "Iyer", status="living", sex="female"),
        },
    )
    assert r.status_code == 201
    union = r.json()["relationships"][0]
    spouse = r.json()["person"]
    # child of this union → both parents linked
    r = owner.post(
        f"/trees/{t}/people/{me['id']}/relatives",
        json={
            "relation": "child",
            "union_id": union["id"],
            "new_person": person_body("Anand", status="living", sex="male"),
        },
    )
    assert r.status_code == 201
    assert len(r.json()["relationships"]) == 2
    child = r.json()["person"]

    fam = owner.get(f"/trees/{t}/people/{me['id']}/family").json()
    assert {p["person"]["id"] for p in fam["parents"]} == {father["id"], mother["id"]}
    assert fam["unions"][0]["partner"]["person"]["id"] == spouse["id"]
    assert [c["person"]["id"] for c in fam["unions"][0]["children"]] == [child["id"]]

    anc = owner.get(f"/trees/{t}/people/{child['id']}/ancestors?depth=3").json()
    ids = {n["id"] for n in anc["nodes"]}
    assert {father["id"], mother["id"], me["id"], spouse["id"], child["id"]} <= ids
    desc = owner.get(f"/trees/{t}/people/{father['id']}/descendants?depth=3").json()
    assert {me["id"], child["id"]} <= {n["id"] for n in desc["nodes"]}

    path = owner.get(f"/trees/{t}/relationship-path", params={"from": child["id"], "to": father["id"]}).json()
    assert path["label"] == "grandfather"
    path = owner.get(f"/trees/{t}/relationship-path", params={"from": me["id"], "to": spouse["id"]}).json()
    assert path["label"] == "wife"
    path = owner.get(
        f"/trees/{t}/relationship-path", params={"from": spouse["id"], "to": father["id"]}
    ).json()
    assert path["label"] == "father-in-law"


def test_approximate_time_cannot_be_marked_exact(owner, tree):
    r = owner.post(
        f"/trees/{tree['id']}/people",
        json=person_body(
            "Asha",
            birth={
                "date": exact(1990, 1, 1),
                "time": {"value": "05:00", "precision": "exact", "source": "verbal"},
            },
        ),
    )
    assert r.status_code == 422


def test_incomplete_dates_are_not_padded(owner, tree):
    p = create_person(owner, tree["id"], "Old", birth={"date": {"precision": "year_only", "year": 1880}})
    assert p["birth"]["date"] == {
        "calendar": "gregorian",
        "precision": "year_only",
        "year": 1880,
        "redacted": False,
    }
    r = owner.post(
        f"/trees/{tree['id']}/people",
        json=person_body("Bad", birth={"date": {"precision": "exact", "year": 1900}}),
    )
    assert r.status_code == 422
    c = create_person(owner, tree["id"], "Circa", birth={"date": {"precision": "circa", "year": 1900}})
    assert c["birth"]["date_display"] == "c. 1900"
    vs = create_person(
        owner,
        tree["id"],
        "Samvat",
        birth={
            "date": {
                "calendar": "vikram_samvat",
                "precision": "year_only",
                "year": 1990,
                "original_text": "संवत् १९९०",
            }
        },
    )
    assert "vikram_samvat" in vs["birth"]["date_display"]


def test_biological_and_adoptive_parents_coexist_with_lineage_views(owner, tree):
    t = tree["id"]
    child = create_person(owner, t, "Ravi", status="living")
    bio = create_person(owner, t, "BioDad", sex="male")
    adopt = create_person(owner, t, "AdoptDad", sex="male")
    link(owner, t, bio["id"], child["id"], "biological_parent")
    link(owner, t, adopt["id"], child["id"], "adoptive_parent", subtype="dattak")
    fam = owner.get(f"/trees/{t}/people/{child['id']}/family").json()
    assert {p["relationship_type"] for p in fam["parents"]} == {"biological_parent", "adoptive_parent"}
    bio_only = owner.get(f"/trees/{t}/people/{child['id']}/family?lineage=biological").json()
    assert [p["person"]["id"] for p in bio_only["parents"]] == [bio["id"]]
    legal = owner.get(f"/trees/{t}/people/{child['id']}/ancestors?lineage=legal").json()
    assert adopt["id"] in {n["id"] for n in legal["nodes"]} and bio["id"] not in {
        n["id"] for n in legal["nodes"]
    }
    path = owner.get(f"/trees/{t}/relationship-path", params={"from": child["id"], "to": adopt["id"]}).json()
    assert path["label"] == "adoptive-father"


def test_multiple_spouses_and_half_siblings(owner, tree):
    t = tree["id"]
    dad = create_person(owner, t, "Dad", sex="male")
    w1 = create_person(owner, t, "Wife1", sex="female")
    w2 = create_person(owner, t, "Wife2", sex="female")
    u1 = link(owner, t, dad["id"], w1["id"], "divorced_spouse")
    u2 = link(owner, t, dad["id"], w2["id"], "spouse")
    k1 = owner.post(
        f"/trees/{t}/people/{dad['id']}/relatives",
        json={"relation": "child", "union_id": u1["id"], "new_person": person_body("Kid1", sex="male")},
    ).json()["person"]
    k2 = owner.post(
        f"/trees/{t}/people/{dad['id']}/relatives",
        json={"relation": "child", "union_id": u2["id"], "new_person": person_body("Kid2", sex="female")},
    ).json()["person"]
    fam = owner.get(f"/trees/{t}/people/{dad['id']}/family").json()
    assert len(fam["unions"]) == 2
    kid_fam = owner.get(f"/trees/{t}/people/{k1['id']}/family").json()
    assert kid_fam["siblings"][0]["kind"] == "half"
    path = owner.get(f"/trees/{t}/relationship-path", params={"from": k1["id"], "to": k2["id"]}).json()
    assert path["label"] == "half-sister"


def test_cousins_and_uncles(owner, tree):
    t = tree["id"]
    gp = create_person(owner, t, "Grandpa", sex="male")
    a = create_person(owner, t, "A", sex="male")
    b = create_person(owner, t, "B", sex="male")
    for x in (a, b):
        link(owner, t, gp["id"], x["id"], "biological_parent")
    a1 = create_person(owner, t, "A1", sex="male")
    b1 = create_person(owner, t, "B1", sex="female")
    link(owner, t, a["id"], a1["id"], "biological_parent")
    link(owner, t, b["id"], b1["id"], "biological_parent")
    b2 = create_person(owner, t, "B2", sex="male")
    link(owner, t, b1["id"], b2["id"], "biological_parent")
    get = lambda x, y: owner.get(
        f"/trees/{t}/relationship-path", params={"from": x["id"], "to": y["id"]}
    ).json()
    assert get(a1, b1)["label"] == "first cousin"
    assert get(a1, b)["label"] == "uncle"
    assert get(a1, b)["chain"] == ["father", "brother"]
    assert get(a1, b2)["label"] == "first cousin once removed"
    assert get(b, a1)["label"] == "nephew"


def test_cycle_prevented(owner, tree):
    t = tree["id"]
    x = create_person(owner, t, "X")
    y = create_person(owner, t, "Y")
    z = create_person(owner, t, "Z")
    link(owner, t, x["id"], y["id"], "biological_parent")
    link(owner, t, y["id"], z["id"], "biological_parent")
    r = owner.post(
        f"/trees/{t}/relationships",
        json={"person_a_id": z["id"], "person_b_id": x["id"], "type": "biological_parent"},
    )
    assert r.status_code == 422 and r.json()["error"]["code"] == "relationship_cycle"
    r = owner.post(
        f"/trees/{t}/relationships", json={"person_a_id": x["id"], "person_b_id": x["id"], "type": "spouse"}
    )
    assert r.status_code == 422


def test_duplicate_and_third_biological_parent_rejected(owner, tree):
    t = tree["id"]
    c = create_person(owner, t, "C")
    p1, p2, p3 = (create_person(owner, t, n) for n in ("P1", "P2", "P3"))
    link(owner, t, p1["id"], c["id"], "biological_parent")
    r = owner.post(
        f"/trees/{t}/relationships",
        json={"person_a_id": p1["id"], "person_b_id": c["id"], "type": "biological_parent"},
    )
    assert r.status_code == 409
    link(owner, t, p2["id"], c["id"], "biological_parent")
    r = owner.post(
        f"/trees/{t}/relationships",
        json={"person_a_id": p3["id"], "person_b_id": c["id"], "type": "biological_parent"},
    )
    assert r.status_code == 409
    # recorded as a disputed claim instead — preserved, not overwritten
    link(owner, t, p3["id"], c["id"], "biological_parent", evidence_status="DISPUTED")


def test_competing_birth_claims_are_preserved(owner, tree):
    t = tree["id"]
    p = create_person(owner, t, "Kavya", birth={"date": exact(1960, 3, 1)})
    r = owner.post(
        f"/trees/{t}/events",
        json={
            "type": "birth",
            "date": exact(1960, 3, 4),
            "participants": [{"person_id": p["id"]}],
            "evidence_status": "SOURCED",
        },
    )
    assert r.status_code == 201
    assert r.json()["is_preferred"] is False
    events = owner.get(f"/trees/{t}/people/{p['id']}/events?type=birth").json()
    assert len(events) == 2
    assert owner.get(f"/trees/{t}/people/{p['id']}").json()["birth"]["date"]["day"] == 1


def test_names_multilingual_and_search(owner, tree):
    t = tree["id"]
    r = owner.post(
        f"/trees/{t}/people",
        json={
            "profile_status": "deceased",
            "names": [
                {"full_name_as_recorded": "रामस्वामी अय्यर", "language": "hi", "type": "birth"},
                {
                    "given_name": "Ramaswamy",
                    "surname": "Iyer",
                    "type": "transliteration",
                    "is_preferred": True,
                },
            ],
        },
    )
    assert r.status_code == 201
    p = r.json()
    assert p["display_name"] == "Ramaswamy Iyer"
    scripts = {n["script"] for n in p["names"]}
    assert {"Deva", "Latn"} <= scripts
    found = owner.get(f"/trees/{t}/people", params={"q": "ramaswami"}).json()["items"]
    assert found and found[0]["id"] == p["id"]
    found_deva = owner.get(f"/trees/{t}/people", params={"q": "रामस्वामी"}).json()["items"]
    assert found_deva and found_deva[0]["id"] == p["id"]


def test_place_history_preserved_on_rename(owner, tree):
    t = tree["id"]
    r = owner.post(f"/trees/{t}/places", json={"canonical_name": "Madras", "place_type": "city"})
    pl = r.json()
    r = owner.patch(f"/trees/{t}/places/{pl['id']}", json={"canonical_name": "Chennai"})
    assert r.json()["canonical_name"] == "Chennai"
    assert any(h["name"] == "Madras" for h in r.json()["historical_names"])
    assert owner.get(f"/trees/{t}/places", params={"q": "madras"}).json()["items"][0]["id"] == pl["id"]


def test_migration_event(owner, tree):
    t = tree["id"]
    p = create_person(owner, t, "Traveller")
    origin = owner.post(f"/trees/{t}/places", json={"canonical_name": "Lahore", "place_type": "city"}).json()
    dest = owner.post(f"/trees/{t}/places", json={"canonical_name": "Delhi", "place_type": "city"}).json()
    r = owner.post(
        f"/trees/{t}/events",
        json={
            "type": "migration",
            "date": {"precision": "year_only", "year": 1947},
            "origin_place_id": origin["id"],
            "place_id": dest["id"],
            "reason": "Partition",
            "participants": [{"person_id": p["id"]}],
        },
    )
    assert r.status_code == 201
    assert r.json()["origin_place_name"] == "Lahore" and r.json()["place_name"] == "Delhi"


def test_soft_delete_and_restore(owner, tree):
    t = tree["id"]
    p = create_person(owner, t, "Temp")
    assert owner.delete(f"/trees/{t}/people/{p['id']}").status_code == 200
    assert owner.get(f"/trees/{t}/people/{p['id']}").status_code == 404
    assert owner.post(f"/trees/{t}/people/{p['id']}/restore").status_code == 200
    assert owner.get(f"/trees/{t}/people/{p['id']}").status_code == 200


def test_summaries_carry_qualified_dates(owner, tree):
    t = tree["id"]
    create_person(owner, t, "Old", birth={"date": {"calendar": "shaka", "precision": "circa", "year": 1840}})
    item = owner.get(f"/trees/{t}/people").json()["items"][0]
    assert item["birth_display"] == "c. 1840 (shaka)"
    assert item["birth_date"]["precision"] == "circa"


def test_descendant_graph_includes_in_law_partners(owner, tree):
    t = tree["id"]
    gp = create_person(owner, t, "Grandpa", sex="male")
    son = create_person(owner, t, "Son", sex="male")
    wife = create_person(owner, t, "DaughterInLaw", sex="female")
    kid = create_person(owner, t, "Kid")
    link(owner, t, gp["id"], son["id"], "biological_parent")
    link(owner, t, son["id"], wife["id"], "spouse")
    link(owner, t, son["id"], kid["id"], "biological_parent")
    link(owner, t, wife["id"], kid["id"], "biological_parent")
    g = owner.get(f"/trees/{t}/people/{gp['id']}/descendants?depth=3").json()
    partner = next(n for n in g["nodes"] if n["id"] == wife["id"])
    assert partner["partner"] is True and partner["generation"] == 1
    assert any({u["a"], u["b"]} == {son["id"], wife["id"]} for u in g["unions"])
    assert any(e["source"] == wife["id"] and e["target"] == kid["id"] for e in g["edges"])


def test_ancestor_and_descendant_graphs_carry_the_recorded_marriage_year(owner, tree, member_factory):
    """ADR-0037: the focused views show the marriage year too, under the same rule as the family graph."""
    t = tree["id"]
    dada = create_person(owner, t, "Dada", sex="male")
    dadi = create_person(owner, t, "Dadi", sex="female")
    son = create_person(owner, t, "Son", sex="male")
    bahu = create_person(owner, t, "Bahu", sex="female")
    kid = create_person(owner, t, "Kid")
    link(owner, t, dada["id"], dadi["id"], "spouse", start_date={"precision": "year_only", "year": 1962})
    link(owner, t, son["id"], bahu["id"], "spouse")  # no date recorded
    for par in (dada, dadi):
        link(owner, t, par["id"], son["id"], "biological_parent")
    for par in (son, bahu):
        link(owner, t, par["id"], kid["id"], "biological_parent")

    def years(g):
        return {frozenset((u["a"], u["b"])): u["start_year"] for u in g["unions"]}

    up = owner.get(f"/trees/{t}/people/{kid['id']}/ancestors?depth=3").json()
    assert years(up)[frozenset((dada["id"], dadi["id"]))] == 1962
    assert years(up)[frozenset((son["id"], bahu["id"]))] is None
    down = owner.get(f"/trees/{t}/people/{dada['id']}/descendants?depth=3").json()
    assert years(down)[frozenset((dada["id"], dadi["id"]))] == 1962

    # a partner hidden from the viewer: the union (and its year) is not sent at all
    r = owner.put(f"/trees/{t}/people/{dadi['id']}/privacy", json={"privacy_level": "PRIVATE_TREE_ADMINS"})
    assert r.status_code == 200, r.text
    viewer = member_factory(["VIEWER"])
    up = viewer.get(f"/trees/{t}/people/{kid['id']}/ancestors?depth=3").json()
    assert frozenset((dada["id"], dadi["id"])) not in years(up)
    assert "1962" not in str(up)


def test_deleted_people_listing_for_admins(owner, tree, member_factory):
    t = tree["id"]
    p = create_person(owner, t, "Removed")
    owner.delete(f"/trees/{t}/people/{p['id']}")
    listed = owner.get(f"/trees/{t}/people/deleted").json()
    assert [x["id"] for x in listed] == [p["id"]] and listed[0]["display_name"] == "Removed Iyer"
    assert member_factory(["CONTRIBUTOR"]).get(f"/trees/{t}/people/deleted").status_code == 403


def test_relationship_path_loads_only_the_neighbourhood(owner, tree, monkeypatch):
    """Regression (load test): the calculator used to load every edge in the tree on each call."""
    from app.modules.genealogy import engine

    t = tree["id"]
    gp = create_person(owner, t, "Grandpa", sex="male")
    a = create_person(owner, t, "A", sex="male")
    b = create_person(owner, t, "B", sex="male")
    link(owner, t, gp["id"], a["id"], "biological_parent")
    link(owner, t, gp["id"], b["id"], "biological_parent")
    a1 = create_person(owner, t, "A1", sex="male")
    b1 = create_person(owner, t, "B1", sex="female")
    link(owner, t, a["id"], a1["id"], "biological_parent")
    link(owner, t, b["id"], b1["id"], "biological_parent")
    # an unrelated family elsewhere in the same tree
    others = [create_person(owner, t, f"Other{i}") for i in range(4)]
    for x, y in pairwise(others):
        link(owner, t, x["id"], y["id"], "biological_parent")

    loaded: set[str] = set()
    orig = engine._LazyGraph.prefetch

    def spy(self, ids):  # type: ignore[no-untyped-def]
        ids = list(ids)
        loaded.update(str(i) for i in ids)
        return orig(self, ids)

    monkeypatch.setattr(engine._LazyGraph, "prefetch", spy)
    r = owner.get(f"/trees/{t}/relationship-path", params={"from": a1["id"], "to": b1["id"]}).json()
    assert r["label"] == "first cousin" and r["path"][0] == a1["id"] and r["path"][-1] == b1["id"]
    assert set(r["common_ancestor_ids"]) == {gp["id"]}
    assert loaded and not loaded & {o["id"] for o in others}
    # unconnected people: the search stops once the component is exhausted
    loaded.clear()
    r = owner.get(f"/trees/{t}/relationship-path", params={"from": a1["id"], "to": others[0]["id"]}).json()
    assert r["found"] is False


def test_user_family_graph_has_both_directions_and_complete_includes_other_branches(owner, tree):
    t = tree["id"]
    grandparent = create_person(owner, t, "Grandparent")
    parent = create_person(owner, t, "Parent")
    me = create_person(owner, t, "Me")
    child = create_person(owner, t, "Child")
    aunt = create_person(owner, t, "Aunt")
    other = create_person(owner, t, "Disconnected")
    link(owner, t, grandparent["id"], parent["id"], "biological_parent")
    link(owner, t, grandparent["id"], aunt["id"], "biological_parent")
    link(owner, t, parent["id"], me["id"], "biological_parent")
    link(owner, t, me["id"], child["id"], "biological_parent")
    r = owner.get(f"/trees/{t}/people/{me['id']}/family-graph?depth=25")
    assert r.status_code == 200, r.text
    data = r.json()
    generations = {n["id"]: n["generation"] for n in data["nodes"]}
    assert generations == {grandparent["id"]: -2, parent["id"]: -1, me["id"]: 0, child["id"]: 1}
    complete = owner.get(f"/trees/{t}/people/{me['id']}/complete-graph").json()
    assert {n["id"] for n in complete["nodes"]} == {
        p["id"] for p in [grandparent, parent, me, child, aunt, other]
    }
    assert len(complete["edges"]) == 4


def test_a_marriage_recorded_after_the_children_gathers_them(owner, tree):
    """Both parents first, the marriage later: the shared child stands under it, others do not."""
    tid = tree["id"]
    ids = {n: create_person(owner, tid, n)["id"] for n in ("Leela", "Mohan", "Nisha", "Alag")}
    for a, b in (("Leela", "Nisha"), ("Mohan", "Nisha"), ("Leela", "Alag")):
        link(owner, tid, ids[a], ids[b], "biological_parent")
    link(owner, tid, ids["Mohan"], ids["Leela"], "spouse")
    fam = owner.get(f"/trees/{tid}/people/{ids['Leela']}/family").json()
    assert [c["person"]["id"] for c in fam["unions"][0]["children"]] == [ids["Nisha"]]
    assert [c["person"]["id"] for c in fam["other_children"]] == [ids["Alag"]]
    # with a second marriage to the same person nobody guesses which one it was
    link(owner, tid, ids["Mohan"], ids["Leela"], "divorced_spouse")
    fam = owner.get(f"/trees/{tid}/people/{ids['Leela']}/family").json()
    assert all(not u["children"] for u in fam["unions"]) and len(fam["other_children"]) == 2
