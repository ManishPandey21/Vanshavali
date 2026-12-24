"""Migrations run from an empty database, match the ORM models, and downgrade cleanly."""

from __future__ import annotations

import os
from pathlib import Path

import pytest
from alembic.autogenerate import compare_metadata
from alembic.config import Config
from alembic.migration import MigrationContext
from alembic.script import ScriptDirectory
from sqlalchemy import create_engine, text

from alembic import command
from app.models import Base
from tests.conftest import _ADMIN_URL, _BASE

DB = os.environ.get("VSH_TEST_DB_NAME", "vanshavali_test") + "_migrations"
URL = f"{_BASE}/{DB}"


def _cfg() -> Config:
    root = Path(__file__).resolve().parents[1]
    cfg = Config(str(root / "alembic.ini"))
    cfg.set_main_option("script_location", str(root / "alembic"))
    cfg.set_main_option("sqlalchemy.url", URL)
    return cfg


def test_upgrade_check_downgrade_roundtrip():
    admin = create_engine(_ADMIN_URL, isolation_level="AUTOCOMMIT")
    with admin.connect() as c:
        c.execute(text(f'DROP DATABASE IF EXISTS "{DB}" WITH (FORCE)'))
        c.execute(text(f'CREATE DATABASE "{DB}"'))
    try:
        cfg = _cfg()
        command.upgrade(cfg, "head")
        engine = create_engine(URL)
        with engine.connect() as conn:
            diff = compare_metadata(
                MigrationContext.configure(conn, opts={"compare_type": True}), Base.metadata
            )
            assert diff == [], f"models and migrations differ: {diff}"
            # the append-only audit trigger exists
            assert (
                conn.execute(
                    text("SELECT count(*) FROM pg_trigger WHERE tgname = 'audit_event_no_update_delete'")
                ).scalar()
                == 1
            )
        command.downgrade(cfg, "base")
        with engine.connect() as conn:
            remaining = conn.execute(
                text(
                    "SELECT count(*) FROM information_schema.tables WHERE table_schema='public' AND table_name <> 'alembic_version'"
                )
            ).scalar()
            assert remaining == 0
        command.upgrade(cfg, "head")
        engine.dispose()
    finally:
        with admin.connect() as c:
            c.execute(text(f'DROP DATABASE IF EXISTS "{DB}" WITH (FORCE)'))
        admin.dispose()


