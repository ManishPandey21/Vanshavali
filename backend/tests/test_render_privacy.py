"""Family films keep the family's privacy after they are made (ADR-0052), always reach an end, and
never leave anyone out without saying so (ADR-0051)."""

from __future__ import annotations

import datetime as dt
import itertools
import threading
import uuid
from typing import Any

import pytest
from sqlalchemy import select, text

from app.cli import maintenance
from app.core.config import get_settings
from app.core.db import bind_tree, get_sessionmaker
from app.core.storage import StorageError, get_store
from app.models import Document, RenderArtifact, RenderJob, RenderSubject, RenderUsage
from app.models.enums import RenderQuality, RenderStatus
from app.modules.documents import retention
from app.modules.render import films, payloads, renderers, service, words
from tests.conftest import owner_session
from tests.helpers import create_person, exact, link
from tests.test_life_events import life_event, upload_photo
from tests.test_render_jobs import captured, job, stub  # noqa: F401

YEAR = dt.date.today().year


@pytest.fixture
def family(owner, tree) -> dict[str, Any]:
    """A great-grandfather who died, his living son with a dated wedding, and a ten-year-old."""
    t = tree["id"]
    p = {
        "old": create_person(owner, t, "Gopal", sex="male", birth={"date": exact(1920, 5, 5)}),
        "wife": create_person(owner, t, "Kamla", sex="female", birth={"date": exact(1925, 1, 1)}),
        "son": create_person(
            owner, t, "Suresh", sex="male", status="living", birth={"date": exact(1955, 3, 9)}
        ),
        "bride": create_person(owner, t, "Asha", sex="female", status="living"),
        "kid": create_person(
            owner, t, "Tinku", sex="male", status="living", birth={"date": exact(YEAR - 10, 1, 1)}
        ),
    }
    ids = {k: v["id"] for k, v in p.items()}
    link(owner, t, ids["old"], ids["wife"], "spouse", start_date=exact(1945, 1, 1))
    link(owner, t, ids["old"], ids["son"], "biological_parent")
    link(owner, t, ids["wife"], ids["son"], "adoptive_parent")
    link(owner, t, ids["son"], ids["bride"], "spouse", start_date=exact(1985, 1, 1))
    link(owner, t, ids["son"], ids["kid"], "biological_parent")
    return {"tid": t, **ids}


def film(client: Any, f: dict[str, Any], chart: str = "family_tree", root: str = "old", **s: Any) -> Any:
    return job(client, f["tid"], chart, s.pop("output", "poster"), root_person_id=f[root], **s)


def download(client: Any, tid: str, j: dict[str, Any], art: dict[str, Any] | None = None) -> Any:
    art = art or j["artifacts"][0]
    return client.post(f"/trees/{tid}/render-jobs/{j['id']}/artifacts/{art['id']}/download-url")


def erase(client: Any, tid: str, pid: str) -> None:
    r = client.post(f"/trees/{tid}/people/{pid}/erase", json={"reason": "asked", "confirm": True})
    assert r.status_code == 200, r.text


# ---------------------------------------------------------------- careful by default
def test_living_people_by_name_only_and_children_left_out(owner, family, captured):  # noqa: F811
    j = film(owner, family).json()
    data = captured[-1]["props"]["data"]
    cards = {n["person"]["name"]: n["person"] for n in data["nodes"]}
    assert set(cards) == {"Gopal Iyer", "Kamla Iyer", "Suresh Iyer", "Asha Iyer"}
    assert cards["Gopal Iyer"]["years"] == "1920–?" and cards["Suresh Iyer"]["years"] is None
    everything = str(captured[-1]["props"])
    assert "Tinku" not in everything and family["kid"] not in everything
    assert "1955" not in everything and "1985" not in everything
    # the wedding of two people who have died keeps its year
    years = {frozenset((u["a"], u["b"])): u["startYear"] for u in data["unions"]}
    assert years[frozenset((family["old"], family["wife"]))] == 1945
    assert years[frozenset((family["son"], family["bride"]))] is None
    assert j["notes"] == {
        "people": 4,
        "minors_left_out": 1,
        "living_name_only": 2,
        "age_unknown": 1,
    }


