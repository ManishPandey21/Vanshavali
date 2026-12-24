"""Voice memories and hand-made photo marks (ADR-0045; threats T91-T93)."""

from __future__ import annotations

import contextlib
import io
import json
import uuid
import zipfile
from pathlib import Path
from typing import Any

import pytest
from sqlalchemy.exc import IntegrityError

from app.core.errors import ApiError, Unprocessable
from app.core.filetypes import validate_upload
from app.models import AuditEvent, Document, DocumentLink
from app.modules.documents.router import _single_range
from tests.conftest import new_tree, owner_session
from tests.doc_fixtures import unique_png, upload
from tests.helpers import create_person

_n = 0


# ---------------------------------------------------------------- recordings as browsers write them
def _el(ident: str, body: bytes, *, unknown: bool = False) -> bytes:
    size = b"\x01" + b"\xff" * 7 if unknown else (0x10000000 | len(body)).to_bytes(4, "big")
    return bytes.fromhex(ident) + size + body


def webm(*track_types: int, salt: int | None = None) -> bytes:
    """The shape of a MediaRecorder WebM: a live segment of unknown size, then tracks, then data."""
    global _n
    _n += 1
    tracks = b"".join(
        _el("ae", _el("d7", b"\x01") + _el("83", bytes([t])) + _el("86", b"A_OPUS")) for t in track_types
    )
    cluster = _el("1f43b675", _el("a3", b"\x81\x00\x00\x80" + (salt or _n).to_bytes(4, "big") * 40))
    head = _el("1a45dfa3", _el("4282", b"webm"))
    return head + _el("18538067", _el("1549a966", b"") + _el("1654ae6b", tracks) + cluster, unknown=True)


def mp4(*handlers: bytes) -> bytes:
    def box(kind: bytes, body: bytes) -> bytes:
        return (8 + len(body)).to_bytes(4, "big") + kind + body

    traks = b"".join(box(b"trak", box(b"mdia", box(b"hdlr", b"\0" * 8 + h + b"\0" * 12))) for h in handlers)
    return box(b"ftyp", b"iso5\0\0\0\0iso5") + box(b"moov", traks) + box(b"mdat", b"\0" * 32)


@pytest.mark.parametrize(
    ("data", "mime"),
    [
        (webm(2), "audio/webm"),  # Chrome, Edge, Android
        (webm(1, 2), "video/webm"),
        (webm(), "video/webm"),  # nothing declared: not claimed to be sound
        (mp4(b"soun"), "audio/mp4"),  # Safari on iPhone and Mac
        (mp4(b"vide", b"soun"), "video/mp4"),
        (mp4(), "video/mp4"),
    ],
)
def test_browser_recordings_are_accepted_and_named_for_what_they_hold(data, mime):
    assert validate_upload(data).mime == mime


@pytest.mark.parametrize("cut", range(4, 90, 5))
def test_a_cut_off_recording_never_crashes_the_check(cut):
    with contextlib.suppress(Unprocessable):
        validate_upload(webm(2)[:cut])


def _record(client: Any, t: str, pid: str, **form: Any) -> dict[str, Any]:
    r = upload(
        client,
        t,
        webm(2),
        filename="voice.webm",
        mime="audio/webm",
        category="audio",
        title="Dadi's story",
        link_target_type="person",
        link_target_id=pid,
        **form,
    )
    assert r.status_code == 201, r.text
    return r.json()


def _doc(client: Any, t: str, doc_id: str) -> dict[str, Any]:
    r = client.get(f"/trees/{t}/documents/{doc_id}")
    assert r.status_code == 200, r.text
    return r.json()


def _write(client: Any, t: str, doc_id: str, text: str | None) -> Any:
    return client.patch(f"/trees/{t}/documents/{doc_id}", json={"transcript": text})


