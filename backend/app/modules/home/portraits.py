"""Profile photos (ADR-0042). A portrait is a reference to a photo in the vault, tagged with the
person. The photo's own audience decides who sees it: a viewer who may not open the photo is not
told that there is one."""

from __future__ import annotations

import uuid
from collections.abc import Iterable

from sqlalchemy import select

from app.authz.context import TreeContext
from app.authz.permissions import Permission
from app.core import audit
from app.core.errors import Unprocessable
from app.models import Document, Person
from app.models.enums import DocumentCategory, DocumentLinkTarget
from app.modules.documents import access
from app.modules.documents import service as documents
from app.modules.documents.schemas import DocumentLinkIn
from app.modules.genealogy import lookup
from app.modules.review import policy as review_policy


def visible_documents(ctx: TreeContext, document_ids: Iterable[uuid.UUID]) -> set[uuid.UUID]:
    """Those of ``document_ids`` whose picture this viewer may see. Nobody outside the tree sees any."""
    ids = set(document_ids)
    if not ids or ctx.public:
        return set()
    rows = ctx.db.scalars(
        select(Document).where(
            Document.tree_id == ctx.tree_id, Document.id.in_(ids), Document.deleted_at.is_(None)
        )
    )
    return {d.id for d in rows if access.can_access_content(ctx, d)}


def set_portrait(ctx: TreeContext, person_id: uuid.UUID, document_id: uuid.UUID | None) -> Person:
    person = lookup.get_person(ctx, person_id)
    ctx.require(Permission.PERSON_WRITE, person_id=person.id)
    review_policy.require_direct(ctx, "all", [person.id], [person])
    if document_id is not None:
        doc = access.get_document(ctx, document_id)
        access.require_content(ctx, doc)
        if doc.category != DocumentCategory.PHOTO or not doc.mime_type.startswith("image/"):
            raise Unprocessable("A profile photo must be a photo", code="not_a_photo")
        tagged = {
            link.target_id
            for link in documents.links_for(ctx, [doc.id])[doc.id]
            if link.target_type == DocumentLinkTarget.PERSON
        }
        if person.id not in tagged:
            # tagging also narrows the photo to what this person allows (ADR-0027 §5)
            documents.add_link(
                ctx, doc.id, DocumentLinkIn(target_type=DocumentLinkTarget.PERSON, target_id=person.id)
            )
    person.portrait_document_id = document_id
    person.updated_by = ctx.user_id
    ctx.db.flush()
    audit.log(
        ctx,
        "person.portrait_changed",
        target_type="person",
        target_id=person.id,
        details={"set": document_id is not None},
    )
    return person