def test_only_a_privacy_manager_can_ask_for_more(owner, member_factory, family, captured):  # noqa: F811
    for role in ("VIEWER", "CONTRIBUTOR", "RESEARCHER"):
        member = member_factory([role], name=role)
        for ask in ("include_living_details", "include_minors"):
            r = film(member, family, **{ask: True})
            assert r.status_code == 403 and r.json()["error"]["code"] == "privacy_manager_only"
    assert captured == []
    assert film(owner, family, include_living_details=True, include_minors=True).status_code == 202
    shown = str(captured[-1]["props"])
    assert "Tinku" in shown and "1955" in shown and "1985" in shown


def test_a_child_as_the_starting_person_is_not_named(owner, family, captured):  # noqa: F811
    for chart in ("pedigree", "fan"):
        film(owner, family, chart, root="kid", title=None)
        props = captured[-1]["props"]
        assert "Tinku" not in str(props) and family["kid"] not in str(props["data"])
        assert props["data"]["nodes"][0]["person"]["name"] == "Child"
        assert props["branding"]["title"] == "Ancestors"
    film(owner, family, root="kid", direction="ancestors")
    props = captured[-1]["props"]
    assert "Tinku" not in str(props) and family["kid"] not in str(props)
    r = film(owner, family, "event_timeline", root="kid")
    assert r.status_code == 422 and r.json()["error"]["code"] == "minor_not_included"


def test_a_living_persons_life_and_lifespan_need_a_choice(owner, family, captured):  # noqa: F811
    r = film(owner, family, "event_timeline", root="son")
    assert r.status_code == 422 and r.json()["error"]["code"] == "living_details_needed"
    j = film(owner, family, "lifespan").json()
    names = [r["name"] for r in captured[-1]["props"]["data"]["rows"]]
    assert names == ["Gopal Iyer"]  # a bar is a birth year
    assert j["notes"]["living_left_out"] == 1 and j["notes"]["minors_left_out"] == 1


def test_colouring_by_place_does_not_place_a_living_person(owner, tree, captured):  # noqa: F811
    t = tree["id"]
    p = create_person(
        owner, t, "Ravi", status="living", birth={"date": exact(1960, 1, 1), "place_as_recorded": "Secretpur"}
    )
    job(owner, t, "fan", root_person_id=p["id"], color_by="birthplace")
    assert "Secretpur" not in str(captured[-1]["props"])
    job(owner, t, "fan", root_person_id=p["id"], color_by="birthplace", include_living_details=True)
    assert "Secretpur" in str(captured[-1]["props"])


# ---------------------------------------------------------------- withdrawal
def test_permanent_deletion_withdraws_films_and_deletes_their_files(owner, family, stub):  # noqa: F811
    t = family["tid"]
    j = film(owner, family, output="mp4", title="For Suresh").json()
    other = film(owner, family, "pedigree", root="old").json()  # he is alone in it
    url = download(owner, t, j).json()["url"]
    with owner_session() as db:
        keys = list(db.scalars(select(RenderArtifact.storage_key).where(RenderArtifact.job_id == j["id"])))
    assert len(keys) == 2 and all(get_store().exists(k) for k in keys)
    erase(owner, t, family["son"])
    assert not any(get_store().exists(k) for k in keys)
    seen = owner.get(f"/trees/{t}/render-jobs/{j['id']}").json()
    assert seen["status"] == "withdrawn" and seen["artifacts"] == []
    assert "title" not in seen["settings"]  # it held his name
    r = owner.get(url)
    assert r.status_code == 409 and r.json()["error"]["code"] == "withdrawn"
    assert owner.get(f"/trees/{t}/render-jobs/{other['id']}").json()["status"] == "succeeded"
    with owner_session() as db:
        assert not db.scalar(select(RenderSubject).where(RenderSubject.job_id == j["id"]))