# ---------------------------------------------------------------- transcripts
def test_transcript_is_versioned_and_only_the_recorder_or_a_manager_writes_it(owner, tree, member_factory):
    t = tree["id"]
    p = create_person(owner, t, "Savitri")
    recorder = member_factory(["CONTRIBUTOR"], name="Recorder")
    other = member_factory(["CONTRIBUTOR"], name="Other")
    viewer = member_factory(["VIEWER"], name="Viewer")
    d = _record(recorder, t, p["id"], privacy_level="TREE_MEMBERS")
    assert d["mime_type"] == "audio/webm" and d["variants"] == ["original", "stream"]
    assert d["transcript"] is None and d["can_edit_details"] is True

    assert _write(recorder, t, d["id"], "  हम लाहौर से आए थे।  ").json()["transcript"] == "हम लाहौर से आए थे।"
    assert _write(owner, t, d["id"], "हम लाहौर से 1947 में आए थे।").status_code == 200
    for c in (viewer, other):
        assert _doc(c, t, d["id"])["transcript"].endswith("1947 में आए थे।")  # readable with the recording
        assert _doc(c, t, d["id"])["can_edit_details"] is False
        assert _write(c, t, d["id"], "x").status_code == 403
    history = recorder.get(f"/trees/{t}/documents/{d['id']}/versions").json()
    assert [v["snapshot"]["transcript"] for v in history] == [
        None,
        "हम लाहौर से आए थे।",
        "हम लाहौर से 1947 में आए थे।",
    ]
    assert _write(recorder, t, d["id"], "   ").json()["transcript"] is None
    # what was said never reaches the audit log
    with owner_session() as db:
        rows = db.query(AuditEvent).filter(AuditEvent.action == "document.metadata_changed").all()
        assert rows and "1947" not in json.dumps([r.details for r in rows])


def test_viewer_may_not_record(owner, tree, member_factory):
    p = create_person(owner, tree["id"], "Savitri")
    viewer = member_factory(["VIEWER"], name="Viewer")
    r = upload(
        viewer, tree["id"], webm(2), category="audio", link_target_type="person", link_target_id=p["id"]
    )
    assert r.status_code == 403


def test_a_recording_of_a_living_person_starts_as_only_me(owner, tree, member_factory):
    t = tree["id"]
    p = create_person(owner, t, "Kamla", status="living")
    recorder = member_factory(["CONTRIBUTOR"], name="Recorder")
    d = _record(recorder, t, p["id"])
    assert d["privacy_level"] == "ONLY_ME"
    _write(recorder, t, d["id"], "private words")
    assert owner.get(f"/trees/{t}/documents/{d['id']}").status_code == 404
    assert owner.get(f"/trees/{t}/documents/{d['id']}/versions").status_code == 404
    assert _write(owner, t, d["id"], "x").status_code == 404


def test_transcript_only_on_recordings_and_hidden_without_content_access(owner, tree, member_factory):
    t = tree["id"]
    photo = upload(owner, t, unique_png(1)).json()
    r = _write(owner, t, photo["id"], "words")
    assert r.status_code == 422 and r.json()["error"]["code"] == "not_a_recording"
    # a recording kept as a vault document: visible to a member, contents (and words) are not
    v = upload(owner, t, webm(2), category="kundli", privacy_level="TREE_MEMBERS").json()
    assert _write(owner, t, v["id"], "secret words").status_code == 200
    viewer = member_factory(["VIEWER"], name="Viewer")
    assert "secret words" not in json.dumps(_doc(viewer, t, v["id"]))
    history = viewer.get(f"/trees/{t}/documents/{v['id']}/versions").json()
    assert len(history) == 2 and all("transcript" not in h["snapshot"] for h in history)


def test_transcript_goes_into_the_archive_with_its_recording(owner, tree):
    t = tree["id"]
    p = create_person(owner, t, "Savitri")
    d = _record(owner, t, p["id"], privacy_level="TREE_MEMBERS")
    _write(owner, t, d["id"], "हम लाहौर से आए थे।")
    r = owner.get(f"/trees/{t}/exports/archive")
    assert r.status_code == 200, r.text
    with zipfile.ZipFile(io.BytesIO(r.content)) as z:
        name = next(n for n in z.namelist() if n.endswith("documents/index.json"))
        assert json.loads(z.read(name))[0]["transcript"] == "हम लाहौर से आए थे।"


