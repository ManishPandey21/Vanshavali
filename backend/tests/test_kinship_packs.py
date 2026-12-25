"""Regional kinship packs and family words (ADR-0026 §6).

The golden matrix below moved here from ``frontend/src/lib/kinship.test.ts``: every shipped pack is
validated, and the Hindi (North) pack must give the same words families saw before packs existed.
Threat T48: a family's word never reaches another tree, and a word never sets anything about a person.
"""

from __future__ import annotations

import copy
import re
import unicodedata
from typing import Any

import pytest

from app.core.config import get_settings
from app.models import AuditEvent
from app.modules.kinship import packs
from app.modules.kinship.packs import KinshipPackError, validate
from app.modules.kinship.resolve import Age, describe, resolve
from tests.conftest import new_tree, owner_session
from tests.helpers import create_person, exact, link

HI = "kinship-hi-north"


@pytest.fixture(autouse=True)
def drafts_offered(monkeypatch):
    """The setting is off by default (Q14); the tests below describe a server that turned it on."""
    monkeypatch.setattr(get_settings(), "kinship_draft_packs", True)


def test_draft_packs_stay_hidden_until_the_owner_turns_them_on(monkeypatch):
    monkeypatch.setattr(get_settings(), "kinship_draft_packs", False)
    assert [p["key"] for p in packs.visible_packs(False)] == [HI]
    assert packs.choose("bho", None, False) is None
    assert packs.choose("bho", None, True) is not None  # reviewers still see it


def _pack(key: str = HI) -> dict[str, Any]:
    return copy.deepcopy(next(p for p in packs.all_packs() if p["key"] == key))


def _age(i: int, order: str, basis: str | None = None) -> Age:
    return Age(i, order, basis or ("unknown" if order == "unknown" else "birth_dates"))  # type: ignore[arg-type]


# ---------------------------------------------------------------- packs
def test_every_shipped_pack_is_valid_and_describes_its_review():
    shipped = packs.all_packs()
    assert HI in {p["key"] for p in shipped}
    for p in shipped:
        validate(p, p["key"])
        assert p["source"].strip() and p["licence"].strip()
        if p["status"] == "reviewed":
            assert p["reviewer"] and p["reviewed_on"]
    # the Hindi words already shown since R1 await their native review: shown, labelled unreviewed
    hi = _pack()
    assert hi["status"] == "draft" and hi["in_use"] is True and packs.review_status(hi) == "unreviewed"


@pytest.mark.parametrize(
    "mutate, message",
    [
        (
            lambda p: p["terms"].update({"father.cousin": {"term": "x", "transliteration": "x"}}),
            "bad pattern",
        ),
        (lambda p: p["terms"]["father.brother"]["age"].update(index=0), "sibling word"),
        (lambda p: p["terms"]["mother"].pop("transliteration"), "no transliteration"),
        (lambda p: p.update(status="reviewed"), "reviewer and review date"),
        (
            lambda p: p["terms"]["mother"].update(speaker={"other": {"term": "x", "transliteration": "x"}}),
            "male or female",
        ),
    ],
)
def test_malformed_packs_are_rejected(mutate, message):
    pack = _pack()
    mutate(pack)
    with pytest.raises(KinshipPackError, match=message):
        validate(pack)


# ---------------------------------------------------------------- golden matrix (from kinship.test.ts)
@pytest.mark.parametrize(
    "chain, term",
    [
        (["father", "brother"], "चाचा / ताऊ"),
        (["mother", "brother"], "मामा"),
        (["father", "sister"], "बुआ"),
        (["mother", "sister"], "मौसी"),
        (["father", "father"], "दादा"),
        (["mother", "father"], "नाना"),
        (["father", "mother"], "दादी"),
        (["mother", "mother"], "नानी"),
        (["wife", "father"], "ससुर"),
        (["husband", "mother"], "सास"),
        (["brother", "wife"], "भाभी"),
        (["sister", "son"], "भांजा"),
        (["son", "wife", "father"], "समधी"),
        (["husband", "sister", "husband"], "ननदोई"),
    ],
)
def test_hindi_terms(chain, term):
    r = resolve(_pack(), chain, [])
    assert r is not None and r.term == term and r.transliteration


