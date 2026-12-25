"""document.transcript and document_link.tag_x/y/w/h (ADR-0045).

A transcript is typed by a person and versioned with the recording's other metadata. A mark says
where a linked person is in a photo, as fractions of the upright image; it is placed by hand. Both
tables already carry the tree-isolation policy, so no row-level security change is needed.

Downgrade: refused while any transcript (current or in a metadata version) or mark exists, because
older code has nowhere to keep them. Roll forward, or restore from backup.

Revision ID: d2e7f4a9c613
Revises: a7d4c2e9b518
"""

import sqlalchemy as sa

from alembic import op

revision = "d2e7f4a9c613"
down_revision = "a7d4c2e9b518"
branch_labels = None
depends_on = None

TAG_CHECK_SQL = (
    "(tag_x IS NULL AND tag_y IS NULL AND tag_w IS NULL AND tag_h IS NULL) OR "
    "(target_type = 'person' AND tag_x IS NOT NULL AND tag_y IS NOT NULL "
    "AND (tag_w IS NULL) = (tag_h IS NULL) "
    "AND tag_x >= 0 AND tag_y >= 0 "
    "AND coalesce(tag_w, 1) > 0 AND coalesce(tag_h, 1) > 0 "
    "AND tag_x + coalesce(tag_w, 0) <= 1.000001 AND tag_y + coalesce(tag_h, 0) <= 1.000001)"
)
TAG_COLUMNS = ("tag_x", "tag_y", "tag_w", "tag_h")


def upgrade() -> None:
    op.add_column("document", sa.Column("transcript", sa.Text(), nullable=True))
    for name in TAG_COLUMNS:
        op.add_column("document_link", sa.Column(name, sa.Float(), nullable=True))
    op.create_check_constraint(op.f("ck_document_link_tag_position"), "document_link", TAG_CHECK_SQL)


def downgrade() -> None:
    bind = op.get_bind()
    transcripts = bind.execute(
        sa.text(
            "SELECT count(*) FROM document d WHERE d.transcript IS NOT NULL OR EXISTS (SELECT 1 FROM "
            "document_metadata_version v WHERE v.document_id = d.id AND v.snapshot->>'transcript' IS NOT NULL)"
        )
    ).scalar()
    marks = bind.execute(sa.text("SELECT count(*) FROM document_link WHERE tag_x IS NOT NULL")).scalar()
    if transcripts or marks:
        raise RuntimeError(
            f"lossy downgrade refused: {transcripts} recording(s) with a transcript and {marks} name(s) "
            "marked on photos that the previous schema cannot keep. Roll forward or restore from backup."
        )
    op.drop_constraint(op.f("ck_document_link_tag_position"), "document_link", type_="check")
    for name in reversed(TAG_COLUMNS):
        op.drop_column("document_link", name)
    op.drop_column("document", "transcript")
