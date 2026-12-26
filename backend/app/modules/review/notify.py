"""In-app notifications for proposals and challenges (ADR-0021 §7).

A notification stores a kind and ids only. Its text is built when it is read, with the reader's
current permissions, so it never shows more than the reader may see now: a person the reader can
no longer see becomes "someone in the tree". Nothing is sent outside the app.
"""

from __future__ import annotations

import datetime as dt
import uuid
from collections.abc import Iterable
from typing import Any

from sqlalchemy import func, select, update

from app.authz.context import TreeContext
from app.authz.permissions import Permission, permissions_for
from app.models import (
    AdminNomination,
    BranchMembership,
    ChangeProposal,
    ChangeProposalItem,
    ProfileClaim,
    RelativeQuestion,
    TreeMembership,
    TreeVocabularyTerm,
    User,
    UserNotification,
)
from app.models.enums import ClaimKind, NotificationKind, ReviewTarget, Role
from app.modules.genealogy import lookup

TEXT = {
    NotificationKind.PROPOSAL_TO_REVIEW: "{actor} proposed {n} change(s) to {person} for review.",
    NotificationKind.PROPOSAL_ACCEPTED: "Your proposed change to {person} was accepted.",
    NotificationKind.PROPOSAL_REJECTED: "Your proposed change to {person} was not accepted.",
    NotificationKind.PROPOSAL_STALE: "Your proposed change to {person} is out of date: the record changed first.",
    NotificationKind.CHALLENGE_OPENED: "{actor} suggested a correction about {person}.",
    NotificationKind.CHALLENGE_UPHELD: "Your suggested correction about {person} was accepted.",
    NotificationKind.CHALLENGE_DISMISSED: "Your suggested correction about {person} was not accepted.",
    NotificationKind.PROPOSAL_COMMENT: "{actor} commented on a proposed change to {person}.",
    NotificationKind.OFFER_ACCEPTED: "Your family's entry “{label}” was added to the common suggestions.",
    NotificationKind.OFFER_DECLINED: "Your family's entry “{label}” was not added to the common suggestions.",
    # Family Admin nominations (ADR-0006 amendment of 9 Nov 2026); "{nominee}" is "you" for the nominee
    NotificationKind.NOMINATION_CREATED: "{actor} nominated {nominee} to be a family admin.",
    NotificationKind.NOMINATION_ACCEPTED: "{Nominee} accepted the nomination to be a family admin.",
    NotificationKind.NOMINATION_DECLINED: "{Nominee} declined the nomination to be a family admin.",
    NotificationKind.NOMINATION_APPROVED: "An owner approved the nomination of {nominee} to be a family admin.",
    NotificationKind.NOMINATION_REJECTED: "An owner did not approve the nomination of {nominee} to be a family admin.",
    NotificationKind.NOMINATION_EXPIRED: "The nomination of {nominee} to be a family admin expired.",
    NotificationKind.NOMINATION_LAPSED: "The nomination of {nominee} to be a family admin lapsed.",
    # ADR-0027 §5: the owner's record was narrowed because someone or an event linked to it is private
    NotificationKind.DOCUMENT_NARROWED: "Your document {label} was made more private to protect someone linked to it.",
    NotificationKind.TRADITION_NARROWED: "Your tradition entry {label} was made more private to protect someone linked to it.",
    # ADR-0027 §8.2 takedown; "{label}" is the report's reference, never the record
    NotificationKind.RECORD_REPORTED: "A record was reported ({label}); please review the report.",
    NotificationKind.RECORD_SUSPENDED: "One of your records was suspended after a report ({label}). You can appeal. Any offer of its ownership was cancelled; you can make a new one after the suspension is lifted.",
    NotificationKind.SUSPENSION_APPEALED: "An appeal against a suspension needs a decision ({label}).",
    NotificationKind.APPEAL_OVERDUE: "An appeal against a suspension is overdue for a decision ({label}).",
    NotificationKind.SUSPENSION_UPHELD: "The suspension of your record was upheld ({label}); it stays hidden.",
    NotificationKind.SUSPENSION_LIFTED: "The suspension of your record was lifted ({label}).",
    NotificationKind.REPORT_REVIEWED: "Your report {label} was reviewed.",
    # ADR-0044: never says who answered or what they said
    NotificationKind.QUESTION_ANSWERED: "Your question about {person} was answered. Please read the answer.",
    # ADR-0011 amendment of 24 Dec 2026
    NotificationKind.CLAIM_WAITING: "{actor} says the profile of {person} is theirs. Please look at the request.",
    NotificationKind.CLAIM_APPROVED: "Your request was approved. The profile of {person} is now yours.",
}
TEXT_HI = {
    NotificationKind.PROPOSAL_TO_REVIEW: "{actor} ने {person} के लिए {n} बदलाव सुझाए हैं। कृपया देखें।",
    NotificationKind.PROPOSAL_ACCEPTED: "{person} के लिए आपका सुझाया बदलाव स्वीकार हुआ।",
    NotificationKind.PROPOSAL_REJECTED: "{person} के लिए आपका सुझाया बदलाव स्वीकार नहीं हुआ।",
    NotificationKind.PROPOSAL_STALE: "{person} के लिए आपका सुझाव पुराना हो गया है: जानकारी पहले ही बदल चुकी है।",
    NotificationKind.CHALLENGE_OPENED: "{actor} ने {person} की जानकारी में सुधार सुझाया है।",
    NotificationKind.CHALLENGE_UPHELD: "{person} के बारे में आपका सुझाया सुधार मान लिया गया।",
    NotificationKind.CHALLENGE_DISMISSED: "{person} के बारे में आपका सुझाया सुधार नहीं माना गया।",
    NotificationKind.PROPOSAL_COMMENT: "{actor} ने {person} के सुझाए बदलाव पर टिप्पणी की है।",
    NotificationKind.OFFER_ACCEPTED: "आपके परिवार की प्रविष्टि “{label}” साझा सुझावों में जोड़ी गई।",
    NotificationKind.OFFER_DECLINED: "आपके परिवार की प्रविष्टि “{label}” साझा सुझावों में नहीं जोड़ी गई।",
    NotificationKind.NOMINATION_CREATED: "{actor} ने पारिवारिक एडमिन के लिए नामांकन किया: {nominee}।",
    NotificationKind.NOMINATION_ACCEPTED: "पारिवारिक एडमिन का नामांकन स्वीकार किया गया: {nominee}।",
    NotificationKind.NOMINATION_DECLINED: "पारिवारिक एडमिन का नामांकन अस्वीकार किया गया: {nominee}।",
    NotificationKind.NOMINATION_APPROVED: "स्वामी ने पारिवारिक एडमिन के नामांकन को मंज़ूरी दी: {nominee}।",
    NotificationKind.NOMINATION_REJECTED: "स्वामी ने पारिवारिक एडमिन के नामांकन को मंज़ूरी नहीं दी: {nominee}।",
    NotificationKind.NOMINATION_EXPIRED: "पारिवारिक एडमिन के नामांकन की अवधि समाप्त हुई: {nominee}।",
    NotificationKind.NOMINATION_LAPSED: "पारिवारिक एडमिन का नामांकन रद्द हो गया: {nominee}।",
    NotificationKind.DOCUMENT_NARROWED: "आपका दस्तावेज़ {label} उससे जुड़े किसी व्यक्ति की सुरक्षा के लिए अधिक निजी किया गया।",
    NotificationKind.TRADITION_NARROWED: "आपकी परंपरा प्रविष्टि {label} उससे जुड़े किसी व्यक्ति की सुरक्षा के लिए अधिक निजी की गई।",
    NotificationKind.RECORD_REPORTED: "एक अभिलेख की शिकायत हुई है ({label}); कृपया शिकायत देखें।",
    NotificationKind.RECORD_SUSPENDED: "शिकायत के बाद आपका एक अभिलेख रोका गया है ({label})। आप अपील कर सकते हैं। उसका स्वामित्व देने का कोई भी प्रस्ताव रद्द हो गया है; रोक हटने के बाद आप नया प्रस्ताव दे सकते हैं।",
    NotificationKind.SUSPENSION_APPEALED: "रोक के विरुद्ध एक अपील पर निर्णय चाहिए ({label})।",
    NotificationKind.APPEAL_OVERDUE: "रोक के विरुद्ध अपील पर निर्णय का समय बीत चुका है ({label})।",
    NotificationKind.SUSPENSION_UPHELD: "आपके अभिलेख पर रोक बनी रहेगी ({label}); वह छिपा रहेगा।",
    NotificationKind.SUSPENSION_LIFTED: "आपके अभिलेख से रोक हटा दी गई है ({label})।",
    NotificationKind.REPORT_REVIEWED: "आपकी शिकायत {label} देख ली गई है।",
    NotificationKind.QUESTION_ANSWERED: "{person} के बारे में आपके सवाल का जवाब आ गया है। कृपया पढ़ें।",
    NotificationKind.CLAIM_WAITING: "{actor} का कहना है कि {person} की प्रोफ़ाइल उनकी है। कृपया देखकर मंज़ूरी दें।",
    NotificationKind.CLAIM_APPROVED: "आपका अनुरोध स्वीकार हुआ। {person} की प्रोफ़ाइल अब आपकी है।",
}
# someone asks to be removed from the tree: the same kind, worded apart
REMOVAL = {
    "en": "{person} asked to be removed from the tree. Please look at the request.",
    "hi": "{person} ने वंशवृक्ष से हटाए जाने का अनुरोध किया है। कृपया देखें।",
}
# a parent or guardian has consented for a child and waits for an admin who knows them (ADR-0054)
GUARDIAN = {
    "en": "{actor} says they are the parent or guardian of {person}. Please confirm it if you know them.",
    "hi": "{actor} का कहना है कि वे {person} के माता-पिता या अभिभावक हैं। आप उन्हें जानते हों तो पुष्टि करें।",
}
GUARDIAN_DONE = {
    "en": "Your consent for {person} was confirmed.",
    "hi": "{person} के लिए आपकी सहमति की पुष्टि हो गई है।",
}
WORDS = {
    "en": {
        "someone": "someone in the tree",
        "actor": "A family member",
        "entry": "an entry",
        "you": "you",
        "member": "a member",
        "gone": "(no longer available)",
        "report": "a report",
        "tradition": "a family tradition",
        "words": "the family's relationship words",
    },
    "hi": {
        "someone": "वंशवृक्ष के एक सदस्य",
        "actor": "परिवार के एक सदस्य",
        "entry": "एक प्रविष्टि",
        "you": "आप",
        "member": "एक सदस्य",
        "gone": "(अब उपलब्ध नहीं)",
        "report": "एक शिकायत",
        "tradition": "परिवार की एक परंपरा",
        "words": "परिवार के रिश्तों के शब्द",
    },
}
CLAIM_KINDS = frozenset({NotificationKind.CLAIM_WAITING, NotificationKind.CLAIM_APPROVED})
TAKEDOWN_KINDS = frozenset(
    {
        NotificationKind.RECORD_REPORTED,
        NotificationKind.RECORD_SUSPENDED,
        NotificationKind.SUSPENSION_APPEALED,
        NotificationKind.APPEAL_OVERDUE,
        NotificationKind.SUSPENSION_UPHELD,
        NotificationKind.SUSPENSION_LIFTED,
        NotificationKind.REPORT_REVIEWED,
    }
)
NARROWED_KINDS = frozenset({NotificationKind.DOCUMENT_NARROWED, NotificationKind.TRADITION_NARROWED})
# ADR-0046 §5: worded by app.modules.notifications.invites from the invitation's current state
INVITE_KINDS = frozenset({NotificationKind.INVITATION_EXPIRING, NotificationKind.CLAIM_INVITE_EXPIRING})
NOMINATION_KINDS = frozenset(k for k in NotificationKind if k.value.startswith("nomination_"))