def test_unknown_and_neutral_chains_get_no_word():
    pack = _pack()
    assert resolve(pack, ["parent", "father"], []) is None  # a hidden/neutral hop: never a guess
    assert resolve(pack, ["sibling"], []) is None
    assert resolve(pack, [], []) is None


@pytest.mark.parametrize(
    "chain, index, elder, younger, unknown",
    [
        (["father", "brother"], 1, "ताऊ", "चाचा", "चाचा / ताऊ"),
        (["father", "brother", "wife"], 1, "ताई", "चाची", "चाची / ताई"),
        (["husband", "brother"], 1, "जेठ", "देवर", "देवर / जेठ"),
        (["husband", "brother", "wife"], 1, "जेठानी", "देवरानी", "देवरानी / जेठानी"),
        (["wife", "brother"], 1, "भाई साहब", "साला", "साला / भाई साहब"),
        (["brother"], 0, "भैया", "भाई", "भाई"),
        (["sister"], 0, "दीदी", "बहन", "बहन"),
        (["sister", "husband"], 0, "जीजा", "बहनोई", "जीजा"),
    ],
)
def test_age_aware_hindi_terms_use_the_right_word(chain, index, elder, younger, unknown):
    pack = _pack()
    assert resolve(pack, chain, [_age(index, "elder")]).term == elder  # type: ignore[union-attr]
    r = resolve(pack, chain, [_age(index, "younger", "family_confirmed")])
    assert r is not None and (r.term, r.basis, r.alternatives) == (younger, "family_confirmed", [])
    r = resolve(pack, chain, [_age(index, "unknown")])
    assert r is not None and (r.term, r.basis, r.alternatives) == (unknown, "unknown", [elder, younger])
    # no age data at all (e.g. a hidden relative on the path): both words
    r = resolve(pack, chain, [])
    assert r is not None and (r.term, r.basis) == (unknown, None)


def test_age_of_another_word_or_irrelevant_ages_never_decide():
    pack = _pack()
    assert resolve(pack, ["father", "brother"], [_age(0, "elder")]).term == "चाचा / ताऊ"  # type: ignore[union-attr]
    assert resolve(pack, ["mother", "brother"], [_age(1, "elder")]).term == "मामा"  # type: ignore[union-attr]
    assert resolve(pack, ["mother", "sister"], [_age(1, "younger")]).term == "मौसी"  # type: ignore[union-attr]


def test_describe_chain_literally():
    pack = _pack()
    assert describe(pack, ["mother", "brother"]) == "माता के भाई"
    assert describe(pack, ["brother", "wife"]) == "भाई की पत्नी"
    assert describe(pack, ["father", "sister"]) == "पिता की बहन"
    assert describe(pack, ["father", "brother"], [_age(1, "younger")]) == "पिता के छोटे भाई"
    assert describe(pack, ["father", "brother"], [_age(1, "unknown")]) == "पिता के भाई"


def test_speaker_dependent_words_need_the_speakers_own_profile():
    pack = _pack()
    pack["terms"]["brother.wife"]["speaker"] = {
        "male": {"term": "भाभी", "transliteration": "bhabhi"},
        "female": {"term": "भौजाई", "transliteration": "bhaujai"},
    }
    validate(pack)
    assert resolve(pack, ["brother", "wife"], [], "female").term == "भौजाई"  # type: ignore[union-attr]
    both = resolve(pack, ["brother", "wife"], [], None)
    assert both is not None and both.alternatives == ["भाभी", "भौजाई"]


# ---------------------------------------------------------------- regional draft packs
REGIONAL = {
    "bho": "DEVANAGARI",
    "mr": "DEVANAGARI",
    "gu": "GUJARATI",
    "bn": "BENGALI",
    "ta": "TAMIL",
    "te": "TELUGU",
}
# the relations every pack must cover: parents, children, siblings, spouse, grandparents, uncles and
# aunts on both sides, nephews and nieces, children-in-law and the spouse's parents and siblings
_CORE = """
father mother son daughter brother sister husband wife
father.father father.mother mother.father mother.mother
father.brother father.brother.wife father.sister mother.brother mother.brother.wife mother.sister
brother.son brother.daughter sister.son sister.daughter brother.wife sister.husband
son.son son.daughter daughter.son daughter.daughter son.wife daughter.husband
wife.father wife.mother husband.father husband.mother
wife.brother wife.sister husband.brother husband.sister husband.brother.wife wife.sister.husband
son.wife.father son.wife.mother daughter.husband.father daughter.husband.mother
"""
CORE = _CORE.split()


