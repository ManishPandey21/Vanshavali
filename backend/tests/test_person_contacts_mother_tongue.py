"""ADR-0041: email, phone and mother tongue on the add-person form."""

from __future__ import annotations

import uuid
from typing import Any

import pytest
from sqlalchemy import select

from app.models import AuditEvent, FamilyBranch, Person, PersonContactMethod
from app.modules.masterdata.loader import load_packs, read_packs
from tests.conftest import join_tree, new_tree, owner_session
from tests.helpers import create_person, person_body


@pytest.fixture
def vocab() -> None:
    with owner_session() as db:
        load_packs(db, read_packs())


def _contacts(client: Any, tree_id: str, person_id: str) -> list[dict[str, Any]]:
    r = client.get(f"/trees/{tree_id}/people/{person_id}/contacts")
    assert r.status_code == 200, r.text
    return r.json()["items"]


def test_create_person_stores_email_and_phone_as_encrypted_preferred_contacts(owner, tree):  # type: ignore[no-untyped-def]
    person = create_person(
        owner,
        tree["id"],
        "Asha",
        status="living",
        email="  asha.iyer@example.com ",
        phone="+91 98765-43210",
    )
    assert "email" not in person and "phone" not in person  # never echoed on the person
    items = _contacts(owner, tree["id"], person["id"])
    assert {(c["kind"], c["hint"], c["is_preferred"], c["source"]) for c in items} == {
        ("email", "a***@example.com", True, "manual"),
        ("mobile", "+91••••••10", True, "manual"),
    }
    revealed = {
        c["kind"]: owner.get(f"/trees/{tree['id']}/people/{person['id']}/contacts/{c['id']}/reveal").json()[
            "value"
        ]
        for c in items
    }
    assert revealed == {"email": "asha.iyer@example.com", "mobile": "+919876543210"}

    with owner_session() as db:
        rows = db.scalars(
            select(PersonContactMethod).where(PersonContactMethod.person_id == person["id"])
        ).all()
        stored = "".join(r.value_enc for r in rows)
        assert "asha.iyer" not in stored and "9876543210" not in stored
        person_row = db.get(Person, person["id"])
        assert person_row is not None and person_row.contact_info is None
        actions = db.scalars(
            select(AuditEvent.action).where(
                AuditEvent.tree_id == tree["id"], AuditEvent.action.like("person%")
            )
        ).all()
        assert actions.count("person_contact.created") == 2


def test_contacts_created_with_the_person_are_edited_like_any_contact(owner, tree):  # type: ignore[no-untyped-def]
    person = create_person(owner, tree["id"], "Edit", status="living", phone="+919812345678")
    (mobile,) = _contacts(owner, tree["id"], person["id"])
    changed = owner.patch(
        f"/trees/{tree['id']}/people/{person['id']}/contacts/{mobile['id']}",
        json={"revision": mobile["revision"], "value": "+919800000001", "reason": "New number"},
    )
    assert changed.status_code == 200, changed.text
    value = owner.get(f"/trees/{tree['id']}/people/{person['id']}/contacts/{mobile['id']}/reveal").json()
    assert value["value"] == "+919800000001"


@pytest.mark.parametrize(
    "field, value",
    [
        ("email", "not-an-email"),
        ("email", "two@@example.com"),
        ("phone", "9876543210"),  # no country code: the form adds +91, the API does not guess
        ("phone", "+91 98765 4321O"),
        ("phone", "+0123456789"),
    ],
)
def test_invalid_email_or_phone_rejects_the_whole_person(owner, tree, field, value):  # type: ignore[no-untyped-def]
    r = owner.post(f"/trees/{tree['id']}/people", json=person_body("Bad", status="living", **{field: value}))
    assert r.status_code == 422, r.text
    with owner_session() as db:
        assert db.scalar(select(Person.id).where(Person.tree_id == tree["id"])) is None


def test_blank_email_and_phone_are_ignored(owner, tree):  # type: ignore[no-untyped-def]
    person = create_person(owner, tree["id"], "Blank", status="living", email="  ", phone="")
    assert _contacts(owner, tree["id"], person["id"]) == []


