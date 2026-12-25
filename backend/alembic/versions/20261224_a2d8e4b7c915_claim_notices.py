"""In-app notices for profile claims (ADR-0011, amendment of 24 Dec 2026).

Two notification kinds are added: a request is waiting for an admin, and a claim was approved. The
kind list is read from the live constraint and extended, so no other migration's kind is dropped.

Downgrade: notices of the two kinds are deleted. No claim or family record is touched.

Revision ID: a2d8e4b7c915
Revises: f6c1a9d3b728
"""

import re

import sqlalchemy as sa

from alembic import op

revision = "a2d8e4b7c915"
down_revision = "f6c1a9d3b728"
branch_labels = None
depends_on = None

NOTIFICATION_CHECK = "ck_user_notification_notificationkind"
NEW_KINDS = ("claim_waiting", "claim_approved")


def _kinds() -> list[str]:
    definition = (
        op.get_bind()
        .execute(
            sa.text(
                "SELECT pg_get_constraintdef(oid) FROM pg_constraint "
                "WHERE conname = :n AND conrelid = 'user_notification'::regclass"
            ),
            {"n": NOTIFICATION_CHECK},
        )
        .scalar_one()
    )
    return re.findall(r"'([a-z_]+)'", definition)


def _set_kinds(kinds: list[str]) -> None:
    op.drop_constraint(op.f(NOTIFICATION_CHECK), "user_notification", type_="check")
    op.create_check_constraint(
        op.f(NOTIFICATION_CHECK),
        "user_notification",
        "kind IN ({})".format(", ".join(f"'{k}'" for k in kinds)),
    )


def upgrade() -> None:
    _set_kinds([*_kinds(), *NEW_KINDS])


def downgrade() -> None:
    op.execute("DELETE FROM user_notification WHERE kind IN ('claim_waiting', 'claim_approved')")
    _set_kinds([k for k in _kinds() if k not in NEW_KINDS])