def _words(entry: dict[str, Any]) -> list[dict[str, Any]]:
    age = {k: v for k, v in (entry.get("age") or {}).items() if k != "index"}
    return [entry, *age.values(), *(entry.get("speaker") or {}).values()]


@pytest.mark.parametrize("lang, script", REGIONAL.items())
def test_regional_drafts_cover_the_core_relations_in_their_own_script(lang, script):
    pack = _pack(f"kinship-{lang}")
    assert set(CORE) <= set(pack["terms"])
    # offered, but honest about it: no reviewer is claimed
    assert (pack["status"], pack["choosable"], pack["reviewer"]) == ("draft", True, None)
    assert packs.review_status(pack) == "unreviewed"
    for pattern, entry in pack["terms"].items():
        for e in _words(entry):
            letters = [c for c in e["term"] if c not in " /"]
            assert all(unicodedata.name(c).startswith(script) for c in letters), (pattern, e["term"])
            assert re.fullmatch(r"[a-z /]+", e["transliteration"]), (pattern, e["transliteration"])
            assert e["term"].count("/") == e["transliteration"].count("/"), pattern


@pytest.mark.parametrize(
    "lang, chain, index, elder, younger",
    [
        ("bho", ["father", "brother"], 1, "बड़का बाबूजी", "काका"),
        ("bho", ["husband", "brother"], 1, "भसुर", "देवर"),
        ("mr", ["brother"], 0, "दादा", "भाऊ"),
        ("mr", ["brother", "wife"], 0, "वहिनी", "भावजय"),
        ("gu", ["husband", "brother"], 1, "જેઠ", "દિયર"),
        ("bn", ["father", "brother"], 1, "জ্যাঠা", "কাকা"),
        ("bn", ["father", "brother", "son"], 1, "জ্যাঠতুতো ভাই", "খুড়তুতো ভাই"),
        ("ta", ["father", "brother"], 1, "பெரியப்பா", "சித்தப்பா"),
        ("ta", ["mother", "sister"], 1, "பெரியம்மா", "சித்தி"),
        ("ta", ["sister"], 0, "அக்கா", "தங்கை"),
        ("te", ["father", "brother"], 1, "పెదనాన్న", "బాబాయి"),
        ("te", ["brother", "wife"], 0, "వదిన", "మరదలు"),
    ],
)
def test_regional_elder_and_younger_words(lang, chain, index, elder, younger):
    pack = _pack(f"kinship-{lang}")
    assert resolve(pack, chain, [_age(index, "elder")]).term == elder  # type: ignore[union-attr]
    assert resolve(pack, chain, [_age(index, "younger")]).term == younger  # type: ignore[union-attr]
    unknown = resolve(pack, chain, [_age(index, "unknown")])
    assert unknown is not None and unknown.alternatives == [elder, younger]


@pytest.mark.parametrize(
    "lang, paternal, maternal",
    [
        ("bho", ("फुआ", "आजी / ईया"), ("मउसी", "नानी")),
        ("mr", ("आत्या", "आजी"), ("मावशी", "आजी")),
        ("gu", ("ફોઈ", "દાદી"), ("માસી", "નાની")),
        ("bn", ("পিসি", "ঠাকুমা"), ("মাসি", "দিদিমা")),
        ("ta", ("அத்தை", "பாட்டி"), ("சித்தி / பெரியம்மா", "பாட்டி")),
        ("te", ("మేనత్త", "నానమ్మ"), ("పిన్ని / పెద్దమ్మ", "అమ్మమ్మ")),
    ],
)
def test_regional_words_keep_the_two_sides_of_the_family_apart(lang, paternal, maternal):
    pack = _pack(f"kinship-{lang}")
    for side, (aunt, grandmother) in (("father", paternal), ("mother", maternal)):
        assert resolve(pack, [side, "sister"], []).term == aunt  # type: ignore[union-attr]
        assert resolve(pack, [side, "mother"], []).term == grandmother  # type: ignore[union-attr]


