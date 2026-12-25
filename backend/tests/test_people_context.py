"""ADR-0050: telling people apart (parents, partner, place, relation) and where the tree opens."""

from __future__ import annotations

import uuid
from typing import Any

from sqlalchemy import text

from app.core.db import get_engine
from tests.conftest import new_tree
from tests.helpers import create_person, exact, link


def _context(client: Any, tree_id: str, *ids: str) -> Any:
    return client.post(f"/trees/{tree_id}/people-context", json={"person_ids": list(ids), "lang": "hi"})


def _family(owner: Any, tid: str) -> dict[str, dict[str, Any]]:
    out = {n: create_person(owner, tid, n) for n in ("Dada", "Main", "Alag")}
    out["Papa"] = create_person(
        owner,
        tid,
        "Papa",
        birth={"date": exact(1950, 1, 1), "place_as_recorded": "Rampur, Uttar Pradesh"},
    )
    link(owner, tid, out["Dada"]["id"], out["Papa"]["id"], "biological_parent")
    link(owner, tid, out["Papa"]["id"], out["Main"]["id"], "biological_parent")
    return out


def test_context_names_parents_place_and_the_relation_to_the_reader(owner, tree):
    tid = tree["id"]
    f = _family(owner, tid)
    before = {c["person_id"]: c for c in _context(owner, tid, *(p["id"] for p in f.values())).json()}
    assert before[f["Papa"]["id"]]["parents"] == ["Dada Iyer"]
    assert before[f["Papa"]["id"]]["relation"] is None, "nobody is linked to the reader yet"
    assert before[f["Alag"]["id"]]["parents"] == []

    with get_engine().begin() as c:
        c.execute(
            text("UPDATE tree_membership SET linked_person_id = :p WHERE tree_id = :t"),
            {"p": f["Main"]["id"], "t": tid},
        )
    after = {c["person_id"]: c for c in _context(owner, tid, *(p["id"] for p in f.values())).json()}
    grandfather = after[f["Dada"]["id"]]["relation"]
    assert grandfather["chain"] == ["parent", "parent"] or grandfather["label"].startswith("grand")
    assert after[f["Main"]["id"]]["relation"] is None, "nobody is a relative of themselves"
    assert after[f["Alag"]["id"]]["relation"] is None
    assert after[f["Papa"]["id"]]["place"] == "Rampur"
    assert owner.get(f"/trees/{tid}/start-person").json()["is_me"] is True


def test_context_never_leaves_the_tree_and_leaves_out_unknown_people(owner, tree, make_client):
    tid = tree["id"]
    f = _family(owner, tid)
    other = new_tree(owner, "Other")
    foreign = create_person(owner, other["id"], "Videshi")
    got = _context(owner, tid, f["Papa"]["id"], foreign["id"], str(uuid.uuid4())).json()
    assert [c["person_id"] for c in got] == [f["Papa"]["id"]]
    stranger = make_client()
    stranger.register()
    assert _context(stranger, tid, f["Papa"]["id"]).status_code == 404
    assert stranger.get(f"/trees/{tid}/start-person").status_code == 404
    assert _context(owner, tid, *(str(uuid.uuid4()) for _ in range(61))).status_code == 422


def test_context_does_not_name_someone_the_reader_may_not_see(owner, tree, member_factory):
    tid = tree["id"]
    f = _family(owner, tid)
    hidden = owner.put(
        f"/trees/{tid}/people/{f['Dada']['id']}/privacy", json={"privacy_level": "PRIVATE_TREE_ADMINS"}
    )
    assert hidden.status_code == 200, hidden.text
    viewer = member_factory(["VIEWER"])
    got = {c["person_id"]: c for c in _context(viewer, tid, f["Dada"]["id"], f["Papa"]["id"]).json()}
    assert f["Dada"]["id"] not in got
    assert got[f["Papa"]["id"]]["parents"] == []


def test_the_tree_opens_on_the_person_with_the_most_relatives(owner, tree):
    tid = tree["id"]
    assert owner.get(f"/trees/{tid}/start-person").json() == {"person": None, "is_me": False}
    lone = create_person(owner, tid, "Akela")
    assert owner.get(f"/trees/{tid}/start-person").json()["person"]["id"] == lone["id"]
    f = _family(owner, tid)
    start = owner.get(f"/trees/{tid}/start-person").json()
    assert start["person"]["id"] == f["Papa"]["id"] and start["is_me"] is False


