"""Render jobs and artifacts (ADR-0017, ADR-0051, ADR-0052; docs/architecture/family-film-rendering.md).

Lifecycle: ``queued`` → ``running`` → ``succeeded`` | ``failed``; ``cancelled`` by the requester while
queued or running; ``withdrawn`` when someone in it is permanently deleted. The payload is built *as
the requester* when the job is created, stored encrypted, rendered on the render queue and purged when
the job ends. Artifacts are encrypted too, expire, and can be opened only by the requester through
short-lived signed URLs. Tree admins see that a job exists, never its files (ADR-0027 §1).
"""

from __future__ import annotations

import datetime as dt
import hashlib
import json
import logging
import time
import uuid
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.authz.context import TreeContext
from app.authz.permissions import Permission
from app.core import audit, events
from app.core.config import get_settings
from app.core.db import bind_tree, get_sessionmaker
from app.core.errors import ApiError, Conflict, Forbidden, NotFound, Unauthorized, Unprocessable
from app.core.jobs import enqueue
from app.core.security import sign_payload, verify_signed
from app.core.storage import StorageError, get_store
from app.models import Person, RenderArtifact, RenderJob, RenderSubject, RenderUsage
from app.models.enums import (
    ANIMATED_CHARTS,
    RenderArtifactKind,
    RenderOutput,
    RenderStatus,
    RenderSubjectKind,
)
from app.modules.render import films, payloads
from app.modules.render.films import ACTIVE
from app.modules.render.renderers import RenderError, RenderResult, get_renderer
from app.modules.render.schemas import RenderArtifactOut, RenderJobIn, RenderJobOut

log = logging.getLogger("app.render")

HEARTBEAT_EVERY_S = 15.0
CHANGED = "Someone or something in this export was changed or made private. Make it again."


def _now() -> dt.datetime:
    return dt.datetime.now(dt.UTC)


def _key(tree_id: uuid.UUID, job_id: uuid.UUID, name: str) -> str:
    return f"STANDARD/{tree_id}/render/{job_id}/{name}"


def _require_enabled() -> None:
    if get_settings().render_backend == "disabled":
        raise ApiError(
            "Animated exports are not enabled on this server", code="render_unavailable", status_code=503
        )


def _visible_job(ctx: TreeContext, job_id: uuid.UUID) -> RenderJob:
    job = ctx.db.scalar(select(RenderJob).where(RenderJob.tree_id == ctx.tree_id, RenderJob.id == job_id))
    # a render shows what its requester could see: only they (and tree admins) may see it
    if job is None or (job.requested_by != ctx.user_id and not ctx.is_admin):
        raise NotFound("Render job not found")
    return job


def job_out(ctx: TreeContext, job: RenderJob) -> RenderJobOut:
    arts = list(
        ctx.db.scalars(
            select(RenderArtifact).where(
                RenderArtifact.tree_id == ctx.tree_id, RenderArtifact.job_id == job.id
            )
        )
    )
    return RenderJobOut.model_validate(job).model_copy(
        update={
            "artifacts": [RenderArtifactOut.model_validate(a) for a in arts],
            "mine": job.requested_by == ctx.user_id,
            "expired": films.is_expired(job),
        }
    )


