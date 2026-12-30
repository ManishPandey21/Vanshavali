"""A house address on a life event (ADR-0056): linking, reading and the negative cases."""

from __future__ import annotations

from tests.conftest import new_tree
from tests.helpers import create_person
from tests.test_profile_details import address_body


def _address(client, tree_id, person_id, **extra):  # type: ignore[no-untyped-def]
    r = client.post(f"/trees/{tree_id}/people/{person_id}/addresses", json=address_body(**extra))
    assert r.status_code == 201, r.text
    return r.json()


def _event(client, tree_id, person_id, **extra):  # type: ignore[no-untyped-def]
    body = {"type": "residence", "participants": [{"person_id": person_id}], "place_as_recorded": "Chennai"}
    body.update(extra)
    return client.post(f"/trees/{tree_id}/events", json=body)


def test_event_links_one_of_the_principals_addresses(owner, tree):  # type: ignore[no-untyped-def]
    t = tree["id"]
    person = create_person(owner, t, "Meena", status="living")
    home = _address(owner, t, person["id"], building="Flat 4B, Shanti Apartments")
    created = _event(owner, t, person["id"], address_id=home["id"])
    assert created.status_code == 201, created.text
    ev = created.json()
    assert ev["address_id"] == home["id"]
    assert ev["address"]["building"] == "Flat 4B, Shanti Apartments"
    assert ev["address"]["postal_code"] == "600004"
    assert ev["address"]["post_office"] == "Mylapore HO"
    assert "notes" not in ev["address"] and "as_recorded" not in ev["address"]
    # the place is untouched: the address is not copied into it
    assert ev["place_as_recorded"] == "Chennai"
    listed = owner.get(f"/trees/{t}/people/{person['id']}/events").json()
    assert listed[0]["address"]["street"] == "12 Secret Street"
    # any event type with a place may carry one (owner decision 2)
    marriage = _event(owner, t, person["id"], type="marriage", address_id=home["id"])
    assert marriage.status_code == 201, marriage.text
    assert marriage.json()["address"]["id"] == home["id"]

    # change it, then remove it
    second = _address(owner, t, person["id"], is_primary_current=False, street="5 Lake Road")
    path = f"/trees/{t}/events/{ev['id']}"
    changed = owner.patch(path, json={"address_id": second["id"]})
    assert changed.status_code == 200, changed.text
    assert changed.json()["address"]["street"] == "5 Lake Road"
    cleared = owner.patch(path, json={"address_id": None})
    assert cleared.status_code == 200
    assert cleared.json()["address"] is None and cleared.json()["address_id"] is None


def test_edits_to_the_address_show_on_the_event_and_withdrawal_hides_it(owner, tree):  # type: ignore[no-untyped-def]
    t = tree["id"]
    person = create_person(owner, t, "Ravi", status="living")
    home = _address(owner, t, person["id"])
    ev = _event(owner, t, person["id"], address_id=home["id"]).json()
    r = owner.patch(
        f"/trees/{t}/people/{person['id']}/addresses/{home['id']}",
        json={"revision": home["revision"], "street": "14 New Street", "reason": "corrected"},
    )
    assert r.status_code == 200, r.text
    assert owner.get(f"/trees/{t}/events/{ev['id']}").json()["address"]["street"] == "14 New Street"
    gone = owner.delete(
        f"/trees/{t}/people/{person['id']}/addresses/{home['id']}?revision={r.json()['revision']}"
    )
    assert gone.status_code == 200, gone.text
    after = owner.get(f"/trees/{t}/events/{ev['id']}").json()
    assert after["address"] is None and after["address_id"] is None
    assert "house_address" not in after["redacted_fields"]
    # a withdrawn address can't be linked again
    other = create_person(owner, t, "Other", status="living")
    assert _event(owner, t, other["id"]).status_code == 201
    assert owner.patch(f"/trees/{t}/events/{ev['id']}", json={"address_id": home["id"]}).status_code == 404