# ---------------------------------------------------------------- playback in parts
def _stream_url(client: Any, t: str, doc_id: str, variant: str = "stream") -> str:
    r = client.post(f"/trees/{t}/documents/{doc_id}/download-url", params={"variant": variant})
    assert r.status_code == 200, r.text
    return r.json()["url"]


def test_playback_in_parts_is_authorised_each_time(owner, tree, member_factory):
    t = tree["id"]
    p = create_person(owner, t, "Savitri")
    d = _record(owner, t, p["id"], privacy_level="TREE_MEMBERS", allow_download="false")
    viewer = member_factory(["VIEWER"], name="Viewer")
    url = _stream_url(viewer, t, d["id"])
    whole = viewer.get(url)
    assert whole.status_code == 200 and whole.headers["accept-ranges"] == "bytes"
    assert whole.headers["content-type"] == "audio/webm"
    first = viewer.get(url, headers={"Range": "bytes=0-1"})
    assert first.status_code == 206 and first.content == whole.content[:2]
    assert first.headers["content-range"] == f"bytes 0-1/{len(whole.content)}"
    assert viewer.get(url, headers={"Range": "bytes=10-"}).content == whole.content[10:]
    assert viewer.get(url, headers={"Range": "bytes=999999-"}).status_code == 416
    assert owner.get(url, headers={"Range": "bytes=0-1"}).status_code == 403  # someone else's link
    # made private while the link is still fresh: the next part is refused
    r = owner.put(f"/trees/{t}/documents/{d['id']}/sharing", json={"privacy_level": "ONLY_ME"})
    assert r.status_code == 200, r.text
    assert viewer.get(url, headers={"Range": "bytes=10-"}).status_code == 403


def test_range_header_reading():
    assert _single_range(None, 100) is None
    assert _single_range("bytes=0-49", 100) == (0, 49)
    assert _single_range("bytes=50-", 100) == (50, 99)
    assert _single_range("bytes=-10", 100) == (90, 99)
    assert _single_range("bytes=90-500", 100) == (90, 99)
    for ignored in ("bytes=0-1,5-6", "items=0-1", "bytes=-", "bytes=9-2", "nonsense"):
        assert _single_range(ignored, 100) is None
    for outside in ("bytes=100-", "bytes=-0", "bytes=" + "9" * 6000 + "-"):
        with pytest.raises(ApiError) as e:
            _single_range(outside, 100)
        assert e.value.status_code == 416


# ---------------------------------------------------------------- several people, one upload
def _photo(client: Any, t: str, people: list[str], **form: Any) -> Any:
    global _n
    _n += 1
    return client.post(
        f"/trees/{t}/documents",
        files={"file": ("p.png", unique_png(_n), "image/png")},
        data={"category": "photo", "title": "Album print", "person_ids": people, **form},
    )


def _people(client: Any, t: str, doc_id: str) -> list[dict[str, Any]]:
    r = client.get(f"/trees/{t}/documents/{doc_id}/people")
    assert r.status_code == 200, r.text
    return r.json()


def _mark(client: Any, t: str, doc_id: str, link_id: str, pos: dict[str, float] | None) -> Any:
    return client.put(f"/trees/{t}/documents/{doc_id}/links/{link_id}/position", json={"position": pos})


def test_a_print_is_linked_to_everyone_in_it_at_once_and_as_private_as_they_need(owner, tree):
    t = tree["id"]
    late, living = create_person(owner, t, "Ram"), create_person(owner, t, "Asha", status="living")
    one = _photo(owner, t, [late["id"], late["id"]]).json()
    assert [x["person_id"] for x in _people(owner, t, one["id"])] == [late["id"]]
    assert one["privacy_level"] == tree["default_person_privacy"]
    two = _photo(owner, t, [late["id"], living["id"]]).json()
    assert two["privacy_level"] == "ONLY_ME" and two["allow_download"] is False


