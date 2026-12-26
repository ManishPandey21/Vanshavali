"""Sign in and register with a mobile number and a one-time code (ADR-0043)."""

from __future__ import annotations

import datetime as dt
import json
import logging
import re
from pathlib import Path
from typing import Any

import pytest
from sqlalchemy import func, select, update

from app.core import totp
from app.core.config import Settings, get_settings
from app.core.retention import purge_phone_codes
from app.models import AuditEvent, PhoneCode, User, UserPhone, UserSession
from app.models.enums import NotificationChannel
from app.modules.identity.phone import normalise_phone, phone_lookup
from app.modules.notifications import channels
from tests.conftest import new_tree, owner_session
from tests.mail import all_mail

PW = "correct horse battery"
NUMBER = "98765 43210"
E164 = "+919876543210"


@pytest.fixture(autouse=True)
def phone_on(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> Path:
    s = get_settings()
    monkeypatch.setattr(s, "sms_backend", "mock")
    monkeypatch.setattr(s, "notification_outbox_dir", str(tmp_path))
    return tmp_path


def _sent() -> list[dict[str, Any]]:
    box = Path(get_settings().notification_outbox_dir) / "sms"
    return [json.loads(f.read_text(encoding="utf-8")) for f in sorted(box.glob("*.json"))]


def _last_code() -> str:
    match = re.match(r"\d{6}", _sent()[-1]["text"])
    assert match
    return match.group()


def _wrong(code: str) -> str:
    return f"{(int(code) + 1) % 1_000_000:06d}"


def _cool_down() -> None:
    """Pretend the last codes were sent over a minute ago."""
    with owner_session() as db:
        db.execute(update(PhoneCode).values(created_at=PhoneCode.created_at - dt.timedelta(seconds=61)))
        db.commit()


def _start(client: Any, number: str = NUMBER, **kw: Any) -> dict[str, Any]:
    r = client.post("/auth/phone/start", json={"phone": number, **kw})
    assert r.status_code == 202, r.text
    return {"challenge": r.json()["challenge"], "code": _last_code()}


def _verify(client: Any, answer: dict[str, Any], **kw: Any) -> Any:
    return client.post("/auth/phone/verify", json={**answer, **kw})


def _phone_user(client: Any, number: str = NUMBER, name: str = "Kamla Devi") -> dict[str, Any]:
    r = _verify(client, _start(client, number), display_name=name)
    assert r.status_code == 200, r.text
    _cool_down()
    client.give_consent()
    return r.json()


def _error(r: Any, status: int, code: str) -> dict[str, Any]:
    assert r.status_code == status, r.text
    assert r.json()["error"]["code"] == code
    return r.json()["error"]


def _age(number: str = E164, days: int = 91) -> None:
    with owner_session() as db:
        db.execute(
            update(UserPhone)
            .where(UserPhone.phone_lookup == phone_lookup(number))
            .values(confirmed_at=dt.datetime.now(dt.UTC) - dt.timedelta(days=days))
        )
        db.commit()


def _enable_mfa(client: Any) -> str:
    secret = client.post("/auth/mfa/setup").json()["secret"]
    assert client.post("/auth/mfa/enable", json={"code": totp.now_code(secret)}).status_code == 200
    return str(secret)


def _link(client: Any, number: str = NUMBER, **proof: Any) -> Any:
    r = client.post("/auth/phone/link", json={"phone": number, **proof})
    assert r.status_code == 202, r.text
    r = client.post(
        "/auth/phone/link/verify", json={"challenge": r.json()["challenge"], "code": _last_code()}
    )
    _cool_down()
    return r


# ------------------------------------------------------------------ availability and numbers


def test_off_unless_a_provider_is_configured(client: Any, monkeypatch: pytest.MonkeyPatch) -> None:
    assert client.get("/auth/providers").json()["phone"] is True
    monkeypatch.setattr(get_settings(), "sms_backend", "disabled")
    assert client.get("/auth/providers").json()["phone"] is False
    assert client.post("/auth/phone/start", json={"phone": NUMBER}).status_code == 404
    body = {"challenge": "x" * 20, "code": "123456"}
    assert client.post("/auth/phone/verify", json=body).status_code == 404


@pytest.mark.parametrize(
    ("over", "enabled"),
    [
        ({}, False),
        ({"sms_backend": "twilio"}, True),
        ({"sms_backend": "twilio", "phone_sign_in_enabled": False}, False),
        ({"whatsapp_backend": "twilio"}, True),
        ({"whatsapp_backend": "meta"}, False),  # the reminder template cannot carry a sign-in code
        ({"whatsapp_backend": "meta", "whatsapp_meta_otp_template": "sign_in_code"}, True),
    ],
)
def test_which_providers_turn_it_on(over: dict[str, Any], enabled: bool) -> None:
    assert Settings(**over).phone_enabled is enabled


@pytest.mark.parametrize(
    "raw",
    ["9876543210", "98765 43210", "098765-43210", "919876543210", "+91 98765 43210", "0091 9876543210",
     "९८७६५ ४३२१०", "\u202a+91 98765 43210\u202c"],
)  # fmt: skip
def test_ways_to_type_an_indian_number(raw: str) -> None:
    assert normalise_phone(raw) == E164


@pytest.mark.parametrize(
    ("raw", "code"),
    [
        ("12345", "phone_invalid"),
        ("1234567890", "phone_invalid"),  # Indian mobiles start 6-9
        ("98765432101", "phone_invalid"),
        ("+91 987654321", "phone_invalid"),
        ("call me", "phone_invalid"),
        ("+1 212 555 0100", "phone_country_unsupported"),
        ("+92 300 1234567", "phone_country_unsupported"),
    ],
)
def test_other_numbers_are_refused_before_anything_is_sent(client: Any, raw: str, code: str) -> None:
    _error(client.post("/auth/phone/start", json={"phone": raw}), 422, code)
    assert _sent() == []


# ------------------------------------------------------------------ register and sign in


def test_register_then_sign_in_with_only_a_phone(make_client: Any) -> None:
    first = make_client()
    answer = _start(first, language="hi")
    assert _sent()[-1]["to"] == E164 and "वंशावली" in _sent()[-1]["text"]
    # the code is right but nobody has this number yet: ask the name, keep the code
    _error(_verify(first, answer), 409, "phone_name_required")
    assert first.get("/auth/me").status_code == 401
    r = _verify(first, answer, display_name=" Kamla Devi ", language="hi")
    assert r.status_code == 200, r.text
    me = r.json()
    assert me["email"] is None and me["display_name"] == "Kamla Devi" and me["preferred_language"] == "hi"
    assert me["phone_hint"] == "+91******3210" and me["phone_recheck"] is False
    assert first.get("/auth/me").json()["id"] == me["id"]

    _cool_down()
    again = make_client()
    r = _verify(again, _start(again, "+919876543210"), display_name="Someone Else")
    assert r.status_code == 200 and r.json()["id"] == me["id"]
    assert r.json()["display_name"] == "Kamla Devi"  # a typed name never renames an account
    with owner_session() as db:
        assert db.scalar(select(func.count()).select_from(User)) == 1
        logins = db.scalars(select(AuditEvent).where(AuditEvent.action == "user.login")).all()
        assert [e.details for e in logins] == [{"method": "phone"}] * 2


def test_the_answer_never_says_whether_a_number_has_an_account(make_client: Any) -> None:
    _phone_user(make_client())
    c = make_client()
    known = c.post("/auth/phone/start", json={"phone": NUMBER})
    unknown = c.post("/auth/phone/start", json={"phone": "9123456789"})
    assert known.status_code == unknown.status_code == 202
    assert set(known.json()) == set(unknown.json())
    for k in ("expires_in_seconds", "resend_after_seconds"):
        assert known.json()[k] == unknown.json()[k]
    # a wrong code answers the same too
    wrong = {"code": "000000" if _last_code() != "000000" else "000001"}
    a = _verify(c, {"challenge": known.json()["challenge"], **wrong})
    b = _verify(c, {"challenge": unknown.json()["challenge"], **wrong})
    assert (a.status_code, a.json()) == (b.status_code, b.json())
    _error(a, 400, "phone_code_invalid")


def test_a_code_works_once(make_client: Any) -> None:
    c = make_client()
    answer = _start(c)
    assert _verify(c, answer, display_name="Kamla").status_code == 200
    _error(_verify(make_client(), answer), 400, "phone_code_expired")


def test_two_answers_at_once_make_one_account(make_client: Any) -> None:
    from concurrent.futures import ThreadPoolExecutor

    answers = []
    for _ in range(2):
        answers.append(_start(make_client()))
        _cool_down()
    with ThreadPoolExecutor(2) as pool:
        out = list(pool.map(lambda a: _verify(make_client(), a, display_name="Kamla"), answers))
    # one makes the account and uses up every waiting code; the other is told to ask again
    assert sorted(r.status_code for r in out) == [200, 400]
    with owner_session() as db:
        assert db.scalar(select(func.count()).select_from(User)) == 1


def test_a_code_expires(client: Any) -> None:
    answer = _start(client)
    with owner_session() as db:
        db.execute(update(PhoneCode).values(expires_at=dt.datetime.now(dt.UTC) - dt.timedelta(seconds=1)))
        db.commit()
    _error(_verify(client, answer, display_name="K"), 400, "phone_code_expired")


def test_five_wrong_answers_end_a_code(client: Any) -> None:
    answer = _start(client)
    bad = {**answer, "code": _wrong(answer["code"])}
    for left in (4, 3, 2, 1):
        assert _error(_verify(client, bad), 400, "phone_code_invalid")["details"] == {"attempts_left": left}
    _error(_verify(client, bad), 400, "phone_code_attempts")
    _error(_verify(client, answer, display_name="K"), 400, "phone_code_attempts")  # even the right one


def test_a_code_belongs_to_the_browser_that_asked(make_client: Any) -> None:
    victim, attacker = make_client(), make_client()
    mine = _start(victim)
    _cool_down()
    theirs = attacker.post("/auth/phone/start", json={"phone": NUMBER}).json()["challenge"]
    _error(_verify(attacker, {"challenge": theirs, "code": mine["code"]}), 400, "phone_code_invalid")
    _error(_verify(attacker, {"challenge": "z" * 43, "code": mine["code"]}), 400, "phone_code_expired")
    assert _verify(victim, mine, display_name="Kamla").status_code == 200


def test_send_limits(client: Any, monkeypatch: pytest.MonkeyPatch) -> None:
    _start(client)
    e = _error(client.post("/auth/phone/start", json={"phone": "+91 9876543210"}), 429, "phone_code_wait")
    assert 0 < e["details"]["retry_after_seconds"] <= 60
    for _ in range(4):
        _cool_down()
        _start(client)
    _cool_down()
    _error(client.post("/auth/phone/start", json={"phone": NUMBER}), 429, "phone_code_limit")
    assert len(_sent()) == 5
    # per IP
    monkeypatch.setattr(get_settings(), "phone_codes_per_ip_per_hour", 8)
    _start(client, "9123456780")
    _error(client.post("/auth/phone/start", json={"phone": "9123456781"}), 429, "rate_limited")


def test_the_whole_service_has_a_daily_cap(client: Any, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(get_settings(), "phone_codes_per_day", 2)
    _start(client, "9123456780")
    _start(client, "9123456781")
    _error(client.post("/auth/phone/start", json={"phone": "9123456782"}), 503, "phone_code_not_sent")
    assert len(_sent()) == 2


def test_a_provider_failure_can_be_retried_at_once(client: Any, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("VSH_NOTIFICATION_MOCK_FAIL", "sms")
    _error(client.post("/auth/phone/start", json={"phone": NUMBER}), 503, "phone_code_not_sent")
    monkeypatch.delenv("VSH_NOTIFICATION_MOCK_FAIL")
    _start(client)


def test_codes_and_numbers_are_not_logged_audited_or_stored_in_clear(
    client: Any, caplog: pytest.LogCaptureFixture
) -> None:
    caplog.set_level(logging.DEBUG)
    answer = _start(client)
    _verify(client, {**answer, "code": _wrong(answer["code"])})
    _verify(client, answer, display_name="Kamla")
    client.get("/auth/me")
    assert answer["code"] not in caplog.text and "9876543210" not in caplog.text
    with owner_session() as db:
        stored = []
        for model in (PhoneCode, UserPhone, AuditEvent):
            for row in db.scalars(select(model)):
                stored.append(repr({c.name: getattr(row, c.name) for c in model.__table__.columns}))
        text = "\n".join(stored)
        assert "9876543210" not in text and answer["challenge"] not in text
        code_row = db.scalars(select(PhoneCode)).one()
        assert answer["code"] not in (code_row.code_hash, code_row.phone_enc)


def test_expired_codes_are_purged(client: Any) -> None:
    _start(client)
    assert purge_phone_codes() == 0
    assert purge_phone_codes(now=dt.datetime.now(dt.UTC) + dt.timedelta(days=2)) == 1


# ------------------------------------------------------------------ two-step and platform sessions


def test_two_step_still_applies_and_the_session_never_counts_as_mfa(make_client: Any) -> None:
    c = make_client()
    c.register()
    assert _link(c, password=PW).status_code == 200
    secret = _enable_mfa(c)
    phone = make_client()
    answer = _start(phone)
    _error(_verify(phone, answer), 401, "mfa_required")
    e = _error(_verify(phone, answer, mfa_code=_wrong(totp.now_code(secret))), 401, "mfa_invalid")
    assert e["details"] == {"attempts_left": 4}
    assert phone.get("/auth/me").status_code == 401
    r = _verify(phone, answer, mfa_code=totp.now_code(secret))
    assert r.status_code == 200, r.text
    with owner_session() as db:
        sess = db.scalars(select(UserSession).order_by(UserSession.created_at.desc())).first()
        assert sess is not None and sess.mfa_verified_at is None


def test_phone_only_account_can_use_two_step(make_client: Any) -> None:
    c = make_client()
    _phone_user(c)
    secret = _enable_mfa(c)
    _error(
        c.post("/auth/mfa/disable", json={"password": "x", "code": totp.now_code(secret)}),
        400,
        "phone_proof_required",
    )
    sent = c.post("/auth/phone/confirm-code")
    assert sent.status_code == 202, sent.text
    proof = {"phone_challenge": sent.json()["challenge"], "phone_code": _last_code()}
    r = c.post("/auth/mfa/disable", json={**proof, "code": totp.now_code(secret)})
    assert r.status_code == 200 and r.json()["mfa_enabled"] is False


# ------------------------------------------------------------------ linking


def test_link_replace_and_unlink_from_an_email_account(make_client: Any) -> None:
    c = make_client()
    me = c.register()
    _error(c.post("/auth/phone/link", json={"phone": NUMBER}), 400, "invalid_credentials")
    _error(
        c.post("/auth/phone/link", json={"phone": NUMBER, "password": "wrong"}), 400, "invalid_credentials"
    )
    assert _sent() == []
    r = _link(c, password=PW)
    assert r.status_code == 200 and r.json()["phone_hint"].endswith("3210")
    assert [m["kind"] for m in all_mail(me["email"])][-1] == "phone_changed"
    assert "3210" not in all_mail(me["email"])[-1]["text"]
    phone = make_client()
    assert _verify(phone, _start(phone)).json()["id"] == me["id"]
    _cool_down()
    assert _link(c, "9123456789", password=PW).json()["phone_hint"].endswith("6789")
    # the old number is a stranger's again
    stranger = make_client()
    _error(_verify(stranger, _start(stranger)), 409, "phone_name_required")
    _error(c.post("/auth/phone/unlink", json={"password": "wrong"}), 400, "invalid_credentials")
    r = c.post("/auth/phone/unlink", json={"password": PW})
    assert r.status_code == 200 and r.json()["phone_hint"] is None


def test_linking_needs_the_authenticator_code_when_two_step_is_on(make_client: Any) -> None:
    c = make_client()
    c.register()
    secret = _enable_mfa(c)
    body = {"phone": NUMBER, "password": PW}
    _error(c.post("/auth/phone/link", json=body), 400, "mfa_required")
    _error(c.post("/auth/phone/link", json={**body, "mfa_code": "12345"}), 400, "mfa_invalid")
    assert _link(c, password=PW, mfa_code=totp.now_code(secret)).status_code == 200


def test_a_number_is_never_linked_by_anything_but_its_code(make_client: Any) -> None:
    # a verified reminder number and a contact on a profile must not become a way in
    c = make_client()
    me = c.register()
    r = c.post("/me/notification-contacts", json={"channel": "sms", "address": E164})
    assert r.status_code == 201, r.text
    code = re.search(r"\d{6}", _sent()[-1]["text"])
    assert code
    c.post(f"/me/notification-contacts/{r.json()['id']}/verify", json={"code": code.group()})
    other = make_client()
    assert _phone_user(other)["id"] != me["id"]


def test_a_number_in_use_is_refused_only_after_its_code(make_client: Any) -> None:
    _phone_user(make_client())
    c = make_client()
    c.register()
    r = c.post("/auth/phone/link", json={"phone": NUMBER, "password": PW})
    assert r.status_code == 202  # does not reveal that the number is taken
    r = c.post("/auth/phone/link/verify", json={"challenge": r.json()["challenge"], "code": _last_code()})
    _error(r, 409, "phone_in_use")
    assert c.get("/auth/me").json()["phone_hint"] is None


def test_codes_do_not_cross_accounts_or_purposes(make_client: Any) -> None:
    a, b = make_client(), make_client()
    a.register()
    b.register()
    link = a.post("/auth/phone/link", json={"phone": NUMBER, "password": PW}).json()["challenge"]
    answer = {"challenge": link, "code": _last_code()}
    _error(b.post("/auth/phone/link/verify", json=answer), 400, "phone_code_expired")
    _error(_verify(b, answer, display_name="X"), 400, "phone_code_expired")
    assert make_client().post("/auth/phone/link/verify", json=answer).status_code == 401
    _cool_down()
    sign_in = _start(a)
    _error(a.post("/auth/phone/link/verify", json=sign_in), 400, "phone_code_expired")


def test_account_changes_need_a_session_and_csrf(make_client: Any) -> None:
    c = make_client()
    for path in ("link", "link/verify", "unlink", "confirm-code"):
        body = {"phone": NUMBER, "challenge": "x" * 20, "code": "123456"}
        assert c.post(f"/auth/phone/{path}", json=body).status_code == 401
    c.register()
    r = c.client.post("/api/v1/auth/phone/unlink", json={"password": PW})
    assert r.status_code == 403 and r.json()["error"]["code"] == "csrf_failed"


def test_unverified_email_accounts_still_get_no_session(make_client: Any) -> None:
    c = make_client()
    c.register()
    with owner_session() as db:
        db.execute(update(User).values(email_verified_at=None))
        db.commit()
    assert c.get("/auth/me").status_code == 401


# ------------------------------------------------------------------ recycled numbers


def test_an_old_number_does_not_open_an_email_account(make_client: Any) -> None:
    c = make_client()
    me = c.register(name="Ramesh Gupta")
    _link(c, password=PW)
    _age()
    assert c.get("/auth/me").json()["phone_recheck"] is True
    phone = make_client()
    answer = _start(phone)
    e = _error(_verify(phone, answer), 409, "phone_recheck_required")
    assert e["details"] == {"has_email": True} and "Ramesh" not in json.dumps(e)
    # knowing the name is not enough when there is a better way in
    _error(_verify(phone, answer, account_name="Ramesh Gupta"), 409, "phone_recheck_required")
    _error(_verify(phone, answer, new_owner=True), 409, "phone_name_required")
    r = _verify(phone, answer, new_owner=True, display_name="New Owner")
    assert r.status_code == 200 and r.json()["id"] != me["id"]
    # the first account is intact, without the number, and was told
    assert c.get("/auth/me").json()["phone_hint"] is None
    assert all_mail(me["email"])[-1]["kind"] == "phone_changed"


def test_confirming_the_number_again_restores_it(make_client: Any) -> None:
    c = make_client()
    me = c.register()
    _link(c, password=PW)
    _age()
    assert _link(c, password=PW).json()["phone_recheck"] is False
    phone = make_client()
    assert _verify(phone, _start(phone)).json()["id"] == me["id"]


def test_an_old_phone_only_account_asks_the_name(make_client: Any) -> None:
    me = _phone_user(make_client(), name="Kamla Devi")
    _age()
    c = make_client()
    answer = _start(c)
    assert _error(_verify(c, answer), 409, "phone_recheck_required")["details"] == {"has_email": False}
    e = _error(_verify(c, answer, account_name="Someone"), 400, "account_name_wrong")
    assert e["details"] == {"attempts_left": 4}
    r = _verify(c, answer, account_name="  kamla   devi ")
    assert r.status_code == 200 and r.json()["id"] == me["id"] and r.json()["phone_recheck"] is False


def test_new_owner_is_ignored_while_the_number_is_fresh(make_client: Any) -> None:
    me = _phone_user(make_client())
    _age(days=89)
    c = make_client()
    assert _verify(c, _start(c), new_owner=True, display_name="X").json()["id"] == me["id"]


# ------------------------------------------------------------------ the rest of the app without an email


def test_phone_only_account_changes_but_never_drops_its_number(make_client: Any) -> None:
    c = make_client()
    me = _phone_user(c)

    def proof() -> dict[str, str]:
        _cool_down()
        r = c.post("/auth/phone/confirm-code")
        assert r.status_code == 202, r.text
        return {"phone_challenge": r.json()["challenge"], "phone_code": _last_code()}

    _error(c.post("/auth/phone/unlink", json={"password": "x"}), 400, "phone_proof_required")
    _error(c.post("/auth/phone/unlink", json=proof()), 409, "phone_only_sign_in")
    r = _link(c, "9123456789", **proof())
    assert r.status_code == 200 and r.json()["phone_hint"].endswith("6789")
    again = make_client()
    assert _verify(again, _start(again, "9123456789")).json()["id"] == me["id"]


def test_phone_only_account_in_trees_invitations_and_reminders(make_client: Any, owner: Any) -> None:
    c = make_client()
    me = _phone_user(c)
    tree = new_tree(c, "Devi Family")
    members = c.get(f"/trees/{tree['id']}/members").json()
    assert [(m["user_id"], m["email"], m["display_name"]) for m in members] == [(me["id"], "", "Kamla Devi")]
    assert c.patch("/auth/me", json={"display_name": "Kamla D"}).json()["phone_hint"]
    other = new_tree(owner, "Other")
    inv = owner.post(
        f"/trees/{other['id']}/invitations", json={"email": "kamla@example.com", "roles": ["VIEWER"]}
    )
    _error(c.post(f"/invitations/{inv.json()['token']}/accept"), 403, "invitation_needs_email")
    assert c.get(f"/trees/{other['id']}").status_code == 404
    # email reminders cannot be chosen, a verified phone can
    assert c.get("/notification-channels").json() == {"email": False, "sms": True, "whatsapp": False}
    pref = {"enabled": True, "channels": ["email"]}
    path = f"/trees/{tree['id']}/notification-preferences"
    _error(c.put(path, json=pref), 422, "no_account_email")
    # email sign-in, reset and resend ignore the account
    assert c.post("/auth/password-reset/request", json={"email": "none@example.com"}).status_code == 202


def test_closing_a_phone_only_account_frees_the_number(make_client: Any) -> None:
    c = make_client()
    me = _phone_user(c)
    _error(c.post("/auth/close-account", json={"password": "x"}), 400, "phone_proof_required")
    sent = c.post("/auth/phone/confirm-code").json()
    proof = {"phone_challenge": sent["challenge"], "phone_code": _last_code()}
    assert c.post("/auth/close-account", json=proof).status_code == 200
    assert c.get("/auth/me").status_code == 401
    with owner_session() as db:
        assert db.scalar(select(func.count()).select_from(UserPhone)) == 0
        assert db.scalar(select(func.count()).select_from(PhoneCode)) == 0
    assert _phone_user(make_client())["id"] != me["id"]


def test_meta_authentication_template_carries_the_code(monkeypatch: pytest.MonkeyPatch) -> None:
    s = get_settings()
    monkeypatch.setattr(s, "whatsapp_meta_token", "t")
    monkeypatch.setattr(s, "whatsapp_meta_phone_number_id", "1")
    monkeypatch.setattr(s, "whatsapp_meta_otp_template", "sign_in_code")
    bodies: list[dict[str, Any]] = []
    monkeypatch.setattr(channels, "_post", lambda url, data, headers: bodies.append(json.loads(data)) or {})
    for kind in ("phone_code", "reminder"):
        channels.MetaWhatsAppProvider().send(
            channels.OutboundMessage(
                NotificationChannel.WHATSAPP, E164, "", "t", kind=kind, template_params=["123456"]
            )
        )
    assert bodies[0]["template"]["name"] == "sign_in_code"
    assert bodies[0]["template"]["components"][1]["parameters"] == [{"type": "text", "text": "123456"}]
    assert bodies[1]["template"]["name"] == s.whatsapp_meta_template
    assert len(bodies[1]["template"]["components"]) == 1


def test_the_reminder_switch_needs_somewhere_to_send(make_client: Any) -> None:
    """ADR-0046: an account without an email cannot be promised emails it will never get."""
    c = make_client()
    _phone_user(c)
    tid = c.post("/trees", json={"name": "Phone family"}).json()["id"]
    body = {"on": True, "timezone": "Asia/Kolkata"}
    _error(c.put(f"/trees/{tid}/all-reminders", json=body), 422, "no_account_email")
