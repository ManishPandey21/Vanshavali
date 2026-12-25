"""Ask a relative: one question by link, one answer, a member decides (ADR-0044).

The link holder is anonymous. They are told only what ``PublicQuestionOut`` carries, and what they
send is untrusted text kept on the question. Nothing they send reaches the family's records until a
member who may edit the person accepts it, through the same services (and the same family review,
ADR-0021) as an edit typed by hand.
"""

from __future__ import annotations

import base64
import binascii
import datetime as dt
import re
import uuid
from collections.abc import Iterable
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.authz.context import TreeContext, load_tree_context
from app.authz.permissions import Permission
from app.authz.privacy import FieldGroup, Subject, can_view_field, level_allows
from app.core import audit
from app.core.config import get_settings
from app.core.dates import DatePrecision, GenealogicalDate, date_to_json
from app.core.db import bind_tree
from app.core.errors import ApiError, Conflict, Forbidden, NotFound, Unprocessable
from app.core.ratelimit import enforce
from app.core.security import new_token, token_hash
from app.models import (
    Event,
    EventParticipant,
    NameRecord,
    Person,
    Relationship,
    RelativeQuestion,
    User,
    UserNotification,
)
from app.models.enums import (
    PARENT_TYPES,
    UNION_TYPES,
    AssertionSubject,
    EventType,
    EvidenceStatus,
    HeritageAttribute,
    NotificationKind,
    ParticipantRole,
    ProfileStatus,
    ProposalOp,
    QuestionKind,
    QuestionOutcome,
    QuestionStatus,
    RelationshipType,
    ReviewTarget,
    SexAtBirth,
)
from app.modules.consent.claim_invites import pending_removal
from app.modules.genealogy import engine, lookup, provisional
from app.modules.genealogy import service as genealogy
from app.modules.genealogy.schemas import (
    EventIn,
    EventUpdate,
    NameIn,
    ParticipantIn,
    PersonCreate,
    PersonUpdate,
    RelationshipIn,
)
from app.modules.genealogy.serialize import Serializer
from app.modules.heritage import service as heritage
from app.modules.heritage.schemas import AssertionIn
from app.modules.questions.schemas import (
    AnswerIn,
    PublicQuestionOut,
    QuestionCreated,
    QuestionIn,
    QuestionOut,
    QuestionState,
)
from app.modules.review import policy as review_policy
from app.modules.review import service as review
from app.modules.review.schemas import ProposalIn, ProposalItemIn

QUESTION_TTL_DAYS = 14
ASKS_PER_HOUR = 30
MAX_NOTES = 20_000

DATE_KINDS = frozenset({QuestionKind.BIRTH_DATE, QuestionKind.DEATH_DATE})
LONG_KINDS = frozenset({QuestionKind.MEMORY, QuestionKind.FREE_TEXT})
# the person field an answer would fill, so asking, reading and accepting follow its privacy
FIELD_GROUP: dict[QuestionKind, str] = {
    QuestionKind.BIRTH_DATE: FieldGroup.BIRTH_DATE_FULL,
    QuestionKind.BIRTH_PLACE: FieldGroup.BIRTH_PLACE_DETAIL,
    QuestionKind.NATIVE_VILLAGE: FieldGroup.HERITAGE,
    QuestionKind.MEMORY: FieldGroup.NOTES,
    QuestionKind.FREE_TEXT: FieldGroup.NOTES,
}
ANSWER_LIMIT: dict[QuestionKind, int] = {
    QuestionKind.MEMORY: 2000,
    QuestionKind.FREE_TEXT: 2000,
    QuestionKind.BIRTH_PLACE: 300,
    QuestionKind.NATIVE_VILLAGE: 300,
}
SHORT_ANSWER = 200
_VITAL = {
    QuestionKind.BIRTH_DATE: EventType.BIRTH,
    QuestionKind.BIRTH_PLACE: EventType.BIRTH,
    QuestionKind.DEATH_DATE: EventType.DEATH,
}
_REJECTED = (EvidenceStatus.DISPROVEN, EvidenceStatus.SUPERSEDED)
_NOTE_HEADING = {
    "en": {
        QuestionKind.FATHER_NAME: "Father's name",
        QuestionKind.MOTHER_NAME: "Mother's name",
        QuestionKind.SPOUSE_NAME: "Husband's or wife's name",
        QuestionKind.OCCUPATION: "Work",
    },
    "hi": {
        QuestionKind.FATHER_NAME: "पिता का नाम",
        QuestionKind.MOTHER_NAME: "माता का नाम",
        QuestionKind.SPOUSE_NAME: "पति या पत्नी का नाम",
        QuestionKind.OCCUPATION: "काम-धंधा",
    },
}


