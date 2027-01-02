"""The view-only system administration area (ADR-0057): who gets in, and what can never be read.

Negative tests first: the area is invisible without ``system.read``, useless without a fresh two-step
session, never returns a family's row or a hidden value, and accepts no write.
"""

from __future__ import annotations

import ast
import datetime as dt
import json
import uuid
from pathlib import Path
from typing import Any

import pytest
from sqlalchemy import select, text, update

from app.cli import maintenance
from app.core import audit
from app.core.config import get_settings
from app.core.db import get_engine
from app.main import create_app
from app.models import (
    AuditEvent,
    Base,
    ExternalIdentity,
    PlatformCapability,
    TableCount,
    User,
    UserSession,
)
from app.models.rls import READ_ONLY_TABLES, RLS_TABLES
from app.modules.platform import service as grants
from app.modules.sysadmin import catalogue
from app.modules.sysadmin.catalogue import Group, Show
from tests.conftest import ApiClient, owner_session
from tests.test_platform_capability import ALLOWED_APP_MODULES, _email, enrol_mfa, sign_in

P = "/admin/system"
ROOT = Path(__file__).resolve().parents[1]
ALL_TABLES = set(Base.metadata.tables)


@pytest.fixture
def area_on(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(get_settings(), "system_admin_enabled", True)


def admin(make_client: Any, capability: PlatformCapability = PlatformCapability.SYSTEM_READ) -> ApiClient:
    email = _email()
    first: ApiClient = make_client()
    first.register(email=email, name="Asha Rao")
    secret = enrol_mfa(first)
    with owner_session() as db:
        grants.grant(
            db, email=email, capability=capability, holder_name="Asha Rao", reason="ops", operator="Ravi"
        )
        db.commit()
    c = sign_in(make_client, email, secret)
    assert c.user is not None
    c.user["email"] = email
    return c


def routes() -> list[tuple[str, str]]:
    paths = create_app().openapi()["paths"]
    return [(m.upper(), p) for p, ops in paths.items() if p.startswith("/api/v1" + P) for m in ops]


def every_url() -> list[str]:
    return [
        f"{P}/session",
        f"{P}/tables",
        f"{P}/tables/person",
        f"{P}/tables/geo_unit/rows",
        f"{P}/activity",
    ]


# a POST only so that the address stays out of URLs and logs; it changes nothing (ADR-0057 §6)
LOOKUP = f"{P}/accounts/lookup"


def look_up(c: ApiClient, email: str) -> Any:
    return c.post(LOOKUP, json={"email": email})


def codes(c: ApiClient) -> set[int]:
    me = c.user["email"] if c.user else "nobody@example.com"
    return {c.get(u).status_code for u in every_url()} | {look_up(c, me).status_code}


# ------------------------------------------------------------------ who gets in
def test_the_area_is_hidden_from_everyone_without_the_permission(
    area_on: None, make_client: Any, tree: dict[str, Any], owner: ApiClient
) -> None:
    assert [r for r in routes() if r[0] != "GET"] == [("POST", "/api/v1" + LOOKUP)]
    assert len(routes()) == len(every_url()) + 1
    assert codes(make_client()) == {401}
    assert codes(owner) == {404}  # the administrator of a family
    with owner_session() as db:  # the old flag grants nothing
        db.execute(update(User).values(is_system_admin=True))
        db.commit()
    assert codes(owner) == {404}
    assert owner.get("/auth/me").json()["platform_capabilities"] == []


def test_the_two_permissions_do_not_open_each_others_area(
    area_on: None, make_client: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(get_settings(), "masterdata_console_enabled", True)
    assert codes(admin(make_client, PlatformCapability.MASTER_DATA_ADMIN)) == {404}
    system = admin(make_client)
    assert system.get("/admin/master-data/session").status_code == 404
    assert codes(system) == {200}


def test_the_area_is_off_by_default_even_for_a_holder(make_client: Any) -> None:
    c = admin(make_client)
    assert get_settings().system_admin_enabled is False
    assert codes(c) == {404}
    assert c.get("/auth/me").json()["platform_capabilities"] == []


def test_a_holder_needs_a_recent_two_step_session(area_on: None, make_client: Any) -> None:
    c = admin(make_client)
    assert codes(c) == {200}
    assert c.get("/auth/me").json()["platform_capabilities"] == ["system.read"]
    with owner_session() as db:
        db.execute(update(User).values(mfa_enabled_at=dt.datetime.now(dt.UTC) - dt.timedelta(days=2)))
        db.execute(
            update(UserSession).values(
                mfa_verified_at=dt.datetime.now(dt.UTC) - dt.timedelta(hours=12, minutes=1)
            )
        )
        db.commit()
    for url in every_url():
        r = c.get(url)
        assert r.status_code == 403 and r.json()["error"]["code"] == "admin_mfa_required"
    r = look_up(c, c.user["email"])  # type: ignore[index]
    assert r.status_code == 403 and r.json()["error"]["code"] == "admin_mfa_required"


def test_nothing_can_be_written(area_on: None, make_client: Any) -> None:
    c = admin(make_client)
    for url in every_url():
        for method in ("POST", "PUT", "PATCH", "DELETE"):
            assert c.request(method, url).status_code == 405
    for method in ("GET", "PUT", "PATCH", "DELETE"):
        assert c.request(method, LOOKUP).status_code == 405


# ------------------------------------------------------------------ the catalogue is complete
def test_every_table_is_classified() -> None:
    assert set(catalogue.GROUPS) == ALL_TABLES, "classify the new table in sysadmin/catalogue.py"
    assert all(catalogue.GROUPS[t] is Group.FAMILY for t in RLS_TABLES)
    for t in ("tree", "tree_membership", "tree_invitation", "profile_claim_invite", "calendar_feed"):
        assert catalogue.GROUPS[t] is Group.FAMILY


def test_every_column_of_an_open_table_is_classified() -> None:
    for name, spec in catalogue.OPEN.items():
        assert catalogue.GROUPS[name] in (Group.REFERENCE, Group.ACCOUNTS)
        assert set(spec.columns) == set(Base.metadata.tables[name].columns.keys()), name
        assert set(spec.lead) <= {c for c, s in spec.columns.items() if s is not Show.HIDDEN}
        assert set(spec.search) <= {c for c, s in spec.columns.items() if s is Show.PLAIN}
        assert set(spec.filters) <= {c for c, s in spec.columns.items() if s in (Show.PLAIN, Show.FILLED)}
    assert not {"auth_token", "phone_code", "audit_event", "platform_table_count"} & set(catalogue.OPEN)


def test_secrets_and_links_between_accounts_are_hidden() -> None:
    secret = ("hash", "secret", "_enc", "lookup", "token", "subject", "user_agent", "reason", "wording_sha")
    for name, spec in catalogue.OPEN.items():
        for col, show in spec.columns.items():
            if any(s in col for s in secret) or col == "ip":
                assert show is Show.HIDDEN, f"{name}.{col}"
            if catalogue.GROUPS[name] is Group.ACCOUNTS and col in ("id", "user_id"):
                assert show is Show.HIDDEN, f"{name}.{col} would lead from a masked row to an account"
            if "email" in col and not col.endswith("_at"):
                assert show is Show.EMAIL, f"{name}.{col}"


def test_an_unlisted_table_and_column_stay_closed(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delitem(catalogue.GROUPS, "geo_unit")
    monkeypatch.delitem(catalogue.OPEN["vocabulary"].columns, "source")  # type: ignore[attr-defined]
    assert catalogue.group_of("geo_unit") is Group.FAMILY
    assert catalogue.open_spec("geo_unit") is None
    assert catalogue.show("vocabulary", "source") is Show.HIDDEN


def test_every_table_has_a_plain_description_in_both_languages() -> None:
    for lang in ("en", "hi"):
        path = ROOT.parent / "frontend" / "src" / "i18n" / "locales" / f"{lang}.json"
        words = json.loads(path.read_text(encoding="utf-8"))["sysadmin"]
        assert set(words["tables"]) == ALL_TABLES
        named = {c for s in catalogue.OPEN.values() for c in (*s.lead, *s.search, *s.filters)}
        assert set(words["columns"]) == named


# ------------------------------------------------------------------ tables and counts
def test_all_tables_are_listed_with_structure_only(
    area_on: None, make_client: Any, tree: dict[str, Any]
) -> None:
    c = admin(make_client)
    body = c.get(f"{P}/tables").json()
    assert {t["name"] for t in body["items"]} == ALL_TABLES and body["counted_on"] is None
    assert all(t["rows"] is None and t["few"] is False for t in body["items"])  # never 0 when unknown
    person = c.get(f"{P}/tables/person").json()
    assert person["group"] == "family" and person["rows_open"] is False
    assert {x["values"] for x in person["columns"]} == {"never"}
    user = {x["name"]: x for x in c.get(f"{P}/tables/app_user").json()["columns"]}
    assert user["password_hash"]["values"] == "hidden" and user["email"]["values"] == "masked"
    assert user["is_active"]["values"] == "shown"
    link = {x["name"]: x for x in c.get(f"{P}/tables/user_session").json()["columns"]}["user_id"]
    assert link["points_to"] == "app_user"


def count(table: str, n: int, days_ago: int = 0) -> None:
    with owner_session() as db:
        day = dt.datetime.now(dt.UTC).date() - dt.timedelta(days=days_ago)
        db.merge(TableCount(day=day, table_name=table, row_count=n))
        db.commit()


def test_small_counts_and_changes_that_reveal_them_are_withheld(area_on: None, make_client: Any) -> None:
    c = admin(make_client)
    for table, before, now in (
        ("person", 100, 140),
        ("tree", 4, 30),
        ("household", 30, 4),
        ("document", 0, 12),
        ("event", 50, 0),
    ):
        count(table, before, 31)
        count(table, now)
    count("property", 12)  # nothing to compare with
    got = {t["name"]: (t["rows"], t["few"], t["change"]) for t in c.get(f"{P}/tables").json()["items"]}
    assert got["person"] == (140, False, 40)
    assert got["tree"] == (30, False, None)  # 30 and +26 would tell that there were 4
    assert got["household"] == (None, True, None)
    assert got["document"] == (12, False, 12)
    assert got["event"] == (0, False, -50)
    assert got["property"] == (12, False, None)
    assert got["source"] == (None, False, None)


def test_the_daily_count_sees_every_family_but_returns_no_row(tree: dict[str, Any], owner: ApiClient) -> None:
    r = owner.post(f"/trees/{tree['id']}/people", json={"names": [{"given_name": "Ram"}]})
    assert r.status_code == 201, r.text
    for _ in range(2):  # safe to run again the same day
        assert maintenance.main(["count-tables"]) == 0
    with owner_session() as db:
        rows = {x.table_name: x.row_count for x in db.scalars(select(TableCount))}
        people = db.execute(text("SELECT count(*) FROM person")).scalar()
    assert set(rows) == ALL_TABLES and rows["person"] == people and people
    with get_engine().connect() as c:  # the application's own role
        assert c.execute(text("SELECT count(*) FROM person")).scalar() == 0  # row-level security holds
        assert "platform_table_count" in READ_ONLY_TABLES
        with pytest.raises(Exception, match="permission denied"):
            c.execute(text("UPDATE platform_table_count SET row_count = 1"))


def test_the_count_function_is_not_open_to_everyone() -> None:
    with owner_session() as db:
        config, definer, public = db.execute(
            text(
                "SELECT proconfig, prosecdef, has_function_privilege('public', oid, 'execute') FROM pg_proc "
                "WHERE proname = 'platform_count_tables'"
            )
        ).one()
        assert definer and public is False and config == ["search_path=pg_catalog, pg_temp"]
        args = db.scalar(text("SELECT pronargs FROM pg_proc WHERE proname = 'platform_count_tables'"))
        assert args == 0


# ------------------------------------------------------------------ rows
def test_no_family_or_secret_row_by_any_name(
    area_on: None, make_client: Any, owner: ApiClient, tree: dict[str, Any], monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(get_settings(), "system_admin_rate_limit_per_minute", 1000)
    owner.post(f"/trees/{tree['id']}/people", json={"names": [{"given_name": "Ramdhari"}]})
    c = admin(make_client)
    for name in sorted(ALL_TABLES - set(catalogue.OPEN)):
        r = c.get(f"{P}/tables/{name}/rows")
        assert r.status_code == 403 and r.json()["error"]["code"] == "rows_not_shown", name
    for name in ("nope", "alembic_version", "pg_user", "app_user;select 1", "public.person", "PERSON"):
        assert c.get(f"{P}/tables/{name}/rows").status_code == 404
        assert c.get(f"{P}/tables/{name}").status_code == 404


def test_account_rows_are_masked_and_carry_no_hidden_value(area_on: None, make_client: Any) -> None:
    other = "meena.sharma@example.org"
    m: ApiClient = make_client()
    m.register(email=other, name="Meena Sharma")
    c = admin(make_client)
    r = c.get(f"{P}/tables/app_user/rows")
    assert r.status_code == 200, r.text
    meena = next(x for x in r.json()["items"] if x["display_name"] == "Meena S•••")
    assert meena["email"] == "m•••@example.org" and meena["email_verified_at"] is True
    assert meena["mfa_enabled_at"] is False and meena["is_active"] is True
    assert len(meena["created_at"]) == 10  # the day, not the moment
    with owner_session() as db:
        users = db.scalars(select(User)).all()
        secrets = [str(v) for u in users for v in (u.id, u.email, u.password_hash, u.mfa_secret_enc) if v]
        secrets += [str(v) for s in db.scalars(select(UserSession)) for v in (s.id, s.token_hash, s.ip) if v]
    for name in catalogue.OPEN:
        page = c.get(f"{P}/tables/{name}/rows")
        assert page.status_code == 200, name
        assert not [s for s in secrets if s in page.text], name
        hidden = {k for k, s in catalogue.OPEN[name].columns.items() if s is Show.HIDDEN}
        assert all(not hidden & set(row) for row in page.json()["items"])


def test_rows_are_filtered_searched_and_paged(area_on: None, make_client: Any) -> None:
    from tests.test_geo import load

    load("2026-02")
    c = admin(make_client)
    unverified = {"email": _email("ravi"), "password": "correct horse battery", "display_name": "Ravi Sharma"}
    assert make_client().post("/auth/register", json=unverified).status_code == 202
    rows = f"{P}/tables/app_user/rows"
    names = [x["display_name"] for x in c.get(rows, params={"where": "email_verified_at:no"}).json()["items"]]
    assert names == ["Ravi S•••"]
    assert c.get(rows, params={"where": ["email_verified_at:no", "is_active:no"]}).json()["items"] == []
    for bad in ("email:yes", "password_hash:yes", "is_active:perhaps", "nope"):
        assert c.get(rows, params={"where": bad}).status_code == 422
    assert c.get(rows, params={"q": "ravi"}).status_code == 422  # people cannot be searched here

    geo = f"{P}/tables/geo_unit/rows"
    page = c.get(geo, params={"limit": 5}).json()
    seen = list(page["items"])
    while page["next_cursor"]:
        page = c.get(geo, params={"limit": 5, "cursor": page["next_cursor"]}).json()
        seen += page["items"]
    assert len(seen) == 14 and len({json.dumps(x, sort_keys=True) for x in seen}) == 14
    one = seen[3]["name_en"]
    assert one in [x["name_en"] for x in c.get(geo, params={"q": one[:4].lower()}).json()["items"]]
    assert c.get(geo, params={"q": "%"}).json()["items"] == []  # a wildcard is an ordinary character
    assert c.get(geo, params={"limit": 51}).status_code == 422


def test_looking_is_recorded_without_the_values(area_on: None, make_client: Any) -> None:
    c = admin(make_client)
    c.get(f"{P}/tables/app_user/rows")
    c.get(f"{P}/tables/geo_unit/rows", params={"q": "Lucknow"})
    c.get(f"{P}/tables/person/rows")
    with owner_session() as db:
        seen = db.scalars(select(AuditEvent).where(AuditEvent.action == "sysadmin.rows_viewed")).all()
        uid = db.scalar(select(User.id).where(User.email == c.user["email"]))  # type: ignore[index]
    assert [e.details for e in seen] == [{"table": "app_user"}, {"table": "geo_unit"}]
    assert all(e.tree_id is None and e.actor_user_id == uid and e.summary is None for e in seen)


def test_looking_is_rate_limited(area_on: None, make_client: Any, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(get_settings(), "system_admin_rate_limit_per_minute", 3)
    c = admin(make_client)
    got = [c.get(f"{P}/tables/vocabulary/rows").status_code for _ in range(5)]
    assert got == [200, 200, 200, 429, 429]


# ------------------------------------------------------------------ one account
def account(c: ApiClient, email: str) -> dict[str, Any]:
    r = look_up(c, email)
    assert r.status_code == 200, r.text
    body: dict[str, Any] = r.json()
    return body


def change(email: str, **values: Any) -> None:
    with owner_session() as db:
        db.execute(update(User).where(User.email == email).values(**values))
        db.commit()


def test_one_account_opens_by_its_full_address_only(
    area_on: None, make_client: Any, owner: ApiClient, tree: dict[str, Any]
) -> None:
    c = admin(make_client)
    email = owner.get("/auth/me").json()["email"]
    got = account(c, f"  {email.upper()} ")
    assert set(got) == {
        "email",
        "active",
        "email_confirmed",
        "password",
        "google",
        "phone",
        "two_step",
        "language",
        "joined_on",
        "last_seen_on",
        "open_sessions",
        "consent",
        "consent_on",
        "consent_version",
        "families",
        "reason",
    }
    assert (got["email"], got["families"], got["open_sessions"]) == (email, 1, 1)
    assert got["active"] and got["email_confirmed"] and got["password"] and not got["google"]
    assert got["consent"] == "given" and got["reason"] == "none" and len(got["joined_on"]) == 10
    text_ = json.dumps(got)
    assert tree["id"] not in text_ and tree["name"] not in text_ and "Tree Owner" not in text_
    for part in (email[:-1], "%@example.com", email.split("@")[0] + "@example.org"):
        r = look_up(c, part)
        assert r.status_code in (404, 422), part
    assert look_up(c, "nobody@example.com").json()["error"]["code"] == "account_not_found"


def test_a_deleted_family_is_not_counted(
    area_on: None, make_client: Any, owner: ApiClient, tree: dict[str, Any]
) -> None:
    c = admin(make_client)
    email = owner.get("/auth/me").json()["email"]
    with owner_session() as db:
        db.execute(text("UPDATE tree SET deleted_at = now()"))
        db.commit()
    assert account(c, email)["families"] == 0


def test_the_reason_they_cannot_sign_in(area_on: None, make_client: Any) -> None:
    c = admin(make_client)
    email = _email("ravi")
    body = {"email": email, "password": "correct horse battery", "display_name": "Ravi Sharma"}
    assert make_client().post("/auth/register", json=body).status_code == 202
    got = account(c, email)
    assert (got["reason"], got["last_seen_on"], got["open_sessions"]) == ("email_unconfirmed", None, 0)
    now = dt.datetime.now(dt.UTC)
    change(email, email_verified_at=now)
    assert account(c, email)["reason"] == "consent"  # a new account that has not answered the notice
    change(email, predates_notice=True)
    assert account(c, email)["reason"] == "none"
    change(email, mfa_enabled_at=now)
    assert account(c, email)["reason"] == "two_step"
    change(email, must_change_password=True)
    assert account(c, email)["reason"] == "temporary_password"
    change(email, is_active=False)
    assert account(c, email)["reason"] == "switched_off"


def test_an_account_made_with_google_has_no_password_until_one_is_set(
    area_on: None, make_client: Any
) -> None:
    c = admin(make_client)
    email = _email("kiran")
    with owner_session() as db:
        user = User(
            email=email,
            password_hash="x",
            display_name="Kiran",
            email_verified_at=dt.datetime.now(dt.UTC),
            predates_notice=True,
        )
        db.add(user)
        db.flush()
        db.add(ExternalIdentity(user_id=user.id, provider="google", subject="s-1", email_at_link=email))
        db.commit()
    got = account(c, email)
    assert got["google"] and not got["password"] and got["reason"] == "no_password"
    assert "s-1" not in json.dumps(got)
    change(email, password_changed_at=dt.datetime.now(dt.UTC) + dt.timedelta(hours=1))
    got = account(c, email)
    assert got["password"] and got["reason"] == "none"


def test_a_closed_account_cannot_be_found(area_on: None, make_client: Any) -> None:
    gone: ApiClient = make_client()
    email = _email("gone")
    gone.register(email=email)
    assert gone.post("/auth/close-account", json={"password": "correct horse battery"}).status_code == 200
    c = admin(make_client)
    assert look_up(c, email).status_code == 404


def test_looking_up_accounts_is_limited_and_recorded_without_the_address(
    area_on: None, make_client: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(get_settings(), "system_admin_lookups_per_minute", 3)
    c = admin(make_client)
    me = c.user["email"]  # type: ignore[index]
    got = [look_up(c, e).status_code for e in (me, "nobody@example.com", me, me)]
    assert got == [200, 404, 200, 429]
    with owner_session() as db:
        seen = db.scalars(select(AuditEvent).where(AuditEvent.action.like("sysadmin.account%"))).all()
        uid = db.scalar(select(User.id).where(User.email == me))
    assert [(e.action, e.target_id) for e in seen] == [
        ("sysadmin.account_opened", uid),
        ("sysadmin.account_not_found", None),
        ("sysadmin.account_opened", uid),
    ]
    assert all(e.tree_id is None and not e.details and e.summary is None for e in seen)


# ------------------------------------------------------------------ activity
def test_activity_tells_what_administrators_did_and_nothing_of_families(
    area_on: None, make_client: Any, owner: ApiClient, tree: dict[str, Any]
) -> None:
    c = admin(make_client)
    for _ in range(2):  # opening the area is recorded once for each sign-in
        c.get(f"{P}/session")
    c.get(f"{P}/tables/app_user/rows")
    look_up(c, owner.get("/auth/me").json()["email"])
    r = c.get(f"{P}/activity")
    assert r.status_code == 200, r.text
    body = r.json()
    assert [(x["action"], x["who"], x["subject"]) for x in body["items"]] == [
        ("account_opened", "Asha Rao", None),
        ("rows_viewed", "Asha Rao", "app_user"),
        ("opened", "Asha Rao", None),
        ("capability_granted", None, "Asha Rao"),
    ]
    assert body["items"][-1]["capability"] == "system.read"
    assert {k for x in body["items"] for k in x} == {"at", "who", "action", "subject", "capability"}
    assert [a["name"] for a in body["administrators"]] == ["Asha Rao"]
    for hidden in (tree["id"], tree["name"], owner.get("/auth/me").json()["id"], "testclient", "ops"):
        assert hidden not in r.text


def test_a_family_entry_never_appears_in_activity(
    area_on: None, make_client: Any, owner: ApiClient, tree: dict[str, Any]
) -> None:
    c = admin(make_client)
    uid = c.get("/auth/me").json()["id"]
    with owner_session() as db:
        for tid in (uuid.UUID(tree["id"]), None):
            for action in ("sysadmin.rows_viewed", "person.updated", "sysadmin.something_new"):
                if tid is None and action == "sysadmin.rows_viewed":
                    continue
                audit.record(
                    db,
                    action=action,
                    actor_user_id=uuid.UUID(uid),
                    tree_id=tid,
                    details={"table": "Ramdhari"},
                )
        audit.record(
            db, action="sysadmin.rows_viewed", actor_user_id=uuid.UUID(uid), details={"table": "Ramdhari"}
        )
        db.commit()
    r = c.get(f"{P}/activity")
    assert "Ramdhari" not in r.text  # only a real table's name is ever repeated
    assert [x["action"] for x in r.json()["items"]] == ["rows_viewed", "capability_granted"]


def test_activity_is_filtered_by_person_and_period_and_paged(area_on: None, make_client: Any) -> None:
    c = admin(make_client)
    with owner_session() as db:
        uid = db.scalar(select(User.id).where(User.email == c.user["email"]))  # type: ignore[index]
        for days in (0, 10, 60, 400):
            e = audit.record(db, action="sysadmin.opened", actor_user_id=uid)
            e.created_at = dt.datetime.now(dt.UTC) - dt.timedelta(days=days)
        db.commit()
    url = f"{P}/activity"
    who = c.get(url).json()["administrators"][0]["id"]
    counts = [len(c.get(url, params={"days": d, "administrator": who}).json()["items"]) for d in (7, 30, 90)]
    assert counts == [1, 2, 3]  # the operator's grant is not this person's doing
    assert c.get(url, params={"days": 5000}).status_code == 422
    assert c.get(url, params={"administrator": str(uuid.uuid4())}).json()["items"] == []
    first = c.get(url, params={"days": 90, "limit": 2}).json()
    rest = c.get(url, params={"days": 90, "limit": 2, "cursor": first["next_cursor"]}).json()
    assert len(first["items"]) == 2 and len(rest["items"]) == 2 and rest["next_cursor"] is None


# ------------------------------------------------------------------ boundaries
def test_the_module_imports_no_family_code() -> None:
    import app.models as models
    from app.models.base import TreeScopedMixin

    files = sorted((ROOT / "app" / "modules" / "sysadmin").glob("*.py"))
    assert len(files) >= 4
    for path in files:
        for node in ast.walk(ast.parse(path.read_text(encoding="utf-8"))):
            if isinstance(node, ast.ImportFrom) and node.module:
                parts = node.module.split(".")
                if node.module.startswith("app.modules."):
                    assert parts[2] in ALLOWED_APP_MODULES | {"sysadmin"}, node.module
                assert node.module != "app.authz.context"
                for a in node.names:
                    obj = getattr(models, a.name, None) if node.module.startswith("app.models") else None
                    assert not (isinstance(obj, type) and issubclass(obj, TreeScopedMixin)), a.name
            if isinstance(node, ast.Name | ast.Attribute):
                assert (node.id if isinstance(node, ast.Name) else node.attr) != "bind_tree"


def test_an_administrator_still_cannot_open_a_family(
    area_on: None, make_client: Any, tree: dict[str, Any]
) -> None:
    c = admin(make_client)
    for path in ("", "/people", "/audit", "/documents", f"/people/{uuid.uuid4()}"):
        assert c.get(f"/trees/{tree['id']}{path}").status_code == 404
