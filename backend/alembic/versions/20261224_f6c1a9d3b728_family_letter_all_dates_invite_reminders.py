"""Weekly family letter, "all family dates" switch and inviter reminders (ADR-0046).

``notification_preference`` gains the two opt-in settings (both off), ``notification_delivery`` says
what it is for (``source``) with one once-only key per kind, and both invitation tables remember
which expiry the inviter was reminded about. Two in-app notification kinds are added.

The kind list is read from the live constraint and extended, not restated, so this migration does
not drop a kind another migration added.

Downgrade: the two opt-ins are lost (nobody is sent anything they did not choose), and delivery
history and in-app notices of the new kinds are deleted. No family record is touched.

Revision ID: f6c1a9d3b728
Revises: f3a7b1c9d043
"""

import re

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision = "f6c1a9d3b728"
down_revision = "f3a7b1c9d043"
branch_labels = None
depends_on = None

NOTIFICATION_CHECK = "ck_user_notification_notificationkind"
NEW_KINDS = ("invitation_expiring", "claim_invite_expiring")
INVITES = ("tree_invitation", "profile_claim_invite")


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
    pref = "notification_preference"
    op.add_column(pref, sa.Column("remind_all", sa.Boolean(), server_default="false", nullable=False))
    op.add_column(pref, sa.Column("remind_all_next_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column(pref, sa.Column("remind_all_last_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column(pref, sa.Column("digest_enabled", sa.Boolean(), server_default="false", nullable=False))
    op.add_column(pref, sa.Column("digest_weekday", sa.SmallInteger(), server_default="6", nullable=False))
    op.add_column(
        pref,
        sa.Column(
            "digest_channels", postgresql.ARRAY(sa.String(20)), server_default="{email}", nullable=False
        ),
    )
    op.add_column(pref, sa.Column("digest_next_at", sa.DateTime(timezone=True), nullable=True))

    delivery = "notification_delivery"
    op.add_column(delivery, sa.Column("source", sa.String(40), server_default="reminder", nullable=False))
    op.create_check_constraint(
        op.f("ck_notification_delivery_deliverysource"),
        delivery,
        "source IN ('reminder', 'all_dates', 'digest', 'invitation')",
    )
    op.add_column(delivery, sa.Column("subject_id", sa.UUID(), nullable=True))
    op.create_index(
        "uq_notification_delivery_all_dates",
        delivery,
        ["tree_id", "user_id", "event_id", "channel", "occurrence_date", "lead_days"],
        unique=True,
        postgresql_where=sa.text("source = 'all_dates'"),
    )
    op.create_index(
        "uq_notification_delivery_digest",
        delivery,
        ["tree_id", "user_id", "channel", "occurrence_date"],
        unique=True,
        postgresql_where=sa.text("source = 'digest'"),
    )
    op.create_index(
        "uq_notification_delivery_invitation",
        delivery,
        ["tree_id", "subject_id", "channel", "occurrence_date"],
        unique=True,
        postgresql_where=sa.text("source = 'invitation'"),
    )

    for table in INVITES:
        op.add_column(table, sa.Column("expiry_reminded_for", sa.DateTime(timezone=True), nullable=True))
    _set_kinds([*_kinds(), *NEW_KINDS])


def downgrade() -> None:
    op.execute("DELETE FROM user_notification WHERE kind IN ('invitation_expiring', 'claim_invite_expiring')")
    _set_kinds([k for k in _kinds() if k not in NEW_KINDS])
    for table in INVITES:
        op.drop_column(table, "expiry_reminded_for")

    delivery = "notification_delivery"
    op.execute("DELETE FROM notification_delivery WHERE source <> 'reminder'")
    for name in ("invitation", "digest", "all_dates"):
        op.drop_index(f"uq_notification_delivery_{name}", table_name=delivery)
    op.drop_column(delivery, "subject_id")
    op.drop_constraint(op.f("ck_notification_delivery_deliverysource"), delivery, type_="check")
    op.drop_column(delivery, "source")

    for column in (
        "digest_next_at",
        "digest_channels",
        "digest_weekday",
        "digest_enabled",
        "remind_all_last_at",
        "remind_all_next_at",
        "remind_all",
    ):
        op.drop_column("notification_preference", column)
