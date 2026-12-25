"""Phone sign-in (ADR-0043): user_phone, phone_code, and app_user.email becomes nullable.

Existing accounts are unchanged. Downgrade: refused while any account has no email address or any
account has a sign-in number, because older code would lock those people out. Roll forward, or
restore from backup.

Revision ID: f3a7b1c9d043
Revises: f4a7c1d9e263
"""

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision = "f3a7b1c9d043"
down_revision = "f4a7c1d9e263"
branch_labels = None
depends_on = None


def _user_fk(table: str) -> sa.ForeignKeyConstraint:
    return sa.ForeignKeyConstraint(
        ["user_id"], ["app_user.id"], name=op.f(f"fk_{table}_user_id_app_user"), ondelete="CASCADE"
    )


def upgrade() -> None:
    op.alter_column("app_user", "email", existing_type=sa.String(320), nullable=True)
    op.create_check_constraint(
        op.f("ck_app_user_verified_email"), "app_user", "email IS NOT NULL OR email_verified_at IS NULL"
    )
    op.create_table(
        "user_phone",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("phone_enc", sa.String(400), nullable=False),
        sa.Column("phone_lookup", sa.String(64), nullable=False),
        sa.Column("phone_hint", sa.String(20), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("confirmed_at", sa.DateTime(timezone=True), nullable=False),
        _user_fk("user_phone"),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_user_phone")),
        sa.UniqueConstraint("user_id", name=op.f("uq_user_phone_user_id")),
        sa.UniqueConstraint("phone_lookup", name=op.f("uq_user_phone_phone_lookup")),
    )
    op.create_table(
        "phone_code",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column(
            "purpose",
            sa.Enum(
                "sign_in",
                "link",
                "confirm",
                name="phone_code_purpose",
                native_enum=False,
                create_constraint=True,
                length=40,
            ),
            nullable=False,
        ),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("challenge_hash", sa.String(64), nullable=False),
        sa.Column("phone_enc", sa.String(400), nullable=False),
        sa.Column("phone_lookup", sa.String(64), nullable=False),
        sa.Column("code_hash", sa.String(64), nullable=False),
        sa.Column("attempts", sa.Integer(), server_default="0", nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("used_at", sa.DateTime(timezone=True), nullable=True),
        _user_fk("phone_code"),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_phone_code")),
        sa.UniqueConstraint("challenge_hash", name=op.f("uq_phone_code_challenge_hash")),
    )
    op.create_index(op.f("ix_phone_code_user_id"), "phone_code", ["user_id"])
    op.create_index(op.f("ix_phone_code_expires_at"), "phone_code", ["expires_at"])
    op.create_index("ix_phone_code_lookup_created", "phone_code", ["phone_lookup", "created_at"])


def downgrade() -> None:
    bind = op.get_bind()
    no_email = bind.execute(sa.text("SELECT count(*) FROM app_user WHERE email IS NULL")).scalar()
    phones = bind.execute(sa.text("SELECT count(*) FROM user_phone")).scalar()
    if no_email or phones:
        raise RuntimeError(
            f"lossy downgrade refused: {no_email} account(s) have no email address and {phones} sign in "
            "with a phone number, which the previous schema cannot keep. Roll forward or restore from "
            "backup."
        )
    op.drop_table("phone_code")
    op.drop_table("user_phone")
    op.drop_constraint(op.f("ck_app_user_verified_email"), "app_user", type_="check")
    op.alter_column("app_user", "email", existing_type=sa.String(320), nullable=False)
