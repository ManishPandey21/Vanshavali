"""Reading structure, counts and permitted rows (ADR-0057).

Nothing here binds a tree, and table and column names come only from the models and the catalogue: a
name in a request is looked up, never placed in SQL. Hidden columns are not selected at all.
"""

from __future__ import annotations

import datetime as dt
from collections.abc import Iterable
from typing import Any, Literal

from sqlalchemy import Boolean, Column, Table, func, or_, select, text
from sqlalchemy import types as sa
from sqlalchemy.dialects.postgresql import ARRAY, JSONB, UUID
from sqlalchemy.exc import DBAPIError
from sqlalchemy.orm import Session

from app.api.schemas import Page, decode_cursor, encode_cursor
from app.core.db import get_sessionmaker
from app.core.errors import ApiError, Forbidden, NotFound, Unprocessable
from app.models import Base, TableCount
from app.modules.sysadmin import catalogue
from app.modules.sysadmin.catalogue import Group, Show
from app.modules.sysadmin.schemas import (
    Cell,
    ColumnOut,
    TableDetailOut,
    TableItemOut,
    TableListOut,
    TableOut,
)

SMALL = 10  # counts from 1 to 9 are never given
SINCE = dt.timedelta(days=30)
DOTS = "•••"
ROWS_TIMEOUT_MS = 5000


def count_tables() -> int:
    """Count every table once for today (the daily job). The database function does the counting."""
    with get_sessionmaker()() as db:
        db.execute(text("SET LOCAL statement_timeout = 0"))
        n = db.scalar(select(func.public.platform_count_tables()))
        db.commit()
    return int(n or 0)


def _table(name: str) -> Table:
    table = Base.metadata.tables.get(name)
    if table is None:
        raise NotFound("Not found")
    return table


def _counts(db: Session) -> tuple[dt.date | None, dict[str, int], dict[str, int]]:
    def on(day: dt.date | None) -> dict[str, int]:
        rows = db.scalars(select(TableCount).where(TableCount.day == day))
        return {c.table_name: c.row_count for c in rows}

    latest = db.scalar(select(func.max(TableCount.day)))
    if latest is None:
        return None, {}, {}
    earlier = db.scalar(select(func.max(TableCount.day)).where(TableCount.day <= latest - SINCE))
    return latest, on(latest), on(earlier) if earlier else {}


def _table_out(name: str, now: dict[str, int], before: dict[str, int]) -> TableOut:
    n, old = now.get(name), before.get(name)
    few = n is not None and 0 < n < SMALL
    revealing = few or (old is not None and 0 < old < SMALL)
    return TableOut(
        name=name,
        group=catalogue.group_of(name).value,
        rows_open=catalogue.open_spec(name) is not None,
        rows=None if few else n,
        few=few,
        change=None if n is None or old is None or revealing else n - old,
    )


def list_tables(db: Session) -> TableListOut:
    day, now, before = _counts(db)
    return TableListOut(
        items=[
            TableItemOut(
                **_table_out(name, now, before).model_dump(), column_names=list(table.columns.keys())
            )
            for name, table in sorted(Base.metadata.tables.items())
        ],
        counted_on=day,
    )


Kind = Literal["text", "number", "yes_no", "date", "datetime", "id", "list", "structured"]


def _kind(column: Column[Any]) -> Kind:
    kinds: list[tuple[Any, Kind]] = [
        (UUID, "id"),
        (Boolean, "yes_no"),
        (sa.DateTime, "datetime"),
        (sa.Date, "date"),
        (ARRAY, "list"),
        (JSONB, "structured"),
        ((sa.Integer, sa.Numeric), "number"),
    ]
    return next((k for t, k in kinds if isinstance(column.type, t)), "text")


def _values(table: str, column: str) -> Literal["shown", "masked", "hidden", "never"]:
    if catalogue.open_spec(table) is None:
        return "never"
    how = catalogue.show(table, column)
    return "hidden" if how is Show.HIDDEN else "masked" if how in catalogue.MASKED else "shown"