def test_legacy_profile_details_are_encrypted_verbatim_and_restore_on_downgrade():
    """c8f4a2d7e901: plaintext legacy values move once into VAULT records and can safely roll back."""
    import uuid

    from app.core.encrypted_json import decrypt_json

    db = DB + "_profile_details"
    url = f"{_BASE}/{db}"
    admin = create_engine(_ADMIN_URL, isolation_level="AUTOCOMMIT")
    with admin.connect() as connection:
        connection.execute(text(f'DROP DATABASE IF EXISTS "{db}" WITH (FORCE)'))
        connection.execute(text(f'CREATE DATABASE "{db}"'))
    try:
        cfg = _cfg()
        cfg.set_main_option("sqlalchemy.url", url)
        command.upgrade(cfg, "a4d7e2c9b153")
        engine = create_engine(url)
        tree_id, person_id = uuid.uuid4(), uuid.uuid4()
        address = "घर १२, Secret Lane — जैसा दर्ज है"
        contact = "पुराना संपर्क: +91 98xx"
        with engine.begin() as connection:
            connection.execute(
                text("INSERT INTO tree (id, name, slug) VALUES (:id, 'Family', :slug)"),
                {"id": tree_id, "slug": str(tree_id)},
            )
            connection.execute(
                text(
                    "INSERT INTO person (id, tree_id, preferred_display_name, residential_address, contact_info) "
                    "VALUES (:id, :tree, 'Legacy Person', :address, :contact)"
                ),
                {"id": person_id, "tree": tree_id, "address": address, "contact": contact},
            )
        command.upgrade(cfg, "head")
        with engine.connect() as connection:
            person = connection.execute(
                text("SELECT residential_address, contact_info FROM person WHERE id = :id"),
                {"id": person_id},
            ).one()
            assert person == (None, None)
            address_row = connection.execute(
                text(
                    "SELECT id, payload_enc, purpose, status, is_primary_current "
                    "FROM person_address WHERE person_id = :id AND legacy_imported"
                ),
                {"id": person_id},
            ).one()
            contact_row = connection.execute(
                text(
                    "SELECT id, value_enc FROM person_contact_method "
                    "WHERE person_id = :id AND legacy_imported"
                ),
                {"id": person_id},
            ).one()
            assert address not in address_row.payload_enc and contact not in contact_row.value_enc
            assert (address_row.purpose, address_row.status, address_row.is_primary_current) == (
                "unknown",
                "unknown",
                False,
            )
            assert (
                decrypt_json(address_row.payload_enc, f"person-address:{address_row.id}")["as_recorded"]
                == address
            )
            assert decrypt_json(contact_row.value_enc, f"person-contact:{contact_row.id}")["value"] == contact
        with engine.begin() as connection:
            connection.execute(
                text("UPDATE person_address SET revision = 2 WHERE person_id = :id"),
                {"id": person_id},
            )
        with pytest.raises(RuntimeError, match="cannot be represented"):
            command.downgrade(cfg, "a4d7e2c9b153")
        with engine.connect() as connection:
            # Alembic runs the requested multi-revision downgrade transactionally, so c8's refusal
            # rolls back every later downgrade step too: the database stays at the head it started at.
            assert (
                connection.execute(text("SELECT version_num FROM alembic_version")).scalar()
                == ScriptDirectory.from_config(cfg).get_current_head()
            )
            assert (
                connection.execute(
                    text("SELECT residential_address FROM person WHERE id = :id"), {"id": person_id}
                ).scalar()
                is None
            )
        with engine.begin() as connection:
            connection.execute(
                text("UPDATE person_address SET revision = 1 WHERE person_id = :id"),
                {"id": person_id},
            )
        command.downgrade(cfg, "a4d7e2c9b153")
        with engine.connect() as connection:
            restored = connection.execute(
                text("SELECT residential_address, contact_info FROM person WHERE id = :id"),
                {"id": person_id},
            ).one()
            assert restored == (address, contact)
        engine.dispose()
    finally:
        with admin.connect() as connection:
            connection.execute(text(f'DROP DATABASE IF EXISTS "{db}" WITH (FORCE)'))
        admin.dispose()


def test_orphaned_access_grants_are_deleted():
    """7b3e9d2c4f61: grants left behind by removed members are deleted; members' grants stay."""
    import uuid

    db = DB + "_grants"
    url = f"{_BASE}/{db}"
    admin = create_engine(_ADMIN_URL, isolation_level="AUTOCOMMIT")
    with admin.connect() as c:
        c.execute(text(f'DROP DATABASE IF EXISTS "{db}" WITH (FORCE)'))
        c.execute(text(f'CREATE DATABASE "{db}"'))
    try:
        cfg = _cfg()
        cfg.set_main_option("sqlalchemy.url", url)
        command.upgrade(cfg, "6a1d9c3e5f27")
        engine = create_engine(url)
        tree_id, other_tree = uuid.uuid4(), uuid.uuid4()
        member, leaver = uuid.uuid4(), uuid.uuid4()
        doc = uuid.uuid4()
        with engine.begin() as conn:
            for uid, email in ((member, "m@example.com"), (leaver, "l@example.com")):
                conn.execute(
                    text(
                        "INSERT INTO app_user (id, email, password_hash, display_name) "
                        "VALUES (:id, :e, 'x', 'U')"
                    ),
                    {"id": uid, "e": email},
                )
            for tid in (tree_id, other_tree):
                conn.execute(
                    text("INSERT INTO tree (id, name, slug) VALUES (:id, 'T', :s)"),
                    {"id": tid, "s": str(tid)},
                )
            # member belongs to tree_id; leaver belongs only to other_tree
            for mid, uid, tid in ((uuid.uuid4(), member, tree_id), (uuid.uuid4(), leaver, other_tree)):
                conn.execute(
                    text(
                        "INSERT INTO tree_membership (id, tree_id, user_id, roles) "
                        "VALUES (:id, :t, :u, ARRAY['VIEWER'])"
                    ),
                    {"id": mid, "t": tid, "u": uid},
                )
            kept, orphan = uuid.uuid4(), uuid.uuid4()
            for gid, uid in ((kept, member), (orphan, leaver)):
                conn.execute(
                    text(
                        "INSERT INTO access_grant (id, tree_id, user_id, resource_type, resource_id, permission) "
                        "VALUES (:id, :t, :u, 'document', :r, 'view')"
                    ),
                    {"id": gid, "t": tree_id, "u": uid, "r": doc},
                )
        command.upgrade(cfg, "7b3e9d2c4f61")
        with engine.connect() as conn:
            ids = set(conn.execute(text("SELECT id FROM access_grant")).scalars())
        assert ids == {kept}  # a membership in another tree does not keep a grant alive
        command.downgrade(cfg, "6a1d9c3e5f27")  # no-op downgrade runs
        with engine.connect() as conn:
            assert set(conn.execute(text("SELECT id FROM access_grant")).scalars()) == {kept}
        engine.dispose()
    finally:
        with admin.connect() as c:
            c.execute(text(f'DROP DATABASE IF EXISTS "{db}" WITH (FORCE)'))
        admin.dispose()