def test_a_word_left_out_of_an_age_rule_is_never_replaced_by_the_other():
    pack = _pack("kinship-ta")  # the word for a husband's elder brother is left out: not sure of it
    chain = ["husband", "brother"]
    assert resolve(pack, chain, [_age(1, "younger")]).term == "கொழுந்தன்"  # type: ignore[union-attr]
    assert resolve(pack, chain, [_age(1, "elder")]) is None
    assert resolve(pack, chain, [_age(1, "unknown")]) is None
    pack["terms"]["husband.brother"]["age"].pop("younger")
    with pytest.raises(KinshipPackError, match="no word"):
        validate(pack)


def test_a_pack_without_a_joiner_gives_no_literal_reading():
    assert describe(_pack("kinship-bn"), ["father", "brother"]) is None


def test_the_hindi_pack_stays_the_only_default():
    assert [p["key"] for p in packs.visible_packs(reviewer=False, chosen=False)] == [HI]
    assert packs.choose("ta", None, reviewer=False, chosen=False) is None
    assert packs.choose("ta", None, reviewer=False)["key"] == "kinship-ta"  # type: ignore[index]
    # a language whose pack is not offered yet has nothing to fall back to
    assert packs.choose("pa", None, reviewer=False) is None


# ---------------------------------------------------------------- API
def _family(client: Any, t: str) -> dict[str, dict[str, Any]]:
    dada = create_person(client, t, "Dada", sex="male")
    father = create_person(client, t, "Ramesh", sex="male", birth={"date": exact(1960, 3, 12)})
    uncle = create_person(client, t, "Suresh", sex="male", birth={"date": exact(1955, 1, 2)})
    me = create_person(client, t, "Aarav", sex="male", status="living")
    for child in (father, uncle):
        link(client, t, dada["id"], child["id"], "biological_parent")
    link(client, t, father["id"], me["id"], "biological_parent")
    return {"dada": dada, "father": father, "uncle": uncle, "me": me}


def _terms(client: Any, t: str, a: str, b: str) -> list[dict[str, Any]]:
    r = client.get(f"/trees/{t}/relationship-path", params={"from": a, "to": b})
    assert r.status_code == 200, r.text
    return r.json()["terms"]


def test_words_follow_the_readers_choice_then_the_tree_then_the_ui(owner, tree):
    t = tree["id"]
    f = _family(owner, t)
    me, uncle = f["me"]["id"], f["uncle"]["id"]
    # English page, nobody chose a language: the Hindi word is offered beside the English label
    assert _terms(owner, t, me, uncle)[0]["term"] == "ताऊ"
    # the age that decides Tau or Chacha is known in every language
    path = owner.get(f"/trees/{t}/relationship-path", params={"from": me, "to": uncle}).json()
    assert (path["age_decision"]["chain_index"], path["age_decision"]["order"]) == (1, "elder")
    mama = owner.get(f"/trees/{t}/relationship-path", params={"from": uncle, "to": me}).json()
    assert mama["age_decision"] is None  # brother's son: no age-dependent word
    # the page's UI language is the last fallback
    hi = owner.get(f"/trees/{t}/relationship-path", params={"from": me, "to": uncle, "lang": "hi"}).json()
    assert hi["terms"][0]["term"] == "ताऊ"
    assert owner.patch(f"/trees/{t}", json={"kinship_lang": "hi"}).json()["kinship_lang"] == "hi"
    [term] = _terms(owner, t, me, uncle)
    assert (term["term"], term["basis"], term["review_status"], term["pack"]) == (
        "ताऊ",
        "birth_dates",
        "unreviewed",
        HI,
    )
    assert term["transliteration"] == "tau" and term["description"] == "पिता के बड़े भाई"
    # the reader's own choice wins over the tree's
    r = owner.put("/me/kinship-preference", json={"lang": "en"})
    assert r.status_code == 200 and r.json() == {"lang": "en", "region": None}
    assert _terms(owner, t, me, uncle) == []
    owner.put("/me/kinship-preference", json={"lang": None})
    assert _terms(owner, t, me, uncle)[0]["term"] == "ताऊ"
    # a language without a pack has no word, never another language's
    owner.put("/me/kinship-preference", json={"lang": "pa"})
    assert _terms(owner, t, me, uncle) == []
    assert owner.put("/me/kinship-preference", json={"lang": "Hindi!"}).status_code == 422
    assert owner.patch(f"/trees/{t}", json={"kinship_lang": "<x>"}).status_code == 422


