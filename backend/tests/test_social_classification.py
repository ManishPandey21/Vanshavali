"""Optional, self-declared social classification (ADR-0036).

Community, sub-community, lineage (vansh), gotra, clan (kul) and government category are all
optional; lists only help typing; nothing is inferred; the government category is visible to the
person and the tree owner only, and none of the sensitive values reach a public page or an export
made by someone who may not read them.
"""

from __future__ import annotations

from typing import Any

import pytest

from app.modules.masterdata.loader import load_packs, read_packs
from tests.conftest import new_tree, owner_session
from tests.helpers import create_person, exact, link

SOCIAL = ("community", "jati_or_subgroup", "vansh", "gotra", "kula_or_vamsha", "government_category")


@pytest.fixture(autouse=True)
def _lists() -> None:
    with owner_session() as db:
        load_packs(db, read_packs())


def _add(client: Any, tree_id: str, person_id: str, **body: Any) -> Any:
    return client.post(f"/trees/{tree_id}/people/{person_id}/heritage", json=body)


def _category(code: str = "obc", label: str = "OBC") -> dict[str, Any]:
    return {
        "attribute": "government_category",
        "value_text": label,
        "value_json": {"vocabulary": "government_category", "code": code},
    }


def _attrs(client: Any, tree_id: str, person_id: str) -> list[str]:
    r = client.get(f"/trees/{tree_id}/people/{person_id}/heritage")
    assert r.status_code == 200, r.text
    return [a["attribute"] for a in r.json()["attributes"]]


def test_everything_is_optional_and_each_field_takes_prefer_not_to_say(owner, tree):
    t = tree["id"]
    p = create_person(owner, t, "Asha")  # a person is complete with none of these recorded
    assert _attrs(owner, t, p["id"]) == []
    for attr in SOCIAL:
        for status in ("withheld", "not_applicable", "unknown"):
            r = _add(owner, t, p["id"], attribute=attr, value_status=status, is_preferred=False)
            assert r.status_code == 201, (attr, status, r.text)


def test_lists_only_suggest_and_a_persons_own_words_are_accepted(owner, tree):
    t = tree["id"]
    p = create_person(owner, t, "Meera")
    own_words = {
        "community": "Our own community name",
        "jati_or_subgroup": "Our regional tradition",
        "vansh": "Our vansh",
        "gotra": "Our gotra",
        "kula_or_vamsha": "Our kul",
    }
    for attr, text in own_words.items():
        assert _add(owner, t, p["id"], attribute=attr, value_text=text).status_code == 201, attr
    q = create_person(owner, t, "Kiran")
    picked = {
        "community": ("community", "brahmin", "Brahmin"),
        "jati_or_subgroup": ("sub_community", "saryuparin", "Saryuparin (Sarjupari)"),
        "vansh": ("vansha", "suryavanshi", "Suryavanshi"),
        "kula_or_vamsha": ("kula", "rathore", "Rathore"),
        "gotra": ("gotra", "vatsa", "Vatsa"),
    }
    for attr, (vocab, code, label) in picked.items():
        r = _add(
            owner,
            t,
            q["id"],
            attribute=attr,
            value_text=label,
            value_json={"vocabulary": vocab, "code": code},
        )
        assert r.status_code == 201, (attr, r.text)
    # an entry of one list is never accepted for another field
    wrong = _add(
        owner,
        t,
        q["id"],
        attribute="vansh",
        value_text="Rathore",
        value_json={"vocabulary": "kula", "code": "rathore"},
    )
    assert wrong.status_code == 422 and wrong.json()["error"]["code"] == "invalid_vocabulary_reference"


def test_suggestions_are_searchable_by_local_spelling(owner, tree):
    t = tree["id"]
    r = owner.get(f"/trees/{t}/vocabularies/sub_community", params={"q": "sarjupari"})
    assert [x["code"] for x in r.json()["items"]] == ["saryuparin"]
    r = owner.get(f"/trees/{t}/vocabularies/sub_community", params={"q": "kannaujia"})
    assert [x["code"] for x in r.json()["items"]] == ["kanyakubja"]
    # the earlier vansh entries left the clan list and are offered under lineage instead
    assert "suryavanshi" not in [
        x["code"] for x in owner.get(f"/trees/{t}/vocabularies/kula").json()["items"]
    ]
    assert "suryavanshi" in [x["code"] for x in owner.get(f"/trees/{t}/vocabularies/vansha").json()["items"]]


