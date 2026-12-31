from __future__ import annotations

import datetime as dt
import uuid
from typing import Literal

from pydantic import EmailStr, Field, field_validator

from app.api.schemas import ApiModel


class RegisterIn(ApiModel):
    email: EmailStr
    password: str = Field(min_length=10, max_length=256)
    display_name: str = Field(min_length=1, max_length=200)
    preferred_language: str = Field(default="en", pattern=r"^[a-z]{2}(-[A-Z]{2})?$")
    # Where to continue after the emailed verification link (a same-site path only, e.g. an invitation).
    next: str | None = Field(default=None, max_length=500)
    # The visitor began a tree on the home page before registering (counted in aggregate only).
    from_draft: bool = False

    @field_validator("next")
    @classmethod
    def _same_site_path(cls, v: str | None) -> str | None:
        if v is None or v == "":
            return None
        if not v.startswith("/") or v.startswith("//") or any(c == "\\" or ord(c) < 0x21 for c in v):
            raise ValueError("must be a same-site path")
        return v


class TokenIn(ApiModel):
    token: str = Field(min_length=10, max_length=200)


class EmailIn(ApiModel):
    email: EmailStr


class PasswordResetConfirmIn(ApiModel):
    token: str = Field(min_length=10, max_length=200)
    new_password: str = Field(min_length=10, max_length=256)


class LoginIn(ApiModel):
    email: EmailStr
    password: str = Field(max_length=256)
    mfa_code: str | None = Field(default=None, max_length=10)


class FreshProofIn(ApiModel):
    """Proof that the holder is present: the password, or for an account without an email a code just
    sent to its own number (``POST /auth/phone/confirm-code``, ADR-0043)."""

    password: str | None = Field(default=None, max_length=256)
    phone_challenge: str | None = Field(default=None, max_length=200)
    phone_code: str | None = Field(default=None, max_length=20)

    def proof(self) -> dict[str, str | None]:
        return {
            "password": self.password,
            "phone_challenge": self.phone_challenge,
            "phone_code": self.phone_code,
        }


class PhoneCodeRequestIn(ApiModel):
    phone: str = Field(min_length=4, max_length=40)
    language: str = Field(default="en", pattern=r"^[a-z]{2}(-[A-Z]{2})?$")


class PhoneCodeOut(ApiModel):
    # names this code; only the browser that asked for it can answer it
    challenge: str
    phone_hint: str
    expires_in_seconds: int
    resend_after_seconds: int


class PhoneCodeIn(ApiModel):
    challenge: str = Field(min_length=10, max_length=200)
    code: str = Field(min_length=6, max_length=20)


class PhoneSignInIn(PhoneCodeIn):
    language: str = Field(default="en", pattern=r"^[a-z]{2}(-[A-Z]{2})?$")
    # for a number without an account; ignored when it has one
    display_name: str | None = Field(default=None, max_length=200)
    mfa_code: str | None = Field(default=None, max_length=10)
    # answers to ``phone_recheck_required``: the name on the old account, or "this number is new to me"
    account_name: str | None = Field(default=None, max_length=200)
    new_owner: bool = False
    # the visitor sketched a tree before registering (counted, never the names)
    from_draft: bool = False


class PhoneLinkIn(FreshProofIn):
    phone: str = Field(min_length=4, max_length=40)
    mfa_code: str | None = Field(default=None, max_length=10)


class PhoneUnlinkIn(FreshProofIn):
    mfa_code: str | None = Field(default=None, max_length=10)


class UserOut(ApiModel):
    id: uuid.UUID
    # null for an account made with a mobile number only (ADR-0043)
    email: str | None
    # the account's own sign-in number, masked; null when it has none
    phone_hint: str | None = None
    # the number has not been confirmed for a long time and must be confirmed again before it signs in
    phone_recheck: bool = False
    display_name: str
    preferred_language: str
    # which relationship words this person sees (ADR-0026 §6); separate from the UI language
    kinship_lang: str | None = None
    kinship_region: str | None = None
    created_at: dt.datetime
    mfa_enabled: bool = False
    email_verified: bool = False
    # A temporary password must be replaced before anything else works (POST /auth/password).
    must_change_password: bool = False
    # Whether the personal-data notice still has to be shown (ADR-0054 §2)
    consent_state: Literal["given", "due", "required", "withdrawn"] = "given"
    # The caller's own platform capabilities (ADR-0028 §7), empty while the console is switched off.
    # Only shows or hides the console link; the server checks every console request.
    platform_capabilities: list[str] = []


class StepUpOut(ApiModel):
    step_up_valid_until: dt.datetime


class ProvidersOut(ApiModel):
    google: bool = False
    phone: bool = False


class MfaSetupOut(ApiModel):
    secret: str
    otpauth_uri: str


class MfaCodeIn(ApiModel):
    code: str = Field(min_length=6, max_length=10)


class MfaDisableIn(FreshProofIn):
    code: str = Field(min_length=6, max_length=10)


class SessionOut(ApiModel):
    id: uuid.UUID
    created_at: dt.datetime
    last_seen_at: dt.datetime
    ip: str | None
    user_agent: str | None
    current: bool = False


class PasswordChangeIn(ApiModel):
    current_password: str = Field(max_length=256)
    new_password: str = Field(min_length=10, max_length=256)


class ProfileUpdateIn(ApiModel):
    display_name: str | None = Field(default=None, min_length=1, max_length=200)
    preferred_language: str | None = Field(default=None, pattern=r"^[a-z]{2}(-[A-Z]{2})?$")