def test_a_reader_may_choose_a_draft_pack_and_is_told_it_is_one(owner, tree, member_factory):
    t = tree["id"]
    f = _family(owner, t)
    me, uncle = f["me"]["id"], f["uncle"]["id"]
    listed = {p["key"]: p for p in owner.get("/kinship/packs").json()}
    assert set(listed) == {HI, *(f"kinship-{lang}" for lang in REGIONAL)}
    assert {p["status"] for p in listed.values()} == {"draft"}
    # a UI language alone never brings a draft in
    r = owner.get(f"/trees/{t}/relationship-path", params={"from": me, "to": uncle, "lang": "ta"})
    assert r.json()["terms"] == []
    owner.put("/me/kinship-preference", json={"lang": "ta", "region": "tamil_nadu"})
    [term] = _terms(owner, t, me, uncle)
    assert (
        term["term"],
        term["transliteration"],
        term["lang"],
        term["review_status"],
        term["description"],
    ) == (
        "பெரியப்பா",
        "periyappa",
        "ta",
        "unreviewed",
        None,
    )
    # one reader's choice is theirs alone
    viewer = member_factory(["VIEWER"])
    assert _terms(viewer, t, me, uncle)[0]["lang"] == "hi"


def test_only_a_reader_whose_words_need_it_is_asked_about_age(owner, tree):
    t = tree["id"]
    nani, mother, aunt, me = (
        create_person(owner, t, n, sex=s)
        for n, s in (("Nani", "female"), ("Mira", "female"), ("Sita", "female"), ("Asha", "female"))
    )
    for a, b in ((nani, mother), (nani, aunt), (mother, me)):
        link(owner, t, a["id"], b["id"], "biological_parent")
    path = {"from": me["id"], "to": aunt["id"]}
    # Hindi's mausi does not depend on age: nobody is asked a Tamil question
    assert owner.get(f"/trees/{t}/relationship-path", params=path).json()["age_decision"] is None
    owner.put("/me/kinship-preference", json={"lang": "ta"})
    body = owner.get(f"/trees/{t}/relationship-path", params=path).json()
    assert body["terms"][0]["alternatives"] == ["பெரியம்மா", "சித்தி"]
    assert (body["age_decision"]["chain_index"], body["age_decision"]["order"]) == (1, "unknown")


def test_a_speakers_own_form_is_used_only_from_their_own_place(owner, tree):
    t = tree["id"]
    f = _family(owner, t)
    aunt = create_person(owner, t, "Kamala", sex="female", status="living")
    link(owner, t, f["dada"]["id"], aunt["id"], "biological_parent")
    owner.put("/me/kinship-preference", json={"lang": "mr"})
    assert _terms(owner, t, aunt["id"], f["me"]["id"])[0]["alternatives"] == ["पुतण्या", "भाचा"]
    with owner_session() as db:
        from app.models import Person, User

        user = db.query(User).filter_by(email=owner.user["email"]).one()
        db.query(Person).filter_by(id=aunt["id"]).update({"claimed_by_user_id": user.id})
        db.commit()
    assert _terms(owner, t, aunt["id"], f["me"]["id"])[0]["term"] == "भाचा"
    # the same viewer asking for the boy's uncle: she is not the speaker, so both forms
    assert _terms(owner, t, f["uncle"]["id"], f["me"]["id"])[0]["term"] == "पुतण्या / भाचा"


