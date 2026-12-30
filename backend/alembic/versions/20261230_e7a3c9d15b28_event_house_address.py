"""A house address on a life event (ADR-0056).

``event.address_id`` links an event to one of its principal's ``person_address`` rows. Removing the
address clears the link; the address itself stays on the person's Addresses tab.

Downgrade drops the column and so forgets which address each event was linked to; the addresses
themselves are untouched.

Revision ID: e7a3c9d15b28
Revises: c4e1b7a90d52
"""

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision = "e7a3c9d15b28"
down_revision = "c4e1b7a90d52"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("event", sa.Column("address_id", postgresql.UUID(as_uuid=True), nullable=True))
    op.create_foreign_key(
        op.f("fk_event_address"),
        "event",
        "person_address",
        ["tree_id", "address_id"],
        ["tree_id", "id"],
        ondelete="SET NULL (address_id)",
    )
    op.create_index(
        "ix_event_address",
        "event",
        ["tree_id", "address_id"],
        postgresql_where=sa.text("address_id IS NOT NULL"),
    )


def downgrade() -> None:
    op.drop_index("ix_event_address", table_name="event")
    op.drop_constraint(op.f("fk_event_address"), "event", type_="foreignkey")
    op.drop_column("event", "address_id")