def create_job(ctx: TreeContext, body: RenderJobIn) -> RenderJob:
    if ctx.public or ctx.user_id is None:
        raise Forbidden()
    ctx.require(Permission.TREE_READ)
    _require_enabled()
    if body.chart_type not in ANIMATED_CHARTS:
        raise Unprocessable("This chart has no animated export", code="not_animatable")
    rescue(ctx)
    s = get_settings()
    # one request at a time per tree from here to the commit, so two cannot both take the last place
    ctx.db.execute(select(func.pg_advisory_xact_lock(func.hashtextextended(f"render:{ctx.tree_id}", 0))))
    active = ctx.db.scalar(
        select(func.count())
        .select_from(RenderJob)
        .where(
            RenderJob.tree_id == ctx.tree_id,
            RenderJob.requested_by == ctx.user_id,
            RenderJob.status.in_(ACTIVE),
        )
    )
    if (active or 0) >= s.render_max_active_per_user:
        raise Unprocessable("Wait for your other exports to finish first", code="too_many_active_renders")
    today = ctx.db.scalar(
        select(func.count())
        .select_from(RenderUsage)
        .where(RenderUsage.tree_id == ctx.tree_id, RenderUsage.created_at >= _now() - dt.timedelta(days=1))
    )
    if (today or 0) >= s.render_max_per_day_per_tree:
        raise Unprocessable("This tree has reached today's limit of exports", code="render_quota_reached")
    film = payloads.build(ctx, body.chart_type, body.settings)
    raw = json.dumps({"composition": film.composition, "props": film.props}, ensure_ascii=False).encode()
    if len(raw) > s.render_max_payload_bytes:
        raise Unprocessable(
            "This export is too large; choose fewer generations or photos", code="payload_too_large"
        )
    job = RenderJob(
        tree_id=ctx.tree_id,
        requested_by=ctx.user_id,
        chart_type=body.chart_type,
        output=body.output,
        settings=body.settings.model_dump(mode="json"),
        notes=film.notes,
        subjects_recorded=True,
        created_by=ctx.user_id,
    )
    ctx.db.add(job)
    ctx.db.flush()
    _record_subjects(ctx, job, film)
    ctx.db.add(
        RenderUsage(tree_id=ctx.tree_id, user_id=ctx.user_id, output=body.output, created_by=ctx.user_id)
    )
    key = _key(ctx.tree_id, job.id, "payload.json")
    get_store().put_immutable(key, raw, key_id="STANDARD")
    job.payload_storage_key = key
    job.payload_sha256 = hashlib.sha256(raw).hexdigest()
    audit.log(
        ctx,
        "render.requested",
        target_type="render_job",
        target_id=job.id,
        details={
            "chart_type": body.chart_type.value,
            "output": body.output.value,
            "living_details": body.settings.include_living_details,
            "minors": body.settings.include_minors,
        },
    )
    ctx.db.commit()
    try:
        queue_render(job.id, ctx.tree_id)
    except Exception as exc:
        log.exception("render job %s could not be queued", job.id)
        ctx.db.refresh(job)
        job.status, job.error_code, job.finished_at = RenderStatus.FAILED, "queue_unavailable", _now()
        films.purge_payload(job)
        ctx.db.commit()
        raise ApiError(
            "Exports cannot be made right now. Try again later.", code="render_unavailable", status_code=503
        ) from exc
    ctx.db.refresh(job)
    return job


def queue_render(job_id: uuid.UUID, tree_id: uuid.UUID) -> None:
    s = get_settings()
    enqueue(
        run_render,
        str(job_id),
        str(tree_id),
        queue=s.render_queue_name,
        timeout=s.render_timeout_seconds + 120,  # the supervisor's own limit always comes first
    )


def _record_subjects(ctx: TreeContext, job: RenderJob, film: payloads.Film) -> None:
    """Write down who is in the film, holding their rows (ADR-0052 §3).

    A permanent deletion locks the same person row first. If it was faster, this waits for it and then
    finds the person gone; if this was faster, the deletion waits and then finds the film.
    """
    people = {sid for kind, sid in film.subjects if kind == RenderSubjectKind.PERSON}
    held = ctx.db.scalars(
        select(Person.id)
        .where(
            Person.tree_id == ctx.tree_id,
            Person.id.in_(people),
            Person.deleted_at.is_(None),
            Person.erased_at.is_(None),
        )
        .order_by(Person.id)
        .with_for_update(read=True, key_share=True)
    ).all()
    if set(held) != people:
        raise Conflict(CHANGED, code="content_changed")
    ctx.db.add_all(
        RenderSubject(tree_id=ctx.tree_id, job_id=job.id, kind=kind, subject_id=sid, shown=sorted(shown))
        for (kind, sid), shown in film.subjects.items()
    )
    ctx.db.flush()


