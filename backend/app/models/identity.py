from __future__ import annotations

import datetime as dt
import uuid
from enum import StrEnum

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.core.ids import uuid7
from app.models.base import Base, enum_column


class User(Base):
    __tablename__ = "app_user"
    __table_args__ = (
        CheckConstraint("email IS NOT NULL OR email_verified_at IS NULL", name="verified_email"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid7)
    # NULL for an account made with a mobile number only (ADR-0043)
    email: Mapped[str | None] = mapped_column(String(320), unique=True)
    password_hash: Mapped[str] = mapped_column(String(255))
    display_name: Mapped[str] = mapped_column(String(200))
    preferred_language: Mapped[str] = mapped_column(String(16), default="en", server_default="en")
    # which kinship words this person sees (ADR-0026 §6); separate from the UI language
    kinship_lang: Mapped[str | None] = mapped_column(String(16))
    kinship_region: Mapped[str | None] = mapped_column(String(40))
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, server_default="true")
    is_system_admin: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    created_at: Mapped[dt.datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    password_changed_at: Mapped[dt.datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    # TOTP secret, encrypted with the SYSTEM data key; MFA is active only when mfa_enabled_at is set.
    mfa_secret_enc: Mapped[str | None] = mapped_column(String(400))
    mfa_enabled_at: Mapped[dt.datetime | None] = mapped_column(DateTime(timezone=True))
    # Set when the user proves control of the mailbox (verification link or password reset).
    # Sign-in and invitation acceptance require it (ADR-0005).
    email_verified_at: Mapped[dt.datetime | None] = mapped_column(DateTime(timezone=True))
    # Set for accounts created with a temporary password (dev/demo seeding). While set, the session
    # may only change the password or sign out; everything else answers 403 password_change_required.
    must_change_password: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    # "draft" when the account began from the no-sign-up tree on the home page. Counted in aggregate
    # only (app.cli.metrics); never shown for a person.
    signup_source: Mapped[str | None] = mapped_column(String(20))
    # The account existed before the personal-data notice: it is asked, not stopped (ADR-0054 §2).
    predates_notice: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")

    @property
    def can_hold_session(self) -> bool:
        """Active, and the sign-in address is proven. An account without an email exists only because
        its phone number was proven (ADR-0043); one with an email must have confirmed it (ADR-0005)."""
        return self.is_active and (self.email is None or self.email_verified_at is not None)


class ExternalIdentity(Base):
    """A sign-in identity from an external OpenID Connect provider, linked to one account (ADR-0012).

    Matched by the provider's stable subject id, never by email: an email is only used once, to link
    a new identity to an existing account under the rules in ADR-0012.
    """

    __tablename__ = "external_identity"
    __table_args__ = (UniqueConstraint("provider", "subject"),)

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid7)
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("app_user.id", ondelete="CASCADE"), index=True
    )
    provider: Mapped[str] = mapped_column(String(32))
    subject: Mapped[str] = mapped_column(String(255))
    email_at_link: Mapped[str] = mapped_column(String(320))
    created_at: Mapped[dt.datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    last_used_at: Mapped[dt.datetime | None] = mapped_column(DateTime(timezone=True))


class UserSession(Base):
    __tablename__ = "user_session"
    __table_args__ = (Index("ix_user_session_user_active", "user_id", "revoked_at"),)

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid7)
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("app_user.id", ondelete="CASCADE")
    )
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    created_at: Mapped[dt.datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    last_seen_at: Mapped[dt.datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    idle_expires_at: Mapped[dt.datetime] = mapped_column(DateTime(timezone=True))
    absolute_expires_at: Mapped[dt.datetime] = mapped_column(DateTime(timezone=True))
    revoked_at: Mapped[dt.datetime | None] = mapped_column(DateTime(timezone=True))
    ip: Mapped[str | None] = mapped_column(String(64))
    user_agent: Mapped[str | None] = mapped_column(String(400))
    # ADR-0028 §7: set only when this session was opened with password + TOTP (never by Google or
    # an email link), and when the holder last re-entered a TOTP code (step-up). Platform
    # capabilities check both on every request; nothing else reads them.
    mfa_verified_at: Mapped[dt.datetime | None] = mapped_column(DateTime(timezone=True))
    mfa_step_up_at: Mapped[dt.datetime | None] = mapped_column(DateTime(timezone=True))


class AuthTokenPurpose(StrEnum):
    VERIFY_EMAIL = "verify_email"
    PASSWORD_RESET = "password_reset"  # noqa: S105 - enum label, not a secret


class AuthToken(Base):
    """Single-use emailed token (verification, password reset). Only the SHA-256 is stored."""

    __tablename__ = "auth_token"
    __table_args__ = (Index("ix_auth_token_user_purpose", "user_id", "purpose"),)

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid7)
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("app_user.id", ondelete="CASCADE")
    )
    purpose: Mapped[AuthTokenPurpose] = mapped_column(enum_column(AuthTokenPurpose, "auth_token_purpose"))
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    expires_at: Mapped[dt.datetime] = mapped_column(DateTime(timezone=True))
    used_at: Mapped[dt.datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[dt.datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class UserPhone(Base):
    """The mobile number an account signs in with (ADR-0043). One per account, one account per number."""

    __tablename__ = "user_phone"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid7)
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("app_user.id", ondelete="CASCADE"), unique=True
    )
    phone_enc: Mapped[str] = mapped_column(String(400))
    phone_lookup: Mapped[str] = mapped_column(String(64), unique=True)  # keyed HMAC, never a plain hash
    phone_hint: Mapped[str] = mapped_column(String(20))
    created_at: Mapped[dt.datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    # last time a code sent to the number was entered; an old one means the number may have changed hands
    confirmed_at: Mapped[dt.datetime] = mapped_column(DateTime(timezone=True))


class PhoneCodePurpose(StrEnum):
    SIGN_IN = "sign_in"  # sign in or register
    LINK = "link"  # add or replace the number on ``user_id``
    CONFIRM = "confirm"  # fresh proof by the holder of ``user_id`` (accounts without a password)


class PhoneCode(Base):
    """A one-time code sent to a phone (ADR-0043). Only keyed hashes of the code and number are searchable."""

    __tablename__ = "phone_code"
    __table_args__ = (Index("ix_phone_code_lookup_created", "phone_lookup", "created_at"),)

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid7)
    purpose: Mapped[PhoneCodePurpose] = mapped_column(enum_column(PhoneCodePurpose, "phone_code_purpose"))
    user_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("app_user.id", ondelete="CASCADE"), index=True
    )
    challenge_hash: Mapped[str] = mapped_column(String(64), unique=True)
    phone_enc: Mapped[str] = mapped_column(String(400))
    phone_lookup: Mapped[str] = mapped_column(String(64))
    code_hash: Mapped[str] = mapped_column(String(64))
    attempts: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    created_at: Mapped[dt.datetime] = mapped_column(DateTime(timezone=True))
    expires_at: Mapped[dt.datetime] = mapped_column(DateTime(timezone=True), index=True)
    used_at: Mapped[dt.datetime | None] = mapped_column(DateTime(timezone=True))


