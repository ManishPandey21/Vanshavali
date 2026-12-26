"""RQ runs every job in a forked child. A database connection the worker opened before the fork is one
socket in several processes: their messages mix, and jobs crash or read each other's answers."""

from __future__ import annotations

import os

from sqlalchemy import text

from app.core.db import get_engine

PID = text("SELECT pg_backend_pid()")


def _server_process_seen_by_a_child() -> int:
    r, w = os.pipe()
    child = os.fork()
    if child == 0:  # pragma: no cover - another process
        try:
            with get_engine().connect() as c:
                os.write(w, str(c.scalar(PID)).encode())
        finally:
            os._exit(0)  # as RQ's work horse ends
    os.close(w)
    with os.fdopen(r) as f:
        answer = f.read()
    os.waitpid(child, 0)
    assert answer, "the child could not use the database"
    return int(answer)


def test_a_job_never_uses_the_connection_its_worker_opened():
    get_engine().dispose()  # exactly one connection from here on, whatever ran before
    with get_engine().connect() as c:
        for _ in range(8):  # often enough for the driver to prepare the statement
            mine = c.scalar(PID)
    children = {_server_process_seen_by_a_child() for _ in range(3)}
    assert mine not in children and len(children) == 3
    with get_engine().connect() as c:  # and the worker's own connection still works
        assert c.scalar(PID) == mine