def get_table(db: Session, name: str) -> TableDetailOut:
    table = _table(name)
    day, now, before = _counts(db)
    spec = catalogue.open_spec(name)
    return TableDetailOut(
        **_table_out(name, now, before).model_dump(),
        counted_on=day,
        columns=[
            ColumnOut(
                name=c.name,
                kind=_kind(c),
                required=not c.nullable,
                points_to=min((f.column.table.name for f in c.foreign_keys), default=None),
                values=_values(name, c.name),
            )
            for c in table.columns
        ],
        lead=list(spec.lead) if spec else [],
        search=list(spec.search) if spec else [],
        filters=list(spec.filters) if spec else [],
    )


def _mask_name(value: str) -> str:
    first, *rest = value.split()
    return f"{first} {rest[-1][0]}{DOTS}" if rest else f"{first[0]}{DOTS}"


def _plain(value: Any) -> Cell:
    if value is None or isinstance(value, bool | int | str):
        return value
    if isinstance(value, dict):
        return " / ".join(str(v) for v in map(_plain, value.values()) if v not in (None, "")) or None
    if isinstance(value, list):
        return ", ".join(str(v) for v in map(_plain, value) if v not in (None, "")) or None
    return value.isoformat() if isinstance(value, dt.date) else str(value)


def _cell(how: Show, value: Any) -> Cell:
    if how is Show.FILLED:
        return value is not None
    if value is None or value == "":
        return None
    if how is Show.DAY:
        return str(value.date().isoformat())
    if how is Show.NAME:
        return _mask_name(value) if value.strip() else None
    if how is Show.EMAIL:
        local, _, domain = value.rpartition("@")
        return f"{local[:1]}{DOTS}@{domain}"
    return _plain(value)


def _conditions(table: Table, spec: catalogue.OpenTable, q: str | None, where: Iterable[str]) -> list[Any]:
    out: list[Any] = []
    for item in where:
        name, _, answer = item.partition(":")
        if name not in spec.filters or answer not in ("yes", "no"):
            raise Unprocessable("This filter is not available for this table", code="unknown_filter")
        col = table.c[name]
        yes = col.is_(True) if isinstance(col.type, Boolean) else col.is_not(None)
        out.append(yes if answer == "yes" else ~yes)
    if q and q.strip():
        if not spec.search:
            raise Unprocessable("The rows of this table cannot be searched", code="not_searchable")
        out.append(or_(*(table.c[c].icontains(q.strip(), autoescape=True) for c in spec.search)))
    return out


def list_rows(
    db: Session, name: str, *, q: str | None, where: list[str], cursor: str | None, limit: int
) -> Page[dict[str, Cell]]:
    table = _table(name)
    spec = catalogue.open_spec(name)
    if spec is None:
        raise Forbidden("The rows of this table are not shown here", code="rows_not_shown")
    visible = {c: how for c, how in spec.columns.items() if how is not Show.HIDDEN}
    keys = list(table.primary_key.columns)
    # newest first for accounts (their ids follow time); reference lists in their own order
    order = [k.desc() for k in keys] if catalogue.group_of(name) is Group.ACCOUNTS else keys
    offset = decode_cursor(cursor)
    stmt = (
        select(*(table.c[c] for c in visible))
        .where(*_conditions(table, spec, q, where))
        .order_by(*order)
        .offset(offset)
        .limit(limit + 1)
    )
    try:
        db.execute(text(f"SET LOCAL statement_timeout = {ROWS_TIMEOUT_MS}"))
        rows = db.execute(stmt).mappings().all()
    except DBAPIError as e:
        db.rollback()
        if getattr(e.orig, "sqlstate", None) != "57014":  # query_canceled
            raise
        raise ApiError("This took too long. Try a narrower search.", code="too_slow", status_code=503) from e
    return Page(
        items=[{c: _cell(how, row[c]) for c, how in visible.items()} for row in rows[:limit]],
        next_cursor=encode_cursor(offset + limit) if len(rows) > limit else None,
    )
