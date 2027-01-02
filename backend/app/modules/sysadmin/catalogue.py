"""What the system administration area may show of each table and column (ADR-0057 §3–§5).

Closed by default: a table missing from ``GROUPS`` counts as a family's, one missing from ``OPEN``
never shows a row, and a column missing from its table's list is hidden. ``test_system_admin.py``
fails until a new table or column is listed here.
"""

from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass
from enum import StrEnum

from app.models.rls import RLS_TABLES


class Group(StrEnum):
    REFERENCE = "reference"
    ACCOUNTS = "accounts"
    FAMILY = "family"
    AUDIT = "audit"


class Show(StrEnum):
    PLAIN = "plain"
    DAY = "day"  # the date without the time
    FILLED = "filled"  # only whether there is a value
    NAME = "name"  # "Meena S•••"
    EMAIL = "email"  # "m•••@example.org"
    HINT = "hint"  # stored already masked, such as the end of a phone number
    HIDDEN = "hidden"  # never read from the database


MASKED = frozenset({Show.FILLED, Show.NAME, Show.EMAIL, Show.HINT})

GROUPS: dict[str, Group] = {
    **dict.fromkeys(RLS_TABLES, Group.FAMILY),
    # family data that must be read before a tree is known, so it is not under row-level security
    **dict.fromkeys(
        ("tree", "tree_membership", "tree_invitation", "profile_claim_invite", "calendar_feed"),
        Group.FAMILY,
    ),
    **dict.fromkeys(
        (
            "geo_snapshot",
            "geo_unit",
            "geo_unit_alias",
            "pincode_office",
            "panchang_day",
            "vocabulary",
            "vocabulary_term",
        ),
        Group.REFERENCE,
    ),
    **dict.fromkeys(
        (
            "app_user",
            "user_session",
            "external_identity",
            "user_phone",
            "user_consent",
            "notification_contact",
            "platform_capability_grant",
            "auth_token",
            "phone_code",
        ),
        Group.ACCOUNTS,
    ),
    "audit_event": Group.AUDIT,
    "platform_table_count": Group.AUDIT,
}


@dataclass(frozen=True)
class OpenTable:
    """A table whose rows may be looked at."""

    columns: Mapping[str, Show]
    # the few columns of the list itself; the rest are in the row's details
    lead: tuple[str, ...]
    search: tuple[str, ...] = ()
    # yes/no questions: a true-or-false column, or whether a ``FILLED`` one has a value
    filters: tuple[str, ...] = ()


_P, _D, _F, _X = Show.PLAIN, Show.DAY, Show.FILLED, Show.HIDDEN

