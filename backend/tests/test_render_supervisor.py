"""A render always ends, and so does everything it started (ADR-0051 §5). The programs here behave
like the worst renderers: silent, stuck, noisy, deaf to SIGTERM, or with children that hide in
process groups of their own as Chromium's do."""

from __future__ import annotations

import os
import subprocess
import sys
import time
from pathlib import Path

import pytest

from app.modules.render import renderers, supervisor

pytestmark = pytest.mark.skipif(not Path("/proc/self/stat").exists(), reason="needs Linux /proc")


@pytest.fixture(autouse=True)
def quick(monkeypatch):
    monkeypatch.setattr(supervisor, "POLL_S", 0.05)
    monkeypatch.setattr(supervisor, "ASK_EVERY_S", 0.1)
    monkeypatch.setattr(supervisor, "GRACE_S", 0.4)


def run(code: str, tmp_path: Path, timeout: float = 20, **kw):
    kw.setdefault("progress", lambda p: None)
    return supervisor.run(
        [sys.executable, "-c", code], cwd=tmp_path, env={"PATH": os.environ["PATH"]}, timeout=timeout, **kw
    )


def gone(pid: int) -> bool:
    try:
        stat = Path(f"/proc/{pid}/stat").read_text()
    except OSError:
        return True
    return stat[stat.rindex(")") + 2] == "Z"


# starts a child in its own session that ignores SIGTERM, writes its pid, then does what is added
FAMILY = """
import subprocess, sys, time, signal
child = subprocess.Popen([sys.executable, "-c",
    "import signal, time; signal.signal(signal.SIGTERM, signal.SIG_IGN); print('up', flush=True); time.sleep(60)"],
    start_new_session=True, stdout=subprocess.PIPE)
child.stdout.readline()
open("child.pid", "w").write(str(child.pid))
"""


def test_a_silent_render_is_stopped_at_its_limit_with_its_children(tmp_path):
    start = time.monotonic()
    with pytest.raises(supervisor.Stopped) as stopped:
        run(FAMILY + "time.sleep(60)", tmp_path, timeout=1.0)
    assert stopped.value.code == "render_timeout"
    assert time.monotonic() - start < 5
    assert gone(int((tmp_path / "child.pid").read_text()))


def test_a_render_that_ignores_the_request_to_stop_is_killed(tmp_path):
    with pytest.raises(supervisor.Stopped):
        run(
            "import signal, time\nsignal.signal(signal.SIGTERM, signal.SIG_IGN)\ntime.sleep(60)",
            tmp_path,
            0.6,
        )


def test_cancelling_ends_the_work(tmp_path):
    start = time.monotonic()
    with pytest.raises(supervisor.Stopped) as stopped:
        run(FAMILY + "time.sleep(60)", tmp_path, wanted=lambda: not (tmp_path / "child.pid").exists())
    assert stopped.value.code == "cancelled"
    assert time.monotonic() - start < 5
    assert gone(int((tmp_path / "child.pid").read_text()))


def test_children_left_behind_by_a_finished_render_are_ended(tmp_path):
    done = run(FAMILY + 'time.sleep(0.3)\nprint(\'{"result": {"ok": 1}}\')', tmp_path)
    assert done.returncode == 0 and done.result == {"ok": 1}
    assert gone(int((tmp_path / "child.pid").read_text()))


def test_a_flood_of_messages_does_not_block_it(tmp_path):
    """A full, unread pipe used to stop the renderer for ever."""
    seen: list[float] = []
    done = run(
        "import sys, json, time\n"
        "sys.stderr.write('x' * 100 + '\\n' * 1); sys.stderr.write(('warning ' * 20 + '\\n') * 20000)\n"
        "print('not json'); print(json.dumps({'progress': 0.5}), flush=True); time.sleep(0.3)\n"
        "sys.stderr.write('short_code\\n'); print(json.dumps({'result': {'poster': 'p'}}))",
        tmp_path,
        progress=seen.append,
    )
    assert done.result == {"poster": "p"} and seen == [0.5]
    assert done.stderr_tail[-1] == "short_code" and len(done.stderr_tail) == 20


def test_the_renderer_learns_that_its_worker_was_killed(tmp_path):
    """The worker is killed outright, so nothing in it can clean up: its closing pipe is the signal."""
    code = (
        "import sys, os\n"
        "from pathlib import Path\n"
        f"sys.path.insert(0, {str(Path(__file__).parents[1])!r})\n"
        "from app.modules.render import supervisor\n"
        'inner = \'import sys, os; open("r.pid", "w").write(str(os.getpid())); sys.stdin.read()\'\n'
        "supervisor.run([sys.executable, '-c', inner], cwd=Path('.'), env={}, timeout=60, progress=print)"
    )
    worker = subprocess.Popen([sys.executable, "-c", code], cwd=tmp_path)
    pid_file = tmp_path / "r.pid"
    for _ in range(200):
        if pid_file.exists() and pid_file.read_text():
            break
        time.sleep(0.05)
    worker.kill()
    worker.wait()
    for _ in range(100):
        if gone(int(pid_file.read_text())):
            return
        time.sleep(0.05)
    raise AssertionError("the renderer outlived its worker")


def test_the_renderer_is_told_nothing_secret_and_has_no_way_out(monkeypatch, tmp_path):
    for name in ("VSH_SIGNING_KEY", "AWS_SECRET_ACCESS_KEY", "DATABASE_URL", "SMTP_PASSWORD"):
        monkeypatch.setenv(name, "secret")
    monkeypatch.setenv("HTTPS_PROXY", "http://real-proxy:3128")
    env = renderers.render_env(str(tmp_path), "/browser")
    assert "secret" not in env.values()
    assert env["HTTPS_PROXY"] == env["https_proxy"] == "http://127.0.0.1:9"
    assert env["TMPDIR"] == str(tmp_path) and env["PRODUCER_HEADLESS_SHELL_PATH"] == "/browser"


def test_leftover_directories_of_killed_workers_are_removed(monkeypatch, tmp_path):
    monkeypatch.setattr(renderers.tempfile, "gettempdir", lambda: str(tmp_path))
    old, new = tmp_path / "vsh-render-old", tmp_path / "vsh-render-new"
    for d in (old, new, tmp_path / "other"):
        d.mkdir()
        (d / "payload.json").write_text("{}")
    os.utime(old, (1, 1))
    os.utime(tmp_path / "other", (1, 1))
    assert renderers.remove_leftovers(600) == 1
    assert not old.exists() and new.exists() and (tmp_path / "other").exists()


def test_the_former_engine_setting_still_starts(monkeypatch):
    from app.core.config import Settings

    monkeypatch.setenv("VSH_RENDER_BACKEND", "remotion")
    assert Settings().render_backend == "hyperframes"
