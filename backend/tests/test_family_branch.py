"""Expanding the User Family Tree branch by branch (ADR-0040): `more_family` and `/branch`."""

from __future__ import annotations

import pytest

from tests.conftest import new_tree
from tests.helpers import create_person, link


@pytest.fixture
def family(owner, tree):
    """Nana = Nani -> Anita, Mama.  Dada = Dadi -> Ramesh.  Anita = Ramesh -> Son.
    Ramesh = (2nd) Sita -> Half.  Son = Bahu (Bahu's father Samdhi) -> Grandkid."""
    t = tree["id"]
    names = ["Nana", "Nani", "Mama", "Anita", "Ramesh", "Dada", "Dadi", "Sita", "Half", "Son", "Bahu"]
    p = {n: create_person(owner, t, n, "Pandey")["id"] for n in [*names, "Samdhi", "Grandkid"]}
    rel: dict[str, str] = {}
    for par in ("Nana", "Nani"):
        rel[f"{par}>Anita"] = link(owner, t, p[par], p["Anita"], "biological_parent")["id"]
        link(owner, t, p[par], p["Mama"], "biological_parent")
    for par in ("Dada", "Dadi"):
        link(owner, t, p[par], p["Ramesh"], "biological_parent")
    link(owner, t, p["Nana"], p["Nani"], "spouse")
    link(owner, t, p["Dada"], p["Dadi"], "spouse")
    link(owner, t, p["Anita"], p["Ramesh"], "spouse")
    link(owner, t, p["Ramesh"], p["Sita"], "divorced_spouse")
    link(owner, t, p["Ramesh"], p["Half"], "biological_parent")
    link(owner, t, p["Sita"], p["Half"], "biological_parent")
    for par in ("Anita", "Ramesh"):
        link(owner, t, p[par], p["Son"], "biological_parent")
    link(owner, t, p["Son"], p["Bahu"], "spouse")
    rel["Samdhi>Bahu"] = link(owner, t, p["Samdhi"], p["Bahu"], "biological_parent")["id"]
    for par in ("Son", "Bahu"):
        link(owner, t, p[par], p["Grandkid"], "biological_parent")
    return t, p, rel


def first(n):
    return n["person"]["display_name"].split()[0] if n["person"] else "?"


def more(g):
    return sorted(first(n) for n in g["nodes"] if n.get("more_family"))


def by_name(g):
    return {first(n): n for n in g["nodes"] if n["person"]}


def branch(client, t, pid, **params):
    r = client.get(f"/trees/{t}/people/{pid}/branch", params=params)
    assert r.status_code == 200, r.text
    return r.json()


def test_the_user_family_tree_marks_who_has_parents_or_siblings_off_the_chart(owner, family):
    t, p, _ = family
    g = owner.get(f"/trees/{t}/people/{p['Son']}/family-graph").json()
    # Son: half-brother Half; Anita: brother Mama; Bahu: father Samdhi. Everyone else is complete.
    assert more(g) == ["Anita", "Bahu", "Son"]
    # the ancestors graph never carries it
    assert more(owner.get(f"/trees/{t}/people/{p['Son']}/ancestors").json()) == []
    # in the descendants graph a wife's own family can be opened as well (ADR-0049)
    assert "Bahu" in more(owner.get(f"/trees/{t}/people/{p['Son']}/descendants").json())


def test_a_branch_is_parents_siblings_and_partners_one_level(owner, family):
    t, p, _ = family
    g = branch(owner, t, p["Anita"])
    assert g["direction"] == "branch" and g["root_id"] == p["Anita"]
    nodes = by_name(g)
    assert sorted(nodes) == ["Anita", "Mama", "Nana", "Nani", "Ramesh"]
    assert {k: v["generation"] for k, v in nodes.items()} == {
        "Anita": 0,
        "Mama": 0,
        "Nana": -1,
        "Nani": -1,
        "Ramesh": 0,
    }
    assert nodes["Ramesh"]["partner"] is True
    edges = {(e["source"], e["target"]) for e in g["edges"]}
    assert edges == {(p[a], p[c]) for a in ("Nana", "Nani") for c in ("Anita", "Mama")}
    assert {frozenset((u["a"], u["b"])) for u in g["unions"]} == {
        frozenset((p["Nana"], p["Nani"])),
        frozenset((p["Anita"], p["Ramesh"])),
    }
    # Ramesh's own parents are further: his card can be expanded in turn
    assert more(g) == ["Ramesh"]


