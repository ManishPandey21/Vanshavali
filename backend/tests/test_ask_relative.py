"""Ask a relative (ADR-0044; threats T90, T94): one question by link, answered without an account."""

from __future__ import annotations

import datetime as dt
import uuid
from typing import Any

import pytest
from sqlalchemy import select, text

from app.models import AuditEvent, RelativeQuestion, UserNotification
from app.modules.questions.schemas import plain_text
from tests.conftest import ApiClient, new_tree, owner_session
from tests.helpers import create_person, exact, link

PUBLIC_FIELDS = {"asker_name", "tree_name", "subject_label", "kind", "custom_text", "language"}


def ask(c: ApiClient, tid: str, pid: str, kind: str = "birth_date", **kw: Any) -> Any:
    body = {"person_id": pid, "kind": kind, "subject_label": "Dada", "recipient_label": "Papa", **kw}
    return c.post(f"/trees/{tid}/questions", json=body)


def asked(c: ApiClient, tid: str, pid: str, kind: str = "birth_date", **kw: Any) -> dict[str, Any]:
    r = ask(c, tid, pid, kind, **kw)
    assert r.status_code == 201, r.text
    return r.json()


def view(c: ApiClient, token: str) -> Any:
    return c.post("/family-questions/open", json={"token": token})


def reply(c: ApiClient, token: str, **kw: Any) -> Any:
    return c.post("/family-questions/answer", json={"token": token, "answered_by_name": "Papa", **kw})


def answered(owner: ApiClient, anon: ApiClient, tid: str, pid: str, kind: str, **kw: Any) -> dict[str, Any]:
    q = asked(owner, tid, pid, kind)
    r = reply(anon, q["token"], **kw)
    assert r.status_code == 200, r.text
    return q


def decide(c: ApiClient, tid: str, qid: str, what: str = "accept") -> Any:
    return c.post(f"/trees/{tid}/questions/{qid}/{what}")


def person(c: ApiClient, tid: str, pid: str) -> dict[str, Any]:
    r = c.get(f"/trees/{tid}/people/{pid}")
    assert r.status_code == 200, r.text
    return r.json()


def listed(c: ApiClient, tid: str, **params: Any) -> list[dict[str, Any]]:
    r = c.get(f"/trees/{tid}/questions", params=params)
    assert r.status_code == 200, r.text
    return r.json()["items"]


@pytest.fixture
def dada(owner: ApiClient, tree: dict[str, Any]) -> dict[str, Any]:
    return create_person(owner, tree["id"], "Raghunath", "Iyer", sex="male", occupation="Schoolmaster")


# ------------------------------------------------------------------ the whole journey
def test_ask_answer_accept(owner, tree, dada, client):
    tid = tree["id"]
    q = asked(owner, tid, dada["id"])
    assert q["state"] == "open" and q["url"].endswith(f"/answer#{q['token']}")
    left = dt.datetime.fromisoformat(q["expires_at"]) - dt.datetime.now(dt.UTC)
    assert dt.timedelta(days=13) < left <= dt.timedelta(days=14)

    r = view(client, q["token"])
    assert r.status_code == 200, r.text
    # exactly these fields: no dates, relatives, ids, real name, or recipient label
    assert r.json() == {
        "asker_name": "Tree Owner",
        "tree_name": "Iyer Family",
        "subject_label": "Dada",
        "kind": "birth_date",
        "custom_text": None,
        "language": "en",
    }
    assert r.headers["cache-control"] == "no-store" and "noindex" in r.headers["x-robots-tag"]

    r = reply(client, q["token"], date={"year": 1932, "about": True}, text="The year of the big flood")
    assert r.status_code == 200 and set(r.json()) == {"message"}
    # nothing canonical changed yet
    assert person(owner, tid, dada["id"])["birth"] is None
    item = listed(owner, tid, person_id=dada["id"])[0]
    assert item["state"] == "answered" and item["can_decide"] and item["answered_by_name"] == "Papa"
    assert item["answer_date"]["precision"] == "circa" and "token" not in item and "url" not in item

    r = decide(owner, tid, q["id"])
    assert r.status_code == 200 and r.json()["outcome"] == "fact", r.text
    birth = person(owner, tid, dada["id"])["birth"]
    assert birth["date_display"].startswith("c. 1932")
    ev = owner.get(f"/trees/{tid}/events/{birth['event_id']}").json()
    assert ev["evidence_status"] == "FAMILY_RECOLLECTION"
    assert ev["date"]["original_text"] == "The year of the big flood"
    assert "Papa" in ev["provenance"]["source_location"] and ev["provenance"]["confirmed_by"]
    assert decide(owner, tid, q["id"]).status_code == 409


