"""Ask a relative (ADR-0044). Members ask and decide; the link holder reads one question and answers
it once, without an account."""

from __future__ import annotations

import uuid

from fastapi import APIRouter, Query, Request, Response, status

from app.api.deps import DbDep, TreeCtx, request_info
from app.api.schemas import Message, Page, decode_cursor, encode_cursor
from app.modules.questions import service, suggest
from app.modules.questions.schemas import (
    AnswerIn,
    PublicQuestionOut,
    QuestionCreated,
    QuestionIn,
    QuestionOut,
    QuestionSuggestion,
    TokenIn,
)

router = APIRouter(prefix="/trees/{tree_id}/questions", tags=["questions"])
public_router = APIRouter(prefix="/family-questions", tags=["questions"])


@router.post("", response_model=QuestionCreated, status_code=status.HTTP_201_CREATED)
def ask_question(body: QuestionIn, ctx: TreeCtx) -> QuestionCreated:
    """Create a question and its link. The link is shown in this response only."""
    return service.ask(ctx, body)


@router.get("", response_model=Page[QuestionOut])
def list_questions(
    ctx: TreeCtx,
    person_id: uuid.UUID | None = None,
    cursor: str | None = None,
    limit: int = Query(default=50, ge=1, le=100),
) -> Page[QuestionOut]:
    """The member's own questions (every question, for tree admins); undecided answers first."""
    offset = decode_cursor(cursor)
    items, more = service.list_questions(ctx, person_id, offset, limit)
    return Page(items=items, next_cursor=encode_cursor(offset + limit) if more else None)


@router.get("/suggestions", response_model=list[QuestionSuggestion])
def suggested_questions(
    ctx: TreeCtx,
    limit: int = Query(default=5, ge=1, le=10),
    lang: str | None = Query(
        default=None, pattern=r"^[a-z]{2,3}(-[A-Za-z]{2,4})?$", description="the reader's UI language"
    ),
) -> list[QuestionSuggestion]:
    return suggest.suggestions(ctx, limit, lang)


@router.post("/{question_id}/ask-again", response_model=QuestionCreated)
def ask_question_again(question_id: uuid.UUID, ctx: TreeCtx) -> QuestionCreated:
    """A new link for the same question; the old link stops working."""
    return service.ask_again(ctx, question_id)


@router.post("/{question_id}/accept", response_model=QuestionOut)
def accept_answer(question_id: uuid.UUID, ctx: TreeCtx) -> QuestionOut:
    return service.to_out(ctx, [service.accept(ctx, question_id)])[0]


@router.post("/{question_id}/dismiss", response_model=QuestionOut)
def dismiss_answer(question_id: uuid.UUID, ctx: TreeCtx) -> QuestionOut:
    return service.to_out(ctx, [service.dismiss(ctx, question_id)])[0]


@router.delete("/{question_id}", response_model=Message)
def revoke_question(question_id: uuid.UUID, ctx: TreeCtx) -> Message:
    service.revoke(ctx, question_id)
    return Message(message="The link no longer works")


# ------------------------------------------------------------------ the link holder (no account)
def _private(response: Response) -> None:
    response.headers["Cache-Control"] = "no-store"
    response.headers["X-Robots-Tag"] = "noindex, nofollow"


@public_router.post("/open", response_model=PublicQuestionOut)
def open_question(body: TokenIn, request: Request, response: Response, db: DbDep) -> PublicQuestionOut:
    """Read the question. POST so that the token is in the body and never in a logged URL."""
    _private(response)
    return service.open_question(db, body.token, request_info(request).ip)


@public_router.post("/answer", response_model=Message)
def answer_question(body: AnswerIn, request: Request, response: Response, db: DbDep) -> Message:
    _private(response)
    service.answer(db, body, request_info(request).ip)
    return Message(message="Thank you. Your answer has been sent.")
