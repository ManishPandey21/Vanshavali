"""What happens to a finished or running film afterwards (ADR-0051 §5, ADR-0052 §§2–4):
is it still allowed, withdraw it, expire it, and rescue it from a worker that died.
"""

from __future__ import annotations

import datetime as dt
import logging
import uuid
from dataclasses import dataclass

from sqlalchemy import delete, func, or_, select
from sqlalchemy.orm import Session

from app.authz.context import TreeContext
from app.core import audit
from app.core.config import get_settings
from app.core.db import bind_tree, get_sessionmaker
from app.core.errors import NotFound
from app.core.storage import StorageError, get_store
from app.models import Document, RenderArtifact, RenderJob, RenderSubject, Tree
from app.models.enums import RenderQuality, RenderStatus, RenderSubjectKind
from app.modules.documents.access import can_download
from app.modules.genealogy import lookup
from app.modules.genealogy.serialize import Serializer
from app.modules.render import payloads
from app.modules.render.schemas import RenderSettings
from app.modules.visualization import service as viz

log = logging.getLogger("app.render")

ACTIVE = (RenderStatus.QUEUED, RenderStatus.RUNNING)
SILENT_AFTER = dt.timedelta(minutes=2)  # a running job with no heartbeat for this long lost its worker
QUEUE_LOST_AFTER = dt.timedelta(days=1)
MAX_ATTEMPTS = 2
KEEP_ROWS = dt.timedelta(days=365)


def now() -> dt.datetime:
    return dt.datetime.now(dt.UTC)


def expiry(quality: RenderQuality, ready: dt.datetime) -> dt.datetime:
    s = get_settings()
    return ready + dt.timedelta(
        days=s.render_keep_days_uhd if quality == RenderQuality.UHD else s.render_keep_days
    )


def is_expired(job: RenderJob) -> bool:
    return job.expires_at is not None and job.expires_at <= now()


# ---------------------------------------------------------------- is it still allowed?
def still_allowed(ctx: TreeContext, job: RenderJob) -> bool:
    """May this film still show what it shows, to its maker, today? (ADR-0052 §3)

    Everyone and everything in it must still be there and visible with at least the facts that were
    shown, and the careful defaults must still hold: someone recorded as living since then is no
    longer someone whose dates a careful film may show.
    """
    if not job.subjects_recorded:
        return True  # made before the list existed: withdrawn by any permanent deletion instead
    rows = ctx.db.scalars(
        select(RenderSubject).where(RenderSubject.tree_id == ctx.tree_id, RenderSubject.job_id == job.id)
    ).all()
    of = {kind: {r.subject_id: set(r.shown) for r in rows if r.kind == kind} for kind in RenderSubjectKind}
    people = of[RenderSubjectKind.PERSON]
    subjects = lookup.visible_subjects(ctx, people)
    if subjects.keys() != people.keys():
        return False
    s = RenderSettings.model_validate(job.settings)
    cards = viz.build_people(ctx, {i: subjects[i] for i, shown in people.items() if shown - {"name"}})
    for pid, shown in people.items():
        subject = subjects[pid]
        if shown and subject.is_minor and not s.include_minors:
            return False
        if shown - {"name"} and subject.is_protected and not s.include_living_details:
            return False
        if not shown - {"name"}:
            continue
        card = cards[pid]
        visible = {
            "birth": card.birth_year is not None,
            "death": card.death_year is not None,
            "place": card.birth_place is not None,
            "village": card.village is not None,
        }
        if not all(visible.get(fact, True) for fact in shown):
            return False
    events = of[RenderSubjectKind.EVENT]
    if events:
        seen = {
            e.id: payloads.event_facts(e)
            for mine in Serializer(ctx).events_for(list(subjects), subjects).values()
            for e in mine
        }
        if any(eid not in seen or not shown <= seen[eid] for eid, shown in events.items()):
            return False
    documents = of[RenderSubjectKind.DOCUMENT]
    if documents:
        docs = ctx.db.scalars(
            select(Document).where(Document.tree_id == ctx.tree_id, Document.id.in_(documents))
        ).all()
        if {d.id for d in docs if d.deleted_at is None and can_download(ctx, d)} != documents.keys():
            return False
    return True


# ---------------------------------------------------------------- files
def purge_payload(job: RenderJob) -> None:
    if job.payload_storage_key:
        try:
            get_store().purge(job.payload_storage_key)
        except (StorageError, OSError):
            log.warning("render payload of job %s could not be removed", job.id)
            return  # the key stays on the row, so maintenance tries again
        job.payload_storage_key = None


def purge_files(db: Session, job: RenderJob) -> bool:
    """Delete the job's files in every stored version. A file that could not be deleted keeps its
    row, so maintenance finds it and tries again. True when nothing is left."""
    done = True
    for art in db.scalars(
        select(RenderArtifact).where(RenderArtifact.tree_id == job.tree_id, RenderArtifact.job_id == job.id)
    ).all():
        try:
            get_store().purge(art.storage_key)
        except (StorageError, OSError):
            log.warning("render artifact %s could not be removed", art.id)
            done = False
            continue
        db.delete(art)
    purge_payload(job)
    db.flush()
    return done and job.payload_storage_key is None