def reviewers_for(
    ctx: TreeContext, people: Iterable[uuid.UUID], exclude: uuid.UUID | None
) -> list[uuid.UUID]:
    """Members with change.review over every person concerned."""
    people = [p for p in people if p]
    out = []
    for m in ctx.db.scalars(select(TreeMembership).where(TreeMembership.tree_id == ctx.tree_id)):
        if m.user_id == exclude:
            continue
        roles = frozenset(Role(r) for r in m.roles)
        if Permission.CHANGE_REVIEW not in permissions_for(roles):
            continue
        admin = bool(roles & {Role.OWNER, Role.FAMILY_ADMIN})
        if not admin and m.branch_id is not None:
            branch = set(
                ctx.db.scalars(
                    select(BranchMembership.person_id).where(
                        BranchMembership.tree_id == ctx.tree_id, BranchMembership.branch_id == m.branch_id
                    )
                )
            )
            if any(p not in branch for p in people):
                continue
        out.append(m.user_id)
    return out


def send(
    ctx: TreeContext, user_ids: Iterable[uuid.UUID], kind: NotificationKind, proposal_id: uuid.UUID | None
) -> None:
    for uid in dict.fromkeys(u for u in user_ids if u):
        ctx.db.add(
            UserNotification(
                tree_id=ctx.tree_id,
                user_id=uid,
                kind=kind,
                proposal_id=proposal_id,
                actor_id=ctx.user_id,
                created_by=ctx.user_id,
            )
        )