def test_asker_is_notified_in_app(owner, tree, dada, client):
    tid = tree["id"]
    q = answered(owner, client, tid, dada["id"], "birth_date", date={"year": 1932})
    n = owner.get(f"/trees/{tid}/inbox").json()["items"][0]
    assert n["kind"] == "question_answered" and "Raghunath" in n["text"]
    assert "1932" not in n["text"] and "Papa" not in n["text"]
    with owner_session() as db:
        row = db.scalar(select(UserNotification).where(UserNotification.subject_id == uuid.UUID(q["id"])))
        assert row is not None and str(row.user_id) == owner.user["id"] and row.actor_id is None
        ev = db.scalar(select(AuditEvent).where(AuditEvent.action == "question.answered"))
        assert ev is not None and ev.actor_user_id is None and ev.ip is None
        assert "1932" not in str(ev.details) and "Papa" not in str(ev.details)


# ------------------------------------------------------------------ the link
def test_link_is_single_use(owner, tree, dada, client, make_client):
    q = asked(owner, tree["id"], dada["id"])
    assert reply(client, q["token"], date={"year": 1932}).status_code == 200
    for r in (reply(make_client(), q["token"], date={"year": 1900}), view(make_client(), q["token"])):
        assert r.status_code == 410 and r.json()["error"]["code"] == "question_answered"
        assert "Iyer" not in r.text and "Dada" not in r.text
    assert listed(owner, tree["id"])[0]["answer_date"]["year"] == 1932


def test_expired_and_revoked_links_reveal_nothing(owner, tree, dada, client):
    tid = tree["id"]
    q = asked(owner, tid, dada["id"])
    with owner_session() as db:
        db.execute(text("UPDATE relative_question SET expires_at = now() - interval '1 minute'"))
        db.commit()
    for r in (view(client, q["token"]), reply(client, q["token"], date={"year": 1932})):
        assert r.status_code == 410 and r.json()["error"]["code"] == "question_expired"
        assert "Iyer" not in r.text and "Dada" not in r.text
    assert listed(owner, tid)[0]["state"] == "expired"

    again = owner.post(f"/trees/{tid}/questions/{q['id']}/ask-again").json()
    assert again["state"] == "open" and again["token"] != q["token"]
    assert view(client, q["token"]).status_code == 404  # the old link is dead
    assert view(client, again["token"]).status_code == 200
    assert owner.delete(f"/trees/{tid}/questions/{q['id']}").status_code == 200
    assert view(client, again["token"]).status_code == 404
    assert reply(client, again["token"], date={"year": 1932}).status_code == 404


def test_bad_tokens_and_another_trees_id(owner, tree, dada, client):
    q = asked(owner, tree["id"], dada["id"])
    other = new_tree(owner, "Other family")
    from app.modules.questions.service import _make_token

    forged = _make_token(uuid.UUID(other["id"]))[:22] + q["token"][22:]
    for bad in ("x" * 40, "!" * 40, q["token"][:-1] + "A" * 2, q["token"][22:], forged):
        r = view(client, bad)
        assert r.status_code == 404 and r.json()["error"]["code"] == "question_not_found", bad
    assert view(client, "short").status_code == 422
    with owner_session() as db:  # only a hash is stored
        row = db.scalar(select(RelativeQuestion))
        assert row is not None and q["token"] not in str(vars(row))