def _now() -> dt.datetime:
    return dt.datetime.now(dt.UTC)


def state_of(q: RelativeQuestion) -> QuestionState:
    if q.status == QuestionStatus.OPEN and q.expires_at < _now():
        return "expired"
    return q.status.value  # type: ignore[return-value]


# ------------------------------------------------------------------ the link
def _make_token(tree_id: uuid.UUID) -> str:
    """The tree's id, then 256 random bits. The id only lets the server bind the tree for row-level
    security before it looks the hash up; the random part is what authorises."""
    return base64.urlsafe_b64encode(tree_id.bytes).decode().rstrip("=") + new_token()


def _tree_of(token: str) -> uuid.UUID:
    try:
        return uuid.UUID(bytes=base64.b64decode(token[:22] + "==", altchars=b"-_", validate=True))
    except (binascii.Error, ValueError) as exc:
        raise _unknown_link() from exc


def _unknown_link() -> NotFound:
    return NotFound("This link does not work", code="question_not_found")


def answer_url(token: str) -> str:
    # Fragment, not path: never sent to servers, proxies, logs, Referer or link-preview crawlers.
    return f"{get_settings().public_base_url.rstrip('/')}/answer#{token}"


# ------------------------------------------------------------------ asking
def _words(value: str | None) -> set[str]:
    return {w.strip(".,()'\"-–—").casefold() for w in (value or "").split()} - {""}


def _check_wording(ctx: TreeContext, subject: Subject, body: QuestionIn) -> None:
    """The public wording never carries a number that could be a date or phone, and never names a
    living person in full (§3): a kin word or first name is enough for the family to know who."""
    if re.search(r"\d{3,}", body.subject_label or ""):
        raise Unprocessable("Use a name or a family word, without numbers", code="label_has_number")
    if not subject.is_protected:
        return
    given: set[str] = set()
    family: set[str] = set()
    full: list[set[str]] = [_words(subject.person.preferred_display_name)]
    for n in ctx.db.scalars(
        select(NameRecord).where(NameRecord.tree_id == ctx.tree_id, NameRecord.person_id == subject.person.id)
    ):
        given |= _words(n.given_name)
        family |= _words(n.surname) | _words(n.family_house_name)
        full += [_words(n.full_name_as_recorded), _words(n.romanized_value)]
    family -= given
    for text in (body.subject_label, body.custom_text):
        words = _words(text)
        if words & family or any(len(f) > 1 and f <= words for f in full):
            raise Unprocessable(
                "This person may be living. Use only a first name or a family word such as Dadi.",
                code="label_shows_full_name",
            )


def _require_askable(ctx: TreeContext, subject: Subject, kind: QuestionKind) -> None:
    """Asking needs the right to record the answer: the member may edit the person and see the field."""
    ctx.require(Permission.PERSON_WRITE, person_id=subject.person.id)
    if subject.is_minor:
        raise Unprocessable("Questions about children are not sent by link", code="minor_profile")
    if pending_removal(ctx.db, ctx.tree_id, subject.person.id):
        raise Conflict("This person has asked to be removed from the tree", code="removal_pending")
    group = FIELD_GROUP.get(kind)
    if group is not None and not can_view_field(ctx, subject, group):
        raise Forbidden("This detail is private, so you cannot ask about it", code="field_hidden")
    if kind == QuestionKind.DEATH_DATE and subject.person.profile_status != ProfileStatus.DECEASED:
        raise Unprocessable("This person is not recorded as having died", code="not_deceased")