def test_a_film_that_kept_no_list_is_withdrawn_by_any_deletion(owner, family, stub):  # noqa: F811
    t = family["tid"]
    old = film(owner, family, "pedigree", root="old").json()
    with owner_session() as db:  # as the migration leaves films made before it
        db.execute(text("DELETE FROM render_subject"))
        db.execute(text("UPDATE render_job SET subjects_recorded = false"))
        db.commit()
    assert download(owner, t, old).status_code == 200
    erase(owner, t, family["bride"])
    assert owner.get(f"/trees/{t}/render-jobs/{old['id']}").json()["status"] == "withdrawn"


def test_files_the_store_refuses_to_delete_are_refused_and_retried(owner, family, stub, monkeypatch):  # noqa: F811
    t = family["tid"]
    j = film(owner, family).json()
    url = download(owner, t, j).json()["url"]
    with owner_session() as db:
        key = db.scalar(select(RenderArtifact.storage_key))

    def refuse(self, k):  # type: ignore[no-untyped-def]
        raise StorageError("down")

    with monkeypatch.context() as m:
        m.setattr(type(get_store()), "purge", refuse)
        erase(owner, t, family["son"])
    assert get_store().exists(key)
    assert owner.get(url).status_code == 409 and download(owner, t, j).status_code == 409
    assert maintenance.main(["clean-up-exports"]) == 0
    assert not get_store().exists(key)
    with owner_session() as db:
        assert db.scalar(select(RenderArtifact)) is None


def test_a_deleted_photo_withdraws_the_life_story(owner, tree, stub, monkeypatch):  # noqa: F811
    t = tree["id"]
    p = create_person(owner, t, "Kamla", birth={"date": exact(1940, 3, 3)})
    e = life_event(owner, t, p["id"], category="marriage", title="Wedding", date=exact(1960, 5, 5))
    upload_photo(owner, t, e["id"], caption="Us")
    j = job(owner, t, "event_timeline", root_person_id=p["id"]).json()
    with owner_session() as db:
        doc = db.scalar(select(Document))
        assert db.scalar(select(RenderSubject).where(RenderSubject.subject_id == doc.id)) is not None
        doc.deleted_at = dt.datetime.now(dt.UTC) - dt.timedelta(days=400)
        db.commit()
    assert download(owner, t, j).json()["error"]["code"] == "content_changed"  # already in the bin
    assert retention.purge_deleted_documents() == 1
    assert owner.get(f"/trees/{t}/render-jobs/{j['id']}").json()["status"] == "withdrawn"


# ---------------------------------------------------------------- it changed since
def test_a_film_is_refused_once_someone_in_it_is_hidden_removed_or_living(
    owner,
    member_factory,
    family,
    stub,  # noqa: F811
):
    t = family["tid"]
    viewer = member_factory(["VIEWER"])
    j = film(viewer, family).json()
    url = download(viewer, t, j).json()["url"]
    assert viewer.get(url).status_code == 200

    def hide(pid: str, level: str = "PRIVATE_TREE_ADMINS") -> None:
        r = owner.put(f"/trees/{t}/people/{pid}/privacy", json={"privacy_level": level})
        assert r.status_code == 200, r.text

    def change(pid: str, **body: Any) -> None:
        r = owner.patch(f"/trees/{t}/people/{pid}", json=body)
        assert r.status_code == 200, r.text

    hide(family["bride"])
    r = viewer.get(url)  # a link that was already handed out stops too
    assert r.status_code == 409 and r.json()["error"]["code"] == "content_changed"
    assert "Asha" not in r.text
    assert download(viewer, t, j).status_code == 409
    hide(family["bride"], "TREE_MEMBERS")
    assert viewer.get(url).status_code == 200
    # his birth year is in the film; he turns out to be living
    change(family["old"], profile_status="living")
    assert viewer.get(url).status_code == 409
    change(family["old"], profile_status="deceased")
    assert viewer.get(url).status_code == 200
    assert owner.delete(f"/trees/{t}/people/{family['wife']}").status_code == 200
    assert viewer.get(url).status_code == 409