def test_access_grants_move_onto_memberships():
    """9c4f2a7d1e83: grants are backfilled onto the membership; orphans go; downgrade restores user_id."""
    import uuid

    db = DB + "_grant_membership"
    url = f"{_BASE}/{db}"
    admin = create_engine(_ADMIN_URL, isolation_level="AUTOCOMMIT")
    with admin.connect() as c:
        c.execute(text(f'DROP DATABASE IF EXISTS "{db}" WITH (FORCE)'))
        c.execute(text(f'CREATE DATABASE "{db}"'))
    try:
        cfg = _cfg()
        cfg.set_main_option("sqlalchemy.url", url)
        command.upgrade(cfg, "7b3e9d2c4f61")
        engine = create_engine(url)
        tree_id, member, leaver, membership = uuid.uuid4(), uuid.uuid4(), uuid.uuid4(), uuid.uuid4()
        kept, orphan = uuid.uuid4(), uuid.uuid4()
        with engine.begin() as conn:
            for uid, email in ((member, "m@example.com"), (leaver, "l@example.com")):
                conn.execute(
                    text(
                        "INSERT INTO app_user (id, email, password_hash, display_name) VALUES (:id, :e, 'x', 'U')"
                    ),
                    {"id": uid, "e": email},
                )
            conn.execute(
                text("INSERT INTO tree (id, name, slug) VALUES (:id, 'T', :s)"),
                {"id": tree_id, "s": str(tree_id)},
            )
            conn.execute(
                text(
                    "INSERT INTO tree_membership (id, tree_id, user_id, roles) VALUES (:id, :t, :u, ARRAY['VIEWER'])"
                ),
                {"id": membership, "t": tree_id, "u": member},
            )
            # an orphan written after 7b3e9d2c4f61 ran (the leaver has no membership)
            for gid, uid in ((kept, member), (orphan, leaver)):
                conn.execute(
                    text(
                        "INSERT INTO access_grant (id, tree_id, user_id, resource_type, resource_id, permission) "
                        "VALUES (:id, :t, :u, 'document', :r, 'view')"
                    ),
                    {"id": gid, "t": tree_id, "u": uid, "r": uuid.uuid4()},
                )
        command.upgrade(cfg, "9c4f2a7d1e83")
        with engine.connect() as conn:
            rows = conn.execute(text("SELECT id, membership_id FROM access_grant")).all()
        assert [(r.id, r.membership_id) for r in rows] == [(kept, membership)]
        with engine.begin() as conn:  # deleting the membership deletes the grant
            conn.execute(text("DELETE FROM tree_membership WHERE id = :id"), {"id": membership})
            assert conn.execute(text("SELECT count(*) FROM access_grant")).scalar() == 0
        command.downgrade(cfg, "7b3e9d2c4f61")
        with engine.connect() as conn:
            cols = set(
                conn.execute(
                    text(
                        "SELECT column_name FROM information_schema.columns WHERE table_name = 'access_grant'"
                    )
                ).scalars()
            )
        assert "membership_id" not in cols and "user_id" in cols
        engine.dispose()
    finally:
        with admin.connect() as c:
            c.execute(text(f'DROP DATABASE IF EXISTS "{db}" WITH (FORCE)'))
        admin.dispose()