def _lang(ctx: TreeContext) -> str:
    return "hi" if ctx.user and (ctx.user.preferred_language or "").lower().startswith("hi") else "en"


def _text(
    ctx: TreeContext,
    n: UserNotification,
    proposals: dict[uuid.UUID, ChangeProposal],
    counts: dict[uuid.UUID, int],
    names: dict[uuid.UUID, str],
    family_records: dict[uuid.UUID, str],
) -> str:
    if n.kind in INVITE_KINDS:
        from app.modules.notifications import invites

        return invites.notice_text(ctx, n)
    lang = _lang(ctx)
    words = WORDS[lang]
    template = (TEXT_HI if lang == "hi" else TEXT)[n.kind]
    p = proposals.get(n.proposal_id) if n.proposal_id else None
    person = words["someone"]
    if p is not None and p.person_id is None and p.id in family_records:
        person = family_records[p.id]
    if p is not None and p.person_id is not None:
        visible = lookup.visible_subjects(ctx, [p.person_id])
        if p.person_id in visible:
            person = visible[p.person_id].person.preferred_display_name or person
    if n.kind == NotificationKind.QUESTION_ANSWERED and n.subject_id is not None:
        question = ctx.db.get(RelativeQuestion, n.subject_id)
        if question is not None and question.tree_id == ctx.tree_id:
            visible = lookup.visible_subjects(ctx, [question.person_id])
            if question.person_id in visible:
                person = visible[question.person_id].person.preferred_display_name or person
    actor = names.get(n.actor_id, words["actor"]) if n.actor_id else words["actor"]
    if n.kind in CLAIM_KINDS and n.subject_id is not None:
        claim = ctx.db.get(ProfileClaim, n.subject_id)
        if claim is not None and claim.tree_id == ctx.tree_id:
            visible = lookup.visible_subjects(ctx, [claim.person_id])
            if claim.person_id in visible:
                person = visible[claim.person_id].person.preferred_display_name or person
            if claim.kind == ClaimKind.REMOVAL:
                template = REMOVAL[lang]
            elif ctx.is_admin:  # who asked is not a member yet; admins see them on the claims page too
                claimant = ctx.db.get(User, claim.user_id)
                actor = claimant.display_name if claimant is not None else actor
            if claim.kind == ClaimKind.GUARDIAN:
                template = (GUARDIAN if n.kind == NotificationKind.CLAIM_WAITING else GUARDIAN_DONE)[lang]
    label = words["entry"]
    if n.subject_id is not None and n.kind in (
        NotificationKind.OFFER_ACCEPTED,
        NotificationKind.OFFER_DECLINED,
    ):
        term = ctx.db.get(TreeVocabularyTerm, n.subject_id)
        label = term.label if term is not None and term.tree_id == ctx.tree_id else label
    if n.kind in NARROWED_KINDS:
        label = _record_label(ctx, n)
    if n.kind in TAKEDOWN_KINDS:
        label = _report_reference(ctx, n)
    nominee = words["member"]
    if n.kind in NOMINATION_KINDS and n.subject_id is not None:
        nomination = ctx.db.get(AdminNomination, n.subject_id)
        if nomination is not None and nomination.tree_id == ctx.tree_id:
            if nomination.nominee_user_id == n.user_id:
                nominee = words["you"]
            elif nomination.nominee_user_id is not None:
                user = ctx.db.get(User, nomination.nominee_user_id)
                nominee = user.display_name if user is not None else nominee
    return template.format(
        actor=actor,
        person=person,
        label=label,
        nominee=nominee,
        Nominee=nominee[:1].upper() + nominee[1:],
        n=counts.get(n.proposal_id, 1) if n.proposal_id else 1,
    )