def test_a_date_that_became_private_stops_the_life_story(owner, tree, member_factory, stub):  # noqa: F811
    t = tree["id"]
    p = create_person(owner, t, "Kamla", birth={"date": exact(1940, 3, 3)})
    e = life_event(owner, t, p["id"], category="migration", title="Moved", date=exact(1960, 5, 5))
    viewer = member_factory(["VIEWER"])
    j = job(viewer, t, "event_timeline", root_person_id=p["id"]).json()
    assert download(viewer, t, j).status_code == 200
    with owner_session() as db:
        db.execute(
            text("UPDATE event SET privacy_level = 'PRIVATE_TREE_ADMINS' WHERE id = :i"), {"i": e["id"]}
        )
        db.commit()
    assert download(viewer, t, j).json()["error"]["code"] == "content_changed"


def test_nothing_is_published_when_the_person_goes_while_it_is_drawn(owner, family, stub, monkeypatch):  # noqa: F811
    t = family["tid"]

    def slow(self, composition, props, output, progress):  # type: ignore[no-untyped-def]
        assert self.wanted()
        erase(owner, t, family["son"])
        assert not self.wanted()  # the supervisor asks this and ends the processes
        return renderers.RenderResult("slow", b"png", None, 1, 1, None)

    monkeypatch.setattr(renderers.StubRenderer, "render", slow)
    j = film(owner, family).json()
    assert j["status"] == "withdrawn" and j["artifacts"] == []
    with owner_session() as db:
        assert db.scalar(select(RenderArtifact)) is None
    assert not [k for k, _ in get_store().iter_objects() if f"{t}/render/" in k]


def test_hidden_while_it_is_drawn_is_not_published(owner, member_factory, family, stub, monkeypatch):  # noqa: F811
    viewer = member_factory(["VIEWER"])

    def slow(self, composition, props, output, progress):  # type: ignore[no-untyped-def]
        url = f"/trees/{family['tid']}/people/{family['bride']}/privacy"
        assert owner.put(url, json={"privacy_level": "PRIVATE_TREE_ADMINS"}).status_code == 200
        return renderers.RenderResult("slow", b"png", None, 1, 1, None)

    monkeypatch.setattr(renderers.StubRenderer, "render", slow)
    j = film(viewer, family).json()
    assert (j["status"], j["error_code"], j["artifacts"]) == ("failed", "content_changed", [])


def test_deletion_and_a_new_film_cannot_miss_each_other(owner, family, stub, monkeypatch):  # noqa: F811
    """The person is permanently deleted after the payload was built and before the list is written."""
    build = payloads.build

    def late(ctx, chart, s):  # type: ignore[no-untyped-def]
        made = build(ctx, chart, s)
        erase(owner, family["tid"], family["son"])
        return made

    monkeypatch.setattr(payloads, "build", late)
    r = film(owner, family)
    assert r.status_code == 409 and r.json()["error"]["code"] == "content_changed"
    with owner_session() as db:
        assert db.scalar(select(RenderJob)) is None


# ---------------------------------------------------------------- retention
def test_kept_90_days_and_4k_for_30(owner, family, stub, monkeypatch):  # noqa: F811
    t = family["tid"]
    j = film(owner, family).json()
    at = dt.datetime.fromisoformat
    assert (at(j["expires_at"]) - at(j["finished_at"])).days == 90
    ready = dt.datetime(2026, 1, 1, tzinfo=dt.UTC)
    assert films.expiry(RenderQuality.UHD, ready) == ready + dt.timedelta(days=30)
    assert films.expiry(RenderQuality.FULL_HD, ready) == ready + dt.timedelta(days=90)
    url = download(owner, t, j).json()["url"]
    with owner_session() as db:
        db.execute(text("UPDATE render_job SET expires_at = now() - interval '1 minute'"))
        db.commit()
        key = db.scalar(select(RenderArtifact.storage_key))
    # refused from that minute on, whether or not the clean-up has run
    assert owner.get(url).json()["error"]["code"] == "export_expired"
    assert owner.get(f"/trees/{t}/render-jobs/{j['id']}").json()["expired"] is True
    assert films.clean_up().expired == 1
    assert not get_store().exists(key)
    assert films.clean_up() == films.CleanUp()  # nothing left to do
    with owner_session() as db:
        db.execute(text("UPDATE render_job SET finished_at = now() - interval '366 days'"))
        db.commit()
    assert films.clean_up().rows == 1