def test_contributor_may_deposit_contacts_for_a_new_person_but_not_read_them(owner, tree, make_client):  # type: ignore[no-untyped-def]
    contributor = make_client()
    contributor.register()
    join_tree(owner, contributor, tree["id"], ["CONTRIBUTOR"])
    person = create_person(contributor, tree["id"], "Living", status="living", email="living@example.com")
    # living-person contacts are tree-admin only: the contributor cannot read back what they typed
    assert contributor.get(f"/trees/{tree['id']}/people/{person['id']}/contacts").status_code == 403
    shown = contributor.get(f"/trees/{tree['id']}/people/{person['id']}").json()
    assert shown["contact_info"] is None
    assert [c["kind"] for c in _contacts(owner, tree["id"], person["id"])] == ["email"]
    # the write-only path is for the new person only: an existing person's contacts stay closed
    later = contributor.post(
        f"/trees/{tree['id']}/people/{person['id']}/contacts",
        json={"kind": "email", "value": "x@example.com"},
    )
    assert later.status_code == 403


def test_viewer_cannot_create_a_person_with_contacts(owner, tree, make_client):  # type: ignore[no-untyped-def]
    viewer = make_client()
    viewer.register()
    join_tree(owner, viewer, tree["id"], ["VIEWER"])
    r = viewer.post(f"/trees/{tree['id']}/people", json=person_body("X", email="x@example.com"))
    assert r.status_code == 403


def test_mother_tongue_from_the_list_and_other(owner, tree, vocab):  # type: ignore[no-untyped-def]
    listed = create_person(
        owner, tree["id"], "Listed", mother_tongue="Bhojpuri", mother_tongue_code="bhojpuri"
    )
    assert (listed["mother_tongue"], listed["mother_tongue_code"]) == ("Bhojpuri", "bhojpuri")
    other = create_person(owner, tree["id"], "Other", mother_tongue="  Kurmali ")
    assert (other["mother_tongue"], other["mother_tongue_code"]) == ("Kurmali", None)

    unknown = owner.post(
        f"/trees/{tree['id']}/people",
        json=person_body("Bad", mother_tongue="Klingon", mother_tongue_code="klingon"),
    )
    assert unknown.status_code == 422
    assert unknown.json()["error"]["code"] == "invalid_vocabulary_reference"
    code_only = owner.post(f"/trees/{tree['id']}/people", json=person_body("Bad", mother_tongue_code="hi"))
    assert code_only.status_code == 422


def test_mother_tongue_is_searchable_and_lists_every_language_group(owner, tree, vocab):  # type: ignore[no-untyped-def]
    r = owner.get(f"/trees/{tree['id']}/vocabularies/mother_tongue", params={"q": "", "lang": "en"})
    assert r.status_code == 200, r.text
    codes = {t["code"] for t in r.json()["items"]}
    assert {"hi", "ta", "sat", "en", "tulu", "khasi", "bhili", "bhojpuri", "indian_sign_language"} <= codes
    assert not r.json()["vocabulary"]["allows_custom"]  # "Other" is free text on the person
    found = owner.get(
        f"/trees/{tree['id']}/vocabularies/mother_tongue", params={"q": "Kokborok", "lang": "en"}
    )
    assert [t["code"] for t in found.json()["items"]] == ["tripuri"]  # by alias
    oriya = owner.get(f"/trees/{tree['id']}/vocabularies/mother_tongue", params={"q": "Oriya", "lang": "en"})
    assert [t["code"] for t in oriya.json()["items"]] == ["or"]  # Odia, formerly Oriya
    hindi = owner.get(f"/trees/{tree['id']}/vocabularies/mother_tongue", params={"q": "तमिल", "lang": "hi"})
    assert "ta" in [t["code"] for t in hindi.json()["items"]]