def rescue(ctx: TreeContext) -> None:
    """Jobs whose worker died are found whenever someone looks, not only by the nightly clean-up."""
    again = films.recover(ctx.db, ctx.tree_id)
    ctx.db.commit()
    for job_id in again:
        queue_render(job_id, ctx.tree_id)


def list_jobs(ctx: TreeContext, limit: int = 50) -> list[RenderJob]:
    rescue(ctx)
    stmt = select(RenderJob).where(RenderJob.tree_id == ctx.tree_id)
    if not ctx.is_admin:
        stmt = stmt.where(RenderJob.requested_by == ctx.user_id)
    return list(ctx.db.scalars(stmt.order_by(RenderJob.created_at.desc()).limit(limit)))


def get_job(ctx: TreeContext, job_id: uuid.UUID) -> RenderJob:
    rescue(ctx)
    return _visible_job(ctx, job_id)


def cancel_job(ctx: TreeContext, job_id: uuid.UUID) -> RenderJob:
    """The worker notices within seconds and ends every process of the render (ADR-0051 §5)."""
    job = _visible_job(ctx, job_id)
    ctx.db.refresh(job, with_for_update=True)
    if job.status in ACTIVE:
        job.status, job.finished_at, job.error_code = RenderStatus.CANCELLED, _now(), "cancelled"
        films.purge_payload(job)
        audit.log(ctx, "render.cancelled", target_type="render_job", target_id=job.id)
    return job


# ---------------------------------------------------------------- worker
class _Watch:
    """What the worker tells the database, and asks it, while the renderer works. Each call has its
    own short session, so no transaction stays open for the length of a render."""

    def __init__(self, job_id: uuid.UUID, tree_id: uuid.UUID, attempt: int) -> None:
        self.job_id, self.tree_id, self.attempt = job_id, tree_id, attempt
        self.saved = 0
        self.beat = time.monotonic()

    def _mine(self, db: Session, lock: bool = False) -> RenderJob | None:
        """The job, if it is still this attempt's to finish."""
        bind_tree(db, self.tree_id)
        stmt = select(RenderJob).where(RenderJob.tree_id == self.tree_id, RenderJob.id == self.job_id)
        job = db.scalar(stmt.with_for_update() if lock else stmt)
        ours = job is not None and job.status == RenderStatus.RUNNING and job.attempts == self.attempt
        return job if ours else None

    def progress(self, p: float) -> None:
        pct = max(0, min(99, int(p * 100)))
        if pct - self.saved < 5:
            return
        self.saved = pct
        self._save(pct)

    def _save(self, pct: int | None = None) -> None:
        try:
            with get_sessionmaker()() as db:
                job = self._mine(db, lock=True)
                if job is not None:
                    job.heartbeat_at = _now()
                    job.progress = job.progress if pct is None else pct
                    db.commit()
        except Exception:
            log.warning("render job %s: progress could not be saved", self.job_id)

    def wanted(self) -> bool:
        """False once the job was cancelled, withdrawn, deleted or given to another worker. If the
        database cannot be asked the render goes on: its result needs the database anyway."""
        try:
            with get_sessionmaker()() as db:
                if self._mine(db) is None:
                    return False
        except Exception:
            log.warning("render job %s: could not ask whether it is still wanted", self.job_id)
            return True
        if time.monotonic() - self.beat >= HEARTBEAT_EVERY_S:
            self.beat = time.monotonic()
            self._save()
        return True

    def allowed(self, db: Session, job: RenderJob) -> bool:
        ctx = films.maker_context(db, self.tree_id, job.requested_by)
        return ctx is not None and films.still_allowed(ctx, job)

    def fail(self, code: str, message: str | None) -> str:
        with get_sessionmaker()() as db:
            job = self._mine(db, lock=True)
            if job is None:
                return "stopped"
            job.status, job.error_code, job.error_message = RenderStatus.FAILED, code[:80], message
            job.finished_at = _now()
            films.purge_payload(job)
            db.commit()
        return RenderStatus.FAILED.value

    def publish(self, result: RenderResult) -> str:
        """Save the files, unless the film stopped being wanted or allowed while it was drawn."""
        with get_sessionmaker()() as db:
            job = self._mine(db, lock=True)
            if job is None:
                return "stopped"
            if not self.allowed(db, job):
                raise RenderError("content_changed", CHANGED)
            _store_artifact(db, job, RenderArtifactKind.POSTER_PNG, result.poster, "image/png", result)
            if job.output == RenderOutput.MP4 and result.video is not None:
                _store_artifact(db, job, RenderArtifactKind.VIDEO_MP4, result.video, "video/mp4", result)
            job.status, job.progress, job.renderer = RenderStatus.SUCCEEDED, 100, result.renderer
            job.error_code = job.error_message = None
            job.notes = {**job.notes, **result.notes}
            job.finished_at = _now()
            job.expires_at = films.expiry(job.quality, job.finished_at)
            films.purge_payload(job)
            db.commit()
        return RenderStatus.SUCCEEDED.value