def test_films_of_someone_who_left_the_platform_are_deleted(owner, family, stub):  # noqa: F811
    film(owner, family)
    with owner_session() as db:
        db.execute(text("UPDATE render_job SET requested_by = NULL"))
        db.commit()
        key = db.scalar(select(RenderArtifact.storage_key))
    films.clean_up()
    assert not get_store().exists(key)
    with owner_session() as db:
        assert db.scalar(select(RenderJob)) is None


# ---------------------------------------------------------------- quotas, cancelling, lost workers
def test_deleting_an_export_does_not_give_the_quota_back(owner, family, stub, monkeypatch):  # noqa: F811
    t = family["tid"]
    monkeypatch.setattr(get_settings(), "render_max_per_day_per_tree", 2)
    for _ in range(2):
        j = film(owner, family).json()
        assert owner.delete(f"/trees/{t}/render-jobs/{j['id']}").status_code == 200
    r = film(owner, family)
    assert r.status_code == 422 and r.json()["error"]["code"] == "render_quota_reached"
    with owner_session() as db:
        assert len(db.scalars(select(RenderUsage)).all()) == 2


def test_two_requests_at_once_cannot_both_take_the_last_place(owner, family, stub, monkeypatch):  # noqa: F811
    monkeypatch.setattr(get_settings(), "render_max_per_day_per_tree", 1)
    codes: list[int] = []
    threads = [
        threading.Thread(target=lambda: codes.append(film(owner, family).status_code)) for _ in range(4)
    ]
    for th in threads:
        th.start()
    for th in threads:
        th.join()
    assert sorted(codes) == [202, 422, 422, 422]


def _abandon(minutes: float, attempts: int, payload: str | None = "again") -> None:
    """Leave the job as a worker that was killed leaves it."""
    with owner_session() as db:
        j = db.scalar(select(RenderJob))
        j.status, j.attempts, j.finished_at = RenderStatus.RUNNING, attempts, None
        j.heartbeat_at = dt.datetime.now(dt.UTC) - dt.timedelta(minutes=minutes)
        if payload:
            key = f"STANDARD/{j.tree_id}/render/{j.id}/{payload}.json"
            films.purge_payload(j)
            get_store().put_immutable(
                key,
                b'{"composition": "FamilyTree", "props": {"branding": {"title": "x"}}}',
                key_id="STANDARD",
            )
            j.payload_storage_key = key
        db.commit()


def test_a_job_whose_worker_died_is_tried_once_more_then_failed(owner, family, stub):  # noqa: F811
    t = family["tid"]
    j = film(owner, family).json()
    _abandon(minutes=1, attempts=1)
    assert owner.get(f"/trees/{t}/render-jobs/{j['id']}").json()["status"] == "running"  # it may be alive
    _abandon(minutes=3, attempts=1, payload="b")
    got = owner.get(f"/trees/{t}/render-jobs/{j['id']}").json()
    assert got["status"] == "succeeded"
    _abandon(minutes=3, attempts=2, payload="c")
    got = owner.get(f"/trees/{t}/render-jobs/{j['id']}").json()
    assert (got["status"], got["error_code"]) == ("failed", "worker_lost")
    assert not [k for k, _ in get_store().iter_objects() if f"{t}/render/" in k and k.endswith(".json")]


def test_a_worker_that_was_replaced_cannot_publish(owner, family, stub):  # noqa: F811
    j = film(owner, family).json()
    _abandon(minutes=0, attempts=2, payload=None)
    late = service._Watch(uuid.UUID(j["id"]), uuid.UUID(family["tid"]), attempt=1)
    assert late.wanted() is False
    assert late.publish(renderers.RenderResult("late", b"x", None, 1, 1, None)) == "stopped"