def _record_label(ctx: TreeContext, n: UserNotification) -> str:
    """The record's title, quoted, only while the reader may still see it."""
    from app.models import Document, TraditionEntry
    from app.modules.documents.access import can_view_document
    from app.modules.traditions.sharing import entry_allows

    if n.subject_id is None:
        return WORDS[_lang(ctx)]["gone"]
    if n.kind == NotificationKind.DOCUMENT_NARROWED:
        doc = ctx.db.get(Document, n.subject_id)
        if (
            doc is not None
            and doc.tree_id == ctx.tree_id
            and doc.deleted_at is None
            and can_view_document(ctx, doc)
        ):
            return f"“{doc.title}”"
    else:
        entry = ctx.db.get(TraditionEntry, n.subject_id)
        if entry is not None and entry.tree_id == ctx.tree_id and entry_allows(ctx, entry):
            return f"“{entry.title}”"
    return WORDS[_lang(ctx)]["gone"]


def _report_reference(ctx: TreeContext, n: UserNotification) -> str:
    """The report's reference: the subject is the report, or the suspension it led to."""
    from app.models import RecordReport, RecordSuspension

    if n.subject_id is None:
        return WORDS[_lang(ctx)]["report"]
    report_id = n.subject_id
    if n.kind not in (NotificationKind.RECORD_REPORTED, NotificationKind.REPORT_REVIEWED):
        susp = ctx.db.get(RecordSuspension, n.subject_id)
        if susp is None or susp.tree_id != ctx.tree_id:
            return WORDS[_lang(ctx)]["report"]
        report_id = susp.report_id
    rep = ctx.db.get(RecordReport, report_id)
    return rep.reference if rep is not None and rep.tree_id == ctx.tree_id else WORDS[_lang(ctx)]["report"]