def test_the_poster_starts_from_the_person_with_the_fullest_sheet(owner, tree, member_factory, make_client):
    tid = tree["id"]
    f = _family(owner, tid)
    beti = create_person(owner, tid, "Beti")
    link(owner, tid, f["Main"]["id"], beti["id"], "biological_parent")
    url = f"/trees/{tid}/start-person"
    assert owner.get(url).json()["person"]["id"] != beti["id"], "the tree itself opens as before"
    got = owner.get(url, params={"for_poster": True}).json()
    assert got["person"]["id"] == beti["id"] and got["is_me"] is False, "three ancestors, nobody has more"

    # someone the reader may not see is neither offered nor counted
    mama = create_person(owner, tid, "Mama")
    link(owner, tid, mama["id"], f["Alag"]["id"], "biological_parent")
    for pid in (beti["id"], f["Papa"]["id"], f["Dada"]["id"]):
        r = owner.put(f"/trees/{tid}/people/{pid}/privacy", json={"privacy_level": "PRIVATE_TREE_ADMINS"})
        assert r.status_code == 200, r.text
    viewer = member_factory(["VIEWER"])
    assert viewer.get(url, params={"for_poster": True}).json()["person"]["id"] == f["Alag"]["id"]
    stranger = make_client()
    stranger.register()
    assert stranger.get(url, params={"for_poster": True}).status_code == 404


def test_the_poster_starts_from_the_reader_when_linked(owner, tree):
    tid = tree["id"]
    f = _family(owner, tid)
    with get_engine().begin() as c:
        c.execute(
            text("UPDATE tree_membership SET linked_person_id = :p WHERE tree_id = :t"),
            {"p": f["Dada"]["id"], "t": tid},
        )
    got = owner.get(f"/trees/{tid}/start-person", params={"for_poster": True}).json()
    assert got["person"]["id"] == f["Dada"]["id"] and got["is_me"] is True


def test_a_husband_or_wife_is_called_so_on_the_card_and_the_relationship_page(owner, tree):
    """The direct marriage said only "spouse", so the word packs could not say पति or पत्नी."""
    tid = tree["id"]
    me = create_person(owner, tid, "Main", sex_at_birth="female")["id"]
    ids = {
        "husband": create_person(owner, tid, "Pati", sex_at_birth="male")["id"],
        "spouse": create_person(owner, tid, "Anjaan")["id"],
        "former": create_person(owner, tid, "Purana", sex_at_birth="male")["id"],
    }
    for who, kind in (("husband", "spouse"), ("spouse", "spouse"), ("former", "divorced_spouse")):
        link(owner, tid, me, ids[who], kind)
    with get_engine().begin() as c:
        c.execute(
            text("UPDATE tree_membership SET linked_person_id = :p WHERE tree_id = :t"), {"p": me, "t": tid}
        )
    card = {c["person_id"]: c["relation"] for c in _context(owner, tid, *ids.values()).json()}

    def page(a: str, b: str) -> Any:
        return owner.get(f"/trees/{tid}/relationship-path", params={"from": a, "to": b, "lang": "hi"}).json()

    for relation in (card[ids["husband"]], page(me, ids["husband"])):
        assert (relation["label"], relation["chain"]) == ("husband", ["husband"])
        assert relation["terms"][0]["term"] == "पति"
    wife = page(ids["husband"], me)
    assert wife["chain"] == ["wife"] and wife["terms"][0]["term"] == "पत्नी"
    # not recorded is not guessed, and a former husband is not called husband
    assert card[ids["spouse"]]["chain"] == ["spouse"] and card[ids["spouse"]]["terms"] == []
    assert card[ids["former"]]["label"] == "former spouse" and card[ids["former"]]["chain"] == ["spouse"]
    # a family's own word for either still counts
    owner.put(f"/trees/{tid}/kinship-overrides", json={"pattern": "spouse", "lang": "hi", "word": "घरवाले"})
    assert page(me, ids["husband"])["terms"][0]["term"] == "घरवाले"
