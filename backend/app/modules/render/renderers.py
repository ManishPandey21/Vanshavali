"""Render backends (ADR-0051): HyperFrames through ``renderer/`` (Node), a deterministic stub for tests, or disabled."""

from __future__ import annotations

import contextlib
import io
import json
import logging
import os
import shutil
import tempfile
import time
from collections.abc import Callable
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from app.core.config import get_settings
from app.modules.render import supervisor

log = logging.getLogger("app.render")


class RenderError(Exception):
    def __init__(self, code: str, message: str = "") -> None:
        super().__init__(code)
        self.code = code[:80]
        self.message = message[:300]


@dataclass
class RenderResult:
    renderer: str
    poster: bytes
    video: bytes | None
    width: int
    height: int
    duration_s: float | None
    notes: dict[str, int] = field(default_factory=dict)  # counts from the film plan (ADR-0051 §4)


ProgressFn = Callable[[float], None]


class StubRenderer:
    """Tests only: a real PNG poster (title text) and a placeholder (not playable) video file."""

    name = "stub"

    def __init__(self) -> None:
        self.wanted: Callable[[], bool] = lambda: True

    def render(
        self, composition: str, props: dict[str, Any], output: str, progress: ProgressFn
    ) -> RenderResult:
        from PIL import Image, ImageDraw

        im = Image.new("RGB", (1280, 720), (251, 246, 236))
        ImageDraw.Draw(im).text(
            (40, 40), f"{composition}: {props['branding']['title']}"[:120], fill=(31, 26, 23)
        )
        buf = io.BytesIO()
        im.save(buf, format="PNG")
        progress(0.5)
        video = b"\x00\x00\x00\x18ftypisom" + b"stub-render" * 10 if output == "mp4" else None
        progress(1.0)
        return RenderResult("stub", buf.getvalue(), video, 1280, 720, 1.0 if video else None)


# What the render process may know about this machine: nothing secret, and no way out (ADR-0051 §7).
_ENV_ALLOWED = ("PATH", "HOME", "LANG", "LC_ALL", "LC_CTYPE", "TZ", "FONTCONFIG_PATH", "FONTCONFIG_FILE")
_NOWHERE = "http://127.0.0.1:9"
_TMP_PREFIX = "vsh-render-"


def render_env(tmp: str, browser: str | None) -> dict[str, str]:
    env = {k: os.environ[k] for k in _ENV_ALLOWED if k in os.environ}
    # the browser's profile and FFmpeg's pieces go into the job's own directory and end with it
    env["TMPDIR"] = tmp
    for name in ("HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY"):
        env[name] = env[name.lower()] = _NOWHERE
    env["NO_PROXY"] = env["no_proxy"] = "localhost,127.0.0.1,::1"
    env["NODE_USE_ENV_PROXY"] = "1"  # Node's own requests follow the settings above only when told to
    env["RENDER_WORKERS"] = os.environ.get("RENDER_WORKERS", "2")
    browser = browser or os.environ.get("PRODUCER_HEADLESS_SHELL_PATH")
    if browser:
        env["PRODUCER_HEADLESS_SHELL_PATH"] = browser
    return env


def remove_leftovers(older_than_s: float) -> int:
    """Directories of renders whose worker was killed outright; they hold family data."""
    removed = 0
    for path in Path(tempfile.gettempdir()).glob(f"{_TMP_PREFIX}*"):
        with contextlib.suppress(OSError):
            if path.is_dir() and time.time() - path.stat().st_mtime > older_than_s:
                shutil.rmtree(path)
                removed += 1
    return removed


class FilmRenderer:
    """Runs ``renderer/scripts/render.mjs`` (HyperFrames, pre-built page) under the supervisor."""

    def __init__(self) -> None:
        s = get_settings()
        self.dir = Path(s.renderer_dir).resolve()
        self.node = s.renderer_node
        self.timeout = s.render_timeout_seconds
        self.browser = s.renderer_browser_executable
        self.wanted: Callable[[], bool] = lambda: True
        self.name = "hyperframes"
        pkg = self.dir / "package.json"
        if pkg.exists():
            deps = json.loads(pkg.read_text()).get("dependencies", {})
            self.name = f"hyperframes@{deps.get('@hyperframes/producer', '?')}"

    def render(
        self, composition: str, props: dict[str, Any], output: str, progress: ProgressFn
    ) -> RenderResult:
        script = self.dir / "scripts" / "render.mjs"
        if not script.exists() or not (self.dir / "build" / "film" / "page.js").exists():
            raise RenderError("renderer_not_installed", "The renderer bundle is not built on this worker")
        remove_leftovers(self.timeout + 300)
        with tempfile.TemporaryDirectory(prefix=_TMP_PREFIX, ignore_cleanup_errors=True) as tmp:
            payload = Path(tmp) / "payload.json"
            # the payload holds family data: readable by this process only, removed with the directory
            fd = os.open(payload, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
            with os.fdopen(fd, "w", encoding="utf-8") as f:
                json.dump({"composition": composition, "props": props}, f, ensure_ascii=False)
            cmd = [self.node, str(script), "--supervised", "--payload", str(payload)]
            cmd += ["--out-dir", tmp, "--output", output]
            try:
                done = supervisor.run(
                    cmd,
                    cwd=self.dir,
                    env=render_env(tmp, self.browser),
                    timeout=self.timeout,
                    progress=progress,
                    wanted=self.wanted,
                )
            except supervisor.Stopped as exc:
                message = "Rendering took too long" if exc.code == "render_timeout" else ""
                raise RenderError(exc.code, message) from None
            result = done.result
            if done.returncode != 0 or result is None:
                last = done.stderr_tail[-1] if done.stderr_tail else ""
                code = last if last and len(last) < 60 and " " not in last else "render_failed"
                # never log the payload or the renderer's full output (it can quote names)
                log.warning("render failed: code=%s exit=%s", code, done.returncode)
                raise RenderError(code, "The renderer could not produce the export")
            poster = Path(result["poster"]).read_bytes()
            video = Path(result["video"]).read_bytes() if result.get("video") else None
            frames, fps = int(result.get("durationInFrames") or 0), int(result.get("fps") or 30)
            notes = result.get("notes")
            return RenderResult(
                self.name,
                poster,
                video,
                int(result.get("width") or 1280),
                int(result.get("height") or 720),
                round(frames / fps, 2) if video and fps else None,
                {k: v for k, v in notes.items() if isinstance(v, int)} if isinstance(notes, dict) else {},
            )


def get_renderer() -> StubRenderer | FilmRenderer:
    backend = get_settings().render_backend
    if backend == "stub":
        return StubRenderer()
    if backend == "hyperframes":
        return FilmRenderer()
    raise RenderError("render_unavailable", "Animated exports are not enabled on this server")
