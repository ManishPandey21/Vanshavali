from __future__ import annotations

import datetime as dt
import uuid
from typing import Any

from pydantic import EmailStr, Field

from app.api.schemas import ApiModel
from app.models.enums import (
    GrantPermission,
    GrantResource,
    NominationStatus,
    PrivacyLevel,
    PublicMode,
    ReviewPolicy,
    Role,
)


class TreeCreate(ApiModel):
    name: str = Field(min_length=1, max_length=200)
    description: str | None = Field(default=None, max_length=5000)


class TreeUpdate(ApiModel):
    name: str | None = Field(default=None, min_length=1, max_length=200)
    description: str | None = Field(default=None, max_length=5000)
    public_mode: PublicMode | None = None
    default_person_privacy: PrivacyLevel | None = None
    # the tree's default relationship words (ADR-0026 §6); null = the reader's UI language
    kinship_lang: str | None = Field(default=None, pattern=r"^[a-z]{2,3}$")
    kinship_region: str | None = Field(default=None, pattern=r"^[a-z_]{1,40}$")


class TreeOut(ApiModel):
    id: uuid.UUID
    name: str
    description: str | None
    slug: str
    public_mode: PublicMode
    default_person_privacy: PrivacyLevel
    # which changes need family review (ADR-0021 §1)
    review_policy: ReviewPolicy = ReviewPolicy.OFF
    kinship_lang: str | None = None
    kinship_region: str | None = None
    created_at: dt.datetime
    my_roles: list[Role] = []
    my_permissions: list[str] = []
    # roles this member may give or take away (owner: all; family admin: all but owner and family
    # admin; branch admin: contributor, researcher, viewer); the server re-checks every change
    my_grantable_roles: list[Role] = []
    my_branch_id: uuid.UUID | None = None
    my_linked_person_id: uuid.UUID | None = None


class MemberOut(ApiModel):
    id: uuid.UUID
    user_id: uuid.UUID
    email: str
    display_name: str
    roles: list[Role]
    branch_id: uuid.UUID | None
    linked_person_id: uuid.UUID | None
    created_at: dt.datetime
    # whether the caller may change or remove this membership (only roles it could grant)
    can_manage: bool = False


class MemberUpdate(ApiModel):
    roles: list[Role] | None = Field(default=None, min_length=1)
    branch_id: uuid.UUID | None = None
    linked_person_id: uuid.UUID | None = None
    clear_branch: bool = False
    clear_linked_person: bool = False


class InvitationCreate(ApiModel):
    email: EmailStr
    roles: list[Role] = Field(min_length=1)
    branch_id: uuid.UUID | None = None
    send_email: bool = True


class InvitationRenew(ApiModel):
    # false: only make a new link to copy or share
    send_email: bool = True


class InvitationOut(ApiModel):
    id: uuid.UUID
    email: str
    roles: list[Role]
    branch_id: uuid.UUID | None
    expires_at: dt.datetime
    accepted_at: dt.datetime | None
    revoked_at: dt.datetime | None
    created_at: dt.datetime
    # Only returned when the link is made (creating or renewing it): the server keeps a hash of it.
    invite_url: str | None = None
    token: str | None = None


class InvitationPreview(ApiModel):
    tree_id: uuid.UUID
    tree_name: str
    roles: list[Role]
    email: str
    expired: bool


class GrantCreate(ApiModel):
    user_id: uuid.UUID
    resource_type: GrantResource
    resource_id: uuid.UUID
    permission: GrantPermission
    expires_at: dt.datetime | None = None


class GrantOut(ApiModel):
    id: uuid.UUID
    user_id: uuid.UUID
    membership_id: uuid.UUID
    resource_type: GrantResource
    resource_id: uuid.UUID
    permission: GrantPermission
    expires_at: dt.datetime | None
    granted_at: dt.datetime


class AuditPersonOut(ApiModel):
    id: uuid.UUID
    display_name: str
    removed: bool = False  # in "Removed people": has no profile page to open


class AuditEventOut(ApiModel):
    id: uuid.UUID
    actor_user_id: uuid.UUID | None
    actor_name: str | None = None
    action: str
    target_type: str | None
    target_id: uuid.UUID | None
    summary: str | None
    details: dict[str, Any]
    # who the entry is about, by name; only people the reader may see (never stored in the log)
    people: list[AuditPersonOut] = []
    created_at: dt.datetime


# ---- Family Admin nominations (ADR-0006 amendment of 9 Nov 2026) ----
class NominationCreate(ApiModel):
    membership_id: uuid.UUID
    reason: str = Field(min_length=1, max_length=500)


class NominationApprove(ApiModel):
    # required when the nominee is branch-scoped: approval makes them a whole-tree family admin
    clear_branch: bool = False


class NominationOut(ApiModel):
    id: uuid.UUID
    nominee_membership_id: uuid.UUID | None
    nominee_name: str
    nominator_name: str
    reason: str  # empty once closed
    status: NominationStatus
    created_at: dt.datetime
    expires_at: dt.datetime
    nominee_accepted: bool
    nominee_branch_scoped: bool
    is_mine: bool  # the caller is the nominee
    can_accept: bool
    can_decline: bool
    can_decide: bool  # the caller is an owner
    can_withdraw: bool  # the caller made it
