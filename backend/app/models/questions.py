"""Questions sent to a relative by link, and their answers (ADR-0044)."""

from __future__ import annotations

import datetime as dt
import uuid
from typing import Any

from sqlalchemy import Boolean, CheckConstraint, DateTime, Index, String, Text, UniqueConstraint
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, TreeScopedMixin, enum_column, tree_fk, tree_unique
from app.models.enums import QuestionKind, QuestionOutcome, QuestionStatus


class RelativeQuestion(TreeScopedMixin, Base):
    """One question about one person, answered once by whoever holds its link.

    The answer is untrusted text kept apart from the family's records: only a member's decision moves
    it there. ``created_by`` is the member who asked; the link works only while they are a member.
    """

    __tablename__ = "relative_question"
    __table_args__ = (
        tree_unique("relative_question"),
        UniqueConstraint("token_hash", name="uq_relative_question_token_hash"),
        tree_fk(["person_id"], "person"),
        # the page shows either the label the asker chose or, when the recipient is the subject, "you"
        CheckConstraint("about_recipient OR subject_label IS NOT NULL", name="subject_label"),
        Index("ix_relative_question_person", "tree_id", "person_id", "status"),
    )

    person_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    kind: Mapped[QuestionKind] = mapped_column(enum_column(QuestionKind))
    custom_text: Mapped[str | None] = mapped_column(String(300))
    # how the asker chose to name the subject on the public page ("Dada", "Kamla"); never derived
    subject_label: Mapped[str | None] = mapped_column(String(80))
    about_recipient: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    recipient_label: Mapped[str | None] = mapped_column(String(80))  # for the asker only
    language: Mapped[str] = mapped_column(String(2), default="en", server_default="en")
    token_hash: Mapped[str] = mapped_column(String(64))
    expires_at: Mapped[dt.datetime] = mapped_column(DateTime(timezone=True))
    status: Mapped[QuestionStatus] = mapped_column(
        enum_column(QuestionStatus), default=QuestionStatus.OPEN, server_default=QuestionStatus.OPEN.value
    )
    # ---- the answer (untrusted, as typed)
    answer_text: Mapped[str | None] = mapped_column(Text)
    answer_date: Mapped[dict[str, Any] | None] = mapped_column(JSONB)
    dont_know: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    answered_by_name: Mapped[str | None] = mapped_column(String(80))
    answered_at: Mapped[dt.datetime | None] = mapped_column(DateTime(timezone=True))
    # ---- the decision
    decided_by: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    decided_at: Mapped[dt.datetime | None] = mapped_column(DateTime(timezone=True))
    outcome: Mapped[QuestionOutcome | None] = mapped_column(enum_column(QuestionOutcome), nullable=True)
    proposal_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