def _created(ctx: TreeContext, q: RelativeQuestion, token: str) -> QuestionCreated:
    out = to_out(ctx, [q])[0]
    return QuestionCreated(**out.model_dump(), url=answer_url(token), token=token)


def ask(ctx: TreeContext, body: QuestionIn) -> QuestionCreated:
    subject = lookup.get_person_subject(ctx, body.person_id)
    _require_askable(ctx, subject, body.kind)
    _check_wording(ctx, subject, body)
    enforce(f"question:ask:{ctx.user_id}", ASKS_PER_HOUR, 3600)
    token = _make_token(ctx.tree_id)
    q = RelativeQuestion(
        tree_id=ctx.tree_id,
        person_id=subject.person.id,
        kind=body.kind,
        custom_text=body.custom_text,
        subject_label=body.subject_label,
        about_recipient=body.about_recipient,
        recipient_label=body.recipient_label,
        language=body.language,
        token_hash=token_hash(token),
        expires_at=_now() + dt.timedelta(days=QUESTION_TTL_DAYS),
        created_by=ctx.user_id,
    )
    ctx.db.add(q)
    ctx.db.flush()
    audit.log(
        ctx,
        "question.asked",
        target_type="person",
        target_id=q.person_id,
        details={"question_id": str(q.id), "kind": q.kind.value},
    )
    return _created(ctx, q, token)


def _own(ctx: TreeContext, question_id: uuid.UUID, *, lock: bool = False) -> RelativeQuestion:
    """A question the member asked, or any question for a tree admin; else it does not exist."""
    stmt = select(RelativeQuestion).where(
        RelativeQuestion.tree_id == ctx.tree_id, RelativeQuestion.id == question_id
    )
    if lock:
        stmt = stmt.with_for_update()
    q = ctx.db.scalar(stmt)
    if q is None or not (ctx.is_admin or (ctx.user_id is not None and q.created_by == ctx.user_id)):
        raise NotFound("Question not found")
    lookup.get_person(ctx, q.person_id)  # 404 once the person is hidden from the member
    return q


def ask_again(ctx: TreeContext, question_id: uuid.UUID) -> QuestionCreated:
    """A fresh link for the same question: the old link stops working and the clock restarts."""
    q = _own(ctx, question_id, lock=True)
    if q.status == QuestionStatus.ACCEPTED:
        raise Conflict("This question already has its answer", code="question_decided")
    if q.status == QuestionStatus.ANSWERED and not q.dont_know:
        raise Conflict("Accept or dismiss the answer first", code="answer_undecided")
    _require_askable(ctx, lookup.get_person_subject(ctx, q.person_id), q.kind)
    enforce(f"question:ask:{ctx.user_id}", ASKS_PER_HOUR, 3600)
    token = _make_token(ctx.tree_id)
    q.token_hash = token_hash(token)
    q.expires_at = _now() + dt.timedelta(days=QUESTION_TTL_DAYS)
    q.status = QuestionStatus.OPEN
    q.created_by = ctx.user_id  # the page names whoever sends the link now
    _clear_answer(q)
    q.decided_by = q.decided_at = None
    ctx.db.flush()
    audit.log(
        ctx,
        "question.asked_again",
        target_type="person",
        target_id=q.person_id,
        details={"question_id": str(q.id), "kind": q.kind.value},
    )
    return _created(ctx, q, token)