def test_ownership_offers_column_and_downgrade():
    """e4b8c2d6f913: pending offers on documents, traditions and collections lapse with the member."""
    import uuid

    db = DB + "_offers"
    url = f"{_BASE}/{db}"
    admin = create_engine(_ADMIN_URL, isolation_level="AUTOCOMMIT")
    with admin.connect() as c:
        c.execute(text(f'DROP DATABASE IF EXISTS "{db}" WITH (FORCE)'))
        c.execute(text(f'CREATE DATABASE "{db}"'))
    try:
        cfg = _cfg()
        cfg.set_main_option("sqlalchemy.url", url)
        command.upgrade(cfg, "b5c1e7a93d42")
        engine = create_engine(url)
        t, u1, u2, m1, m2, e = (uuid.uuid4() for _ in range(6))
        with engine.begin() as conn:
            for uid, email in ((u1, "a@example.com"), (u2, "b@example.com")):
                conn.execute(
                    text(
                        "INSERT INTO app_user (id, email, password_hash, display_name) VALUES (:id, :e, 'x', 'U')"
                    ),
                    {"id": uid, "e": email},
                )
            conn.execute(
                text("INSERT INTO tree (id, name, slug) VALUES (:id, 'T', :s)"), {"id": t, "s": str(t)}
            )
            for mid, uid in ((m1, u1), (m2, u2)):
                conn.execute(
                    text(
                        "INSERT INTO tree_membership (id, tree_id, user_id, roles) VALUES (:id, :t, :u, ARRAY['CONTRIBUTOR'])"
                    ),
                    {"id": mid, "t": t, "u": uid},
                )
            conn.execute(
                text(
                    "INSERT INTO tradition_entry (id, tree_id, kind, title, privacy_level, created_by, owner_membership_id)"
                    " VALUES (:id, :t, 'recipe', 'R', 'ONLY_ME', :u, :m)"
                ),
                {"id": e, "t": t, "u": u1, "m": m1},
            )
        command.upgrade(cfg, "e4b8c2d6f913")
        with engine.begin() as conn:
            for table in ("document", "tradition_entry", "photo_collection"):
                cols = set(
                    conn.execute(
                        text("SELECT column_name FROM information_schema.columns WHERE table_name = :t"),
                        {"t": table},
                    ).scalars()
                )
                assert "pending_owner_membership_id" in cols, table
            conn.execute(text("UPDATE tradition_entry SET pending_owner_membership_id = :m"), {"m": m2})
            conn.execute(text("DELETE FROM tree_membership WHERE id = :m"), {"m": m2})  # the member leaves
            row = conn.execute(
                text("SELECT owner_membership_id, pending_owner_membership_id FROM tradition_entry")
            ).one()
            assert (row.owner_membership_id, row.pending_owner_membership_id) == (
                m1,
                None,
            )  # the offer lapsed
        command.downgrade(cfg, "b5c1e7a93d42")
        with engine.connect() as conn:
            for table in ("document", "tradition_entry", "photo_collection"):
                cols = set(
                    conn.execute(
                        text("SELECT column_name FROM information_schema.columns WHERE table_name = :t"),
                        {"t": table},
                    ).scalars()
                )
                assert "pending_owner_membership_id" not in cols, table
            assert conn.execute(text("SELECT owner_membership_id FROM tradition_entry")).scalar() == m1
        engine.dispose()
    finally:
        with admin.connect() as c:
            c.execute(text(f'DROP DATABASE IF EXISTS "{db}" WITH (FORCE)'))
        admin.dispose()


