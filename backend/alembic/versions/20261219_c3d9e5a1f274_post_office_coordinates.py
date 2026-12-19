"""Post-office coordinates in the India Post reference table (ADR-0038).

Revision ID: c3d9e5a1f274
Revises: a28e1d94c610
"""

import sqlalchemy as sa

from alembic import op

revision = "c3d9e5a1f274"
down_revision = "a28e1d94c610"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # nullable: most offices have a point, some do not; checked against India's bounds at import
    op.add_column("pincode_office", sa.Column("latitude", sa.Numeric(9, 6), nullable=True))
    op.add_column("pincode_office", sa.Column("longitude", sa.Numeric(9, 6), nullable=True))


def downgrade() -> None:
    op.drop_column("pincode_office", "longitude")
    op.drop_column("pincode_office", "latitude")