def revoke(ctx: TreeContext, question_id: uuid.UUID) -> None:
    q = _own(ctx, question_id, lock=True)
    if q.status == QuestionStatus.REVOKED:
        return
    if q.status != QuestionStatus.OPEN:
        raise Conflict("This question has already been answered", code="question_answered")
    q.status = QuestionStatus.REVOKED
    q.decided_by, q.decided_at = ctx.user_id, _now()
    audit.log(
        ctx,
        "question.revoked",
        target_type="person",
        target_id=q.person_id,
        details={"question_id": str(q.id)},
    )


def _clear_answer(q: RelativeQuestion) -> None:
    q.answer_text = q.answer_date = q.answered_by_name = q.answered_at = None
    q.dont_know = False


# ------------------------------------------------------------------ reading
def list_questions(
    ctx: TreeContext, person_id: uuid.UUID | None, offset: int, limit: int
) -> tuple[list[QuestionOut], bool]:
    stmt = select(RelativeQuestion).where(RelativeQuestion.tree_id == ctx.tree_id)
    if not ctx.is_admin:
        stmt = stmt.where(RelativeQuestion.created_by == ctx.user_id)
    if person_id is not None:
        stmt = stmt.where(RelativeQuestion.person_id == person_id)
    # answers waiting for a decision first, then the newest
    waiting = (RelativeQuestion.status == QuestionStatus.ANSWERED).desc()
    rows = list(
        ctx.db.scalars(
            stmt.order_by(waiting, RelativeQuestion.created_at.desc(), RelativeQuestion.id.desc())
            .offset(offset)
            .limit(limit + 1)
        )
    )
    return to_out(ctx, rows[:limit]), len(rows) > limit


def _can_decide(ctx: TreeContext, q: RelativeQuestion, subject: Subject) -> bool:
    if q.status != QuestionStatus.ANSWERED or not ctx.has(Permission.PERSON_WRITE):
        return False
    if ctx.branch_scope is not None and q.person_id not in ctx.branch_people():
        return False
    group = FIELD_GROUP.get(q.kind)
    return group is None or can_view_field(ctx, subject, group)


def to_out(ctx: TreeContext, rows: Iterable[RelativeQuestion]) -> list[QuestionOut]:
    rows = list(rows)
    subjects = lookup.visible_subjects(ctx, [q.person_id for q in rows])
    people = Serializer(ctx).summaries(subjects)
    askers = {q.created_by for q in rows if q.created_by}
    names = (
        dict(ctx.db.execute(select(User.id, User.display_name).where(User.id.in_(askers))).tuples().all())
        if askers
        else {}
    )
    out = []
    for q in rows:
        subject = subjects.get(q.person_id)
        if subject is None:
            continue
        group = FIELD_GROUP.get(q.kind)
        hidden = group is not None and not can_view_field(ctx, subject, group)
        out.append(
            QuestionOut(
                id=q.id,
                person=people[q.person_id],
                kind=q.kind,
                custom_text=q.custom_text,
                subject_label=q.subject_label,
                about_recipient=q.about_recipient,
                recipient_label=q.recipient_label,
                language=q.language,  # type: ignore[arg-type]
                asked_by_id=q.created_by,
                asked_by_name=names.get(q.created_by) if q.created_by else None,
                created_at=q.created_at,
                expires_at=q.expires_at,
                state=state_of(q),
                dont_know=q.dont_know,
                answer_text=None if hidden else q.answer_text,
                answer_date=None if hidden else q.answer_date,
                answer_withheld=hidden and bool(q.answer_text or q.answer_date),
                answered_by_name=q.answered_by_name,
                answered_at=q.answered_at,
                decided_at=q.decided_at,
                outcome=q.outcome,
                proposal_id=q.proposal_id,
                can_decide=_can_decide(ctx, q, subject),
            )
        )
    return out


