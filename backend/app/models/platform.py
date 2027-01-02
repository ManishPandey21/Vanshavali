"""Platform-wide numbers for the system administration area (ADR-0057). Counts only, never a row."""

from __future__ import annotations

import datetime as dt

from sqlalchemy import DDL, BigInteger, Date, String, event
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base


class TableCount(Base):
    """How many rows one table had on one day. Written only by ``platform_count_tables()``."""

    __tablename__ = "platform_table_count"

    day: Mapped[dt.date] = mapped_column(Date, primary_key=True)
    table_name: Mapped[str] = mapped_column(String(63), primary_key=True)
    row_count: Mapped[int] = mapped_column(BigInteger)


# Row-level security hides every family's rows from the application role, so the counting runs as the
# schema owner. The function takes no argument and returns only how many tables it counted: a caller
# can neither choose a table nor read a row. Its search_path is pinned and names are quoted.
# No "%" here: the text also goes through DDL and the driver, where "%" starts a placeholder.
COUNT_TABLES_SQL = """
CREATE OR REPLACE FUNCTION public.platform_count_tables() RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  t text;
  n bigint;
  done integer := 0;
  today date := (now() AT TIME ZONE 'UTC')::date;
BEGIN
  FOR t IN
    SELECT tablename FROM pg_tables
    WHERE schemaname = 'public' AND tablename <> 'alembic_version' ORDER BY tablename
  LOOP
    EXECUTE 'SELECT count(*) FROM public.' || quote_ident(t) INTO n;
    INSERT INTO public.platform_table_count (day, table_name, row_count) VALUES (today, t, n)
      ON CONFLICT (day, table_name) DO UPDATE SET row_count = EXCLUDED.row_count;
    done := done + 1;
  END LOOP;
  DELETE FROM public.platform_table_count WHERE day < today - 400;
  RETURN done;
END;
$$
"""
COUNT_TABLES_PRIVATE_SQL = "REVOKE ALL ON FUNCTION public.platform_count_tables() FROM PUBLIC"

# Keep create_all() (used by fast tests) equivalent to the migration.
event.listen(TableCount.__table__, "after_create", DDL(COUNT_TABLES_SQL))
event.listen(TableCount.__table__, "after_create", DDL(COUNT_TABLES_PRIVATE_SQL))
