"""Explicit residence markers; imported events remain unclassified.

Revision ID: a28e1d94c610
Revises: e4b8c2d6f913
"""
import sqlalchemy as sa

from alembic import op

revision = "a28e1d94c610"
down_revision = "e4b8c2d6f913"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("event", sa.Column("is_current_residence", sa.Boolean(), nullable=False, server_default=sa.false()))
    op.add_column("event", sa.Column("is_primary_residence", sa.Boolean(), nullable=False, server_default=sa.false()))


def downgrade() -> None:
    op.drop_column("event", "is_primary_residence")
    op.drop_column("event", "is_current_residence")