def test_a_render_keeps_a_heartbeat_and_hears_a_cancel(owner, family, stub, monkeypatch):  # noqa: F811
    t = family["tid"]
    monkeypatch.setattr(service, "HEARTBEAT_EVERY_S", 0)
    beats: list[Any] = []

    def slow(self, composition, props, output, progress):  # type: ignore[no-untyped-def]
        for _ in range(2):
            assert self.wanted()
            with owner_session() as db:
                beats.append(db.scalar(select(RenderJob.heartbeat_at)))
        progress(0.4)
        running = owner.get(f"/trees/{t}/render-jobs").json()[0]
        assert running["progress"] == 40
        assert owner.post(f"/trees/{t}/render-jobs/{running['id']}/cancel").json()["status"] == "cancelled"
        assert not self.wanted()
        raise renderers.RenderError("cancelled", "")

    monkeypatch.setattr(renderers.StubRenderer, "render", slow)
    j = film(owner, family).json()
    assert j["status"] == "cancelled" and j["artifacts"] == [] and beats[1] > beats[0]


def test_an_unreachable_queue_is_an_honest_error(owner, family, stub, monkeypatch):  # noqa: F811
    def down(*a, **k):  # type: ignore[no-untyped-def]
        raise ConnectionError

    monkeypatch.setattr(service, "enqueue", down)
    r = film(owner, family)
    assert r.status_code == 503 and r.json()["error"]["code"] == "render_unavailable"
    assert owner.get(f"/trees/{family['tid']}/render-jobs").json()[0]["error_code"] == "queue_unavailable"


# ---------------------------------------------------------------- nobody dropped in silence
def test_a_family_past_the_limit_is_refused_not_cut(owner, family, captured, monkeypatch):  # noqa: F811
    monkeypatch.setattr(payloads, "MAX_TREE_NODES", 3)
    r = film(owner, family)
    assert r.status_code == 422 and r.json()["error"]["code"] == "family_too_large"
    assert captured == []


def test_generations_and_lives_past_a_charts_limit_are_counted(owner, tree, captured, monkeypatch):  # noqa: F811
    t = tree["id"]
    line = [create_person(owner, t, f"G{i}", birth={"date": exact(1950 - 25 * i, 1, 1)}) for i in range(5)]
    for child, parent in itertools.pairwise(line):
        link(owner, t, parent["id"], child["id"], "biological_parent")
    monkeypatch.setattr(payloads, "FAN_GENERATIONS", 2)
    j = job(owner, t, "fan", root_person_id=line[0]["id"], generations=8).json()
    assert (j["notes"]["generations_left_out"], j["notes"]["people_left_out"]) == (2, 2)
    monkeypatch.setattr(payloads, "MAX_LIFESPAN_ROWS", 3)
    j = job(owner, t, "lifespan", root_person_id=line[0]["id"], generations=8).json()
    assert j["notes"]["lives_left_out"] == 2


# ---------------------------------------------------------------- what the lines say
def test_kinds_of_parent_and_marriage_reach_the_film(owner, family, captured):  # noqa: F811
    film(owner, family)
    data = captured[-1]["props"]["data"]
    kinds = {(e["source"], e["target"]): e["type"] for e in data["edges"]}
    assert kinds[(family["old"], family["son"])] == "biological_parent"
    assert kinds[(family["wife"], family["son"])] == "adoptive_parent"
    assert {u["type"] for u in data["unions"]} == {"spouse"}
    film(owner, family, "pedigree", root="son")
    slots = {n["slot"]: n for n in captured[-1]["props"]["data"]["nodes"]}
    assert slots[2]["parentType"] == "biological_parent" and slots[3]["parentType"] == "adoptive_parent"