def test_audit_network_scrub_trigger_upgrade_and_downgrade():
    """a6e3d9b1f204 (ADR-0033): the scrub of year-old IPs is allowed after upgrade, strict again after downgrade."""
    import uuid

    from sqlalchemy.exc import DBAPIError

    db = DB + "_audit_scrub"
    url = f"{_BASE}/{db}"
    admin = create_engine(_ADMIN_URL, isolation_level="AUTOCOMMIT")
    with admin.connect() as c:
        c.execute(text(f'DROP DATABASE IF EXISTS "{db}" WITH (FORCE)'))
        c.execute(text(f'CREATE DATABASE "{db}"'))
    scrub = text("UPDATE audit_event SET ip = NULL, user_agent = NULL WHERE id = :id")
    try:
        cfg = _cfg()
        cfg.set_main_option("sqlalchemy.url", url)
        command.upgrade(cfg, "d4a8e6f1b209")
        engine = create_engine(url)
        old = uuid.uuid4()
        with engine.begin() as conn:
            conn.execute(
                text(
                    "INSERT INTO audit_event (id, action, ip, user_agent, created_at)"
                    " VALUES (:id, 'x', '203.0.113.7', 'B', now() - interval '400 days')"
                ),
                {"id": old},
            )
        with pytest.raises(DBAPIError, match="append-only"), engine.begin() as conn:
            conn.execute(scrub, {"id": old})

        command.upgrade(cfg, "a6e3d9b1f204")
        with engine.begin() as conn:
            conn.execute(scrub, {"id": old})
            assert (
                conn.execute(text("SELECT ip FROM audit_event WHERE id = :id"), {"id": old}).scalar() is None
            )
            assert (
                conn.execute(
                    text("SELECT count(*) FROM pg_indexes WHERE indexname = 'ix_audit_event_network_scrub'")
                ).scalar()
                == 1
            )
        with pytest.raises(DBAPIError, match="append-only"), engine.begin() as conn:
            conn.execute(text("DELETE FROM audit_event WHERE id = :id"), {"id": old})

        command.downgrade(cfg, "d4a8e6f1b209")
        with engine.begin() as conn:
            assert (
                conn.execute(
                    text("SELECT count(*) FROM pg_indexes WHERE indexname = 'ix_audit_event_network_scrub'")
                ).scalar()
                == 0
            )
        with pytest.raises(DBAPIError, match="append-only"), engine.begin() as conn:
            conn.execute(
                text("UPDATE audit_event SET ip = NULL, user_agent = NULL WHERE id = :id"), {"id": old}
            )
        engine.dispose()
    finally:
        with admin.connect() as c:
            c.execute(text(f'DROP DATABASE IF EXISTS "{db}" WITH (FORCE)'))
        admin.dispose()


def test_person_erased_at_backfill_and_downgrade_refusal():
    """b7f2c4e8d915 (ADR-0034): the marker is backfilled from the audit log only, never from a name,
    and the downgrade refuses to drop it while any person carries it. (Cases from draft PR #82.)"""
    import uuid

    db = DB + "_erased_at"
    url = f"{_BASE}/{db}"
    admin = create_engine(_ADMIN_URL, isolation_level="AUTOCOMMIT")
    with admin.connect() as c:
        c.execute(text(f'DROP DATABASE IF EXISTS "{db}" WITH (FORCE)'))
        c.execute(text(f'CREATE DATABASE "{db}"'))
    try:
        cfg = _cfg()
        cfg.set_main_option("sqlalchemy.url", url)
        command.upgrade(cfg, "a6e3d9b1f204")
        engine = create_engine(url)
        tree, other_tree = uuid.uuid4(), uuid.uuid4()
        erased, removed_then_erased, named, live, foreign = (uuid.uuid4() for _ in range(5))
        with engine.begin() as conn:
            for t in (tree, other_tree):
                conn.execute(
                    text("INSERT INTO tree (id, name, slug) VALUES (:id, 'T', :slug)"),
                    {"id": t, "slug": str(t)},
                )
            for pid, t, name, deleted in (
                (erased, tree, "Erased person", None),
                (removed_then_erased, tree, "Erased person", "2026-01-01T00:00:00Z"),
                (named, tree, "Erased person", None),  # a real person recorded under that name
                (live, tree, "Asha", None),
                (foreign, other_tree, "Erased person", None),
            ):
                conn.execute(
                    text(
                        "INSERT INTO person (id, tree_id, preferred_display_name, deleted_at)"
                        " VALUES (:id, :t, :n, :d)"
                    ),
                    {"id": pid, "t": t, "n": name, "d": deleted},
                )
            for pid, t, action, when in (
                (erased, tree, "person.erased", "2026-03-01T10:00:00Z"),
                (removed_then_erased, tree, "person.erased", "2026-04-01T10:00:00Z"),
                (named, tree, "person.updated", "2026-05-01T10:00:00Z"),
                # the same person id audited as erased in a *different* tree must not match
                (foreign, tree, "person.erased", "2026-06-01T10:00:00Z"),
            ):
                conn.execute(
                    text(
                        "INSERT INTO audit_event (id, tree_id, action, target_type, target_id, created_at)"
                        " VALUES (:id, :t, :a, 'person', :p, :w)"
                    ),
                    {"id": uuid.uuid4(), "t": t, "a": action, "p": pid, "w": when},
                )
        command.upgrade(cfg, "b7f2c4e8d915")
        with engine.connect() as conn:
            rows = {
                r[0]: (r[1], r[2])
                for r in conn.execute(
                    text(
                        "SELECT id, erased_at IS NOT NULL, to_char(deleted_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') FROM person"
                    )
                )
            }
        assert rows[erased] == (True, "2026-03-01")  # marked, and removed with it
        assert rows[removed_then_erased] == (True, "2026-01-01")  # an earlier removal date is kept
        assert rows[named] == (False, None)  # the name alone means nothing
        assert rows[live] == (False, None)
        assert rows[foreign] == (False, None)
        with pytest.raises(Exception, match="lossy downgrade refused: 2 permanently deleted"):
            command.downgrade(cfg, "a6e3d9b1f204")
        with engine.connect() as conn:
            assert conn.execute(text("SELECT count(*) FROM person WHERE erased_at IS NOT NULL")).scalar() == 2
            assert conn.execute(text("SELECT version_num FROM alembic_version")).scalar() == "b7f2c4e8d915"
        # with no marker left to lose, the downgrade goes through and comes back
        with engine.begin() as conn:
            conn.execute(text("UPDATE person SET erased_at = NULL"))
        command.downgrade(cfg, "a6e3d9b1f204")
        command.upgrade(cfg, "head")
        engine.dispose()
    finally:
        with admin.connect() as c:
            c.execute(text(f'DROP DATABASE IF EXISTS "{db}" WITH (FORCE)'))
        admin.dispose()