# ---------------------------------------------------------------- withdrawal
def withdraw(db: Session, tree_id: uuid.UUID, kind: RenderSubjectKind, subject_id: uuid.UUID) -> int:
    """Someone or something was permanently deleted: every film with them goes, now.

    Called inside the deleting transaction, which already holds the subject's row lock. A film that is
    being saved waits for its job's lock here, or sees ``withdrawn`` and saves nothing.
    """
    in_film = select(RenderSubject.job_id).where(
        RenderSubject.tree_id == tree_id,
        RenderSubject.kind == kind,
        RenderSubject.subject_id == subject_id,
    )
    jobs = db.scalars(
        select(RenderJob)
        .where(
            RenderJob.tree_id == tree_id,
            RenderJob.status.in_((*ACTIVE, RenderStatus.SUCCEEDED)),
            or_(RenderJob.id.in_(in_film), RenderJob.subjects_recorded.is_(False)),
        )
        .order_by(RenderJob.id)
        .with_for_update()
        .execution_options(populate_existing=True)
    ).all()
    for job in jobs:
        job.status = RenderStatus.WITHDRAWN
        job.error_code, job.error_message = "withdrawn", None
        job.finished_at = job.finished_at or now()
        purge_files(db, job)
    # a typed title may hold the name, also in a film that failed, was cancelled or has expired
    for job in db.scalars(
        select(RenderJob).where(
            RenderJob.tree_id == tree_id,
            or_(RenderJob.id.in_(in_film), RenderJob.subjects_recorded.is_(False)),
        )
    ).all():
        job.settings = {k: v for k, v in job.settings.items() if k not in ("title", "subtitle")}
        db.execute(
            delete(RenderSubject).where(RenderSubject.tree_id == tree_id, RenderSubject.job_id == job.id)
        )
        job.subjects_recorded = True
    db.flush()
    if jobs:
        audit.record(
            db,
            action="render.withdrawn",
            actor_user_id=None,
            tree_id=tree_id,
            target_type=kind.value,
            target_id=subject_id,
            details={"films": len(jobs)},
        )
    return len(jobs)


# ---------------------------------------------------------------- lost workers
def recover(db: Session, tree_id: uuid.UUID) -> list[uuid.UUID]:
    """Give jobs whose worker died one more try, then fail them. Returns the ids to queue again;
    the caller commits first. Safe to run from several places at once: rows in use are skipped."""
    at = now()
    again = []
    lost = db.scalars(
        select(RenderJob)
        .where(
            RenderJob.tree_id == tree_id,
            or_(
                (RenderJob.status == RenderStatus.RUNNING)
                & (func.coalesce(RenderJob.heartbeat_at, RenderJob.started_at) < at - SILENT_AFTER),
                (RenderJob.status == RenderStatus.QUEUED) & (RenderJob.updated_at < at - QUEUE_LOST_AFTER),
            ),
        )
        .with_for_update(skip_locked=True)
        .execution_options(populate_existing=True)
    ).all()
    for job in lost:
        if job.status == RenderStatus.RUNNING and job.attempts < MAX_ATTEMPTS and job.payload_storage_key:
            job.status, job.progress, job.heartbeat_at = RenderStatus.QUEUED, 0, None
            again.append(job.id)
            continue
        job.status, job.error_code, job.finished_at = RenderStatus.FAILED, "worker_lost", at
        job.error_message = "The export was interrupted"
        purge_payload(job)
    db.flush()
    return again


# ---------------------------------------------------------------- maintenance
@dataclass
class CleanUp:
    expired: int = 0
    retried: int = 0
    rows: int = 0
    requeued: int = 0


def _owns_files(db: Session, job: RenderJob) -> bool:
    return job.payload_storage_key is not None or bool(
        db.scalar(
            select(func.count())
            .select_from(RenderArtifact)
            .where(RenderArtifact.tree_id == job.tree_id, RenderArtifact.job_id == job.id)
        )
    )


def clean_up() -> CleanUp:
    """Nightly: delete films past their date and films whose maker has left, retry files that could
    not be deleted, drop rows a year old, and rescue jobs of dead workers. Idempotent."""
    result = CleanUp()
    maker = get_sessionmaker()
    with maker() as db:
        trees = list(db.scalars(select(Tree.id)))
    for tree_id in trees:
        with maker() as db:
            bind_tree(db, tree_id)
            for job in db.scalars(
                select(RenderJob).where(RenderJob.tree_id == tree_id, RenderJob.status.not_in(ACTIVE))
            ).all():
                old = (job.finished_at or job.created_at) < now() - KEEP_ROWS
                ended = job.status != RenderStatus.SUCCEEDED
                due = is_expired(job) or job.requested_by is None or ended or old
                if not due:
                    continue
                if _owns_files(db, job):
                    gone = purge_files(db, job)
                    if ended:
                        result.retried += gone
                    else:
                        result.expired += gone
                    if not gone:
                        db.commit()
                        continue
                if old or job.requested_by is None:
                    db.delete(job)
                    result.rows += 1
                db.commit()
    result.requeued = rescue_all()
    return result


def rescue_all() -> int:
    """Rescue jobs of dead workers in every tree (nightly, and when a render worker starts)."""
    from app.modules.render.service import queue_render

    maker = get_sessionmaker()
    with maker() as db:
        trees = list(db.scalars(select(Tree.id)))
    total = 0
    for tree_id in trees:
        with maker() as db:
            bind_tree(db, tree_id)
            again = recover(db, tree_id)
            db.commit()
        for job_id in again:
            queue_render(job_id, tree_id)
        total += len(again)
    return total


def maker_context(db: Session, tree_id: uuid.UUID, user_id: uuid.UUID | None) -> TreeContext | None:
    """The film's maker as they are now, or None when they are no longer a member."""
    from app.authz.context import load_tree_context
    from app.models import User

    user = db.get(User, user_id) if user_id else None
    if user is None:
        return None
    try:
        return load_tree_context(db, tree_id, user)
    except NotFound:
        return None