def test_nothing_is_inferred_from_another_field_a_surname_or_a_relative(owner, tree):
    t = tree["id"]
    parent = create_person(owner, t, "Ramesh", "Yadav")
    child = create_person(owner, t, "Suresh", "Yadav")
    link(owner, t, parent["id"], child["id"], "biological_parent")
    r = _add(
        owner,
        t,
        parent["id"],
        attribute="community",
        value_text="Brahmin",
        value_json={"vocabulary": "community", "code": "brahmin"},
    )
    assert r.status_code == 201
    assert (
        _add(owner, t, parent["id"], attribute="jati_or_subgroup", value_text="Saryuparin").status_code == 201
    )
    # only what was typed exists: no varna, no category, no gotra, no vansh, nothing on the child
    assert _attrs(owner, t, parent["id"]) == ["community", "jati_or_subgroup"]
    assert _attrs(owner, t, child["id"]) == []


def test_government_category_is_a_closed_list_for_a_person_only(owner, tree, member_factory):
    t = tree["id"]
    p = create_person(owner, t, "Lata")
    free = _add(owner, t, p["id"], attribute="government_category", value_text="Forward")
    assert free.status_code == 422 and free.json()["error"]["code"] == "closed_list_value"
    stray = _add(owner, t, p["id"], attribute="government_category", value_json={"anything": 1})
    assert stray.status_code == 422
    other_list = _add(
        owner,
        t,
        p["id"],
        attribute="government_category",
        value_text="Brahmin",
        value_json={"vocabulary": "community", "code": "brahmin"},
    )
    assert other_list.status_code == 422
    for code, label in (("general", "General"), ("obc", "OBC"), ("sc", "SC"), ("st", "ST")):
        assert _add(owner, t, p["id"], **_category(code, label), is_preferred=False).status_code == 201
    # the list cannot be extended by a family
    grow = owner.post(f"/trees/{t}/vocabularies/government_category/terms", json={"label": "Creamy layer"})
    assert grow.status_code == 422 and grow.json()["error"]["code"] == "vocabulary_closed"
    # not a fact about a branch
    b = owner.post(f"/trees/{t}/branches", json={"name": "Elder branch"}).json()
    on_branch = owner.post(f"/trees/{t}/branches/{b['id']}/heritage", json=_category())
    assert on_branch.status_code == 422 and on_branch.json()["error"]["code"] == "person_only_attribute"
    # not a research finding: a researcher cannot propose somebody's category
    q = create_person(owner, t, "Open", privacy_level="INVITED_RESEARCHER", status="deceased")
    researcher = member_factory(["RESEARCHER"], name="Researcher")
    assert _add(researcher, t, q["id"], **_category()).status_code == 403


def test_government_category_of_a_living_person_is_seen_by_the_owner_only(owner, tree, member_factory):
    t = tree["id"]
    p = create_person(owner, t, "Living", status="living")
    created = _add(owner, t, p["id"], **_category("st", "ST"))
    assert created.status_code == 201
    assert _add(owner, t, p["id"], attribute="gotra", value_text="Atri").status_code == 201
    assert "government_category" in _attrs(owner, t, p["id"])
    for roles in (["FAMILY_ADMIN"], ["CONTRIBUTOR"], ["VIEWER"]):
        other = member_factory(roles, name=roles[0].title())
        prof = other.get(f"/trees/{t}/people/{p['id']}/heritage")
        assert prof.status_code == 200
        # neither the value nor the fact that one is recorded
        assert "government_category" not in prof.text and '"ST"' not in prof.text, roles
        assert prof.json()["withheld_attributes"] == []
        # and it cannot be read, changed or removed by id
        aid = created.json()["id"]
        assert other.patch(f"/trees/{t}/assertions/{aid}", json={"notes": "x"}).status_code == 404
        assert other.delete(f"/trees/{t}/assertions/{aid}").status_code == 404
        for path in (
            f"/trees/{t}/exports/archive",
            f"/trees/{t}/exports/gedcom",
            f"/trees/{t}/people/{p['id']}",
        ):
            r = other.get(path)
            assert "government_category" not in r.text, (roles, path)


