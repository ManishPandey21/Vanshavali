"""Personal-data consent, guardian consent and the wording accepted (ADR-0051).

- ``user_consent``: one row per answer, with the exact wording. Accounts made before this migration are
  marked ``predates_notice``: they are asked, never locked out.
- The text of tree statements and claims already accepted is filled in where its hash is known.

Downgrade drops the consent history. Export ``user_consent`` first if any real person has answered.

Revision ID: c4e1b7a90d52
Revises: a2d8e4b7c915
"""

import hashlib

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision = "c4e1b7a90d52"
down_revision = "a2d8e4b7c915"
branch_labels = None
depends_on = None

PURPOSES = ("core", "contact", "birth_details", "community", "photo", "messages")
VERIFICATIONS = ("self", "recorded_parent", "admin_confirmed")

# Every wording ever shown before this migration. Kept here in full: old hashes must stay readable.
EARLIER_TEXTS = (
    (
        "I agree to add my family members' names to this private tree, and I confirm I have their "
        "permission to do so."
    ),
    (
        "मैं अपने परिवार के सदस्यों के नाम इस निजी वंशवृक्ष में जोड़ने के लिए सहमत हूँ, और पुष्टि "
        "करता/करती हूँ कि ऐसा करने के लिए मेरे पास उनकी अनुमति है।"
    ),
    (
        "This profile is about me. I agree that this private family tree may keep my name and the "
        "family details recorded about me, shown only to the people my privacy settings allow. "
        "After my claim is approved I can change those settings, withdraw this consent or ask for "
        "my profile to be erased at any time."
    ),
    (
        "यह प्रोफ़ाइल मेरी है। मैं सहमत हूँ कि यह निजी वंशवृक्ष मेरा नाम और मेरे बारे में दर्ज "
        "पारिवारिक जानकारी रख सकता है, जो केवल उन्हीं लोगों को दिखेगी जिन्हें मेरी गोपनीयता "
        "सेटिंग्स अनुमति देती हैं। मेरा दावा स्वीकृत होने के बाद मैं कभी भी ये सेटिंग्स बदल "
        "सकता/सकती हूँ, यह सहमति वापस ले सकता/सकती हूँ या अपनी प्रोफ़ाइल मिटाने का अनुरोध कर "
        "सकता/सकती हूँ।"
    ),
    (
        "My living relatives are happy for me to add their names and family details to this "
        "private tree. If one of them asks, I will correct or remove their details."
    ),
    (
        "इस निजी वंशवृक्ष में अपने जीवित रिश्तेदारों के नाम और पारिवारिक जानकारी जोड़ने के लिए "
        "मुझे उनकी अनुमति है। उनमें से कोई कहे, तो उनकी जानकारी सुधार दी जाएगी या हटा दी जाएगी।"
    ),
    (
        "This is me. I agree that this private family tree may keep my name and family details, "
        "shown only to the people I allow. I can withdraw this consent or ask for my details to "
        "be erased at any time."
    ),
    (
        "यह मैं हूँ। मैं सहमत हूँ कि यह निजी वंशवृक्ष मेरा नाम और मेरी पारिवारिक जानकारी रखे, और "
        "वह केवल उन्हीं लोगों को दिखे जिन्हें मेरी अनुमति है। यह सहमति कभी भी वापस ली जा सकती है, "
        "और मेरी जानकारी मिटाने का अनुरोध कभी भी किया जा सकता है।"
    ),
    (
        "This is me. I agree that this private family tree may keep my name and family details, "
        "shown only to the people my privacy settings allow. I can withdraw this consent or ask "
        "for my details to be erased at any time."
    ),
    (
        "यह मैं हूँ। मैं सहमत हूँ कि यह निजी वंशवृक्ष मेरा नाम और मेरी पारिवारिक जानकारी रखे, और "
        "वह केवल उन्हीं लोगों को दिखे जिन्हें मेरी गोपनीयता सेटिंग अनुमति देती है। यह सहमति कभी "
        "भी वापस ली जा सकती है, और मेरी जानकारी मिटाने का अनुरोध कभी भी किया जा सकता है।"
    ),
)