# ------------------------------------------------------------------ the link holder
def _open_link(db: Session, token: str, *, lock: bool = False) -> tuple[RelativeQuestion, TreeContext]:
    """The question behind a live link, and its asker's own current view of the tree.

    The asker is evaluated again on every request: a link stops working once they leave the tree, or
    could no longer ask this question themselves (the person was hidden, removed, or asked to be).
    """
    bind_tree(db, _tree_of(token))
    stmt = select(RelativeQuestion).where(RelativeQuestion.token_hash == token_hash(token))
    if lock:
        stmt = stmt.with_for_update()
    q = db.scalar(stmt)
    if q is None or q.status == QuestionStatus.REVOKED:
        raise _unknown_link()
    if q.status != QuestionStatus.OPEN:
        raise ApiError("This question has been answered", code="question_answered", status_code=410)
    if q.expires_at < _now():
        raise ApiError("This link has expired", code="question_expired", status_code=410)
    asker = db.get(User, q.created_by) if q.created_by else None
    if asker is None or not asker.is_active:
        raise _unknown_link()
    try:
        ctx = load_tree_context(db, q.tree_id, asker)
        _require_askable(ctx, lookup.get_person_subject(ctx, q.person_id), q.kind)
    except ApiError as exc:
        raise _unknown_link() from exc
    finally:
        db.info.pop("actor_id", None)  # the asker did not make this request
    return q, ctx


def _limit(token: str, ip: str | None) -> None:
    enforce(f"question:ip:{ip or 'unknown'}", 30, 60)
    enforce(f"question:token:{token_hash(token)}", 10, 60)


def open_question(db: Session, token: str, ip: str | None) -> PublicQuestionOut:
    _limit(token, ip)
    q, ctx = _open_link(db, token)
    assert ctx.user is not None  # noqa: S101 -- _open_link loads the asker
    return PublicQuestionOut(
        asker_name=ctx.user.display_name,
        tree_name=ctx.tree.name,
        subject_label=q.subject_label,
        kind=q.kind,
        custom_text=q.custom_text,
        language=q.language,  # type: ignore[arg-type]
    )


def answer(db: Session, body: AnswerIn, ip: str | None) -> None:
    _limit(body.token, ip)
    q, ctx = _open_link(db, body.token, lock=True)
    if body.date is not None and q.kind not in DATE_KINDS:
        raise Unprocessable("This question does not ask for a date")
    if q.kind not in LONG_KINDS and body.text:
        body.text = " ".join(body.text.split())
    limit = ANSWER_LIMIT.get(q.kind, SHORT_ANSWER)
    if body.text and len(body.text) > limit:
        raise Unprocessable(
            f"Please keep the answer under {limit} letters", code="answer_too_long", details={"max": limit}
        )
    q.answer_text = body.text
    q.answer_date = date_to_json(body.date.genealogical()) if body.date else None
    q.dont_know = body.dont_know
    q.answered_by_name = body.answered_by_name
    q.answered_at = _now()
    q.status = QuestionStatus.ANSWERED
    db.add(
        UserNotification(
            tree_id=q.tree_id,
            user_id=ctx.user_id,
            kind=NotificationKind.QUESTION_ANSWERED,
            subject_id=q.id,
        )
    )
    db.flush()
    audit.record(
        db,
        action="question.answered",
        actor_user_id=None,
        tree_id=q.tree_id,
        target_type="person",
        target_id=q.person_id,
        details={"question_id": str(q.id), "via": "link", "dont_know": q.dont_know},
    )


# ------------------------------------------------------------------ deciding
def dismiss(ctx: TreeContext, question_id: uuid.UUID) -> RelativeQuestion:
    """Set the answer aside. What the relative wrote is deleted, not kept (§6)."""
    q = _own(ctx, question_id, lock=True)
    if q.status != QuestionStatus.ANSWERED:
        raise Conflict("There is no answer waiting", code="no_answer")
    _clear_answer(q)
    q.status = QuestionStatus.DISMISSED
    q.decided_by, q.decided_at = ctx.user_id, _now()
    audit.log(
        ctx,
        "question.dismissed",
        target_type="person",
        target_id=q.person_id,
        details={"question_id": str(q.id)},
    )
    return q


