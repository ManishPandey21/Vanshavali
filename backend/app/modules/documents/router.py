from __future__ import annotations

import re
import uuid
from typing import Annotated
from urllib.parse import quote

from fastapi import APIRouter, File, Form, Query, Request, UploadFile, status
from fastapi.responses import Response
from pydantic import ValidationError

from app.api.deps import CurrentUser, DbDep, TreeCtx, request_info
from app.api.schemas import Message, Page, decode_cursor, encode_cursor
from app.authz.context import load_tree_context
from app.core.config import get_settings
from app.core.dates import GenealogicalDate
from app.core.errors import ApiError, Forbidden, NotFound, Unprocessable
from app.models.enums import DocumentCategory, DocumentLinkTarget, RecordPrivacyLevel
from app.modules.documents import service
from app.modules.documents.schemas import (
    DocumentLinkIn,
    DocumentLinkOut,
    DocumentOut,
    DocumentUpdate,
    DownloadUrlOut,
    MetadataVersionOut,
    PhotoPersonOut,
    PhotoPositionIn,
    SharingOut,
    SharingUpdate,
)
from app.modules.search import providers

router = APIRouter(prefix="/trees/{tree_id}", tags=["documents"])
files_router = APIRouter(tags=["documents"])

providers.register("document", service.search_documents)

_CHUNK = 1 << 20


def _read_capped(file: UploadFile) -> bytes:
    limit = get_settings().max_upload_bytes
    buf = bytearray()
    while True:
        chunk = file.file.read(_CHUNK)
        if not chunk:
            break
        buf.extend(chunk)
        if len(buf) > limit:
            raise Unprocessable(f"The file is larger than {limit // (1024 * 1024)} MB", code="file_too_large")
    return bytes(buf)


def _parse_date(raw: str | None) -> GenealogicalDate | None:
    if raw is None or not raw.strip():
        return None
    try:
        return GenealogicalDate.model_validate_json(raw)
    except ValidationError as exc:
        raise Unprocessable(
            "document_date must be a JSON genealogical date",
            code="validation_error",
            details=[{"loc": ["body", "document_date", *e["loc"]], "msg": e["msg"]} for e in exc.errors()],
        )


@router.post("/documents", response_model=DocumentOut, status_code=status.HTTP_201_CREATED)
def upload_document(
    ctx: TreeCtx,
    file: Annotated[UploadFile, File(description="The document (PDF, image, audio or video)")],
    category: Annotated[DocumentCategory, Form()],
    title: Annotated[str, Form(min_length=1, max_length=400)],
    description: Annotated[str | None, Form(max_length=20000)] = None,
    privacy_level: Annotated[RecordPrivacyLevel | None, Form()] = None,
    audience_branch_id: Annotated[uuid.UUID | None, Form()] = None,
    allow_download: Annotated[bool | None, Form()] = None,
    document_date: Annotated[str | None, Form(description="GenealogicalDate as JSON")] = None,
    language: Annotated[str | None, Form(max_length=16)] = None,
    script: Annotated[str | None, Form(max_length=20)] = None,
    issuing_authority: Annotated[str | None, Form(max_length=300)] = None,
    link_target_type: Annotated[DocumentLinkTarget | None, Form()] = None,
    link_target_id: Annotated[uuid.UUID | None, Form()] = None,
    person_ids: Annotated[list[uuid.UUID] | None, Form(description="people the file is about")] = None,
) -> DocumentOut:
    if len(person_ids or []) > service.MAX_PEOPLE_PER_UPLOAD:
        raise Unprocessable(f"Link at most {service.MAX_PEOPLE_PER_UPLOAD} people to one file")
    if (link_target_type is None) != (link_target_id is None):
        raise Unprocessable("link_target_type and link_target_id must be given together")
    date = _parse_date(document_date)
    data = _read_capped(file)
    link = (
        DocumentLinkIn(target_type=link_target_type, target_id=link_target_id)
        if link_target_type is not None and link_target_id is not None
        else None
    )
    doc = service.upload(
        ctx,
        data=data,
        filename=file.filename,
        category=category,
        title=title,
        description=description,
        privacy_level=privacy_level,
        document_date=date,
        language=language,
        script=script,
        issuing_authority=issuing_authority,
        link=link,
        person_ids=person_ids,
        audience_branch_id=audience_branch_id,
        allow_download=allow_download,
    )
    service.schedule_processing(ctx, doc)
    return service.document_out(ctx, doc)


