# Family films: Phases 0 and 1, what was built and how it was checked

Date: 2026-12-26 · Branch `claude/dazzling-fermat-cdxdj7` · Decisions: ADR-0051, ADR-0052, ADR-0053 · Plan: [family-heritage-video-engine-plan.md](family-heritage-video-engine-plan.md)

**Not deployed. Rendering stays off in production.** Every family used here is invented (`renderer/scripts/families.mjs`).

## 1. The engine changed
The approval said to keep Remotion. The owner then chose **HyperFrames** (HeyGen, open source), and the renderer was moved to it. The camera, layout, lines, privacy, job handling and retention stayed as they were.

| | Remotion | HyperFrames |
|---|---|---|
| Licence | Free for individuals, non-profits and companies of up to 3 people. Otherwise about US$0.01 a film, at least US$100 a month | Apache-2.0, no fee |
| Runs on our server | yes | yes; HeyGen's cloud, account and command line are not used |
| Node / FFmpeg | own FFmpeg | Node 22.19 or later, FFmpeg installed on the worker |
| Main risk | licence | young, releases daily: exact version, upgraded on purpose |

No licence or infrastructure was bought.

## 2. Phase 0: measured trials
Machine: 4 processors, 15 GB. Peak memory covers Node, the browsers and FFmpeg together. Raw results: [evidence/family-films](evidence/family-films/).

**Family size** (1280×720, two browsers, 300 frames)

| People | HyperFrames ms a frame | MB | Remotion ms a frame | MB |
|---|---|---|---|---|
| 15 | 35 | 820 | 38 | 724 |
| 60 | 35 | 809 | 38 | 733 |
| 150 | 36 | 815 | 39 | 722 |
| 500 | 38 | 843 | 41 | 759 |

**Picture size** (60 people, 120 frames)

| Size | 1 browser | 2 browsers |
|---|---|---|
| 1280×720 (300 frames) | 68 ms, 500 MB | 35 ms, 809 MB (3 browsers: 29 ms, 924 MB) |
| 1920×1080 | 115 ms, 535 MB | 68 ms, 1,011 MB |
| 3840×2160 | 254 ms, 1,167 MB | 134 ms, 1,978 MB |

The HyperFrames 1080p and 4K rows, and the longest film below, were measured while other tests ran on the machine: read their times as upper limits.

**Longest film allowed** (500 people, 5 minutes, 9,000 frames) on two processors:

| | Time | Processor time | Memory | File |
|---|---|---|---|---|
| HyperFrames | 337 s | 370 s | 751 MB | 26 MB |
| Remotion | 340 s | 485 s | 892 MB | 28 MB |

**What the server needs:** 2 processors and 3 GB for one film at a time at 1280×720. The time limit of 600 s leaves room for the longest film. 4K would take about four times as long, so a long 4K film would not fit within the limit; 4K is not offered yet.

**Also shown**
- The same film made with one browser and with two is identical in every frame.
- A film renders with the network switched off.
- A name containing a script tag or a web address is drawn as text; nothing is fetched (test with a listening server).

## 3. Phase 1: priorities and evidence

| Priority | What was done | Evidence |
|---|---|---|
| Timeout, cancel, ending every process | A supervisor owns the render: 600 s limit, cancel within about two seconds, every descendant killed, orphaned renders end themselves, lost workers detected and retried once | `test_render_supervisor.py`; `render.test.mjs` stops and abandons a render with a real browser running |
| Privacy and deletion | Each film lists who is in it. A permanent deletion stops renders, deletes files in every stored version and blocks downloads; people hidden later block the download | `test_render_privacy.py`; Playwright `family-film.spec.ts` |
| Living people and minors | Names only for the living, under-18s left out, unless a privacy manager asks for one film | same |
| Correct relationships | Births, adoption, step and foster links, marriage and its end each have their own line and a key | `camera.test.mjs`, pictures below |
| No silent cutting | Up to 500 people; more is refused with a message; everything summarised is counted and shown | `camera.test.mjs`, `test_render_jobs.py`, panel picture |
| Deployment workflow | Worker image is built and published with each release; deploy and rollback know about it; off by default | CI `render-worker-image`, `deploy-config` (see §4) |
| One drawing | The film imports the app's own layout, routes and line component; the copy is gone | `shared.test.mjs` |
| Camera | Stops at each family group; names at least 24 px; at most 5 minutes | `camera.test.mjs` |
| Retention | 90 days, and 30 for 4K, by a nightly job | `test_render_privacy.py` |

![Two frames of a film: marriages, births, adoption](evidence/family-films/tree-film-frames.webp)

![The export panel after a film: what was left out, and how long it is kept](evidence/family-films/export-panel-result.webp)

## 4. Test results
Run on 2026-12-26 on the development machine:

| Suite | Result |
|---|---|
| Backend, all tests (in two halves) | 1,309 passed, 17 skipped, 0 failed. The skipped real film passed in its own run (`VSH_TEST_FILMS=1`) |
| Backend ruff, format, mypy | clean |
| Frontend, all tests | 661 passed in 103 files (20 s limit a test instead of 5 s, because the machine was busy). Lint, type check and build clean; API types unchanged by regeneration |
| Renderer | 15 tests passed; every chart made for real, two of them as films checked with FFmpeg |
| Playwright | 17 passed: films, heritage flow, accessibility (WCAG 2.2 A/AA, English and Hindi, 390 px), tree lines. The film test also passed with a real HyperFrames film |
| Impeccable | no findings on the panel's source; its full check of the running page was not run |

**Left to CI:** the rest of the Playwright suite, the shell script check, and building the worker's image and making a Hindi film in it without a network. The image could not be built on the development machine, because
Debian's package server is not reachable from there.

## 5. Before switching rendering on
1. The owner approves a deployment. The worker needs 2 processors and 3 GB on the pilot server; whether the present machine has them must be checked first.
2. Follow the go-live checklist: the nightly `clean-up-exports` line on the host, the two settings, one picture and one Hindi film made there.

**Known limits**
- A copy someone has saved cannot be recalled.
- A living person without a birth date cannot be recognised as a minor. They appear by name only, and the panel says how many there are.
- `npm audit` lists faults in packages HyperFrames brings. Family data cannot reach them (ADR-0051 §8).
- H.264 patents are a separate question from the HyperFrames licence and have not had legal review.
- The browser preview, sound, Full HD, 4K and the documentary belong to later phases.