class PlatformCapability(StrEnum):
    """Platform permissions held outside any family tree (ADR-0028 §7). Deny by default."""

    MASTER_DATA_ADMIN = "master_data.admin"
    # look, never change: the system administration area (ADR-0057)
    SYSTEM_READ = "system.read"


class PlatformCapabilityGrant(Base):
    """One named person holding one platform capability (ADR-0028 §7).

    Written only by the operator CLI as the schema owner; read-only to the application role
    (``READ_ONLY_TABLES``), so nothing reachable from the API can grant a capability. Grants are
    never deleted: revocation sets ``revoked_at`` and keeps the record.
    """

    __tablename__ = "platform_capability_grant"
    __table_args__ = (
        Index(
            "uq_platform_capability_grant_active",
            "user_id",
            "capability",
            unique=True,
            postgresql_where=text("revoked_at IS NULL"),
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid7)
    # RESTRICT: accounts are anonymised on closure, never deleted, so the grant history stays whole
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("app_user.id", ondelete="RESTRICT"), index=True
    )
    capability: Mapped[PlatformCapability] = mapped_column(enum_column(PlatformCapability))
    # the person behind the account (named accounts only) and why they hold it
    holder_name: Mapped[str] = mapped_column(String(200))
    reason: Mapped[str] = mapped_column(Text)
    # the operator who ran the CLI (free text: the CLI runs on the server, outside any web session)
    granted_by: Mapped[str] = mapped_column(String(200))
    granted_at: Mapped[dt.datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    revoked_at: Mapped[dt.datetime | None] = mapped_column(DateTime(timezone=True))
    revoked_by: Mapped[str | None] = mapped_column(String(200))
    revoke_reason: Mapped[str | None] = mapped_column(Text)