def test_person_mother_tongue_columns_and_downgrade_refusal():
    """e5b8c2d4f017 (ADR-0041): the new columns keep their label constraint, and the downgrade refuses
    to drop a recorded mother tongue."""
    import uuid

    from sqlalchemy.exc import IntegrityError

    db = DB + "_mother_tongue"
    url = f"{_BASE}/{db}"
    admin = create_engine(_ADMIN_URL, isolation_level="AUTOCOMMIT")
    with admin.connect() as c:
        c.execute(text(f'DROP DATABASE IF EXISTS "{db}" WITH (FORCE)'))
        c.execute(text(f'CREATE DATABASE "{db}"'))
    try:
        cfg = _cfg()
        cfg.set_main_option("sqlalchemy.url", url)
        command.upgrade(cfg, "c3d9e5a1f274")
        engine = create_engine(url)
        tree, person = uuid.uuid4(), uuid.uuid4()
        with engine.begin() as conn:
            conn.execute(
                text("INSERT INTO tree (id, name, slug) VALUES (:id, 'T', :slug)"),
                {"id": tree, "slug": str(tree)},
            )
            conn.execute(
                text("INSERT INTO person (id, tree_id, preferred_display_name) VALUES (:id, :t, 'Asha')"),
                {"id": person, "t": tree},
            )
        command.upgrade(cfg, "e5b8c2d4f017")
        with engine.connect() as conn:  # existing people keep no value: nothing is inferred
            assert conn.execute(text("SELECT mother_tongue, mother_tongue_code FROM person")).one() == (
                None,
                None,
            )
        with pytest.raises(IntegrityError), engine.begin() as conn:  # a code always keeps its label
            conn.execute(text("UPDATE person SET mother_tongue_code = 'hi'"))
        with engine.begin() as conn:
            conn.execute(text("UPDATE person SET mother_tongue = 'Hindi', mother_tongue_code = 'hi'"))
        with pytest.raises(Exception, match="lossy downgrade refused: 1 person record"):
            command.downgrade(cfg, "c3d9e5a1f274")
        with engine.connect() as conn:
            assert conn.execute(text("SELECT version_num FROM alembic_version")).scalar() == "e5b8c2d4f017"
        with engine.begin() as conn:
            conn.execute(text("UPDATE person SET mother_tongue = NULL, mother_tongue_code = NULL"))
        command.downgrade(cfg, "c3d9e5a1f274")
        command.upgrade(cfg, "head")
        engine.dispose()
    finally:
        with admin.connect() as c:
            c.execute(text(f'DROP DATABASE IF EXISTS "{db}" WITH (FORCE)'))
        admin.dispose()