def test_government_category_of_a_deceased_person_is_for_tree_admins(owner, tree, member_factory):
    t = tree["id"]
    p = create_person(owner, t, "Ancestor", status="deceased", birth={"date": exact(1900, 1, 2)})
    assert _add(owner, t, p["id"], **_category("general", "General")).status_code == 201
    admin = member_factory(["FAMILY_ADMIN"], name="Admin")
    assert "government_category" in _attrs(admin, t, p["id"])
    for roles in (["CONTRIBUTOR"], ["VIEWER"]):
        assert (
            "government_category"
            not in member_factory(roles, name=roles[0]).get(f"/trees/{t}/people/{p['id']}/heritage").text
        )


def test_a_contributor_who_records_a_category_gets_it_back_once_and_not_again(owner, tree, member_factory):
    t = tree["id"]
    p = create_person(owner, t, "Cousin", status="living")
    author = member_factory(["CONTRIBUTOR"], name="Author")
    r = _add(author, t, p["id"], **_category("sc", "SC"))
    assert r.status_code == 201 and r.json()["attribute"] == "government_category"
    assert "government_category" not in author.get(f"/trees/{t}/people/{p['id']}/heritage").text
    assert "government_category" in _attrs(owner, t, p["id"])


def test_sensitive_classification_never_reaches_a_public_page_or_a_gedcom_file(owner, tree, client):
    t = tree["id"]
    anc = create_person(
        owner,
        t,
        "Ancestor",
        status="deceased",
        privacy_level="PUBLIC_DECEASED_ONLY",
        birth={"date": exact(1900, 1, 2)},
    )
    assert _add(owner, t, anc["id"], attribute="community", value_text="Zzcommunity").status_code == 201
    assert _add(owner, t, anc["id"], attribute="jati_or_subgroup", value_text="Zzsubgroup").status_code == 201
    assert _add(owner, t, anc["id"], **_category("obc", "OBC")).status_code == 201
    owner.patch(f"/trees/{t}", json={"public_mode": "DECEASED_ONLY"})
    slug = tree["slug"]
    for path in (
        "",
        "/people",
        f"/people/{anc['id']}",
        f"/people/{anc['id']}/family",
        f"/people/{anc['id']}/ancestors",
    ):
        r = client.get(f"/public/trees/{slug}{path}")
        assert r.status_code == 200, path
        for leaked in ("Zzcommunity", "Zzsubgroup", "government_category", "OBC"):
            assert leaked not in r.text, (path, leaked)
    # even the owner's own GEDCOM file carries no government category: it has no place in the format
    ged = owner.get(f"/trees/{t}/exports/gedcom?include_sensitive=true")
    assert ged.status_code == 200 and "OBC" not in ged.text and "government" not in ged.text.lower()


def test_another_family_cannot_reach_the_values(owner, tree, make_client):
    t = tree["id"]
    p = create_person(owner, t, "Ours", status="living")
    aid = _add(owner, t, p["id"], **_category())
    stranger = make_client()
    stranger.register(name="Stranger")
    theirs = new_tree(stranger, "Other Family")
    assert stranger.get(f"/trees/{t}/people/{p['id']}/heritage").status_code in (403, 404)
    assert (
        stranger.patch(
            f"/trees/{theirs['id']}/assertions/{aid.json()['id']}", json={"notes": "x"}
        ).status_code
        == 404
    )
    # a person in their tree cannot be given a value through our person's id
    assert _add(stranger, theirs["id"], p["id"], **_category()).status_code == 404


def test_the_privacy_tab_can_widen_or_narrow_the_category_audience(owner, tree, member_factory):
    t = tree["id"]
    p = create_person(owner, t, "Shared", status="living")
    assert _add(owner, t, p["id"], **_category()).status_code == 201
    viewer = member_factory(["VIEWER"], name="Viewer")
    assert "government_category" not in _attrs(viewer, t, p["id"])
    r = owner.put(
        f"/trees/{t}/people/{p['id']}/privacy",
        json={"field_privacy": {"government_category": "TREE_MEMBERS"}},
    )
    assert r.status_code == 200, r.text
    assert "government_category" in _attrs(viewer, t, p["id"])
