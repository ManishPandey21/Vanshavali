"""person.mother_tongue and person.mother_tongue_code (ADR-0041).

The label is kept as chosen or typed; the code names an entry of the ``mother_tongue`` vocabulary
and is NULL for a language entered under "Other". Email and phone entered on the add-person form
are not stored here: they become encrypted contact methods (ADR-0031).

Downgrade: refused while any person has a mother tongue recorded, because older code has nowhere
to keep it. Roll forward, or restore from backup.

Revision ID: e5b8c2d4f017
Revises: c3d9e5a1f274
"""

import sqlalchemy as sa

from alembic import op

revision = "e5b8c2d4f017"
down_revision = "c3d9e5a1f274"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("person", sa.Column("mother_tongue", sa.String(120), nullable=True))
    op.add_column("person", sa.Column("mother_tongue_code", sa.String(80), nullable=True))
    op.create_check_constraint(
        op.f("ck_person_mother_tongue_label"),
        "person",
        "mother_tongue_code IS NULL OR mother_tongue IS NOT NULL",
    )


def downgrade() -> None:
    count = op.get_bind().execute(sa.text("SELECT count(*) FROM person WHERE mother_tongue IS NOT NULL")).scalar()
    if count:
        raise RuntimeError(
            f"lossy downgrade refused: {count} person record(s) have a mother tongue recorded that "
            "the previous schema cannot keep. Roll forward or restore from backup."
        )
    op.drop_constraint(op.f("ck_person_mother_tongue_label"), "person", type_="check")
    op.drop_column("person", "mother_tongue_code")
    op.drop_column("person", "mother_tongue")