def test_transcript_and_photo_marks_and_downgrade_refusal():
    """d2e7f4a9c613 (ADR-0045): existing recordings and photo links are untouched, a mark must lie
    inside the photo, and the downgrade refuses to drop a transcript (even an old version) or a mark."""
    import uuid

    from sqlalchemy.exc import IntegrityError

    before, this = "e5b8c2d4f017", "d2e7f4a9c613"
    db = DB + "_memories"
    url = f"{_BASE}/{db}"
    admin = create_engine(_ADMIN_URL, isolation_level="AUTOCOMMIT")
    with admin.connect() as c:
        c.execute(text(f'DROP DATABASE IF EXISTS "{db}" WITH (FORCE)'))
        c.execute(text(f'CREATE DATABASE "{db}"'))
    try:
        cfg = _cfg()
        cfg.set_main_option("sqlalchemy.url", url)
        command.upgrade(cfg, before)
        engine = create_engine(url)
        ids = {"t": uuid.uuid4(), "d": uuid.uuid4(), "l": uuid.uuid4(), "v": uuid.uuid4(), "p": uuid.uuid4()}
        with engine.begin() as conn:
            conn.execute(text("INSERT INTO tree (id, name, slug) VALUES (:t, 'T', 'mem')"), ids)
            conn.execute(
                text(
                    "INSERT INTO document (id, tree_id, category, storage_class, title, original_filename, "
                    "mime_type, size_bytes, checksum_sha256, storage_key, encryption_key_id, privacy_level, "
                    "scan_status, ocr_status, extraction_status, preview_status) VALUES (:d, :t, 'audio', "
                    "'STANDARD', 'Story', 's.webm', 'audio/webm', 1, 'x', 'k', 'STANDARD', 'ONLY_ME', "
                    "'clean', 'not_requested', 'not_requested', 'not_requested')"
                ),
                ids,
            )
            conn.execute(
                text(
                    "INSERT INTO document_link (id, tree_id, document_id, target_type, target_id) "
                    "VALUES (:l, :t, :d, 'person', :p)"
                ),
                ids,
            )
        command.upgrade(cfg, this)
        for bad in (
            "tag_x = 0.5",
            "tag_x = 1.2, tag_y = 0.1",
            "tag_x = 0.9, tag_y = 0.1, tag_w = 0.3, tag_h = 0.1",
            "tag_x = 0.5, tag_y = 0.5, target_type = 'event'",
        ):
            with pytest.raises(IntegrityError), engine.begin() as conn:
                conn.execute(text(f"UPDATE document_link SET {bad}"))
        with engine.begin() as conn:
            conn.execute(text("UPDATE document_link SET tag_x = 0.5, tag_y = 0.5"))
        with pytest.raises(Exception, match=r"lossy downgrade refused: 0 recording.* and 1 name"):
            command.downgrade(cfg, before)
        with engine.begin() as conn:
            conn.execute(text("UPDATE document_link SET tag_x = NULL, tag_y = NULL"))
            conn.execute(
                text(
                    "INSERT INTO document_metadata_version (id, tree_id, document_id, version, snapshot) "
                    'VALUES (:v, :t, :d, 1, \'{"transcript": "old words"}\')'
                ),
                ids,
            )
        with pytest.raises(Exception, match="lossy downgrade refused: 1 recording"):
            command.downgrade(cfg, before)
        with engine.begin() as conn:
            conn.execute(text("DELETE FROM document_metadata_version"))
        command.downgrade(cfg, before)
        command.upgrade(cfg, "head")
        engine.dispose()
    finally:
        with admin.connect() as c:
            c.execute(text(f'DROP DATABASE IF EXISTS "{db}" WITH (FORCE)'))
        admin.dispose()