def test_link_stops_when_the_asker_leaves_or_loses_the_right(owner, tree, dada, client, member_factory):
    tid = tree["id"]
    helper = member_factory(["CONTRIBUTOR"], name="Helper")
    q = asked(helper, tid, dada["id"])
    assert view(client, q["token"]).json()["asker_name"] == "Helper"
    members = owner.get(f"/trees/{tid}/members").json()
    m = next(x for x in members if x["user_id"] == helper.user["id"])
    r = owner.patch(f"/trees/{tid}/members/{m['id']}", json={"roles": ["VIEWER"]})
    assert r.status_code == 200, r.text
    assert view(client, q["token"]).status_code == 404
    assert reply(client, q["token"], date={"year": 1932}).status_code == 404


def test_public_rate_limits(owner, tree, dada, client):
    q = asked(owner, tree["id"], dada["id"])
    codes = [view(client, q["token"]).status_code for _ in range(12)]
    assert codes[:10] == [200] * 10 and codes[10:] == [429] * 2  # per token
    codes = [view(client, uuid.uuid4().hex).status_code for _ in range(25)]
    assert codes[0] == 404 and codes[-1] == 429  # per address, over guesses


def test_removing_or_erasing_a_person_deletes_their_questions(owner, tree, dada, client):
    tid = tree["id"]
    q = asked(owner, tid, dada["id"])
    assert owner.delete(f"/trees/{tid}/people/{dada['id']}").status_code in (200, 204)
    assert view(client, q["token"]).status_code == 404
    other = create_person(owner, tid, "Kamla")
    answered(owner, client, tid, other["id"], "memory", text="She sang.")
    r = owner.post(f"/trees/{tid}/people/{other['id']}/erase", json={"reason": "asked", "confirm": True})
    assert r.status_code == 200, r.text
    with owner_session() as db:
        assert db.scalars(select(RelativeQuestion)).all() == []


# ------------------------------------------------------------------ who may ask, read and decide
def test_viewers_strangers_and_other_trees_are_refused(
    owner, tree, dada, client, member_factory, make_client
):
    tid = tree["id"]
    q = answered(owner, client, tid, dada["id"], "birth_date", date={"year": 1932})
    viewer = member_factory(["VIEWER"])
    assert ask(viewer, tid, dada["id"]).status_code == 403
    assert listed(viewer, tid) == []
    assert viewer.get(f"/trees/{tid}/questions/suggestions").json() == []
    helper = member_factory(["CONTRIBUTOR"])  # may edit, but it is not their question
    assert listed(helper, tid) == []
    stranger = make_client()
    stranger.register()
    own = new_tree(stranger, "Stranger family")
    for c, t in ((viewer, tid), (helper, tid), (stranger, tid), (stranger, own["id"])):
        for path in ("accept", "dismiss", "ask-again"):
            assert decide(c, t, q["id"], path).status_code == 404, path
        assert c.delete(f"/trees/{t}/questions/{q['id']}").status_code == 404
    assert ask(stranger, own["id"], dada["id"]).status_code == 404
    assert client.get(f"/trees/{tid}/questions").status_code == 401
    assert person(owner, tid, dada["id"])["birth"] is None


def test_admin_may_decide_a_members_question(owner, tree, dada, client, member_factory):
    tid = tree["id"]
    helper = member_factory(["CONTRIBUTOR"], name="Helper")
    q = answered(helper, client, tid, dada["id"], "birth_place", text="Kumbakonam")
    assert listed(owner, tid)[0]["asked_by_name"] == "Helper"
    assert decide(owner, tid, q["id"]).json()["outcome"] == "fact"
    assert person(owner, tid, dada["id"])["birth"]["place_as_recorded"] == "Kumbakonam"