def upgrade() -> None:
    op.add_column(
        "app_user",
        sa.Column("predates_notice", sa.Boolean(), server_default="false", nullable=False),
    )
    op.execute("UPDATE app_user SET predates_notice = true")

    op.create_table(
        "user_consent",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("purpose", sa.String(40), nullable=False),
        sa.Column("notice_version", sa.String(40), nullable=False),
        sa.Column("language", sa.String(10), nullable=False),
        sa.Column("wording", sa.Text(), nullable=False),
        sa.Column("wording_sha256", sa.String(64), nullable=False),
        sa.Column("method", sa.String(20), nullable=False),
        sa.Column("granted_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("withdrawn_at", sa.DateTime(timezone=True)),
        sa.Column("superseded_at", sa.DateTime(timezone=True)),
        sa.CheckConstraint(
            "purpose IN ({})".format(", ".join(f"'{p}'" for p in PURPOSES)),
            name=op.f("ck_user_consent_consentpurpose"),
        ),
        sa.ForeignKeyConstraint(
            ["user_id"], ["app_user.id"], name=op.f("fk_user_consent_user_id_app_user"), ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_user_consent")),
    )
    op.create_index("ix_user_consent_user", "user_consent", ["user_id", "purpose", "granted_at"])
    op.create_index(
        "uq_user_consent_active",
        "user_consent",
        ["user_id", "purpose"],
        unique=True,
        postgresql_where=sa.text("withdrawn_at IS NULL AND superseded_at IS NULL"),
    )

    op.add_column("consent_record", sa.Column("statement_version", sa.String(40)))
    op.add_column("consent_record", sa.Column("statement_language", sa.String(10)))
    op.add_column("consent_record", sa.Column("statement_text", sa.Text()))
    op.add_column("consent_record", sa.Column("verification", sa.String(40)))
    op.add_column("consent_record", sa.Column("verified_by", postgresql.UUID(as_uuid=True)))
    op.create_check_constraint(
        op.f("ck_consent_record_consentverification"),
        "consent_record",
        "verification IN ({})".format(", ".join(f"'{v}'" for v in VERIFICATIONS)),
    )
    op.create_foreign_key(
        op.f("fk_consent_record_verified_by_app_user"),
        "consent_record",
        "app_user",
        ["verified_by"],
        ["id"],
        ondelete="SET NULL",
    )
    op.add_column("profile_claim", sa.Column("consent_text", sa.Text()))
    op.drop_constraint(op.f("ck_profile_claim_claimkind"), "profile_claim", type_="check")
    op.create_check_constraint(
        op.f("ck_profile_claim_claimkind"), "profile_claim", "kind IN ('claim', 'removal', 'guardian')"
    )
    op.add_column(
        "profile_claim_invite",
        sa.Column("for_guardian", sa.Boolean(), server_default="false", nullable=False),
    )
    op.add_column("family_data_attestation", sa.Column("statement_text", sa.Text()))

    bind = op.get_bind()
    for text in EARLIER_TEXTS:
        sha = hashlib.sha256(text.encode("utf-8")).hexdigest()
        bind.execute(
            sa.text("UPDATE family_data_attestation SET statement_text = :t WHERE statement_sha256 = :s"),
            {"t": text, "s": sha},
        )
        bind.execute(
            sa.text("UPDATE profile_claim SET consent_text = :t WHERE consent_sha256 = :s"),
            {"t": text, "s": sha},
        )


def downgrade() -> None:
    op.drop_column("family_data_attestation", "statement_text")
    op.execute(
        "DELETE FROM user_notification WHERE subject_id IN "
        "(SELECT id FROM profile_claim WHERE kind = 'guardian')"
    )
    op.execute("DELETE FROM profile_claim WHERE kind = 'guardian'")
    op.execute("DELETE FROM profile_claim_invite WHERE for_guardian")
    op.drop_column("profile_claim_invite", "for_guardian")
    op.drop_constraint(op.f("ck_profile_claim_claimkind"), "profile_claim", type_="check")
    op.create_check_constraint(
        op.f("ck_profile_claim_claimkind"), "profile_claim", "kind IN ('claim', 'removal')"
    )
    op.drop_column("profile_claim", "consent_text")
    op.drop_constraint(op.f("fk_consent_record_verified_by_app_user"), "consent_record", type_="foreignkey")
    op.drop_constraint(op.f("ck_consent_record_consentverification"), "consent_record", type_="check")
    for column in (
        "verified_by",
        "verification",
        "statement_text",
        "statement_language",
        "statement_version",
    ):
        op.drop_column("consent_record", column)
    op.drop_table("user_consent")
    op.drop_column("app_user", "predates_notice")
