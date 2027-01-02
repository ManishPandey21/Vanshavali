from __future__ import annotations

import datetime as dt
from typing import Literal

from app.api.schemas import ApiModel

Cell = str | int | float | bool | None


class SystemSessionOut(ApiModel):
    # sign in again with password and authenticator code after this time
    mfa_valid_until: dt.datetime


class TableOut(ApiModel):
    name: str
    group: Literal["reference", "accounts", "family", "audit"]
    # whether its rows may be looked at
    rows_open: bool
    # null with ``few``: between 1 and 9. null without it: not counted yet.
    rows: int | None
    few: bool
    # since 30 days before the count; null when unknown or when it would reveal a small count
    change: int | None


class TableItemOut(TableOut):
    # so that the list can be searched by column as well
    column_names: list[str]


class TableListOut(ApiModel):
    items: list[TableItemOut]
    counted_on: dt.date | None


class ColumnOut(ApiModel):
    name: str
    kind: Literal["text", "number", "yes_no", "date", "datetime", "id", "list", "structured"]
    required: bool
    points_to: str | None
    values: Literal["shown", "masked", "hidden", "never"]


class TableDetailOut(TableOut):
    counted_on: dt.date | None
    columns: list[ColumnOut]
    # for the list of rows: its few columns, those a search looks in, and the yes/no filters
    lead: list[str]
    search: list[str]
    filters: list[str]
