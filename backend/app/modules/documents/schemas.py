from __future__ import annotations

import datetime as dt
import uuid
from typing import Any

from pydantic import Field, model_validator

from app.api.schemas import ApiModel
from app.core.dates import GenealogicalDate
from app.models.enums import (
    DocumentCategory,
    DocumentLinkTarget,
    ProcessingStatus,
    RecordPrivacyLevel,
    ScanStatus,
    StorageClass,
)


class DocumentLinkIn(ApiModel):
    target_type: DocumentLinkTarget
    target_id: uuid.UUID
    note: str | None = Field(default=None, max_length=300)


class DocumentLinkOut(ApiModel):
    id: uuid.UUID
    target_type: DocumentLinkTarget
    target_id: uuid.UUID
    note: str | None
    created_at: dt.datetime


class PhotoPosition(ApiModel):
    """Where someone is in a photo, placed by hand (ADR-0045): fractions of the upright image.

    ``x``,``y`` alone mark a point; with ``w`` and ``h`` they are the top left corner of a box.
    """

    x: float = Field(ge=0, le=1, allow_inf_nan=False)
    y: float = Field(ge=0, le=1, allow_inf_nan=False)
    w: float | None = Field(default=None, gt=0, le=1, allow_inf_nan=False)
    h: float | None = Field(default=None, gt=0, le=1, allow_inf_nan=False)

    @model_validator(mode="after")
    def _inside(self) -> PhotoPosition:
        if (self.w is None) != (self.h is None):
            raise ValueError("Give both the width and the height, or neither")
        if self.x + (self.w or 0) > 1.000001 or self.y + (self.h or 0) > 1.000001:
            raise ValueError("The mark must be inside the photo")
        return self


class PhotoPositionIn(ApiModel):
    position: PhotoPosition | None = Field(description="null takes the mark off; the person stays linked")


class PhotoPersonOut(ApiModel):
    """Someone linked to a photo, for viewers who may see that person."""

    link_id: uuid.UUID
    person_id: uuid.UUID
    display_name: str
    position: PhotoPosition | None = None


class DocumentOut(ApiModel):
    id: uuid.UUID
    category: DocumentCategory
    storage_class: StorageClass
    title: str
    description: str | None
    original_filename: str
    mime_type: str
    size_bytes: int
    checksum_sha256: str
    document_date: dict[str, Any] | None
    language: str | None
    script: str | None
    issuing_authority: str | None
    privacy_level: RecordPrivacyLevel
    audience_branch_id: uuid.UUID | None = None
    allow_download: bool = True
    scan_status: ScanStatus
    page_count: int | None
    ocr_status: ProcessingStatus
    extraction_status: ProcessingStatus
    preview_status: ProcessingStatus
    metadata_version: int
    created_by: uuid.UUID | None
    created_at: dt.datetime
    updated_at: dt.datetime
    deleted_at: dt.datetime | None
    links: list[DocumentLinkOut] = []
    can_access_content: bool = False  # thumbnail, preview, playback, OCR text
    can_download: bool = False  # the original file and exports (ADR-0027 §4)
    is_owner: bool = False
    can_edit_sharing: bool = False
    # false on a private record for anyone but its owner: they may read, never change (ADR-0027 §10)
    can_change: bool = True
    # may edit the title, description, transcript and the names marked on a photo (ADR-0045)
    can_edit_details: bool = False
    transcript: str | None = None  # typed by a person; null without access to the content
    variants: list[str] = []  # variants the viewer may fetch: original, preview, thumbnail, stream
    has_ocr_text: bool = False
    pending_proposals: int = 0


class DocumentUpdate(ApiModel):
    """Metadata edit. Every change snapshots the previous metadata; original bytes never change."""

    title: str | None = Field(default=None, min_length=1, max_length=400)
    description: str | None = Field(default=None, max_length=20000)
    category: DocumentCategory | None = None
    privacy_level: RecordPrivacyLevel | None = None
    document_date: GenealogicalDate | None = None
    language: str | None = Field(default=None, max_length=16)
    script: str | None = Field(default=None, max_length=20)
    issuing_authority: str | None = Field(default=None, max_length=300)
    transcript: str | None = Field(default=None, max_length=100_000, description="audio and video only")


class MetadataVersionOut(ApiModel):
    version: int
    snapshot: dict[str, Any]
    created_by: uuid.UUID | None
    created_at: dt.datetime
    current: bool = False


class DownloadUrlOut(ApiModel):
    url: str
    expires_at: dt.datetime
    variant: str


# Visibility & Sharing schemas are shared by every record type (ADR-0027); re-exported here.
from app.modules.sharing.schemas import (  # noqa: E402
    SharingAccess,
    SharingCeilingOut,
    SharingMemberIn,
    SharingMemberOut,
    SharingOut,
    SharingUpdate,
)

__all__ = [
    "SharingAccess",
    "SharingCeilingOut",
    "SharingMemberIn",
    "SharingMemberOut",
    "SharingOut",
    "SharingUpdate",
]