def test_phone_sign_in_schema_and_downgrade_refusal():
    """f3a7b1c9d043 (ADR-0043): accounts may have no email (but then no verified one), and the
    downgrade refuses to lock people out who sign in with a phone number."""
    import uuid

    from sqlalchemy.exc import IntegrityError

    db = DB + "_phone"
    url = f"{_BASE}/{db}"
    admin = create_engine(_ADMIN_URL, isolation_level="AUTOCOMMIT")
    with admin.connect() as c:
        c.execute(text(f'DROP DATABASE IF EXISTS "{db}" WITH (FORCE)'))
        c.execute(text(f'CREATE DATABASE "{db}"'))
    try:
        cfg = _cfg()
        cfg.set_main_option("sqlalchemy.url", url)
        rev = "f3a7b1c9d043"
        before = ScriptDirectory.from_config(cfg).get_revision(rev).down_revision
        insert = text(
            "INSERT INTO app_user (id, email, password_hash, display_name, email_verified_at) "
            "VALUES (:id, :e, 'x', 'U', CASE WHEN :v THEN now() END)"
        )
        command.upgrade(cfg, before)
        engine = create_engine(url)
        with engine.begin() as conn:
            conn.execute(insert, {"id": uuid.uuid4(), "e": "kept@example.com", "v": True})
        command.upgrade(cfg, rev)
        with pytest.raises(IntegrityError), engine.begin() as conn:
            conn.execute(insert, {"id": uuid.uuid4(), "e": None, "v": True})
        with engine.begin() as conn:
            conn.execute(insert, {"id": uuid.uuid4(), "e": None, "v": False})
        with pytest.raises(Exception, match="lossy downgrade refused: 1 account"):
            command.downgrade(cfg, before)
        with engine.begin() as conn:
            conn.execute(text("DELETE FROM app_user WHERE email IS NULL"))
        command.downgrade(cfg, before)
        with engine.connect() as conn:
            assert conn.execute(text("SELECT email FROM app_user")).scalars().all() == ["kept@example.com"]
        command.upgrade(cfg, "head")
        engine.dispose()
    finally:
        with admin.connect() as c:
            c.execute(text(f'DROP DATABASE IF EXISTS "{db}" WITH (FORCE)'))
        admin.dispose()


def test_family_letter_defaults_and_downgrade_with_data():
    """f6c1a9d3b728 (ADR-0046): existing members stay opted out, and the downgrade removes only what
    the old schema cannot hold."""
    import uuid

    db = DB + "_family_letter"
    url = f"{_BASE}/{db}"
    admin = create_engine(_ADMIN_URL, isolation_level="AUTOCOMMIT")
    with admin.connect() as c:
        c.execute(text(f'DROP DATABASE IF EXISTS "{db}" WITH (FORCE)'))
        c.execute(text(f'CREATE DATABASE "{db}"'))
    try:
        cfg = _cfg()
        cfg.set_main_option("sqlalchemy.url", url)
        command.upgrade(cfg, "e5b8c2d4f017")
        engine = create_engine(url)
        ids = {"t": uuid.uuid4(), "u": uuid.uuid4()}
        with engine.begin() as conn:
            conn.execute(
                text(
                    "INSERT INTO app_user (id, email, password_hash, display_name) VALUES (:u, 'a@example.com', 'x', 'Asha')"
                ),
                ids,
            )
            conn.execute(text("INSERT INTO tree (id, name, slug) VALUES (:t, 'T', 'fl')"), ids)
            conn.execute(
                text(
                    "INSERT INTO notification_preference "
                    "(id, tree_id, user_id, enabled, channels, timezone, send_hour, default_lead_days) "
                    "VALUES (gen_random_uuid(), :t, :u, true, '{email}', 'Asia/Kolkata', 8, '{0}')"
                ),
                ids,
            )
        command.upgrade(cfg, "f6c1a9d3b728")
        delivery = text(
            "INSERT INTO notification_delivery "
            "(id, tree_id, user_id, source, channel, occurrence_date, lead_days, scheduled_for, status, "
            "attempts, is_test) VALUES "
            "(gen_random_uuid(), :t, :u, :s, 'email', '2026-12-27', 0, now(), 'sent', 1, false)"
        )
        note = text(
            "INSERT INTO user_notification (id, tree_id, user_id, kind) VALUES (gen_random_uuid(), :t, :u, :k)"
        )
        with engine.begin() as conn:
            assert conn.execute(
                text("SELECT remind_all, digest_enabled, digest_next_at FROM notification_preference")
            ).one() == (False, False, None)
            for source in ("reminder", "digest"):
                conn.execute(delivery, {**ids, "s": source})
            for kind in ("invitation_expiring", "proposal_accepted"):
                conn.execute(note, {**ids, "k": kind})
        command.downgrade(cfg, "e5b8c2d4f017")
        with engine.connect() as conn:
            assert conn.execute(text("SELECT count(*) FROM notification_delivery")).scalar() == 1
            assert conn.execute(text("SELECT kind FROM user_notification")).scalars().all() == [
                "proposal_accepted"
            ]
            assert conn.execute(text("SELECT count(*) FROM notification_preference")).scalar() == 1
        command.upgrade(cfg, "head")
        engine.dispose()
    finally:
        with admin.connect() as c:
            c.execute(text(f'DROP DATABASE IF EXISTS "{db}" WITH (FORCE)'))
        admin.dispose()