def test_unknown_or_foreign_people_store_nothing(owner, tree, make_client):
    t = tree["id"]
    p = create_person(owner, t, "Ram")
    foreign = create_person(owner, new_tree(owner, "Other")["id"], "Elsewhere")
    for bad in (foreign["id"], str(uuid.uuid4())):
        assert _photo(owner, t, [p["id"], bad]).status_code == 404
    assert _photo(owner, t, [str(uuid.uuid4()) for _ in range(51)]).status_code == 422
    with owner_session() as db:
        assert db.query(Document).count() == 0


# ---------------------------------------------------------------- marks
def test_mark_move_and_remove_a_face(owner, tree):
    t = tree["id"]
    p = create_person(owner, t, "Ram")
    d = _photo(owner, t, [p["id"]]).json()
    [who] = _people(owner, t, d["id"])
    assert who["position"] is None and who["display_name"] == p["display_name"]
    box = {"x": 0.25, "y": 0.1, "w": 0.2, "h": 0.3}
    assert _mark(owner, t, d["id"], who["link_id"], box).json()["position"] == box
    assert _mark(owner, t, d["id"], who["link_id"], {"x": 1, "y": 0}).json()["position"] == {
        "x": 1.0,
        "y": 0.0,
        "w": None,
        "h": None,
    }
    assert _mark(owner, t, d["id"], who["link_id"], None).status_code == 200
    [who] = _people(owner, t, d["id"])  # still in the photo, just not marked
    assert who["position"] is None
    for bad in (
        {"x": -0.1, "y": 0},
        {"x": 0.5, "y": 1.2},
        {"x": 0.9, "y": 0.1, "w": 0.2, "h": 0.1},
        {"x": 0.1, "y": 0.1, "w": 0.2},
        {"x": 0.1, "y": 0.1, "w": 0, "h": 0.1},
        {"x": 0.1},
    ):
        assert _mark(owner, t, d["id"], who["link_id"], bad).status_code == 422, bad


def test_only_those_who_manage_the_photo_may_mark_it(owner, tree, member_factory):
    t = tree["id"]
    p = create_person(owner, t, "Ram")
    uploader = member_factory(["CONTRIBUTOR"], name="Uploader")
    other = member_factory(["CONTRIBUTOR"], name="Other")
    viewer = member_factory(["VIEWER"], name="Viewer")
    d = _photo(uploader, t, [p["id"]], privacy_level="TREE_MEMBERS").json()
    [who] = _people(uploader, t, d["id"])
    pos = {"x": 0.5, "y": 0.5}
    for c in (viewer, other):
        assert _mark(c, t, d["id"], who["link_id"], pos).status_code == 403
    assert _mark(uploader, t, d["id"], who["link_id"], pos).status_code == 200
    assert _people(viewer, t, d["id"])[0]["position"]["x"] == 0.5
    private = _photo(uploader, t, [p["id"]], privacy_level="ONLY_ME").json()
    [mine] = _people(uploader, t, private["id"])
    for c in (owner, viewer):  # not even the tree owner learns that it exists
        assert c.get(f"/trees/{t}/documents/{private['id']}/people").status_code == 404
        assert _mark(c, t, private["id"], mine["link_id"], pos).status_code == 404


def test_marks_cannot_be_reached_from_another_photo_or_tree(owner, tree, make_client):
    t = tree["id"]
    p = create_person(owner, t, "Ram")
    a, b = _photo(owner, t, [p["id"]]).json(), _photo(owner, t, []).json()
    [who] = _people(owner, t, a["id"])
    pos = {"x": 0.5, "y": 0.5}
    assert _mark(owner, t, b["id"], who["link_id"], pos).status_code == 404
    t2 = new_tree(owner, "Second")["id"]
    assert _mark(owner, t2, a["id"], who["link_id"], pos).status_code == 404
    stranger = make_client()
    stranger.register()
    own = new_tree(stranger, "Theirs")["id"]
    for tid in (t, own):
        assert _mark(stranger, tid, a["id"], who["link_id"], pos).status_code == 404
        assert stranger.get(f"/trees/{tid}/documents/{a['id']}/people").status_code == 404


