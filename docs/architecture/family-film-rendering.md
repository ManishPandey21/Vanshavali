# How family films are made

Decisions: [ADR-0051](adr/0051-family-films-shared-drawing-camera-and-reliable-rendering.md) (engine, camera, reliability),
[ADR-0052](adr/0052-privacy-withdrawal-and-retention-of-family-films.md) (privacy, retention),
[ADR-0017](adr/0017-visualizations-and-animated-exports.md) (jobs). The engine is HyperFrames. Code: `renderer/` (Node),
`backend/app/modules/render/` (jobs, payloads, worker), `frontend/src/components/viz/AnimatedExport.tsx`.

## 1. Flow

```mermaid
sequenceDiagram
  participant UI as SPA (Animated export panel)
  participant API as API /render-jobs
  participant S3 as Object store (encrypted)
  participant Q as RQ queue vanshavali-render
  participant W as Render worker (python)
  participant N as node renderer/scripts/render.mjs
  UI->>API: POST {chart_type, output: poster|mp4, settings}
  API->>API: quotas, build payload AS THE REQUESTER (viz APIs)
  API->>S3: payload.json (STANDARD key)
  API->>Q: enqueue run_render(job, tree)
  API-->>UI: 202 job (queued)
  W->>S3: read payload
  W->>N: payload in a 0600 temp file, allow-listed env, supervised
  N-->>W: {"progress": …} lines, {"result": …}
  W->>S3: poster.png, video.mp4 (encrypted)
  W->>W: status succeeded/failed, purge payload
  UI->>API: GET job (poll) → POST …/download-url → GET /render-files/{token}
```

In `VSH_JOB_MODE=sync` (tests, local development) the render runs inline in the request; in
production (`rq`) it runs on the render worker.

## 2. Payload
`{"composition": "FanChart", "props": RenderProps}`: see `renderer/src/types.ts`. Built by `app/modules/render/payloads.py` as the requester, with the
careful defaults of ADR-0052 §1 and every fixed word in the film's language (`words.py`, English or Hindi). At most 8 MB
(`VSH_RENDER_MAX_PAYLOAD_BYTES`). Photos are embedded previews (at most 12, 600 KB each); the renderer refuses any other picture.

| Chart | Limit | Beyond it |
|---|---|---|
| family_tree | 500 people | refused (`family_too_large`). Everyone is in the closing picture; those the camera cannot visit in 5 minutes are counted |
| fan / pedigree | 6 / 5 generations | people in further generations are counted |
| lifespan | 120 lives | counted; the picture follows the lives downwards, so names stay readable |
| event_timeline | 70 events | counted |

Counts are in `render_job.notes` (never names) and the export panel shows them. Films are 1280×720, 30 frames a second, H.264, silent, at most 5 minutes.

## 3. The renderer
| File | What it does |
|---|---|
| `src/film.tsx` | the page that is filmed: draws the frame for the time HyperFrames asks for (`hf-seek`) |
| `src/plan.ts`, `src/camera.ts`, `src/family.ts` | length, stops, poster frame and counts; the same code runs in Node before filming and in the page |
| `src/compositions/*` | the five films. The family tree draws with the app's own `ConnectorLines`, layout and routes (`@app/…`) |
| `scripts/build.mjs` | builds the page, its fonts and the planner into `build/film`, once per release |
| `scripts/render.mjs` | the worker's command: poster, then film |
| `scripts/bench.mjs` | measures synthetic families: time, processor, memory, size |

## 4. Files and access
Files are encrypted at `STANDARD/<tree>/render/<job>/<attempt>/…`. Only the maker opens them, through links that last 5 minutes and are checked again at download. They
are kept 90 days (`VSH_RENDER_KEEP_DAYS`; 4K later: 30, `VSH_RENDER_KEEP_DAYS_UHD`). `python -m app.cli.maintenance clean-up-exports` runs nightly: it deletes expired
and withdrawn files, retries failed deletions and rescues jobs of dead workers.

## 5. Failures
`queued` → `running` → `succeeded` | `failed` | `cancelled` | `withdrawn`. Codes: `render_timeout`, `worker_lost`, `content_changed`, `render_failed`, `renderer_not_installed`,
`external_picture`, `bundle_missing`, `unknown_composition`, `queue_unavailable`. The renderer's own output is never stored or logged, because it could quote names. The last line it writes to
standard error is the code.

The supervisor (`supervisor.py`) ends a render at `VSH_RENDER_TIMEOUT_SECONDS` (600), when the job is cancelled or withdrawn, or when the worker stops, together with every process it started.
Limits: 3 active films a person, 50 a day for each tree.

## 6. Running it
```
cd renderer && npm ci && npm run build
npm test                                     # camera, lines, stopping, real renders of every film
node scripts/bench.mjs --people 60 --frames 0-299

VSH_RENDER_BACKEND=hyperframes uv run uvicorn app.main:app     # from backend/
uv run python -m app.cli.worker --queue render
```
Needed: Node 22.19 or later, FFmpeg, and Chrome Headless Shell (`npx puppeteer browsers install chrome-headless-shell`, or `PRODUCER_HEADLESS_SHELL_PATH`). A system Chromium is never picked up by
itself. Latin and Devanagari typefaces come with the page; other Indian scripts use the Noto fonts of the worker's image. `RENDER_WORKERS` (2) is the number of browsers that film in parallel.

**On the server:** the image `vanshavali-render-worker` is built with every release. A host uses it only with `COMPOSE_PROFILES=render` in `compose.env` and `VSH_RENDER_BACKEND=hyperframes` in `app.env`.
Give it 2 processors and 3 GB, one film at a time. A rollback to a release without this image pauses films and leaves everything else running.

## 7. Licence
HyperFrames is Apache-2.0, without fees. The FFmpeg package of Debian is a GPL build and runs as a separate program. The typefaces are under the SIL Open Font License.

## 8. Tests
`renderer`: `npm run typecheck`, `npm test` (CI `renderer`); the worker's image makes a Hindi film without a network (CI `render-worker-image`). `backend/tests/test_render_{jobs,privacy,supervisor}.py`;
`VSH_TEST_FILMS=1` adds a real film through the API. Vitest `heritage.test.tsx`; Playwright `heritage-visualization.spec.ts` (`VSH_E2E_RENDER_BACKEND=hyperframes` for a real film).