def test_branch_admin_cannot_ask_outside_the_branch(owner, tree, dada, member_factory):
    tid = tree["id"]
    branch = owner.post(f"/trees/{tid}/branches", json={"name": "North"}).json()
    scoped = member_factory(["BRANCH_ADMIN"], branch_id=branch["id"])
    assert ask(scoped, tid, dada["id"]).status_code == 403
    assert scoped.get(f"/trees/{tid}/questions/suggestions").json() == []


# ------------------------------------------------------------------ living people and children
def test_a_living_person_is_never_named_in_full(owner, tree):
    tid = tree["id"]
    p = create_person(owner, tid, "Kamla", "Iyer", status="living", sex="female")
    unknown = create_person(owner, tid, "Lakshmi", "Iyer", status="unknown")
    for label in ("Kamla Iyer", "kamla IYER.", "Mrs Iyer"):
        for pid in (p["id"], unknown["id"]):
            r = ask(owner, tid, pid, "native_village", subject_label=label)
            assert r.status_code == 422 and r.json()["error"]["code"] == "label_shows_full_name", label
    r = ask(owner, tid, p["id"], "free_text", subject_label="Bua", custom_text="What did Kamla Iyer study?")
    assert r.status_code == 422
    for label in ("Kamla", "Bua", "कमला बुआ"):
        assert ask(owner, tid, p["id"], "native_village", subject_label=label).status_code == 201
    r = ask(owner, tid, p["id"], "native_village", subject_label="Bua 1956")
    assert r.json()["error"]["code"] == "label_has_number"


def test_asking_the_person_themselves_names_nobody(owner, tree, client):
    p = create_person(owner, tree["id"], "Kamla", "Iyer", status="living")
    q = asked(owner, tree["id"], p["id"], "birth_date", subject_label="Kamla", about_recipient=True)
    out = view(client, q["token"])
    assert out.json()["subject_label"] is None and set(out.json()) == PUBLIC_FIELDS
    assert "Kamla" not in out.text


def test_no_questions_about_children(owner, tree):
    year = dt.date.today().year - 9
    child = create_person(owner, tree["id"], "Tara", status="living", birth={"date": exact(year, 5, 6)})
    r = ask(owner, tree["id"], child["id"], "memory", subject_label="Tara")
    assert r.status_code == 422 and r.json()["error"]["code"] == "minor_profile"


def test_private_details_cannot_be_collected_by_someone_who_may_not_see_them(
    owner, tree, client, member_factory
):
    tid = tree["id"]
    p = create_person(owner, tid, "Kamla", status="living")
    helper = member_factory(["CONTRIBUTOR"])  # sees only the birth year of living people
    r = ask(helper, tid, p["id"], "birth_date", subject_label="Bua")
    assert r.status_code == 403 and r.json()["error"]["code"] == "field_hidden"
    # asked while visible, then the notes become private: the asker no longer reads or accepts it
    q = asked(helper, tid, p["id"], "memory", subject_label="Bua")
    assert reply(client, q["token"], text="Her secret recipe").status_code == 200
    r = owner.put(
        f"/trees/{tid}/people/{p['id']}/privacy", json={"field_privacy": {"notes": "PRIVATE_TREE_ADMINS"}}
    )
    assert r.status_code == 200, r.text
    item = listed(helper, tid)[0]
    assert item["answer_withheld"] and item["answer_text"] is None and not item["can_decide"]
    assert decide(helper, tid, q["id"]).status_code == 403
    assert listed(owner, tid)[0]["answer_text"] == "Her secret recipe"


def test_death_date_only_for_someone_recorded_as_having_died(owner, tree):
    p = create_person(owner, tree["id"], "Kamla", status="living")
    r = ask(owner, tree["id"], p["id"], "death_date")
    assert r.status_code == 422 and r.json()["error"]["code"] == "not_deceased"