def test_an_ancestor_reached_twice_is_not_called_unrecorded(owner, tree, captured):  # noqa: F811
    t = tree["id"]
    p = {
        n: create_person(owner, t, n, sex=s)["id"]
        for n, s in (("Elder", "male"), ("Father", "male"), ("Mother", "female"), ("Child", "male"))
    }
    for a, b in (("Elder", "Father"), ("Elder", "Mother"), ("Father", "Child"), ("Mother", "Child")):
        link(owner, t, p[a], p[b], "biological_parent")
    job(owner, t, "fan", root_person_id=p["Child"], generations=2)
    data = captured[-1]["props"]["data"]
    assert data["repeatedSlots"] == [6] and 6 not in data["missingSlots"] and 5 in data["missingSlots"]


# ---------------------------------------------------------------- words
def test_every_word_exists_in_both_languages_and_dates_read_naturally(owner, family, captured):  # noqa: F811
    assert words.WORDS["en"].keys() == words.WORDS["hi"].keys()
    film(owner, family, locale="hi")
    props = captured[-1]["props"]
    assert props["branding"]["title"] == "Gopal Iyer के वंशज" and props["words"]["private"] == "निजी"
    d = words.full_date
    assert d("en", exact(1960, 5, 5)) == "5 May 1960" and d("hi", exact(1960, 5, 5)) == "5 मई 1960"
    assert d("hi", {"precision": "circa", "year": 1960}) == "लगभग 1960"
    around = {"precision": "range", "year": 1900, "end_year": 1905}
    assert d("en", around) == "between 1900 and 1905" and d("hi", around) == "1900 और 1905 के बीच"
    # a card has room for one year: a range is "about" it, never exactly it
    assert words.around_year("en", "between 1900 and 1905", 1900) == "c. 1900"
    assert words.event_label("hi", "Marriage", "marriage") == "विवाह"
    assert words.event_label("hi", "Our wedding", "marriage") == "Our wedding"


# ---------------------------------------------------------------- the closing relationship and music (ADR-0055)
def test_a_film_ends_on_a_relationship_between_people_it_names(owner, family, captured):  # noqa: F811
    old, son, kid = family["old"], family["son"], family["kid"]
    # a minor is not named, so the ending is about the son
    film(owner, family)
    kin = captured[-1]["props"]["data"]["kin"]
    assert kin["path"] == [son, old] and kid not in str(kin) and "Tinku" not in str(kin)
    assert kin["caption"] == "Gopal Iyer is Suresh Iyer's पिता (pita), father"
    # named on request: the grandchild
    film(owner, family, include_minors=True)
    kin = captured[-1]["props"]["data"]["kin"]
    assert kin["path"] == [kid, son, old]
    assert kin["caption"] == "Gopal Iyer is Tinku Iyer's दादा (dada), father's father"
    # upwards, in Hindi, in both charts that end this way
    for chart in ("family_tree", "fan"):
        film(owner, family, chart, root="kid", direction="ancestors", include_minors=True, locale="hi")
        kin = captured[-1]["props"]["data"]["kin"]
        assert kin == {"path": [kid, son, old], "caption": "Gopal Iyer, Tinku Iyer के दादा हैं"}
    # a child the film does not name has no relationship either
    film(owner, family, root="kid", direction="ancestors")
    assert captured[-1]["props"]["data"]["kin"] is None


def test_a_hidden_person_is_never_on_the_way(owner, member_factory, tree, captured):  # noqa: F811
    t = tree["id"]
    old = create_person(owner, t, "Gopal", sex="male", birth={"date": exact(1920, 5, 5)})["id"]
    son = create_person(owner, t, "Suresh", sex="male", status="living", privacy_level="PRIVATE_TREE_ADMINS")[
        "id"
    ]
    grandson = create_person(owner, t, "Ravi", sex="male", birth={"date": exact(1980, 1, 1)})["id"]
    link(owner, t, old, son, "biological_parent")
    link(owner, t, son, grandson, "biological_parent")
    f = {"tid": t, "old": old, "grandson": grandson}
    viewer = member_factory(["VIEWER"])
    for chart, root, direction in (
        ("family_tree", "old", "descendants"),
        ("family_tree", "grandson", "ancestors"),
        ("fan", "grandson", "ancestors"),
    ):
        film(viewer, f, chart, root=root, direction=direction)
        data = captured[-1]["props"]["data"]
        assert "Suresh" not in str(data) and son not in str(data["kin"]) and data["kin"] is None
        # the owner sees them, and the film ends on them
        film(owner, f, chart, root=root, direction=direction)
        assert captured[-1]["props"]["data"]["kin"]["path"] == [grandson, son, old]