def accept(ctx: TreeContext, question_id: uuid.UUID) -> RelativeQuestion:
    """Record the answer as the member's own edit. A value the family already has is never replaced:
    the answer goes beside it, or into the notes."""
    q = _own(ctx, question_id, lock=True)
    if q.status != QuestionStatus.ANSWERED or q.dont_know:
        raise Conflict("There is no answer waiting", code="no_answer")
    subject = lookup.get_person_subject(ctx, q.person_id)
    _require_askable(ctx, subject, q.kind)
    outcome, proposal_id = _apply(ctx, q, subject)
    ctx.db.flush()
    q.status = QuestionStatus.ACCEPTED
    q.outcome, q.proposal_id = outcome, proposal_id
    q.decided_by, q.decided_at = ctx.user_id, _now()
    audit.log(
        ctx,
        "question.accepted",
        target_type="person",
        target_id=q.person_id,
        details={"question_id": str(q.id), "kind": q.kind.value, "outcome": outcome.value},
    )
    return q


Applied = tuple[QuestionOutcome, uuid.UUID | None]
FACT: Applied = (QuestionOutcome.FACT, None)
ALTERNATIVE: Applied = (QuestionOutcome.ALTERNATIVE, None)


def _apply(ctx: TreeContext, q: RelativeQuestion, subject: Subject) -> Applied:
    if q.kind in _VITAL:
        return _apply_vital(ctx, q, subject)
    text = (q.answer_text or "").strip()
    if q.kind == QuestionKind.NATIVE_VILLAGE:
        claim = heritage.create_assertion(
            ctx,
            AssertionSubject.PERSON,
            q.person_id,
            AssertionIn(
                attribute=HeritageAttribute.ANCESTRAL_VILLAGE,
                value_text=text,
                evidence_status=EvidenceStatus.FAMILY_RECOLLECTION,
            ),
            **_provenance(ctx, q),
        )
        return FACT if claim.is_preferred else ALTERNATIVE
    if q.kind in (QuestionKind.FATHER_NAME, QuestionKind.MOTHER_NAME, QuestionKind.SPOUSE_NAME):
        return _apply_relative(ctx, q, text)
    if q.kind == QuestionKind.OCCUPATION and not subject.person.occupation:
        return _update_person(ctx, q, subject.person, {"occupation": text}, FACT)
    return _add_note(ctx, q, subject, text)


def _provenance(ctx: TreeContext, q: RelativeQuestion) -> dict[str, Any]:
    return {
        "prov_source_location": f"Family question answered by {q.answered_by_name}",
        "prov_extracted_at": q.answered_at,
        "prov_confirmed_by": ctx.user_id,
        "prov_confirmed_at": _now(),
    }


def _propose(ctx: TreeContext, q: RelativeQuestion, item: ProposalItemIn) -> Applied:
    p = review.create_proposal(
        ctx, ProposalIn(rationale=f"{q.answered_by_name} answered a family question.", items=[item])
    )
    return QuestionOutcome.PROPOSAL, p.id


# ---- births and deaths
def _vitals(ctx: TreeContext, subject: Subject, etype: EventType) -> list[Event]:
    """The births or deaths recorded for a person that this member may see."""
    rows = ctx.db.scalars(
        select(Event)
        .join(
            EventParticipant,
            (EventParticipant.event_id == Event.id) & (EventParticipant.tree_id == Event.tree_id),
        )
        .where(
            Event.tree_id == ctx.tree_id,
            Event.type == etype,
            Event.evidence_status.notin_(_REJECTED),
            EventParticipant.person_id == subject.id,
            EventParticipant.role == ParticipantRole.PRINCIPAL,
        )
        .order_by(Event.is_preferred.desc(), Event.created_at)
    )
    return [e for e in rows if e.privacy_level is None or level_allows(ctx, e.privacy_level, subject=subject)]