# ------------------------------------------------------------------ untrusted answers
def test_answers_are_plain_limited_text(owner, tree, dada, client):
    tid = tree["id"]
    q = asked(owner, tid, dada["id"], "father_name")
    assert reply(client, q["token"]).status_code == 422
    assert reply(client, q["token"], text="   \u200b ").status_code == 422
    assert reply(client, q["token"], text="x" * 201).status_code == 422
    assert reply(client, q["token"], text="Ram", date={"year": 1900}).status_code == 422
    assert reply(client, q["token"], text="Ram", answered_by_name="\u202e").status_code == 422
    r = reply(client, q["token"], text="<b>Ram\u0007\u202e</b>\n Iyer", answered_by_name="Pa\u0000pa")
    assert r.status_code == 200, r.text
    item = listed(owner, tid)[0]
    assert item["answer_text"] == "<b>Ram</b> Iyer" and item["answered_by_name"] == "Papa"
    assert plain_text("क्\u200dष\u202e") == "क्\u200dष"  # joiners shape Devanagari and stay


@pytest.mark.parametrize(
    "date",
    [
        {"year": 1932, "day": 3},
        {"year": 1931, "month": 2, "day": 30},
        {"year": 9000},
        {"month": 3},
        {"year": 12},
    ],
)
def test_impossible_dates(owner, tree, dada, client, date):
    q = asked(owner, tree["id"], dada["id"])
    assert reply(client, q["token"], date=date).status_code == 422


@pytest.mark.parametrize(
    ("date", "precision"),
    [
        ({"year": 1932, "month": 8, "day": 3}, "exact"),
        ({"year": 1932, "month": 8}, "day_unknown"),
        ({"year": 1932}, "year_only"),
        ({"year": 1932, "about": True}, "circa"),
    ],
)
def test_date_answers_keep_how_sure_the_relative_was(owner, tree, dada, client, date, precision):
    tid = tree["id"]
    q = answered(owner, client, tid, dada["id"], "death_date", date=date)
    assert decide(owner, tid, q["id"]).status_code == 200
    assert person(owner, tid, dada["id"])["death"]["date"]["precision"] == precision


def test_a_date_told_in_words_invents_no_year(owner, tree, dada, client):
    tid = tree["id"]
    q = answered(owner, client, tid, dada["id"], "birth_date", text="Two years after the flood")
    assert decide(owner, tid, q["id"]).status_code == 200
    d = person(owner, tid, dada["id"])["birth"]["date"]
    assert d["precision"] == "unknown" and d["original_text"] == "Two years after the flood"
    assert not d.get("year")


# ------------------------------------------------------------------ where an accepted answer goes
def test_a_recorded_value_is_never_replaced(owner, tree, client):
    tid = tree["id"]
    p = create_person(
        owner, tid, "Raghunath", birth={"date": exact(1930, 1, 2)}, occupation="Clerk", notes="Tall."
    )
    q = answered(owner, client, tid, p["id"], "birth_date", date={"year": 1932})
    assert decide(owner, tid, q["id"]).json()["outcome"] == "alternative"
    assert person(owner, tid, p["id"])["birth"]["date"]["year"] == 1930
    q = answered(owner, client, tid, p["id"], "occupation", text="Schoolmaster")
    assert decide(owner, tid, q["id"]).json()["outcome"] == "note"
    now = person(owner, tid, p["id"])
    assert now["occupation"] == "Clerk"
    assert now["notes"].startswith("Tall.\n\nWork\nSchoolmaster\n— Papa, ")


def test_a_missing_part_completes_the_same_event(owner, tree, client):
    tid = tree["id"]
    p = create_person(owner, tid, "Raghunath", birth={"date": exact(1930, 1, 2)})
    q = answered(owner, client, tid, p["id"], "birth_place", text="Thanjavur")
    assert decide(owner, tid, q["id"]).json()["outcome"] == "fact"
    now = person(owner, tid, p["id"])["birth"]
    assert now["place_as_recorded"] == "Thanjavur" and now["date"]["year"] == 1930