def test_a_word_the_film_has_no_letters_for_is_written_in_latin(owner, family, captured):  # noqa: F811
    assert owner.put("/me/kinship-preference", json={"lang": "ta", "region": "tamil_nadu"}).status_code == 200
    film(owner, family)
    caption = captured[-1]["props"]["data"]["kin"]["caption"]
    assert caption.startswith("Gopal Iyer is Suresh Iyer's ") and not any(
        "\u0b80" <= c <= "\u0bff" for c in caption
    )
    # a maker who chose English gets the English word
    owner.put("/me/kinship-preference", json={"lang": "en"})
    film(owner, family)
    assert captured[-1]["props"]["data"]["kin"]["caption"] == "Gopal Iyer is Suresh Iyer's father"


def test_growing_films_have_music_unless_it_is_switched_off(owner, family, captured):  # noqa: F811
    for chart in ("family_tree", "fan", "pedigree"):
        film(owner, family, chart)
        assert captured[-1]["props"]["music"] == {"piece": "bhupali"}
        film(owner, family, chart, music=False)
        assert captured[-1]["props"]["music"] is None
    # a life may end in a death: no music
    film(owner, family, "event_timeline")
    assert captured[-1]["props"]["music"] is None


# ---------------------------------------------------------------- other trees
def test_the_new_tables_are_closed_to_other_trees(owner, make_client, family, stub):  # noqa: F811
    film(owner, family)
    stranger = make_client()
    stranger.register(name="Stranger")
    theirs = stranger.post("/trees", json={"name": "Theirs"}).json()["id"]
    with get_sessionmaker()() as db:
        bind_tree(db, theirs)
        assert db.scalars(select(RenderSubject)).all() == [] and db.scalars(select(RenderUsage)).all() == []
    with get_sessionmaker()() as db:
        bind_tree(db, family["tid"])
        assert db.scalars(select(RenderSubject)).all() and db.scalars(select(RenderUsage)).all()


def test_a_permission_taken_back_also_closes_films_of_that_person(owner, tree, member_factory, captured):  # noqa: F811
    """ADR-0054: consent narrows what a film may show, and a film already made stops with it."""
    t = tree["id"]
    me = member_factory(["CONTRIBUTOR"])
    p = create_person(
        owner,
        t,
        "Meera",
        status="living",
        birth={"date": exact(1980, 1, 15), "place_as_recorded": "Secretpur"},
    )
    claim = me.post(f"/trees/{t}/people/{p['id']}/claims", json={}).json()
    assert owner.post(f"/trees/{t}/claims/{claim['id']}/approve", json={}).status_code == 200
    groups = ("birth_date_full", "birth_place_detail")
    r = me.put(
        f"/trees/{t}/people/{p['id']}/privacy",
        json={"privacy_level": "TREE_MEMBERS", "field_privacy": dict.fromkeys(groups, "TREE_MEMBERS")},
    )
    assert r.status_code == 200, r.text
    relative = member_factory(["FAMILY_ADMIN"], name="Relative")

    def make() -> dict[str, Any]:
        r = job(relative, t, "event_timeline", root_person_id=p["id"], include_living_details=True)
        assert r.status_code == 202, r.text
        return r.json()

    j = make()
    assert "Secretpur" in str(captured[-1]["props"]) and "January" in str(captured[-1]["props"])
    assert download(relative, t, j).status_code == 200
    version = me.get("/consent-notice?lang=en").json()["version"]
    answer = {"version": version, "language": "en", "allow": False}
    assert me.put("/me/consents/birth_details", json=answer).status_code == 200
    assert download(relative, t, j).json()["error"]["code"] == "content_changed"
    make()
    assert "Secretpur" not in str(captured[-1]["props"]) and "January" not in str(captured[-1]["props"])
