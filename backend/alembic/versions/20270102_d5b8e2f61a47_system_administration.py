"""system administration: the system.read capability and daily table counts

Revision ID: d5b8e2f61a47
Revises: e7a3c9d15b28
Create Date: 2027-01-02

ADR-0057. ``platform_capability_grant`` accepts ``system.read``. ``platform_table_count`` keeps how
many rows each table had each day; only ``platform_count_tables()`` writes it, running as the schema
owner because row-level security hides every family's rows from the application role. The function
takes no argument and returns only how many tables it counted.

The downgrade drops the function and the counts, and deletes ``system.read`` grants: the older code
does not know that capability. Their audit entries remain.
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op
from app.models.platform import COUNT_TABLES_PRIVATE_SQL, COUNT_TABLES_SQL
from app.models.rls import GRANT_APP_ROLE_SQL

revision: str = "d5b8e2f61a47"
down_revision: str | None = "e7a3c9d15b28"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

APP_ROLE = "vanshavali_app"
CHECK = "ck_platform_capability_grant_platformcapability"


def _allow(*capabilities: str) -> None:
    op.drop_constraint(op.f(CHECK), "platform_capability_grant", type_="check")
    values = ", ".join(f"'{c}'" for c in capabilities)
    op.create_check_constraint(op.f(CHECK), "platform_capability_grant", f"capability IN ({values})")


def upgrade() -> None:
    _allow("master_data.admin", "system.read")
    op.create_table(
        "platform_table_count",
        sa.Column("day", sa.Date(), nullable=False),
        sa.Column("table_name", sa.String(length=63), nullable=False),
        sa.Column("row_count", sa.BigInteger(), nullable=False),
        sa.PrimaryKeyConstraint("day", "table_name", name=op.f("pk_platform_table_count")),
    )
    op.execute(COUNT_TABLES_SQL)
    op.execute(COUNT_TABLES_PRIVATE_SQL)
    # the application role may read the counts and run the count, and nothing else here
    op.execute(GRANT_APP_ROLE_SQL.format(role=APP_ROLE))


def downgrade() -> None:
    op.execute("DROP FUNCTION IF EXISTS public.platform_count_tables()")
    op.drop_table("platform_table_count")
    op.execute("DELETE FROM platform_capability_grant WHERE capability = 'system.read'")
    _allow("master_data.admin")