def test_parent_and_spouse_names_add_people(owner, tree, dada, client):
    tid = tree["id"]
    for kind, name in (("father_name", "Venkat Iyer"), ("mother_name", "मीनाक्षी"), ("spouse_name", "Kamla")):
        q = answered(owner, client, tid, dada["id"], kind, text=name)
        assert decide(owner, tid, q["id"]).json()["outcome"] == "fact", kind
    fam = owner.get(f"/trees/{tid}/people/{dada['id']}/family").json()
    parents = {p["person"]["display_name"]: p for p in fam["parents"]}
    assert set(parents) == {"Venkat Iyer", "मीनाक्षी"}
    father = parents["Venkat Iyer"]
    assert father["person"]["sex_at_birth"] == "male" and father["evidence_status"] == "FAMILY_RECOLLECTION"
    assert father["person"]["profile_status"] == "unknown"  # never guessed
    assert [u["partner"]["person"]["display_name"] for u in fam["unions"]] == ["Kamla"]
    # someone is recorded now: a second answer goes to the notes and changes nobody
    q = answered(owner, client, tid, dada["id"], "father_name", text="Subbu Iyer")
    assert decide(owner, tid, q["id"]).json()["outcome"] == "note"
    assert len(owner.get(f"/trees/{tid}/people/{dada['id']}/family").json()["parents"]) == 2


def test_a_parent_of_unrecorded_sex_may_be_the_one_asked_about(owner, tree, dada, client):
    tid = tree["id"]
    someone = create_person(owner, tid, "Venkat")
    link(owner, tid, someone["id"], dada["id"], "biological_parent")
    q = answered(owner, client, tid, dada["id"], "father_name", text="Venkat")
    assert decide(owner, tid, q["id"]).json()["outcome"] == "note"


def test_village_occupation_and_memory(owner, tree, client):
    tid = tree["id"]
    p = create_person(owner, tid, "Raghunath")
    for kind, value in (
        ("native_village", "Thiruvaiyaru"),
        ("occupation", "Potter"),
        ("memory", "He sang.\nLoudly."),
    ):
        q = answered(owner, client, tid, p["id"], kind, text=value)
        assert decide(owner, tid, q["id"]).status_code == 200
    now = person(owner, tid, p["id"])
    assert now["occupation"] == "Potter" and "He sang.\nLoudly.\n— Papa" in now["notes"]
    her = owner.get(f"/trees/{tid}/people/{p['id']}/heritage").json()
    village = next(a for a in her["attributes"] if a["attribute"] == "ancestral_village")["preferred"]
    assert village["value_text"] == "Thiruvaiyaru" and village["evidence_status"] == "FAMILY_RECOLLECTION"


def test_reviewed_families_get_a_proposal(owner, tree, client, member_factory):
    tid = tree["id"]
    p = create_person(owner, tid, "Raghunath", birth={"date": exact(1930, 1, 2)})
    assert owner.put(f"/trees/{tid}/review-policy", json={"review_policy": "all"}).status_code == 200
    helper = member_factory(["CONTRIBUTOR"])
    for kind, value in (("birth_place", "Thanjavur"), ("occupation", "Potter")):
        q = answered(helper, client, tid, p["id"], kind, text=value)
        out = decide(helper, tid, q["id"]).json()
        assert out["outcome"] == "proposal" and out["proposal_id"]
        now = person(owner, tid, p["id"])
        assert now["occupation"] is None or kind != "occupation"
        assert owner.post(f"/trees/{tid}/proposals/{out['proposal_id']}/approve", json={}).status_code == 200
    now = person(owner, tid, p["id"])
    assert now["occupation"] == "Potter" and now["birth"]["place_as_recorded"] == "Thanjavur"