def test_draft_packs_are_for_reviewers_only(owner, tree, monkeypatch):
    t = tree["id"]
    f = _family(owner, t)
    draft = _pack()
    draft["in_use"] = False
    monkeypatch.setattr(packs, "all_packs", lambda: (draft,))
    owner.patch(f"/trees/{t}", json={"kinship_lang": "hi"})
    assert _terms(owner, t, f["me"]["id"], f["uncle"]["id"]) == []
    assert owner.get("/kinship/packs").json() == []
    with owner_session() as db:
        from app.models import User

        db.query(User).filter_by(email=owner.user["email"]).update({"is_system_admin": True})
        db.commit()
    assert [p["key"] for p in owner.get("/kinship/packs").json()] == [HI]
    assert _terms(owner, t, f["me"]["id"], f["uncle"]["id"])[0]["term"] == "ताऊ"


def test_family_words_come_first_and_stay_in_their_tree(owner, tree, member_factory):
    t = tree["id"]
    f = _family(owner, t)
    me = f["me"]["id"]
    aunt = create_person(owner, t, "Kanta", sex="female")
    link(owner, t, f["uncle"]["id"], aunt["id"], "spouse")
    owner.patch(f"/trees/{t}", json={"kinship_lang": "hi"})

    r = owner.put(
        f"/trees/{t}/kinship-overrides",
        json={"pattern": "father.brother:elder", "lang": "hi", "word": "  बड़े बाबूजी "},
    )
    assert r.status_code == 200, r.text
    assert r.json()["word"] == "बड़े बाबूजी"
    [term] = _terms(owner, t, me, f["uncle"]["id"])
    assert (term["term"], term["family_word"], term["pack_term"], term["review_status"]) == (
        "बड़े बाबूजी",
        True,
        "ताऊ",
        "family",
    )
    # the age-specific word does not apply to the aunt's chain; the pack's word does
    assert _terms(owner, t, me, aunt["id"])[0]["term"] == "ताई"
    # upsert, not a duplicate
    owner.put(
        f"/trees/{t}/kinship-overrides",
        json={"pattern": "father.brother:elder", "lang": "hi", "word": "बाबूजी"},
    )
    assert [o["word"] for o in owner.get(f"/trees/{t}/kinship-overrides").json()] == ["बाबूजी"]

    # another family never sees it (T48)
    other = new_tree(owner, "Other family")
    o = other["id"]
    g = _family(owner, o)
    owner.patch(f"/trees/{o}", json={"kinship_lang": "hi"})
    assert owner.get(f"/trees/{o}/kinship-overrides").json() == []
    assert _terms(owner, o, g["me"]["id"], g["uncle"]["id"])[0]["term"] == "ताऊ"
    word_id = owner.get(f"/trees/{t}/kinship-overrides").json()[0]["id"]
    assert owner.delete(f"/trees/{o}/kinship-overrides/{word_id}").status_code == 404

    # permissions: family.write to change, members read, strangers get nothing
    viewer = member_factory(["VIEWER"])
    assert len(viewer.get(f"/trees/{t}/kinship-overrides").json()) == 1
    bad = {"pattern": "brother.wife", "lang": "hi", "word": "भौजी"}
    assert viewer.put(f"/trees/{t}/kinship-overrides", json=bad).status_code == 403
    assert viewer.delete(f"/trees/{t}/kinship-overrides/{word_id}").status_code == 403
    stranger = member_factory(["VIEWER"], name="Stranger")
    assert stranger.get(f"/trees/{o}/kinship-overrides").status_code in (403, 404)
    # words are plain text with a valid pattern
    for body in (
        {"pattern": "father.cousin!", "lang": "hi", "word": "x"},
        {"pattern": "brother.wife", "lang": "hi", "word": "<b>x</b>"},
        {"pattern": "brother.wife", "lang": "HI", "word": "x"},
    ):
        assert owner.put(f"/trees/{t}/kinship-overrides", json=body).status_code == 422
    # a word never changes a person
    before = owner.get(f"/trees/{t}/people/{f['uncle']['id']}").json()
    owner.put(f"/trees/{t}/kinship-overrides", json={"pattern": "father.sister", "lang": "hi", "word": "फूफी"})
    assert owner.get(f"/trees/{t}/people/{f['uncle']['id']}").json()["sex_at_birth"] == before["sex_at_birth"]
    with owner_session() as db:
        assert db.query(AuditEvent).filter_by(action="kinship.family_word_set").count() == 3

    assert owner.delete(f"/trees/{t}/kinship-overrides/{word_id}").status_code == 200
    assert _terms(owner, t, me, f["uncle"]["id"])[0]["term"] == "ताऊ"


