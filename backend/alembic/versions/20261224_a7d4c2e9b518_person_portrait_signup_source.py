"""person.portrait_document_id (ADR-0042) and app_user.signup_source

The portrait is a reference to an ordinary photo in the vault, never a copy: the photo's own
audience decides who sees it. ``signup_source`` records only that an account began from the
no-sign-up tree on the home page ("draft"); it is counted in aggregate, never shown per person.

Downgrade: both columns are dropped. The photos themselves are untouched; the choice of which
photo is a person's portrait is lost.

Revision ID: a7d4c2e9b518
Revises: e5b8c2d4f017
Create Date: 2026-12-24
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "a7d4c2e9b518"
down_revision: str | None = "e5b8c2d4f017"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_FK = "fk_person_tree_id_portrait_document_id_document"


def upgrade() -> None:
    op.add_column("person", sa.Column("portrait_document_id", postgresql.UUID(as_uuid=True), nullable=True))
    op.create_foreign_key(
        _FK,
        "person",
        "document",
        ["tree_id", "portrait_document_id"],
        ["tree_id", "id"],
        ondelete="SET NULL (portrait_document_id)",
    )
    op.create_index(
        "ix_person_portrait",
        "person",
        ["tree_id", "portrait_document_id"],
        postgresql_where=sa.text("portrait_document_id IS NOT NULL"),
    )
    op.add_column("app_user", sa.Column("signup_source", sa.String(20), nullable=True))


def downgrade() -> None:
    op.drop_column("app_user", "signup_source")
    op.drop_index("ix_person_portrait", table_name="person")
    op.drop_constraint(_FK, "person", type_="foreignkey")
    op.drop_column("person", "portrait_document_id")