def subject_for(ctx: TreeContext, n: UserNotification) -> uuid.UUID | None:
    """The record a narrowing notice links to, or the person whose claim link is ending; other
    kinds expose no subject."""
    if n.kind == NotificationKind.CLAIM_INVITE_EXPIRING:
        from app.modules.notifications import invites

        return invites.person_for(ctx, n)
    return n.subject_id if n.kind in NARROWED_KINDS else None


def list_for(ctx: TreeContext, offset: int, limit: int) -> tuple[list[dict[str, Any]], int, bool]:
    if ctx.user_id is None:
        return [], 0, False
    base = select(UserNotification).where(
        UserNotification.tree_id == ctx.tree_id, UserNotification.user_id == ctx.user_id
    )
    rows = list(
        ctx.db.scalars(base.order_by(UserNotification.created_at.desc()).offset(offset).limit(limit + 1))
    )
    unread = (
        ctx.db.scalar(
            select(func.count())
            .select_from(UserNotification)
            .where(
                UserNotification.tree_id == ctx.tree_id,
                UserNotification.user_id == ctx.user_id,
                UserNotification.read_at.is_(None),
            )
        )
        or 0
    )
    page = rows[:limit]
    pids = {n.proposal_id for n in page if n.proposal_id}
    proposals = (
        {p.id: p for p in ctx.db.scalars(select(ChangeProposal).where(ChangeProposal.id.in_(pids)))}
        if pids
        else {}
    )
    counts = (
        dict(
            ctx.db.execute(
                select(ChangeProposalItem.proposal_id, func.count())
                .where(ChangeProposalItem.proposal_id.in_(pids))
                .group_by(ChangeProposalItem.proposal_id)
            ).all()
        )
        if pids
        else {}
    )
    # proposals about the family as a whole (a tradition, the family's words), ADR-0026
    family_records: dict[uuid.UUID, str] = {}
    if pids:
        for pid, t in ctx.db.execute(
            select(ChangeProposalItem.proposal_id, ChangeProposalItem.target_type).where(
                ChangeProposalItem.proposal_id.in_(pids),
                ChangeProposalItem.target_type.in_([ReviewTarget.TRADITION, ReviewTarget.KINSHIP_WORD]),
            )
        ).all():
            family_records[pid] = WORDS[_lang(ctx)]["tradition" if t == ReviewTarget.TRADITION else "words"]
    actors = {n.actor_id for n in page if n.actor_id}
    names = (
        dict(
            ctx.db.execute(
                select(User.id, User.display_name)
                .join(TreeMembership, TreeMembership.user_id == User.id)
                .where(TreeMembership.tree_id == ctx.tree_id, User.id.in_(actors))
            ).all()
        )
        if actors
        else {}
    )
    items = [
        {
            "id": n.id,
            "kind": n.kind,
            "proposal_id": n.proposal_id,
            "subject_id": subject_for(ctx, n),
            "text": _text(ctx, n, proposals, counts, names, family_records),
            "created_at": n.created_at,
            "read": n.read_at is not None,
        }
        for n in page
    ]
    return items, unread, len(rows) > limit


def mark_read(ctx: TreeContext, ids: list[uuid.UUID]) -> None:
    stmt = update(UserNotification).where(
        UserNotification.tree_id == ctx.tree_id,
        UserNotification.user_id == ctx.user_id,
        UserNotification.read_at.is_(None),
    )
    if ids:
        stmt = stmt.where(UserNotification.id.in_(ids))
    ctx.db.execute(stmt.values(read_at=dt.datetime.now(dt.UTC)))
