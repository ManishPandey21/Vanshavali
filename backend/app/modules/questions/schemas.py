from __future__ import annotations

import datetime as dt
import unicodedata
import uuid
from typing import Annotated, Any, Literal

from pydantic import AfterValidator, Field, model_validator

from app.api.schemas import ApiModel
from app.core.dates import DatePrecision, GenealogicalDate
from app.models.enums import QuestionKind, QuestionOutcome
from app.modules.genealogy.schemas import PersonSummary, RelationshipPathOut

MAX_ANSWER = 2000
Language = Literal["en", "hi"]
QuestionState = Literal["open", "expired", "answered", "accepted", "dismissed", "revoked"]
# zero-width (non-)joiners shape Indic text; every other invisible format character is dropped,
# including the bidirectional overrides that can make text read differently from what it says
_KEEP_FORMAT = {"\u200c", "\u200d"}


def plain_text(value: str, *, lines: bool = False) -> str:
    """Untrusted text as plain text: no control or invisible formatting characters, tidy spaces."""
    value = unicodedata.normalize("NFC", value.replace("\r\n", "\n").replace("\r", "\n"))
    kept = "".join(
        c
        for c in value
        if (c == "\n") or c == "\t" or c in _KEEP_FORMAT or not unicodedata.category(c).startswith("C")
    )
    rows = [" ".join(row.split()) for row in kept.split("\n")]
    if not lines:
        return " ".join(r for r in rows if r)
    out: list[str] = []
    for r in rows:
        if r or (out and out[-1]):  # at most one blank line in a row
            out.append(r)
    return "\n".join(out).strip()


def _line(value: str | None) -> str | None:
    return (plain_text(value) or None) if value is not None else None


def _block(value: str | None) -> str | None:
    return (plain_text(value, lines=True) or None) if value is not None else None


Line = Annotated[str | None, AfterValidator(_line)]
Block = Annotated[str | None, AfterValidator(_block)]


# ------------------------------------------------------------------ members
class QuestionIn(ApiModel):
    person_id: uuid.UUID
    kind: QuestionKind
    # the question itself for free_text; an optional prompt for a memory ("the house in Kashi")
    custom_text: Line = Field(default=None, max_length=300)
    # how the public page names the person, as the asker chose it; required unless about_recipient
    subject_label: Line = Field(default=None, max_length=80)
    about_recipient: bool = False  # the person asked is the subject: the page says "you"
    recipient_label: Line = Field(default=None, max_length=80)
    language: Language = "en"

    @model_validator(mode="after")
    def _complete(self) -> QuestionIn:
        if not self.about_recipient and not self.subject_label:
            raise ValueError("say how to name this person in the question")
        if self.about_recipient:
            self.subject_label = None
        if self.kind == QuestionKind.FREE_TEXT and not self.custom_text:
            raise ValueError("write the question")
        if self.custom_text and self.kind not in (QuestionKind.FREE_TEXT, QuestionKind.MEMORY):
            raise ValueError("only a free question or a memory carries its own wording")
        return self


class QuestionOut(ApiModel):
    id: uuid.UUID
    person: PersonSummary
    kind: QuestionKind
    custom_text: str | None
    subject_label: str | None
    about_recipient: bool
    recipient_label: str | None
    language: Language
    asked_by_id: uuid.UUID | None
    asked_by_name: str | None
    created_at: dt.datetime
    expires_at: dt.datetime
    state: QuestionState
    dont_know: bool
    answer_text: str | None
    answer_date: dict[str, Any] | None
    # there is an answer, but the reader may not see that field of the person now
    answer_withheld: bool = False
    answered_by_name: str | None
    answered_at: dt.datetime | None
    decided_at: dt.datetime | None
    outcome: QuestionOutcome | None
    proposal_id: uuid.UUID | None
    can_decide: bool = False


class QuestionCreated(QuestionOut):
    """The only response that carries the link; the server keeps a hash of its token."""

    url: str
    token: str


class QuestionSuggestion(ApiModel):
    person: PersonSummary
    kind: QuestionKind
    # what the caller calls them, from their own profile; null when the caller is not linked
    relationship: RelationshipPathOut | None = None
    suggested_recipient: PersonSummary | None = None
    recipient_relationship: RelationshipPathOut | None = None
    about_recipient: bool = False  # the suggested recipient is the person themselves


# ------------------------------------------------------------------ the link holder
class TokenIn(ApiModel):
    """The token travels in the body, never in a URL, so no access log records it."""

    token: str = Field(min_length=16, max_length=200)


class PublicQuestionOut(ApiModel):
    """Everything the link holder is ever told (ADR-0044 §3). Add nothing here without an ADR."""

    asker_name: str
    tree_name: str
    subject_label: str | None  # null: the question is about the reader ("you")
    kind: QuestionKind
    custom_text: str | None
    language: Language


class AnswerDateIn(ApiModel):
    year: int = Field(ge=1000, le=9999)
    month: int | None = Field(default=None, ge=1, le=12)
    day: int | None = Field(default=None, ge=1, le=31)
    about: bool = False  # "I don't remember exactly"

    @model_validator(mode="after")
    def _real(self) -> AnswerDateIn:
        if self.day is not None and self.month is None:
            raise ValueError("a day needs its month")
        today = dt.date.today()
        if (self.year, self.month or 1, self.day or 1) > (today.year, today.month, today.day):
            raise ValueError("the date is in the future")
        self.genealogical()  # refuses 31 February
        return self

    def genealogical(self, remark: str | None = None) -> GenealogicalDate:
        if self.about:
            precision = DatePrecision.CIRCA
        elif self.day is not None:
            precision = DatePrecision.EXACT
        elif self.month is not None:
            precision = DatePrecision.DAY_UNKNOWN
        else:
            precision = DatePrecision.YEAR_ONLY
        return GenealogicalDate(
            precision=precision, year=self.year, month=self.month, day=self.day, original_text=remark
        )


class AnswerIn(TokenIn):
    answered_by_name: str = Field(min_length=1, max_length=80)
    text: Block = Field(default=None, max_length=MAX_ANSWER)
    date: AnswerDateIn | None = None
    dont_know: bool = False

    @model_validator(mode="after")
    def _one_answer(self) -> AnswerIn:
        self.answered_by_name = plain_text(self.answered_by_name)
        if not self.answered_by_name:
            raise ValueError("tell them who is answering")
        if self.dont_know:
            self.text, self.date = None, None
        elif not self.text and self.date is None:
            raise ValueError("write an answer, or say you do not know")
        return self
