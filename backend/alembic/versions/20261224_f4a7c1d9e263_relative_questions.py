"""questions sent to a relative by link (ADR-0044)

Revision ID: f4a7c1d9e263
Revises: d2e7f4a9c613
Create Date: 2026-12-24

* ``relative_question``: one question about one person, a hash of its link's token, and the answer
  until a member decides on it. Tree-scoped with row-level security: the token carries the tree id,
  so the tree is bound before the row is read.
* ``user_notification`` accepts ``question_answered``.

Downgrade drops the questions, their undecided answers and their notifications. Answers a member
accepted are ordinary family records by then and stay.
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

from app.models.rls import GRANT_APP_ROLE_SQL, disable_sql, enable_sql

revision: str = "f4a7c1d9e263"
down_revision: str | None = "d2e7f4a9c613"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

APP_ROLE = "vanshavali_app"
TABLE = "relative_question"
KINDS = (
    "birth_date",
    "birth_place",
    "death_date",
    "father_name",
    "mother_name",
    "spouse_name",
    "native_village",
    "occupation",
    "memory",
    "free_text",
)
STATUSES = ("open", "answered", "accepted", "dismissed", "revoked")
OUTCOMES = ("fact", "alternative", "note", "proposal")
NOTIFICATIONS_BEFORE = (
    "proposal_to_review",
    "proposal_accepted",
    "proposal_rejected",
    "proposal_stale",
    "challenge_opened",
    "challenge_upheld",
    "challenge_dismissed",
    "proposal_comment",
    "offer_accepted",
    "offer_declined",
    "nomination_created",
    "nomination_accepted",
    "nomination_declined",
    "nomination_approved",
    "nomination_rejected",
    "nomination_expired",
    "nomination_lapsed",
    "document_narrowed",
    "tradition_narrowed",
    "record_reported",
    "record_suspended",
    "suspension_appealed",
    "appeal_overdue",
    "suspension_upheld",
    "suspension_lifted",
    "report_reviewed",
)
CHECK = "ck_user_notification_notificationkind"


def _in(column: str, values: tuple[str, ...]) -> str:
    return f"{column} IN (" + ", ".join(f"'{v}'" for v in values) + ")"


def _notification_check(values: tuple[str, ...]) -> None:
    op.drop_constraint(op.f(CHECK), "user_notification", type_="check")
    op.create_check_constraint(op.f(CHECK), "user_notification", _in("kind", values))


def upgrade() -> None:
    op.create_table(
        TABLE,
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("tree_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("person_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("kind", sa.String(length=40), nullable=False),
        sa.Column("custom_text", sa.String(length=300), nullable=True),
        sa.Column("subject_label", sa.String(length=80), nullable=True),
        sa.Column("about_recipient", sa.Boolean(), server_default="false", nullable=False),
        sa.Column("recipient_label", sa.String(length=80), nullable=True),
        sa.Column("language", sa.String(length=2), server_default="en", nullable=False),
        sa.Column("token_hash", sa.String(length=64), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("status", sa.String(length=40), server_default="open", nullable=False),
        sa.Column("answer_text", sa.Text(), nullable=True),
        sa.Column("answer_date", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column("dont_know", sa.Boolean(), server_default="false", nullable=False),
        sa.Column("answered_by_name", sa.String(length=80), nullable=True),
        sa.Column("answered_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("decided_by", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("decided_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("outcome", sa.String(length=40), nullable=True),
        sa.Column("proposal_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("created_by", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("updated_by", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.CheckConstraint(_in("kind", KINDS), name=op.f("ck_relative_question_questionkind")),
        sa.CheckConstraint(_in("status", STATUSES), name=op.f("ck_relative_question_questionstatus")),
        sa.CheckConstraint(_in("outcome", OUTCOMES), name=op.f("ck_relative_question_questionoutcome")),
        sa.CheckConstraint(
            "about_recipient OR subject_label IS NOT NULL", name=op.f("ck_relative_question_subject_label")
        ),
        sa.ForeignKeyConstraint(
            ["tree_id"], ["tree.id"], name=op.f("fk_relative_question_tree_id_tree"), ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["tree_id", "person_id"],
            ["person.tree_id", "person.id"],
            name=op.f("fk_relative_question_tree_id_person_id_person"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["created_by"],
            ["app_user.id"],
            name=op.f("fk_relative_question_created_by_app_user"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["updated_by"],
            ["app_user.id"],
            name=op.f("fk_relative_question_updated_by_app_user"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_relative_question")),
        sa.UniqueConstraint("tree_id", "id", name="uq_relative_question_tree_id_id"),
        sa.UniqueConstraint("token_hash", name="uq_relative_question_token_hash"),
    )
    op.create_index(op.f("ix_relative_question_tree_id"), TABLE, ["tree_id"])
    op.create_index("ix_relative_question_person", TABLE, ["tree_id", "person_id", "status"])
    _notification_check((*NOTIFICATIONS_BEFORE, "question_answered"))
    for stmt in enable_sql(TABLE):
        op.execute(stmt)
    op.execute(GRANT_APP_ROLE_SQL.format(role=APP_ROLE))


def downgrade() -> None:
    op.execute("DELETE FROM user_notification WHERE kind = 'question_answered'")
    _notification_check(NOTIFICATIONS_BEFORE)
    for stmt in disable_sql(TABLE):
        op.execute(stmt)
    op.drop_table(TABLE)