def test_a_branch_word_applies_to_that_branch_only(owner, tree):
    t = tree["id"]
    f = _family(owner, t)
    owner.patch(f"/trees/{t}", json={"kinship_lang": "hi"})
    cousin = create_person(owner, t, "Vikram", sex="male")
    link(owner, t, f["uncle"]["id"], cousin["id"], "biological_parent")
    branch = owner.post(f"/trees/{t}/branches", json={"name": "Ramesh's line"}).json()
    owner.post(f"/trees/{t}/branches/{branch['id']}/members", json={"person_ids": [f["me"]["id"]]})
    owner.put(
        f"/trees/{t}/kinship-overrides",
        json={"pattern": "father.brother", "lang": "hi", "word": "काका", "branch_id": branch["id"]},
    )
    owner.put(
        f"/trees/{t}/kinship-overrides", json={"pattern": "father.brother", "lang": "hi", "word": "चच्चा"}
    )
    assert _terms(owner, t, f["me"]["id"], f["uncle"]["id"])[0]["term"] == "काका"
    # the uncle's own son is not in the branch: the tree-wide word
    assert _terms(owner, t, cousin["id"], f["father"]["id"])[0]["term"] == "चच्चा"
    bogus = {"pattern": "father.sister", "lang": "hi", "word": "x", "branch_id": new_tree(owner, "X")["id"]}
    assert owner.put(f"/trees/{t}/kinship-overrides", json=bogus).status_code == 404


def test_family_words_are_reviewed_when_the_family_reviews_everything(owner, tree, member_factory):
    t = tree["id"]
    assert owner.put(f"/trees/{t}/review-policy", json={"review_policy": "all"}).status_code == 200
    contributor = member_factory(["CONTRIBUTOR"], name="Cousin")
    body = {"pattern": "brother.wife", "lang": "hi", "word": "भौजी"}
    r = contributor.put(f"/trees/{t}/kinship-overrides", json=body)
    assert r.status_code == 409 and r.json()["error"]["code"] == "review_required"
    assert owner.put(f"/trees/{t}/kinship-overrides", json=body).status_code == 200


def test_a_family_word_can_be_proposed_and_approved(owner, tree, member_factory):
    t = tree["id"]
    owner.put(f"/trees/{t}/review-policy", json={"review_policy": "all"})
    contributor = member_factory(["CONTRIBUTOR"], name="Cousin")
    prop = contributor.post(
        f"/trees/{t}/proposals",
        json={
            "rationale": "We have always said Bhauji",
            "items": [
                {
                    "target_type": "kinship_word",
                    "op": "create",
                    "patch": {"pattern": "brother.wife", "lang": "hi", "word": "भौजी"},
                }
            ],
            "submit": True,
        },
    )
    assert prop.status_code == 201, prop.text
    assert "the family's relationship words" in owner.get(f"/trees/{t}/inbox").json()["items"][0]["text"]
    assert owner.get(f"/trees/{t}/kinship-overrides").json() == []
    r = owner.post(f"/trees/{t}/proposals/{prop.json()['id']}/approve", json={})
    assert r.status_code == 200, r.text
    [word] = owner.get(f"/trees/{t}/kinship-overrides").json()
    assert word["word"] == "भौजी"
    # an invalid word is refused when proposed, not when approved
    bad = contributor.post(
        f"/trees/{t}/proposals",
        json={
            "rationale": "x",
            "items": [
                {
                    "target_type": "kinship_word",
                    "op": "create",
                    "patch": {"pattern": "x!", "lang": "hi", "word": "y"},
                }
            ],
        },
    )
    assert bad.status_code == 422