@router.get("/documents", response_model=Page[DocumentOut])
def list_documents(
    ctx: TreeCtx,
    category: DocumentCategory | None = None,
    target_type: DocumentLinkTarget | None = None,
    target_id: uuid.UUID | None = None,
    q: str | None = Query(default=None, max_length=200),
    deleted: bool = False,
    cursor: str | None = None,
    limit: int = Query(default=50, ge=1, le=200),
) -> Page[DocumentOut]:
    """Documents visible to the caller. ``target_type``+``target_id`` → "documents about X"."""
    offset = decode_cursor(cursor)
    rows = service.list_documents(
        ctx, category=category, target_type=target_type, target_id=target_id, q=q, include_deleted=deleted
    )
    page = rows[offset : offset + limit]
    links = service.links_for(ctx, [d.id for d in page])
    return Page(
        items=[service.document_out(ctx, d, links[d.id]) for d in page],
        next_cursor=encode_cursor(offset + limit) if len(rows) > offset + limit else None,
    )


@router.get("/documents/{document_id}", response_model=DocumentOut)
def get_document(document_id: uuid.UUID, ctx: TreeCtx) -> DocumentOut:
    from app.modules.documents.access import get_document as _get

    return service.document_out(ctx, _get(ctx, document_id))


@router.patch("/documents/{document_id}", response_model=DocumentOut)
def update_document(document_id: uuid.UUID, body: DocumentUpdate, ctx: TreeCtx) -> DocumentOut:
    return service.document_out(ctx, service.update_metadata(ctx, document_id, body))


# ---------------------------------------------------------------- Visibility & Sharing (ADR-0027)
@router.get("/documents/{document_id}/sharing", response_model=SharingOut)
def get_sharing(document_id: uuid.UUID, ctx: TreeCtx) -> SharingOut:
    """The record's audience. Who has access is listed only to those who may change it."""
    from app.modules.documents import access, sharing

    return sharing.sharing_out(ctx, access.get_document(ctx, document_id))


@router.put("/documents/{document_id}/sharing", response_model=SharingOut)
def update_sharing(document_id: uuid.UUID, body: SharingUpdate, ctx: TreeCtx) -> SharingOut:
    """Change who can see and download the record. Widening needs ``confirm_wider`` (409 otherwise)."""
    from app.modules.documents import sharing

    return sharing.update(ctx, document_id, body)


@router.post("/documents/{document_id}/sharing/preview", response_model=SharingOut)
def preview_sharing(document_id: uuid.UUID, body: SharingUpdate, ctx: TreeCtx) -> SharingOut:
    """Who would have access with these settings. Changes nothing."""
    from app.modules.documents import sharing

    return sharing.preview(ctx, document_id, body)


@router.get("/documents/{document_id}/versions", response_model=list[MetadataVersionOut])
def metadata_versions(document_id: uuid.UUID, ctx: TreeCtx) -> list[MetadataVersionOut]:
    return service.versions(ctx, document_id)


@router.delete("/documents/{document_id}", response_model=Message)
def delete_document(document_id: uuid.UUID, ctx: TreeCtx) -> Message:
    service.delete(ctx, document_id)
    return Message(message="Document moved to the recycle bin (restorable by a document manager)")


@router.post("/documents/{document_id}/restore", response_model=DocumentOut)
def restore_document(document_id: uuid.UUID, ctx: TreeCtx) -> DocumentOut:
    return service.document_out(ctx, service.restore(ctx, document_id))


@router.post(
    "/documents/{document_id}/links", response_model=DocumentLinkOut, status_code=status.HTTP_201_CREATED
)
def add_link(document_id: uuid.UUID, body: DocumentLinkIn, ctx: TreeCtx) -> DocumentLinkOut:
    return DocumentLinkOut.model_validate(service.add_link(ctx, document_id, body))


@router.delete("/documents/{document_id}/links/{link_id}", response_model=Message)
def remove_link(document_id: uuid.UUID, link_id: uuid.UUID, ctx: TreeCtx) -> Message:
    service.remove_link(ctx, document_id, link_id)
    return Message(message="Link removed")


@router.get("/documents/{document_id}/people", response_model=list[PhotoPersonOut])
def photo_people(document_id: uuid.UUID, ctx: TreeCtx) -> list[PhotoPersonOut]:
    """People in a photo and where they were marked by hand (ADR-0045). Hidden people are left out."""
    return service.photo_people(ctx, document_id)


