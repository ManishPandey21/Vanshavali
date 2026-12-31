"""Run a render process that always ends (ADR-0051 §5).

The renderer starts Chromium and FFmpeg, and Chromium runs in process groups of its own, so neither
killing the direct child nor killing one process group is enough. While the render works, every
process below it is recorded (with its start time, so a reused pid is never touched); whatever ends
the render, all of them are killed before this module returns.

Linux only for the process records (``/proc``); elsewhere the process group is killed.
"""

from __future__ import annotations

import contextlib
import json
import logging
import os
import signal
import subprocess
import threading
import time
from collections import deque
from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass, field
from pathlib import Path
from typing import IO, Any

log = logging.getLogger("app.render")

POLL_S = 0.5
ASK_EVERY_S = 2.0
GRACE_S = 5.0
MAX_LINE = 64 * 1024

Process = tuple[int, int]  # pid, start time in clock ticks


class Stopped(Exception):
    """The render was stopped before it finished; ``code`` says why."""

    def __init__(self, code: str) -> None:
        super().__init__(code)
        self.code = code


@dataclass
class Outcome:
    returncode: int
    result: dict[str, Any] | None
    stderr_tail: list[str] = field(default_factory=list)


def _table() -> dict[int, tuple[int, int, str]]:
    """pid -> (parent pid, start time, state) for every process, or {} without ``/proc``."""
    out: dict[int, tuple[int, int, str]] = {}
    try:
        entries = os.listdir("/proc")
    except OSError:
        return out
    for name in entries:
        if not name.isdigit():
            continue
        with contextlib.suppress(OSError, ValueError, IndexError):
            stat = Path("/proc", name, "stat").read_text()
            # "pid (comm) state ppid …": comm may hold spaces and parentheses
            f = stat[stat.rindex(")") + 2 :].split()
            out[int(name)] = (int(f[1]), int(f[19]), f[0])
    return out


def descendants(pid: int) -> set[Process]:
    table = _table()
    children: dict[int, list[int]] = {}
    for p, (parent, _, _) in table.items():
        children.setdefault(parent, []).append(p)
    found: set[Process] = set()
    queue = list(children.get(pid, []))
    while queue:
        p = queue.pop()
        found.add((p, table[p][1]))
        queue.extend(children.get(p, []))
    return found


def _alive(processes: set[Process]) -> set[Process]:
    table = _table()
    return {(p, t) for p, t in processes if p in table and table[p][1] == t and table[p][2] != "Z"}


def _kill(processes: set[Process]) -> None:
    for pid, _ in _alive(processes):
        with contextlib.suppress(ProcessLookupError, PermissionError):
            os.kill(pid, signal.SIGKILL)


class _Reader(threading.Thread):
    """Empties one output stream for as long as it is open, keeping only what is needed."""

    def __init__(self, stream: IO[str], on_line: Callable[[str], None]) -> None:
        super().__init__(daemon=True)
        self.stream, self.on_line = stream, on_line

    def run(self) -> None:
        with contextlib.suppress(OSError, ValueError):
            while line := self.stream.readline(MAX_LINE):
                self.on_line(line)


def run(
    cmd: Sequence[str],
    *,
    cwd: Path,
    env: Mapping[str, str],
    timeout: float,
    progress: Callable[[float], None],
    wanted: Callable[[], bool] = lambda: True,
) -> Outcome:
    """Run ``cmd`` until it ends, time runs out (``render_timeout``) or ``wanted()`` is false
    (``cancelled``). Its standard input stays open: a renderer that sees it close knows that this
    process was killed, and ends by itself."""
    started = time.monotonic()
    proc = subprocess.Popen(  # noqa: S603 - fixed argv, no shell
        list(cmd),
        cwd=cwd,
        env=dict(env),
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        errors="replace",
        start_new_session=True,
    )
    state: dict[str, Any] = {"progress": None, "result": None}
    tail: deque[str] = deque(maxlen=20)

    def on_stdout(line: str) -> None:
        try:
            msg = json.loads(line)
        except ValueError:
            return
        if not isinstance(msg, dict):
            return
        if isinstance(msg.get("progress"), int | float):
            state["progress"] = float(msg["progress"])
        elif isinstance(msg.get("result"), dict):
            state["result"] = msg["result"]

    assert proc.stdout is not None and proc.stderr is not None  # noqa: S101 - Popen with PIPE
    readers = [
        _Reader(proc.stdout, on_stdout),
        _Reader(proc.stderr, lambda line: tail.append(line.strip()) if line.strip() else None),
    ]
    for r in readers:
        r.start()
    seen: set[Process] = set()
    reported: float | None = None
    asked = started
    try:
        while True:
            try:
                proc.wait(timeout=POLL_S)
                break
            except subprocess.TimeoutExpired:
                pass
            seen |= descendants(proc.pid)
            now = time.monotonic()
            if now - started > timeout:
                raise Stopped("render_timeout")
            if now - asked >= ASK_EVERY_S:
                asked = now
                if not wanted():
                    raise Stopped("cancelled")
            if state["progress"] is not None and state["progress"] != reported:
                reported = state["progress"]
                progress(state["progress"])
        for r in readers:
            r.join(timeout=2)
        return Outcome(proc.returncode, state["result"], list(tail))
    finally:
        # every way out: finished, timed out, cancelled, RQ's own time limit, an unexpected error
        _end(proc, seen)


def _end(proc: subprocess.Popen[str], seen: set[Process]) -> None:
    if proc.poll() is None:
        seen |= descendants(proc.pid)
        with contextlib.suppress(ProcessLookupError):
            proc.terminate()
        deadline = time.monotonic() + GRACE_S
        while proc.poll() is None and time.monotonic() < deadline:
            time.sleep(0.05)
            seen |= descendants(proc.pid)
    with contextlib.suppress(ProcessLookupError, PermissionError):
        os.killpg(proc.pid, signal.SIGKILL)  # the group outlives its leader
    # a dying browser can start one more process: look again until nothing is left
    for _ in range(40):
        seen |= descendants(proc.pid)
        left = _alive(seen)
        if not left and proc.poll() is not None:
            break
        _kill(left)
        time.sleep(0.05)
    else:
        log.error("render processes could not be ended: %d left", len(_alive(seen)))
    for stream in (proc.stdin, proc.stdout, proc.stderr):
        with contextlib.suppress(OSError, ValueError):
            if stream is not None:
                stream.close()