def test_mother_tongue_edit_change_and_clear(owner, tree, vocab):  # type: ignore[no-untyped-def]
    person = create_person(owner, tree["id"], "Edit", mother_tongue="Tamil", mother_tongue_code="ta")
    url = f"/trees/{tree['id']}/people/{person['id']}"

    typed = owner.patch(url, json={"mother_tongue": "Sourashtri"})  # typed anew: list link dropped
    assert typed.status_code == 200, typed.text
    assert (typed.json()["mother_tongue"], typed.json()["mother_tongue_code"]) == ("Sourashtri", None)

    picked = owner.patch(url, json={"mother_tongue": "Saurashtra", "mother_tongue_code": "saurashtra"})
    assert (picked.json()["mother_tongue"], picked.json()["mother_tongue_code"]) == (
        "Saurashtra",
        "saurashtra",
    )

    assert owner.patch(url, json={"mother_tongue_code": "ta"}).status_code == 422  # label required
    assert owner.patch(url, json={"mother_tongue": "X", "mother_tongue_code": "nope"}).status_code == 422

    untouched = owner.patch(url, json={"occupation": "Teacher"})  # other edits keep it
    assert untouched.json()["mother_tongue_code"] == "saurashtra"

    cleared = owner.patch(url, json={"mother_tongue": None})
    assert (cleared.json()["mother_tongue"], cleared.json()["mother_tongue_code"]) == (None, None)


def test_mother_tongue_follows_the_heritage_field_privacy(owner, tree, make_client, vocab):  # type: ignore[no-untyped-def]
    person = create_person(
        owner, tree["id"], "Lang", status="living", mother_tongue="Odia", mother_tongue_code="or"
    )
    viewer = make_client()
    viewer.register()
    join_tree(owner, viewer, tree["id"], ["VIEWER"])
    url = f"/trees/{tree['id']}/people/{person['id']}"
    assert viewer.get(url).json()["mother_tongue"] == "Odia"  # inherits the person's own level

    r = owner.put(f"{url}/privacy", json={"field_privacy": {"heritage": "PRIVATE_TREE_ADMINS"}})
    assert r.status_code == 200, r.text
    hidden = viewer.get(url).json()
    assert hidden["mother_tongue"] is None and hidden["mother_tongue_code"] is None
    assert "heritage" in hidden["redacted_fields"]
    assert owner.get(url).json()["mother_tongue"] == "Odia"

    other_tree = new_tree(owner, "Elsewhere")
    assert viewer.get(f"/trees/{other_tree['id']}/people/{person['id']}").status_code in (403, 404)


def test_erase_clears_mother_tongue(owner, tree, vocab):  # type: ignore[no-untyped-def]
    person = create_person(owner, tree["id"], "Gone", mother_tongue="Hindi", mother_tongue_code="hi")
    with owner_session() as db:
        row = db.get(Person, person["id"])
        assert row is not None and row.mother_tongue == "Hindi"
    r = owner.post(
        f"/trees/{tree['id']}/people/{person['id']}/erase",
        json={"reason": "Asked to be forgotten", "confirm": True},
    )
    assert r.status_code == 200, r.text
    with owner_session() as db:
        row = db.get(Person, person["id"])
        assert row is not None and row.mother_tongue is None and row.mother_tongue_code is None


@pytest.mark.parametrize("role", ["CONTRIBUTOR", "BRANCH_ADMIN"])
def test_branch_scoped_member_deposits_contacts_after_membership(owner, tree, member_factory, role):
    with owner_session() as db:
        branch = FamilyBranch(tree_id=uuid.UUID(tree["id"]), name="Contact branch")
        db.add(branch)
        db.flush()
        branch_id = str(branch.id)
        db.commit()
    member = member_factory([role], branch_id=branch_id)
    person = create_person(member, tree["id"], "Branch contact", status="living", email="branch@example.com")
    assert branch_id in person["branch_ids"]
    assert [c["kind"] for c in _contacts(owner, tree["id"], person["id"])] == ["email"]
    assert member.get(f"/trees/{tree['id']}/people/{person['id']}/contacts").status_code == 403
    assert (
        member.post(
            f"/trees/{tree['id']}/people/{person['id']}/contacts",
            json={"kind": "email", "value": "later@example.com"},
        ).status_code
        == 403
    )