@router.put("/documents/{document_id}/links/{link_id}/position", response_model=PhotoPersonOut)
def set_photo_position(
    document_id: uuid.UUID, link_id: uuid.UUID, body: PhotoPositionIn, ctx: TreeCtx
) -> PhotoPersonOut:
    """Mark where a linked person is in the photo, or take the mark off (``position: null``)."""
    return service.set_photo_position(ctx, document_id, link_id, body.position)


@router.post("/documents/{document_id}/download-url", response_model=DownloadUrlOut)
def download_url(
    document_id: uuid.UUID,
    ctx: TreeCtx,
    variant: str = Query(default="original", pattern="^(original|preview|thumbnail|stream)$"),
) -> DownloadUrlOut:
    url, expires = service.issue_download_url(ctx, document_id, variant)
    return DownloadUrlOut(url=url, expires_at=expires, variant=variant)


# ---------------------------------------------------------------- signed file delivery
def _disposition(kind: str, filename: str) -> str:
    ascii_name = filename.encode("ascii", "ignore").decode() or "document"
    ascii_name = ascii_name.replace('"', "").replace("\\", "")
    return f"{kind}; filename=\"{ascii_name}\"; filename*=UTF-8''{quote(filename, safe='')}"


_RANGE = re.compile(r"bytes=(\d*)-(\d*)")


def _single_range(header: str | None, size: int) -> tuple[int, int] | None:
    """The one byte range asked for as (first, last), or None to send the whole file (RFC 9110 §14).

    Several ranges or an unreadable header are answered with the whole file, which is always allowed.
    """
    m = _RANGE.fullmatch((header or "").strip())
    if m is None or m.group(1) == m.group(2) == "":
        return None
    first, last = m.groups()
    # len() guards int(): a header of thousands of digits is only ever "past the end"
    big = lambda s: size if len(s) > 18 else int(s)  # noqa: E731
    if first == "":
        start, end = max(size - big(last), 0), size - 1
        satisfiable = big(last) > 0
    else:
        start, end = big(first), min(big(last), size - 1) if last else size - 1
        satisfiable = start < size
        if last and big(last) < big(first):
            return None
    if not satisfiable or size == 0:
        raise ApiError(
            "The requested part of the file does not exist", code="range_not_satisfiable", status_code=416
        )
    return start, end


@files_router.get("/files/{token}", response_class=Response)
def serve_file(token: str, request: Request, user: CurrentUser, db: DbDep) -> Response:
    """Serve decrypted bytes for a signed, short-lived token.

    The token is bound to (document, tree, user, variant, expiry). The session user must be the
    user the token was issued to, and authorisation is evaluated again now, so revoked access
    or a deleted document fails even while the token has not expired.
    """
    body = service.resolve_download_token(token)
    if body["user"] != str(user.id):
        raise Forbidden("This download link was issued to a different user", code="invalid_download_token")
    try:
        ctx = load_tree_context(db, uuid.UUID(body["tree"]), user, request_info(request))
    except NotFound:
        raise Forbidden("This download link is no longer valid", code="invalid_download_token")
    variant = body["variant"]
    doc, data, mime = service.read_content(ctx, uuid.UUID(body["doc"]), variant)
    if variant == "original":
        disposition = _disposition("attachment", doc.original_filename)
    elif variant == "stream":  # in-app playback, not a download (ADR-0027 §4)
        disposition = _disposition("inline", doc.original_filename)
    else:
        stem = doc.original_filename.rsplit(".", 1)[0] or "document"
        disposition = _disposition("inline", f"{stem}-{variant}.jpg")
    status_code, extra = status.HTTP_200_OK, {}
    if variant == "stream":  # players (Safari always) ask for parts; each part is authorised afresh
        extra["Accept-Ranges"] = "bytes"
        part = _single_range(request.headers.get("range"), len(data))
        if part is not None:
            extra["Content-Range"] = f"bytes {part[0]}-{part[1]}/{len(data)}"
            data = data[part[0] : part[1] + 1]
            status_code = status.HTTP_206_PARTIAL_CONTENT
    return Response(
        content=data,
        status_code=status_code,
        media_type=mime,
        headers={
            **extra,
            "Content-Disposition": disposition,
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "no-store, private",
            "Content-Security-Policy": "default-src 'none'; sandbox",
            "Cross-Origin-Resource-Policy": "same-origin",
        },
    )