def test_hidden_people_are_left_out_and_cannot_be_marked(owner, tree, member_factory):
    t = tree["id"]
    seen = create_person(owner, t, "Seen")
    hidden = create_person(owner, t, "Hidden", privacy_level="PRIVATE_TREE_ADMINS")
    helper = member_factory(["CONTRIBUTOR"], name="Helper")
    assert helper.get(f"/trees/{t}/people/{hidden['id']}").status_code == 404
    d = _photo(helper, t, [seen["id"]], privacy_level="TREE_MEMBERS").json()
    r = owner.post(
        f"/trees/{t}/documents/{d['id']}/links", json={"target_type": "person", "target_id": hidden["id"]}
    )
    assert r.status_code == 201, r.text
    link_id = r.json()["id"]
    assert _mark(owner, t, d["id"], link_id, {"x": 0.3, "y": 0.3}).status_code == 200
    assert len(_people(owner, t, d["id"])) == 2
    got = helper.get(f"/trees/{t}/documents/{d['id']}/people")
    assert [x["person_id"] for x in got.json()] == [seen["id"]]
    assert hidden["id"] not in got.text and "Hidden" not in got.text
    # the uploader manages the photo, yet the hidden person's link answers like one that never was
    r = _mark(helper, t, d["id"], link_id, None)
    assert r.status_code == 404
    assert (
        r.json()["error"]["message"]
        == _mark(helper, t, d["id"], str(uuid.uuid4()), None).json()["error"]["message"]
    )


def test_marks_only_on_photos_and_only_for_people(owner, tree):
    t = tree["id"]
    p = create_person(owner, t, "Ram")
    rec = _record(owner, t, p["id"], privacy_level="TREE_MEMBERS")
    [who] = _people(owner, t, rec["id"])
    r = _mark(owner, t, rec["id"], who["link_id"], {"x": 0.1, "y": 0.1})
    assert r.status_code == 422 and r.json()["error"]["code"] == "not_an_image"
    # the database refuses a mark outside the picture as well
    with owner_session() as db, pytest.raises(IntegrityError):
        db.query(DocumentLink).update({"tag_x": 1.5, "tag_y": 0.1})


def test_merging_two_people_keeps_the_mark_and_undo_gives_it_back(owner, tree):
    t = tree["id"]
    a, b = create_person(owner, t, "Ram"), create_person(owner, t, "Ramu")
    d = _photo(owner, t, [a["id"], b["id"]]).json()
    link_b = next(x for x in _people(owner, t, d["id"]) if x["person_id"] == b["id"])["link_id"]
    _mark(owner, t, d["id"], link_b, {"x": 0.4, "y": 0.6})
    r = owner.post(
        f"/trees/{t}/merges", json={"survivor_id": a["id"], "merged_id": b["id"], "reason": "same"}
    )
    assert r.status_code == 201, r.text
    [who] = _people(owner, t, d["id"])
    assert who["person_id"] == a["id"] and who["position"]["x"] == 0.4
    assert owner.post(f"/trees/{t}/merges/{r.json()['id']}/revert").status_code == 200
    got = {x["person_id"]: x["position"] for x in _people(owner, t, d["id"])}
    assert got[a["id"]] is None and got[b["id"]]["x"] == 0.4


# ---------------------------------------------------------------- the page may use the microphone
def test_web_server_headers_allow_recording_and_listening_back_for_this_site_only():
    conf = Path(__file__).resolve().parents[2] / "frontend" / "nginx-security-headers.conf"
    text = conf.read_text(encoding="utf-8")
    assert 'Permissions-Policy "camera=(), microphone=(self), geolocation=()"' in text
    assert "media-src 'self' blob:" in text
