"""Exports that always end, know who is in them, and expire (ADR-0051, ADR-0052).

``render_job`` gains a quality, a heartbeat, an expiry date, counts of what was left out, and the
``withdrawn`` status. ``render_subject`` lists the people, events and documents an export shows.
``render_usage`` counts accepted requests, so deleting an export no longer resets a quota.

Existing exports keep working: they expire 90 days after they were made, today's requests are
copied into the usage count, and ``subjects_recorded`` stays false, so a permanent deletion in the
tree withdraws them (nobody knows who they show).

Downgrade: the two tables and the new columns go. Withdrawn exports become failed ones; their files
are already deleted and do not come back.

Revision ID: b5e1c7a9d204
Revises: a2d8e4b7c915
"""

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op
from app.models.rls import disable_sql, enable_sql

revision = "b5e1c7a9d204"
down_revision = "a2d8e4b7c915"
branch_labels = None
depends_on = None

STATUS = "ck_render_job_renderstatus"
BEFORE = ("queued", "running", "succeeded", "failed", "cancelled")


def _status(values: tuple[str, ...]) -> None:
    op.drop_constraint(op.f(STATUS), "render_job", type_="check")
    op.create_check_constraint(
        op.f(STATUS), "render_job", "status IN ({})".format(", ".join(f"'{v}'" for v in values))
    )


def _audit_columns() -> list[sa.Column]:
    return [
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("tree_id", sa.UUID(), nullable=False),
        sa.Column("created_by", sa.UUID(), nullable=True),
        sa.Column("updated_by", sa.UUID(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
    ]


def _audit_constraints(table: str) -> list[sa.Constraint]:
    return [
        sa.PrimaryKeyConstraint("id", name=op.f(f"pk_{table}")),
        sa.UniqueConstraint("tree_id", "id", name=f"uq_{table}_tree_id_id"),
        sa.ForeignKeyConstraint(
            ["tree_id"], ["tree.id"], name=op.f(f"fk_{table}_tree_id_tree"), ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["created_by"], ["app_user.id"], name=op.f(f"fk_{table}_created_by_app_user"), ondelete="SET NULL"
        ),
        sa.ForeignKeyConstraint(
            ["updated_by"], ["app_user.id"], name=op.f(f"fk_{table}_updated_by_app_user"), ondelete="SET NULL"
        ),
    ]


def upgrade() -> None:
    op.add_column("render_job", sa.Column("quality", sa.String(40), server_default="hd", nullable=False))
    op.create_check_constraint(
        op.f("ck_render_job_renderquality"), "render_job", "quality IN ('hd', 'full_hd', 'uhd')"
    )
    op.add_column("render_job", sa.Column("heartbeat_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("render_job", sa.Column("expires_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column(
        "render_job",
        sa.Column("notes", postgresql.JSONB(astext_type=sa.Text()), server_default="{}", nullable=False),
    )
    op.add_column(
        "render_job", sa.Column("subjects_recorded", sa.Boolean(), server_default="false", nullable=False)
    )
    op.create_index("ix_render_job_expires", "render_job", ["tree_id", "expires_at"])
    _status((*BEFORE, "withdrawn"))
    op.execute(
        "UPDATE render_job SET expires_at = coalesce(finished_at, created_at) + interval '90 days' "
        "WHERE status = 'succeeded'"
    )

    op.create_table(
        "render_subject",
        *_audit_columns(),
        sa.Column("job_id", sa.UUID(), nullable=False),
        sa.Column("kind", sa.String(40), nullable=False),
        sa.Column("subject_id", sa.UUID(), nullable=False),
        sa.Column("shown", postgresql.ARRAY(sa.String(20)), server_default="{}", nullable=False),
        sa.CheckConstraint(
            "kind IN ('person', 'event', 'document')", name=op.f("ck_render_subject_rendersubjectkind")
        ),
        sa.ForeignKeyConstraint(
            ["tree_id", "job_id"],
            ["render_job.tree_id", "render_job.id"],
            name=op.f("fk_render_subject_tree_id_job_id_render_job"),
            ondelete="CASCADE",
        ),
        *_audit_constraints("render_subject"),
    )
    op.create_index(op.f("ix_render_subject_tree_id"), "render_subject", ["tree_id"])
    op.create_index(op.f("ix_render_subject_job_id"), "render_subject", ["job_id"])
    op.create_index("ix_render_subject_subject", "render_subject", ["tree_id", "kind", "subject_id"])

    op.create_table(
        "render_usage",
        *_audit_columns(),
        sa.Column("user_id", sa.UUID(), nullable=True),
        sa.Column("output", sa.String(40), nullable=False),
        sa.CheckConstraint("output IN ('poster', 'mp4')", name=op.f("ck_render_usage_renderoutput")),
        sa.ForeignKeyConstraint(
            ["user_id"], ["app_user.id"], name=op.f("fk_render_usage_user_id_app_user"), ondelete="SET NULL"
        ),
        *_audit_constraints("render_usage"),
    )
    op.create_index(op.f("ix_render_usage_tree_id"), "render_usage", ["tree_id"])
    op.create_index("ix_render_usage_recent", "render_usage", ["tree_id", "created_at"])
    op.execute(
        "INSERT INTO render_usage (id, tree_id, user_id, output, created_at) "
        "SELECT gen_random_uuid(), tree_id, requested_by, output, created_at FROM render_job "
        "WHERE created_at >= now() - interval '1 day'"
    )
    for table in ("render_subject", "render_usage"):
        for sql in enable_sql(table):
            op.execute(sql)


def downgrade() -> None:
    for table in ("render_usage", "render_subject"):
        for sql in disable_sql(table):
            op.execute(sql)
        op.drop_table(table)
    op.execute("UPDATE render_job SET status = 'failed', error_code = 'withdrawn' WHERE status = 'withdrawn'")
    _status(BEFORE)
    op.drop_index("ix_render_job_expires", table_name="render_job")
    op.drop_constraint(op.f("ck_render_job_renderquality"), "render_job", type_="check")
    for column in ("subjects_recorded", "notes", "expires_at", "heartbeat_at", "quality"):
        op.drop_column("render_job", column)