def run_render(job_id: str, tree_id: str) -> str:
    """Render job (render queue). Status, progress and heartbeat are committed as they change."""
    tid, jid = uuid.UUID(tree_id), uuid.UUID(job_id)
    with get_sessionmaker()() as db:
        bind_tree(db, tid)
        job = db.scalar(
            select(RenderJob)
            .where(RenderJob.tree_id == tid, RenderJob.id == jid)
            .with_for_update(skip_locked=True)
        )
        if job is None or job.status != RenderStatus.QUEUED or not job.payload_storage_key:
            return "skipped"
        job.status, job.started_at, job.attempts = RenderStatus.RUNNING, _now(), job.attempts + 1
        job.heartbeat_at = job.started_at
        watch = _Watch(jid, tid, job.attempts)
        key, output = job.payload_storage_key, job.output.value
        db.commit()
        allowed = watch.allowed(db, job)
    start = time.perf_counter()
    try:
        if not allowed:
            raise RenderError("content_changed", CHANGED)
        payload: dict[str, Any] = json.loads(get_store().get(key))
        renderer = get_renderer()
        renderer.wanted = watch.wanted
        result = renderer.render(payload["composition"], payload["props"], output, watch.progress)
        outcome = watch.publish(result)
    except RenderError as exc:
        outcome = watch.fail(exc.code, exc.message or None)
    except Exception as exc:  # unexpected: record a type only (no payload content)
        log.exception("render job %s failed", jid)
        late = type(exc).__name__ == "JobTimeoutException"
        outcome = watch.fail(
            "render_timeout" if late else f"internal_{type(exc).__name__}".lower(),
            "The export could not be rendered",
        )
    if outcome != "stopped":
        events.record_job("render", outcome, time.perf_counter() - start)
    return outcome


def _store_artifact(
    db: Session, job: RenderJob, kind: RenderArtifactKind, data: bytes, mime: str, result: RenderResult
) -> None:
    # each attempt has its own folder: stored objects are never overwritten
    name = "poster.png" if kind == RenderArtifactKind.POSTER_PNG else "video.mp4"
    key = _key(job.tree_id, job.id, f"{job.attempts}/{name}")
    get_store().put_immutable(key, data, key_id="STANDARD")
    db.add(
        RenderArtifact(
            tree_id=job.tree_id,
            job_id=job.id,
            kind=kind,
            storage_key=key,
            mime_type=mime,
            size_bytes=len(data),
            checksum_sha256=hashlib.sha256(data).hexdigest(),
            width=result.width,
            height=result.height,
            duration_s=result.duration_s if kind == RenderArtifactKind.VIDEO_MP4 else None,
            created_by=job.requested_by,
        )
    )
    db.flush()