def test_another_persons_or_another_trees_address_is_not_found(owner, tree):  # type: ignore[no-untyped-def]
    t = tree["id"]
    meena = create_person(owner, t, "Meena", status="living")
    ravi = create_person(owner, t, "Ravi", status="living")
    ravis_home = _address(owner, t, ravi["id"])
    # IDOR: Ravi's address on Meena's event
    r = _event(owner, t, meena["id"], address_id=ravis_home["id"])
    assert r.status_code == 404
    ev = _event(owner, t, meena["id"]).json()
    assert (
        owner.patch(f"/trees/{t}/events/{ev['id']}", json={"address_id": ravis_home["id"]}).status_code == 404
    )
    # cross-tree: an address in another tree, even one the same user owns
    other = new_tree(owner, "Other family")
    there = create_person(owner, other["id"], "Elsewhere", status="living")
    foreign = _address(owner, other["id"], there["id"])
    assert _event(owner, t, meena["id"], address_id=foreign["id"]).status_code == 404
    # an id that never existed answers the same
    assert _event(owner, t, meena["id"], address_id="00000000-0000-7000-8000-000000000000").status_code == 404
    # two principals: whose address would it be?
    both = _event(
        owner,
        t,
        meena["id"],
        participants=[{"person_id": meena["id"]}, {"person_id": ravi["id"]}],
        address_id=ravis_home["id"],
    )
    assert both.status_code == 422


def test_viewer_without_address_access_sees_nothing_and_cannot_change_it(owner, tree, member_factory):  # type: ignore[no-untyped-def]
    t = tree["id"]
    person = create_person(owner, t, "Private", status="living")
    home = _address(owner, t, person["id"], building="Flat 9, Hidden Towers")
    ev = _event(owner, t, person["id"], type="marriage", address_id=home["id"]).json()

    viewer = member_factory(["VIEWER"], name="Viewer")
    seen = viewer.get(f"/trees/{t}/events/{ev['id']}")
    assert seen.status_code == 200
    body = seen.json()
    assert body["address"] is None and body["address_id"] is None
    assert "house_address" in body["redacted_fields"]
    assert "Hidden Towers" not in seen.text and "600004" not in seen.text and home["id"] not in seen.text
    listing = viewer.get(f"/trees/{t}/people/{person['id']}/events")
    assert "Hidden Towers" not in listing.text and home["id"] not in listing.text
    tree_wide = viewer.get(f"/trees/{t}/life-events")
    assert "Hidden Towers" not in tree_wide.text and home["id"] not in tree_wide.text

    # a contributor may edit events but not read this person's addresses: no linking, no unlinking
    contributor = member_factory(["CONTRIBUTOR"], name="Contributor")
    path = f"/trees/{t}/events/{ev['id']}"
    for value in (home["id"], None):
        r = contributor.patch(path, json={"address_id": value})
        assert r.status_code == 403, r.text
    mine = _event(contributor, t, person["id"], address_id=home["id"])
    assert mine.status_code == 403
    # other edits still work and keep the hidden link
    assert contributor.patch(path, json={"description": "Wedding at home"}).status_code == 200
    assert owner.get(path).json()["address_id"] == home["id"]


def test_public_tree_never_shows_a_house_address(owner, tree, client):  # type: ignore[no-untyped-def]
    t = tree["id"]
    public = {"status": "deceased", "privacy_level": "PUBLIC_DECEASED_ONLY"}
    anc = create_person(owner, t, "Ancestor", **public)
    home = _address(owner, t, anc["id"], building="Old Haveli", is_primary_current=False, status="former")
    ev = _event(owner, t, anc["id"], address_id=home["id"])
    assert ev.status_code == 201, ev.text
    owner.patch(f"/trees/{t}", json={"public_mode": "DECEASED_ONLY"})
    page = client.get(f"/public/trees/{tree['slug']}/people/{anc['id']}")
    assert page.status_code == 200
    assert "Old Haveli" not in page.text and "Secret Street" not in page.text and home["id"] not in page.text


def test_birth_address_also_needs_the_birth_place_detail(owner, tree, member_factory):  # type: ignore[no-untyped-def]
    t = tree["id"]
    person = create_person(owner, t, "Baby", status="living")
    home = _address(owner, t, person["id"], building="Nursing Home Lane")
    births = [e for e in owner.get(f"/trees/{t}/people/{person['id']}/events").json() if e["type"] == "birth"]
    if births:
        r = owner.patch(f"/trees/{t}/events/{births[0]['id']}", json={"address_id": home["id"]})
    else:
        r = _event(owner, t, person["id"], type="birth", address_id=home["id"])
    assert r.status_code in (200, 201), r.text
    assert r.json()["address"]["building"] == "Nursing Home Lane"
    viewer = member_factory(["VIEWER"], name="Viewer")
    seen = viewer.get(f"/trees/{t}/events/{r.json()['id']}")
    assert seen.status_code == 200
    assert seen.json()["address"] is None and "Nursing Home Lane" not in seen.text
