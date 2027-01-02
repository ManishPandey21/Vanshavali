"""The view-only system administration area (ADR-0057). Nothing here changes anything: the one POST
looks up an account, so that the email address stays out of URLs and logs.

Every handler depends on ``SystemReader``: 404 without ``system.read`` or while the area is switched
off, 403 ``admin_mfa_required`` without a recent sign-in with password and authenticator code.
"""

from __future__ import annotations

import datetime as dt
import uuid
from typing import Annotated

from fastapi import APIRouter, Query

from app.api.deps import SystemReader
from app.api.schemas import Page
from app.authz import platform
from app.core import audit
from app.core.config import get_settings
from app.core.errors import NotFound
from app.core.ratelimit import enforce
from app.modules.identity.schemas import EmailIn
from app.modules.sysadmin import people, service
from app.modules.sysadmin.schemas import (
    AccountOut,
    ActivityPageOut,
    Cell,
    SystemSessionOut,
    TableDetailOut,
    TableListOut,
)

router = APIRouter(prefix="/admin/system", tags=["system-admin"])


@router.get("/session", response_model=SystemSessionOut)
def system_session(ctx: SystemReader) -> SystemSessionOut:
    """Also records, once for each sign-in, that the area was opened."""
    if not people.was_opened(ctx.db, ctx.session.id):
        audit.record(
            ctx.db,
            action="sysadmin.opened",
            actor_user_id=ctx.user_id,
            target_type="session",
            target_id=ctx.session.id,
        )
        ctx.db.commit()
    until = platform.session_mfa_valid_until(ctx.user, ctx.session)
    return SystemSessionOut(mfa_valid_until=until or dt.datetime.now(dt.UTC))


@router.get("/tables", response_model=TableListOut)
def list_tables(ctx: SystemReader) -> TableListOut:
    """Every table with its group and platform-wide count; never a row."""
    return service.list_tables(ctx.db)


@router.get("/tables/{name}", response_model=TableDetailOut)
def get_table(name: str, ctx: SystemReader) -> TableDetailOut:
    return service.get_table(ctx.db, name)


@router.get("/tables/{name}/rows", response_model=Page[dict[str, Cell]])
def list_rows(
    name: str,
    ctx: SystemReader,
    q: Annotated[str | None, Query(max_length=100)] = None,
    where: Annotated[list[str] | None, Query(max_length=5, description="column:yes or column:no")] = None,
    cursor: str | None = None,
    limit: Annotated[int, Query(ge=1, le=50)] = 50,
) -> Page[dict[str, Cell]]:
    """One page of a reference or accounts table, masked. Each page looked at is recorded."""
    enforce(f"sysadmin:{ctx.user_id}", get_settings().system_admin_rate_limit_per_minute)
    page = service.list_rows(ctx.db, name, q=q, where=where or [], cursor=cursor, limit=limit)
    audit.record(
        ctx.db,
        action="sysadmin.rows_viewed",
        actor_user_id=ctx.user_id,
        target_type="table",
        details={"table": name},
    )
    ctx.db.commit()
    return page


@router.post("/accounts/lookup", response_model=AccountOut)
def look_up_account(body: EmailIn, ctx: SystemReader) -> AccountOut:
    """One account by its full email address. Found or not, the lookup is recorded without the address."""
    enforce(f"sysadmin-account:{ctx.user_id}", get_settings().system_admin_lookups_per_minute)
    user = people.find_user(ctx.db, body.email)
    found = people.account(ctx.db, user) if user else None
    audit.record(
        ctx.db,
        action="sysadmin.account_opened" if user else "sysadmin.account_not_found",
        actor_user_id=ctx.user_id,
        target_type="user" if user else None,
        target_id=user.id if user else None,
    )
    ctx.db.commit()
    if found is None:
        raise NotFound("No account uses that address", code="account_not_found")
    return found


@router.get("/activity", response_model=ActivityPageOut)
def list_activity(
    ctx: SystemReader,
    administrator: uuid.UUID | None = None,
    days: Annotated[int, Query(ge=1, le=365)] = 30,
    cursor: str | None = None,
    limit: Annotated[int, Query(ge=1, le=50)] = 50,
) -> ActivityPageOut:
    """What administrators and operators did here, newest first. Nothing that belongs to a family."""
    return people.activity(ctx.db, administrator=administrator, days=days, cursor=cursor, limit=limit)