OPEN: dict[str, OpenTable] = {
    # ------------------------------------------------------------ reference: public facts
    "geo_snapshot": OpenTable(
        columns={
            "id": _P,
            "status": _P,
            "imports": _X,  # file names and checksums of the operator's import
            "activated_at": _D,
            "activated_by": _X,
            "created_at": _D,
            "updated_at": _D,
        },
        lead=("id", "status", "activated_at"),
    ),
    "geo_unit": OpenTable(
        columns={
            "id": _X,
            "level": _P,
            "lgd_code": _P,
            "parent_level": _P,
            "parent_lgd_code": _P,
            "state_code": _P,
            "district_code": _P,
            "sub_district_code": _P,
            "name_en": _P,
            "name_local": _P,
            "local_script": _P,
            "category": _P,
            "name_key": _X,
            "local_key": _X,
            "first_snapshot": _P,
            "last_snapshot": _P,
            "successor_codes": _P,
        },
        lead=("name_en", "name_local", "level", "lgd_code", "state_code"),
        search=("name_en", "name_local", "lgd_code"),
    ),
    "geo_unit_alias": OpenTable(
        columns={
            "id": _X,
            "level": _P,
            "lgd_code": _P,
            "name": _P,
            "script": _P,
            "kind": _P,
            "source": _P,
            "name_key": _X,
            "created_at": _D,
            "updated_at": _D,
        },
        lead=("name", "level", "lgd_code", "kind"),
        search=("name", "lgd_code"),
    ),
    "pincode_office": OpenTable(
        columns={
            "id": _X,
            "pincode": _P,
            "office_name": _P,
            "office_key": _X,
            "office_type": _P,
            "delivery": _P,
            "division": _P,
            "region": _P,
            "circle": _P,
            "district_name": _P,
            "state_name": _P,
            "taluk_name": _P,
            "latitude": _P,
            "longitude": _P,
            "state_code": _P,
            "district_code": _P,
            "sub_district_code": _P,
            "first_snapshot": _P,
            "last_snapshot": _P,
        },
        lead=("pincode", "office_name", "district_name", "state_name"),
        search=("pincode", "office_name", "district_name"),
        filters=("delivery",),
    ),
    "panchang_day": OpenTable(
        columns={
            "place_key": _X,  # a rounded position: where some family asked for its calendar
            "day": _P,
            "sunrise": _X,  # the time of sunrise gives the position away as well
            "sunset": _X,
            "tithi_at_sunrise": _P,
            "tithis": _X,
            "amanta_masa": _P,
            "is_adhik": _P,
            "engine_version": _P,
        },
        lead=("day", "tithi_at_sunrise", "amanta_masa", "is_adhik"),
        filters=("is_adhik",),
    ),
    "vocabulary": OpenTable(
        columns={
            "key": _P,
            "description": _P,
            "version": _P,
            "source": _P,
            "licence": _P,
            "allows_custom": _P,
            "created_at": _D,
            "updated_at": _D,
        },
        lead=("key", "description", "version", "updated_at"),
        search=("key", "description"),
    ),
    "vocabulary_term": OpenTable(
        columns={
            "id": _X,
            "vocabulary_key": _P,
            "code": _P,
            "labels": _P,
            "aliases": _P,
            "scope": _P,
            "parent_code": _P,
            "attributes": _P,
            "source_url": _P,
            "status": _P,
            "sort_order": _P,
            "created_at": _D,
            "updated_at": _D,
        },
        lead=("vocabulary_key", "labels", "aliases", "status"),
        search=("vocabulary_key", "code"),
    ),
    # ------------------------------------------------------------ accounts: masked, and without the
    # ids that would lead from a masked row to one person's account (ADR-0057 §6)
    "app_user": OpenTable(
        columns={
            "id": _X,
            "email": Show.EMAIL,
            "password_hash": _X,
            "display_name": Show.NAME,
            "preferred_language": _P,
            "kinship_lang": _P,
            "kinship_region": _P,
            "is_active": _P,
            "is_system_admin": _P,
            "created_at": _D,
            "password_changed_at": _D,
            "mfa_secret_enc": _X,
            "mfa_enabled_at": _F,
            "email_verified_at": _F,
            "must_change_password": _P,
            "signup_source": _X,  # counted in total only, never shown for a person
            "predates_notice": _P,
        },
        lead=("display_name", "email", "is_active", "email_verified_at", "mfa_enabled_at", "created_at"),
        filters=("is_active", "email_verified_at", "mfa_enabled_at"),
    ),
    "user_session": OpenTable(
        columns={
            "id": _X,
            "user_id": _X,
            "token_hash": _X,
            "created_at": _D,
            "last_seen_at": _D,
            "idle_expires_at": _D,
            "absolute_expires_at": _D,
            "revoked_at": _F,
            "ip": _X,
            "user_agent": _X,
            "mfa_verified_at": _F,
            "mfa_step_up_at": _F,
        },
        lead=("created_at", "last_seen_at", "revoked_at", "mfa_verified_at"),
        filters=("revoked_at", "mfa_verified_at"),
    ),
    "external_identity": OpenTable(
        columns={
            "id": _X,
            "user_id": _X,
            "provider": _P,
            "subject": _X,
            "email_at_link": Show.EMAIL,
            "created_at": _D,
            "last_used_at": _D,
        },
        lead=("provider", "email_at_link", "created_at", "last_used_at"),
    ),
    "user_phone": OpenTable(
        columns={
            "id": _X,
            "user_id": _X,
            "phone_enc": _X,
            "phone_lookup": _X,
            "phone_hint": Show.HINT,
            "created_at": _D,
            "confirmed_at": _D,
        },
        lead=("phone_hint", "created_at", "confirmed_at"),
    ),
    "user_consent": OpenTable(
        columns={
            "id": _X,
            "user_id": _X,
            "purpose": _P,
            "notice_version": _P,
            "language": _P,
            "wording": _P,
            "wording_sha256": _X,
            "method": _P,
            "granted_at": _D,
            "withdrawn_at": _D,
            "superseded_at": _D,
        },
        lead=("purpose", "notice_version", "language", "granted_at", "withdrawn_at"),
    ),
    "notification_contact": OpenTable(
        columns={
            "id": _X,
            "user_id": _X,
            "channel": _P,
            "address_enc": _X,
            "address_hint": Show.HINT,
            "verified_at": _F,
            "verify_code_hash": _X,
            "verify_expires_at": _D,
            "verify_attempts": _P,
            "created_at": _D,
        },
        lead=("channel", "address_hint", "verified_at", "created_at"),
        filters=("verified_at",),
    ),
    "platform_capability_grant": OpenTable(
        columns={
            "id": _X,
            "user_id": _X,
            "capability": _P,
            "holder_name": Show.NAME,
            "reason": _X,
            "granted_by": Show.NAME,
            "granted_at": _D,
            "revoked_at": _D,
            "revoked_by": Show.NAME,
            "revoke_reason": _X,
        },
        lead=("capability", "holder_name", "granted_at", "revoked_at"),
    ),
}


def group_of(table: str) -> Group:
    return GROUPS.get(table, Group.FAMILY)


def open_spec(table: str) -> OpenTable | None:
    if group_of(table) not in (Group.REFERENCE, Group.ACCOUNTS):
        return None
    return OPEN.get(table)


def show(table: str, column: str) -> Show:
    spec = open_spec(table)
    return spec.columns.get(column, Show.HIDDEN) if spec else Show.HIDDEN
