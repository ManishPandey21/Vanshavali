"""The view-only system administration area (ADR-0057). Read endpoints only.

Every handler depends on ``SystemReader``: 404 without ``system.read`` or while the area is switched
off, 403 ``admin_mfa_required`` without a recent sign-in with password and authenticator code.
"""

from __future__ import annotations

import datetime as dt
from typing import Annotated

from fastapi import APIRouter, Query

from app.api.deps import SystemReader
from app.api.schemas import Page
from app.authz import platform
from app.core import audit
from app.core.config import get_settings
from app.core.ratelimit import enforce
from app.modules.sysadmin import service
from app.modules.sysadmin.schemas import Cell, SystemSessionOut, TableDetailOut, TableListOut

router = APIRouter(prefix="/admin/system", tags=["system-admin"])


@router.get("/session", response_model=SystemSessionOut)
def system_session(ctx: SystemReader) -> SystemSessionOut:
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