def test_dismiss_deletes_what_was_written_and_do_not_know(owner, tree, dada, client):
    tid = tree["id"]
    q = answered(owner, client, tid, dada["id"], "birth_date", text="Not sure, ask Chacha")
    assert owner.post(f"/trees/{tid}/questions/{q['id']}/ask-again").status_code == 409
    out = decide(owner, tid, q["id"], "dismiss").json()
    assert out["state"] == "dismissed" and out["answer_text"] is None and out["answered_by_name"] is None
    with owner_session() as db:
        row = db.scalar(select(RelativeQuestion))
        assert row is not None and row.answer_text is None
    again = owner.post(f"/trees/{tid}/questions/{q['id']}/ask-again").json()
    assert reply(client, again["token"], dont_know=True).status_code == 200
    item = listed(owner, tid)[0]
    assert item["dont_know"] and item["state"] == "answered"
    assert decide(owner, tid, q["id"]).status_code == 409  # nothing to record
    assert owner.post(f"/trees/{tid}/questions/{q['id']}/ask-again").status_code == 200


def test_merge_moves_open_questions(owner, tree, dada, client):
    tid = tree["id"]
    twin = create_person(owner, tid, "Raghunath", "Iyer")
    q = asked(owner, tid, twin["id"])
    r = owner.post(f"/trees/{tid}/merges", json={"survivor_id": dada["id"], "merged_id": twin["id"]})
    assert r.status_code in (200, 201), r.text
    assert listed(owner, tid, person_id=dada["id"])[0]["id"] == q["id"]
    assert view(client, q["token"]).status_code == 200


# ------------------------------------------------------------------ suggestions
def _family(owner: ApiClient, tid: str) -> dict[str, str]:
    me = create_person(owner, tid, "Asha", status="living", sex="female")["id"]
    papa = create_person(owner, tid, "Suresh", status="living", sex="male")["id"]
    dada = create_person(owner, tid, "Ramesh", status="deceased", sex="male")["id"]
    link(owner, tid, papa, me, "biological_parent")
    link(owner, tid, dada, papa, "biological_parent")
    with owner_session() as db:
        db.execute(
            text("UPDATE tree_membership SET linked_person_id = :p WHERE tree_id = :t"), {"p": me, "t": tid}
        )
        db.commit()
    return {"me": me, "papa": papa, "dada": dada}


def _suggest(c: ApiClient, tid: str, **params: Any) -> list[dict[str, Any]]:
    r = c.get(f"/trees/{tid}/questions/suggestions", params=params)
    assert r.status_code == 200, r.text
    return r.json()


def test_suggestions_start_near_and_name_someone_to_ask(owner, tree):
    tid = tree["id"]
    f = _family(owner, tid)
    got = _suggest(owner, tid, limit=10, lang="hi")
    assert f["me"] not in {s["person"]["id"] for s in got}
    first = got[0]
    assert first["person"]["id"] == f["papa"] and first["kind"] == "birth_date"
    assert first["about_recipient"] and first["suggested_recipient"]["id"] == f["papa"]
    dada = next(s for s in got if s["person"]["id"] == f["dada"])
    assert dada["kind"] == "birth_date" and dada["suggested_recipient"]["id"] == f["papa"]
    assert dada["relationship"]["terms"][0]["term"] and not dada["about_recipient"]
    # asked already: not suggested again
    asked(owner, tid, f["dada"])
    left = [(s["person"]["id"], s["kind"]) for s in _suggest(owner, tid, limit=10)]
    assert (f["dada"], "birth_date") not in left and (f["dada"], "mother_name") in left


def test_suggestions_never_mention_hidden_people_or_details(owner, tree, member_factory):
    tid = tree["id"]
    f = _family(owner, tid)
    r = owner.put(f"/trees/{tid}/people/{f['dada']}/privacy", json={"privacy_level": "PRIVATE_TREE_ADMINS"})
    assert r.status_code == 200, r.text
    helper = member_factory(["CONTRIBUTOR"])
    with owner_session() as db:
        db.execute(
            text("UPDATE tree_membership SET linked_person_id = :p WHERE tree_id = :t"),
            {"p": f["me"], "t": tid},
        )
        db.commit()
    got = _suggest(helper, tid, limit=10)
    assert got and f["dada"] not in str(got)
    # a contributor may not see a living person's full birth date, so is not told it is missing
    assert not any(s["person"]["id"] == f["papa"] and s["kind"] == "birth_date" for s in got)