# ---------------------------------------------------------------- downloads
def _own_job(ctx: TreeContext, job_id: uuid.UUID) -> RenderJob:
    """Only the requester opens a render's files: it may embed their private photos (ADR-0027 §1).
    Tree admins still see other members' jobs, but never download them."""
    job = _visible_job(ctx, job_id)
    if job.requested_by != ctx.user_id:
        raise NotFound("Render job not found")
    return job


def _require_openable(ctx: TreeContext, job: RenderJob) -> None:
    """ADR-0052: a film can stop being available after it was made. Asked for every link and again for
    every download."""
    if job.status == RenderStatus.WITHDRAWN:
        raise Conflict("This export was withdrawn", code="withdrawn")
    if films.is_expired(job):
        raise Conflict("This export is past its date and is no longer kept", code="export_expired")
    if not films.still_allowed(ctx, job):
        raise Conflict(CHANGED, code="content_changed")


def issue_download(ctx: TreeContext, job_id: uuid.UUID, artifact_id: uuid.UUID) -> tuple[str, dt.datetime]:
    job = _own_job(ctx, job_id)
    _require_openable(ctx, job)
    art = ctx.db.scalar(
        select(RenderArtifact).where(
            RenderArtifact.tree_id == ctx.tree_id,
            RenderArtifact.job_id == job.id,
            RenderArtifact.id == artifact_id,
        )
    )
    if art is None:
        raise NotFound("Artifact not found")
    if ctx.user_id is None:
        raise Unauthorized()
    s = get_settings()
    ttl = min(s.download_url_ttl_seconds, 300)
    token = sign_payload(
        {
            "p": "rd",
            "job": str(job.id),
            "art": str(art.id),
            "tree": str(ctx.tree_id),
            "user": str(ctx.user_id),
        },
        ttl_seconds=ttl,
    )
    audit.log(
        ctx,
        "render.download_url_issued",
        target_type="render_job",
        target_id=job.id,
        details={"kind": art.kind.value},
    )
    return f"{s.api_prefix}/render-files/{token}", _now() + dt.timedelta(seconds=ttl)


def resolve_token(token: str) -> dict[str, Any]:
    body = verify_signed(token)
    if body is None or body.get("p") != "rd":
        raise Forbidden("This download link is invalid or has expired", code="invalid_download_token")
    try:
        for k in ("job", "art", "tree", "user"):
            uuid.UUID(body[k])
    except (KeyError, ValueError, TypeError):
        raise Forbidden("This download link is invalid or has expired", code="invalid_download_token")
    return body


def read_artifact(
    ctx: TreeContext, job_id: uuid.UUID, artifact_id: uuid.UUID
) -> tuple[RenderJob, RenderArtifact, bytes]:
    """Authorisation is evaluated again at download time."""
    try:
        job = _own_job(ctx, job_id)
    except NotFound:
        raise Forbidden("This download link is no longer valid", code="invalid_download_token")
    _require_openable(ctx, job)
    art = ctx.db.scalar(
        select(RenderArtifact).where(
            RenderArtifact.tree_id == ctx.tree_id,
            RenderArtifact.job_id == job.id,
            RenderArtifact.id == artifact_id,
        )
    )
    if art is None:
        raise Forbidden("This download link is no longer valid", code="invalid_download_token")
    try:
        data = get_store().get(art.storage_key)
    except (StorageError, OSError) as exc:
        raise Conflict("This export's file is no longer there", code="export_expired") from exc
    audit.log(
        ctx, "render.downloaded", target_type="render_job", target_id=job.id, details={"kind": art.kind.value}
    )
    return job, art, data


def delete_job(ctx: TreeContext, job_id: uuid.UUID) -> None:
    job = cancel_job(ctx, job_id)
    if films.purge_files(ctx.db, job):
        ctx.db.delete(job)
    else:
        # its files could not be deleted now: it leaves everyone's list and maintenance tries again
        job.status, job.requested_by = RenderStatus.WITHDRAWN, None
        job.settings = {}
    audit.log(ctx, "render.deleted", target_type="render_job", target_id=job_id)