def has_value(e: Event, kind: QuestionKind) -> bool:
    if kind == QuestionKind.BIRTH_PLACE:
        return e.place_id is not None or bool(e.place_as_recorded) or e.latitude is not None
    return bool(e.date) and any((e.date or {}).get(k) for k in ("year", "original_text", "lunar"))


def _apply_vital(ctx: TreeContext, q: RelativeQuestion, subject: Subject) -> Applied:
    values: dict[str, Any]
    if q.kind == QuestionKind.BIRTH_PLACE:
        values = {"place_as_recorded": q.answer_text}
    elif q.answer_date:
        date = GenealogicalDate.model_validate(q.answer_date)
        date.original_text = q.answer_text
        values = {"date": date}
    else:  # told in words only ("the year of the flood"): kept as told, no year invented
        values = {"date": GenealogicalDate(precision=DatePrecision.UNKNOWN, original_text=q.answer_text)}
    existing = _vitals(ctx, subject, _VITAL[q.kind])
    recorded = any(has_value(e, q.kind) for e in existing)
    if existing and not recorded:
        e = existing[0]
        if e.evidence_status == EvidenceStatus.USER_ASSERTION:  # never lower better evidence
            values["evidence_status"] = EvidenceStatus.FAMILY_RECOLLECTION
        body = EventUpdate(**values)
        if review_policy.needs_review(ctx, "all", [q.person_id], [e]):
            return _propose(
                ctx,
                q,
                ProposalItemIn(
                    target_type=ReviewTarget.EVENT,
                    op=ProposalOp.UPDATE,
                    target_id=e.id,
                    patch=body.model_dump(mode="json", exclude_unset=True),
                ),
            )
        e = genealogy.update_event(ctx, e.id, body)
        for k, v in _provenance(ctx, q).items():
            if getattr(e, k) is None:
                setattr(e, k, v)
        return FACT
    genealogy.create_event(
        ctx,
        EventIn(
            type=_VITAL[q.kind],
            participants=[ParticipantIn(person_id=q.person_id)],
            evidence_status=EvidenceStatus.FAMILY_RECOLLECTION,
            **({"is_preferred": False} if recorded else {}),
            **values,
        ),
        **_provenance(ctx, q),
    )
    return ALTERNATIVE if recorded else FACT


# ---- a parent or spouse
def close_relatives(
    ctx: TreeContext, person_ids: Iterable[uuid.UUID]
) -> tuple[
    dict[uuid.UUID, list[uuid.UUID]], dict[uuid.UUID, list[uuid.UUID]], dict[uuid.UUID, list[uuid.UUID]]
]:
    """Recorded parents, partners and children of each person. People who are not part of the tree
    for this member (removed, or concealed from them) are left out, as in every other view."""
    ids = set(person_ids)
    absent = engine.absent_ids(ctx)
    parents: dict[uuid.UUID, list[uuid.UUID]] = {i: [] for i in ids}
    partners: dict[uuid.UUID, list[uuid.UUID]] = {i: [] for i in ids}
    children: dict[uuid.UUID, list[uuid.UUID]] = {i: [] for i in ids}
    if not ids:
        return parents, partners, children
    for a, b, t in ctx.db.execute(
        select(Relationship.person_a_id, Relationship.person_b_id, Relationship.type)
        .where(
            Relationship.tree_id == ctx.tree_id,
            Relationship.evidence_status.notin_(_REJECTED),
            Relationship.person_a_id.in_(ids) | Relationship.person_b_id.in_(ids),
        )
        .order_by(Relationship.created_at, Relationship.id)
    ):
        if a in absent or b in absent:
            continue
        if t in PARENT_TYPES:
            if b in ids and a not in parents[b]:
                parents[b].append(a)
            if a in ids and b not in children[a]:
                children[a].append(b)
        elif t in UNION_TYPES:
            for x, y in ((a, b), (b, a)):
                if x in ids and y not in partners[x]:
                    partners[x].append(y)
    return parents, partners, children