def test_half_siblings_come_through_either_parent(owner, family):
    t, p, _ = family
    nodes = by_name(branch(owner, t, p["Son"]))
    assert {"Half", "Anita", "Ramesh", "Son"} <= set(nodes)
    assert nodes["Half"]["generation"] == 0


def test_disproven_parent_records_are_neither_walked_nor_counted(owner, family):
    t, p, rel = family
    r = owner.patch(f"/trees/{t}/relationships/{rel['Samdhi>Bahu']}", json={"evidence_status": "DISPROVEN"})
    assert r.status_code == 200, r.text
    g = owner.get(f"/trees/{t}/people/{p['Son']}/family-graph").json()
    assert "Bahu" not in more(g)
    assert sorted(by_name(branch(owner, t, p["Bahu"]))) == ["Bahu", "Son"]


def test_lineage_filter_applies_to_the_branch_and_the_flag(owner, family):
    t, p, _ = family
    guru = create_person(owner, t, "Guru", "Pandey")["id"]
    link(owner, t, guru, p["Grandkid"], "adoptive_parent", lineage="legal")
    assert "Guru" in by_name(branch(owner, t, p["Grandkid"]))
    bio = branch(owner, t, p["Grandkid"], lineage="biological")
    assert "Guru" not in by_name(bio)
    g = owner.get(f"/trees/{t}/people/{p['Son']}/family-graph", params={"lineage": "biological"}).json()
    assert "Grandkid" not in more(g)


def test_a_hidden_relative_stays_a_placeholder(owner, family, member_factory):
    t, p, _ = family
    r = owner.put(f"/trees/{t}/people/{p['Mama']}/privacy", json={"privacy_level": "PRIVATE_TREE_ADMINS"})
    assert r.status_code == 200, r.text
    viewer = member_factory(["VIEWER"])
    g = branch(viewer, t, p["Anita"])
    hidden = [n for n in g["nodes"] if n["hidden"]]
    assert len(hidden) == 1 and hidden[0]["person"] is None and hidden[0]["more_family"] is False
    raw = str(g)
    assert p["Mama"] not in raw and "Mama Pandey" not in raw
    # a hidden person is never a branch's starting point
    assert viewer.get(f"/trees/{t}/people/{p['Mama']}/branch").status_code == 404


def test_a_concealed_provisional_person_never_sets_the_flag_or_appears(owner, tree, member_factory):
    from tests.test_provisional_people import _mama_via_unknown_mother

    t = tree["id"]
    me = create_person(owner, t, "Aarav", status="deceased", sex="male")["id"]
    creator = member_factory(["CONTRIBUTOR"], name="Creator")
    prov, mama = _mama_via_unknown_mother(creator, t, me)
    viewer = member_factory(["VIEWER"])
    g = viewer.get(f"/trees/{t}/people/{me}/family-graph").json()
    assert more(g) == []
    b = branch(viewer, t, me)
    assert [n["id"] for n in b["nodes"]] == [me]
    for leak in (prov["id"], mama["id"]):
        assert leak not in str(g) and leak not in str(b)


def test_branch_is_tree_scoped(owner, family, make_client):
    t, p, _ = family
    stranger = make_client()
    stranger.register(name="Stranger")
    other = new_tree(stranger, "Other Family")
    assert stranger.get(f"/trees/{t}/people/{p['Anita']}/branch").status_code == 404
    # someone from another tree, asked for through one's own tree
    assert stranger.get(f"/trees/{other['id']}/people/{p['Anita']}/branch").status_code == 404
    mine = create_person(stranger, other["id"], "Mine")["id"]
    assert owner.get(f"/trees/{t}/people/{mine}/branch").status_code == 404