def _apply_relative(ctx: TreeContext, q: RelativeQuestion, name: str) -> Applied:
    """Nobody recorded yet: add them. Someone recorded without a name: name them. Someone recorded
    already (or who may be the one asked about): keep the answer in the notes, change nobody."""
    parents, partners, _ = close_relatives(ctx, [q.person_id])
    if q.kind == QuestionKind.SPOUSE_NAME:
        sex = None
        known = partners[q.person_id]
        same = known
    else:
        sex = SexAtBirth.MALE if q.kind == QuestionKind.FATHER_NAME else SexAtBirth.FEMALE
        known = parents[q.person_id]
        sexes = dict(
            ctx.db.execute(
                select(Person.id, Person.sex_at_birth).where(
                    Person.tree_id == ctx.tree_id, Person.id.in_(known)
                )
            )
            .tuples()
            .all()
        )
        same = [p for p in known if sexes.get(p) == sex]
        if not same and (len(known) >= 2 or any(sexes.get(p) is None for p in known)):
            return _note_for(ctx, q)  # one of them may already be the parent asked about
    name_in = NameIn(
        full_name_as_recorded=name, is_preferred=True, evidence_status=EvidenceStatus.FAMILY_RECOLLECTION
    )
    states = provisional.states(ctx)
    unnamed = [p for p in same if states.get(p) == provisional.ProvisionalState.NEEDS_DETAILS]
    if unnamed and len(same) == 1:
        named = genealogy.add_name(ctx, unnamed[0], name_in)
        for k, v in _provenance(ctx, q).items():
            setattr(named, k, v)
        return FACT
    if same:
        return _note_for(ctx, q)
    person = genealogy.create_person(ctx, PersonCreate(names=[name_in], sex_at_birth=sex))
    parent = q.kind != QuestionKind.SPOUSE_NAME
    genealogy.create_relationship(
        ctx,
        RelationshipIn(
            person_a_id=person.id,
            person_b_id=q.person_id,
            type=RelationshipType.BIOLOGICAL_PARENT if parent else RelationshipType.SPOUSE,
            evidence_status=EvidenceStatus.FAMILY_RECOLLECTION,
        ),
        **_provenance(ctx, q),
    )
    return FACT


# ---- text on the person
def _update_person(
    ctx: TreeContext, q: RelativeQuestion, person: Person, changes: dict[str, Any], done: Applied
) -> Applied:
    if review_policy.needs_review(ctx, "all", [person.id], [person]):
        return _propose(
            ctx,
            q,
            ProposalItemIn(
                target_type=ReviewTarget.PERSON, op=ProposalOp.UPDATE, target_id=person.id, patch=changes
            ),
        )
    genealogy.update_person(ctx, person.id, PersonUpdate(**changes))
    return done


def _note_for(ctx: TreeContext, q: RelativeQuestion) -> Applied:
    return _add_note(ctx, q, lookup.get_person_subject(ctx, q.person_id), (q.answer_text or "").strip())


def _add_note(ctx: TreeContext, q: RelativeQuestion, subject: Subject, text: str) -> Applied:
    if not can_view_field(ctx, subject, FieldGroup.NOTES):
        raise Forbidden("This person's notes are private, so you cannot add to them", code="field_hidden")
    person = subject.person
    heading = q.custom_text or _NOTE_HEADING[q.language].get(q.kind)
    when = (q.answered_at or _now()).date()
    note = (f"{heading}\n" if heading else "") + f"{text}\n— {q.answered_by_name}, {when:%d-%m-%Y}"
    notes = f"{person.notes.rstrip()}\n\n{note}" if person.notes and person.notes.strip() else note
    if len(notes) > MAX_NOTES:
        raise Conflict("This person's notes are full. Make room before adding this.", code="notes_full")
    return _update_person(ctx, q, person, {"notes": notes}, (QuestionOutcome.NOTE, None))
