# Plan: Family Heritage Video Engine

Status: **Phases 0 and 1 approved and built** (see the [report](family-films-phase-0-1-report.md)); later phases proposed · Date: 2026-12-26 · Commit studied: `85acd1f`
Amends when accepted: ADR-0017, ADR-0048. Workspace design: private canvas "Vanshavali video studio".
**The engine changed after this plan was written:** the owner chose HyperFrames in place of Remotion (ADR-0051 §8). Where the plan says
Remotion or Remotion Player, read ADR-0051; decision D1 (Remotion licence) is no longer needed.

## 1. Summary

The current engine has sound foundations: payloads built as the requester, encrypted storage, an isolated
worker and one layout engine shared with the app. **Keep Remotion, the queue, the worker and the job API,
and extend them.** Three things decide the shape of the work:

1. **Repair first.** The study found faults in timeouts, cancellation, erasure and connector accuracy (§2).
   They matter more once films get longer, so Phase 1 fixes them and can ship alone.
2. **A film moves through the family; it never shrinks the family to fit.** Today a 60-person tree gives
   each card about 37 px of a 1280 px frame. No styling fixes that. A camera, chapters and a hard
   minimum name size do.
3. **One set of drawing code for the app, the preview and the file.** The browser preview plays the same
   Remotion compositions as the server, so what the family approves is what they receive.

Order: repair → shared layout → film engine → workspace → documentary and sound → scale and 4K.

### Decisions needed from the owner

| # | Decision | Recommendation | Blocks |
|---|---|---|---|
| D1 | Which Remotion licence does the operating organisation need? | Confirm headcount and get Remotion's written answer for a service whose users start renders and which embeds the Player | Phase 4 and any production render |
| D2 | How living people appear in films | Name only, no dates or places, as the Keepsake page already does; minors left out unless a parent-level editor includes them | Phase 3 |
| D3 | Narration | Family's own recorded voice first; computer voices only later, self-hosted, under a separate ADR | Phase 5 |
| D4 | Music | 6–8 commissioned or clearly licensed instrumental tracks; family uploads allowed with a rights statement | Phase 5 |
| D5 | How long finished films are kept | 90 days (already proposed in the privacy model), 30 for 4K, with a warning before deletion | Phase 1 |
| D6 | Where rendering runs | Its own machine in the same Indian region, not the 4-vCPU application VM | Phase 3 in production |
| D7 | Is 4K worth offering? | Build last, off by default, limited to tree admins; decide on Phase 0 measurements | Phase 6 |

## 2. What exists, and what the study found

### Reused as it is

| Part | Where | Role in the new engine |
|---|---|---|
| Five compositions, theme set, title card, audio slots | `renderer/src/` | Stay available, unchanged for users; themes become the base of film themes |
| Render command, shared browser, launch retry, process cleanup | `renderer/scripts/` | Extended with format, quality, assets and cancellation |
| Jobs, quotas, signed links, encrypted artifacts | `backend/app/modules/render/` | Extended; existing endpoints keep their contract |
| Payload built as the requester | `render/payloads.py` | Stays the privacy boundary |
| Separate queue and worker | `cli/worker.py`, `deploy/render-worker/` | Unchanged topology |
| Layout engine, routing, focus, folding, name fitting | `frontend/src/lib/family*.ts`, `treeLayout.ts`, `cardText.ts` | Moved to shared source (§4) |
| Voice memories, transcripts, photo marks, stories, presets | ADR-0045, ADR-0015, `chart_preset` | Source material for documentaries |

### Faults and gaps

Evidence: **R** read in code, **M** measured or reproduced here with fictional data.

| # | Finding | Evidence | Phase |
|---|---|---|---|
| F1 | **The 600 s render timeout cannot fire on a hung render.** `RemotionRenderer.render` reads output until the process closes it, and only then applies the timeout. Error output is drained only after exit, so a chatty failure can also block. RQ's own limit then ends the Python job but does not kill Node or Chromium. | R; the read-then-wait pattern ran 8 s against a 2 s limit (M) | 1 |
| F2 | **Cancel does not stop work.** It changes the row; the render runs to the end and the result is discarded. The user's active slot is freed meanwhile, so repeated start and cancel stacks work on the queue. | R | 1 |
| F3 | **Permanently deleting a person does not touch films that show them**, and a stored film stays downloadable by its requester after someone in it becomes private. Neither `erase_person` nor retention handles render artifacts. | R | 1 |
| F4 | **Deleting an export removes its row, and the daily quota counts rows**, so the limit can be reset. The active-job check also has no lock, so simultaneous requests can pass it. | R | 1 |
| F5 | **A killed worker leaves a job "running" for ever.** Nothing recovers it. A deploy allows 300 s to finish while a render may take 600 s. | R | 1 |
| F6 | **Video connectors know less than the app's.** The payload drops relationship type, lineage and union type, and the layout receives `kind: ""`. A biological and an adoptive parent can therefore share one line, against ADR-0048 §3. Marriage rings, crossing arcs and lineage styles are missing, and all in-law families share one grey. | R | 1–2 |
| F7 | **Names become unreadable.** At 1280 px a card is 140 px wide for 15 people, 68 for 30, 37 for 60 and 14 for 150. At 37 px the code leaves room for about 4 characters. | M, balanced three-child families | 3 |
| F8 | **People beyond 60 are cut without telling the user.** | R | 1 |
| F9 | **Hindi is incomplete.** "Private", "Not recorded", default titles and legends are English in code. Names are cut by code unit, which breaks conjuncts: "श्रीकृष्…". | R, M | 1 |
| F10 | Compositions fix 1280×720 and recompute the whole layout on every frame. | R | 3 |
| F11 | The heritage and dusk themes ask for Georgia first; ADR-0050 settled on Noto Serif. | R | 1 |
| F12 | Finished files are read, encrypted and served whole in memory. Acceptable for a short 720p file, not for long or 4K films. | R | 6, sooner if Phase 0 says so |
| F13 | The renderer's environment only excludes names starting `VSH_`; any other secret would pass. The worker also has ordinary outbound network access. | R | 1 |
| F14 | **The deployment workflow builds only the backend and frontend images**, so the render worker has no release path. | R | 1 |
| F15 | The frontend image is built from `./frontend` alone, so it cannot see code shared with the renderer. | R | 2 |
| F16 | Documents disagree on admin access: ADR-0017 says admins may download; the code correctly allows only the requester (ADR-0027). | R | 1 (documents) |

Speed of the layout itself is not a concern: `arrange()` took 4 ms for 150 people and 15 ms for 1,000 here.

## 3. Architecture

```mermaid
flowchart LR
  subgraph SPA
    W[Film workspace] --> P[Remotion Player preview]
  end
  subgraph Shared["shared/film (pure TypeScript)"]
    L[layout + routes] --> SP[story planner] --> C[camera] --> SC[scenes]
  end
  subgraph API
    PR[film projects] --> PB[payload builder, as the requester]
    PB --> J[render jobs]
  end
  subgraph Worker["Render worker, no general egress"]
    PY[Python supervisor] --> N[Node render.mjs] --> CH[Chromium]
  end
  W --> PR
  PB -->|same payload| P
  Shared --> P
  Shared --> N
  J -->|queue| PY
  PY --> S[(Encrypted store)]
```

**The API decides who and what may appear. Shared code decides how it looks. The worker only draws.**

### Approaches considered

| Choice | Alternatives | Why this one |
|---|---|---|
| Extend Remotion | Replace with FFmpeg/canvas, or browser recording | Works today, tested in CI, and one React codebase gives preview and file. ADR-0017 already rejected browser capture |
| Preview in the browser with the Player | Server draft at low resolution | Immediate, no queue, no server cost. A server still remains for an exact check |
| Shared source folder | npm workspace; today's byte-identical copies | Copies do not scale past one file; a workspace changes both lockfiles and install steps. A folder needs only path aliases and a wider build context |
| Own worker machine | Remotion Lambda; same VM | Lambda stays outside the India-hosted boundary (ADR-0017). The app VM has 4 vCPU shared with OCR and malware scanning |

### Film project and payload

A **film project** is the editable draft: ids and choices only, never copied names or dates. A **payload** is
the snapshot built from it for one viewer at one moment. A **film plan** is computed from the payload by shared
code: chapters, people per chapter, camera stops, timings. The same payload and options always give the same plan.

```ts
interface FilmPayloadV2 {
  schema: 2;
  kind: "ancestors" | "descendants" | "whole_family" | "documentary";
  locale: "en" | "hi";
  format: "landscape" | "portrait" | "square";
  people: FilmPerson[];     // redacted by the API; hidden people have no id that links back
  parents: { source: string; target: string; type: string; lineage: string | null }[];
  unions: { a: string; b: string; type: string; startYear: number | null }[];
  chapters: ChapterChoice[];
  assets: { id: string; role: "photo" | "voice" | "music"; mime: string; sha256: string }[];
  words: Record<string, string>;  // every on-screen fixed phrase, already in the film's language
}
```

Assets are referenced, not embedded. The worker decrypts them into the job's private directory and Node serves
them to Chromium on a loopback address with a per-job secret. The existing five charts keep their v1 payload.

### API (all under `/api/v1/trees/{tree_id}`)

| Endpoint | Purpose |
|---|---|
| `GET, POST /films`; `GET, PATCH, DELETE /films/{id}` | Drafts. Cursor pagination; `PATCH` carries a revision and returns 409 on a clash |
| `POST /films/{id}/preview` | The redacted payload for the Player, never cached, counted against a rate limit |
| `GET /films/{id}/appearances` | Who will appear, how, and who was left out (count only for people the viewer may not see) |
| `POST /films/{id}/render-jobs` | Format, quality, still or video; accepts an idempotency key |
| existing `/render-jobs/*` | Unchanged contract, plus `stage`, `queue_position`, `film_id`, `quality`, `expires_at` |
| `GET /film-music` | Licensed tracks with credit lines |

Progress keeps using polling, slower when the page is hidden. Live push adds infrastructure for little gain.

### Data (Alembic, each with a downgrade; row-level security on every tree table)

- `film_project`: tree, owner, title, kind, root person, settings, revision, timestamps. Private to its owner.
- `render_job` additions: nullable `film_id`, `format`, `quality`, `stage`, `heartbeat_at`, `cancel_requested_at`, `idempotency_key`.
- `render_subject`: one row per person and per document used in a job. This is what makes F3 solvable.
- `render_usage`: append-only count per user and tree, so deleting an export no longer resets a quota.
- `render_artifact` additions: `expires_at`, `revoked_at`, `revoked_reason`.
- `music_track`: file key, title, credit, licence, proof of licence, territory, expiry, active. No tree data.

ADRs before code: **0051** film engine and shared source (amends 0017, 0048); **0052** film privacy, subject
tracking, retention and revocation; **0053** music and narration. Numbers to be checked at the time.

## 4. Unified layout and connectors

Move the pure files into `shared/film/layout/` with their tests: engine, routes, lines, focus, folding, grapheme
and name fitting. They stop importing API types and take a small neutral graph. The app's modules become thin
adapters. The three copies of "how a line is drawn" (`familyRoutes`, `familyLines`, `FamilyTree.tsx`) become one.

Parameters replace constants, with today's values as defaults so **no existing chart moves**:

| Parameter | App today | Wide film | Tall film |
|---|---|---|---|
| Card | 184 × 68 | photo beside name | photo above name, narrower |
| Row height | 132 | set by scene | larger |
| Text measure | canvas | same bundled Noto files | same |

**Connector rules** (ADR-0048/0049, enforced by tests rather than by eye):

1. A double line with a ring means a recorded marriage, and only that. Other recorded unions keep their own style.
2. Parents of the same kind share one line. Biological, adoptive, step and foster parents never merge.
3. Paternal is rust, maternal is purple, in-law families take the other four colours. A line always reaches both ends.
4. Each family unit is drawn once: keys are the sorted parent set and kind, so a duplicate cannot be emitted.
5. Bars in one gap get separate heights; an unavoidable crossing gets the small arc.

**Expand and collapse.** Reuse `fold` and `focusFamily`. A film plans one final layout and reveals branches inside
it, so nothing jumps. If a chapter closes a branch, the change animates between two layouts by person id, and the
closed branch shows a labelled count ("24 more in Harish's family"). No one is dropped silently.

## 5. Film engine

### Story planner

| Film | Order | Default ending |
|---|---|---|
| Ancestral journey | You, then parents, each pair of grandparents, upward; both sides, or one chosen side | The full ancestral line lit, back to you |
| Descendants journey | Founding couple, then each generation, branch by branch | The youngest generation |
| Complete family tree | Generation by generation, with a stop for each family unit | The whole shape of the tree, using branch names rather than tiny person names |
| Family history documentary | Chapters by time: people, photographs, places, events, voices | Closing dedication |

A documentary uses recorded facts only. Text comes from the approach in `lib/story.ts`: a missing fact is a missing
sentence. No generative writing. Every caption can be edited, and edited words are marked as the family's own.

### Camera and motion

- Smooth pan and zoom between stops on one path (van Wijk–Nuij interpolation, about 40 lines, no dependency).
- The picture is still while people read. Hold time grows with the number of names: about 1.2 s plus 0.6 s per name.
- Lines draw from the parents' ring to the child, then the card appears. The followed branch stays full strength,
  others fade to no less than 3:1 line contrast. No bounce, flash, spin or parallax.
- A "gentle" motion setting replaces camera travel with cross-fades. It is the preview default when the device asks
  for reduced motion.

### Readability contract

These are checks in the planner, not guidelines. A plan that fails is split into more stops.

| Rule | Value at 1080 |
|---|---|
| Names while the camera rests | at least 36 px high type; proportional at other sizes |
| Any other text to be read | at least 28 px |
| Name lines | up to two; whole letters only; never cut at a rest stop |
| Cards at rest | about four across in wide, two in tall and square; long rows become several stops |
| Overview shots | branch names and shapes only, no person names below the minimum |
| Overlap of cards, or of a card and an unrelated line | none |

### Length

Default 1–3 minutes, limit 5. Large families are not squeezed: the planner proposes chapters, offers "main line
only" or one film per branch, and states exactly who will be summarised. The engine's existing limit of 500 people
applies to one film; the whole-tree graph is read through the existing paged endpoint and its permission checks.

### Formats

| | Wide 16:9 | Tall 9:16 | Square 1:1 | Scale |
|---|---|---|---|---|
| Design size | 1920×1080 | 1080×1920 | 1080×1080 | 1 (Full HD) |
| HD | 1280×720 | 720×1280 | 720×720 | ⅔ |
| 4K, optional | 3840×2160 | 2160×3840 | 2160×2160 | 2 |

Each shape has its own plan, not a crop. Remotion's `scale` option produces the sizes. Output is H.264 + AAC, 30 fps,
arranged for quick start. Photographs smaller than their frame are shown smaller rather than enlarged.

### Reusable components

`FilmFrame`, `FamilyStage`, `PersonCard`, `MarriageMark`, `FamilyLine`, `BranchBadge`, `CameraRig`, `Chapter`,
`TitleScene`, `PhotoScene`, `EventScene`, `PlaceScene` (bundled outline, no map service), `VoiceScene`, `Captions`,
`ClosingScene`, `SoundMix`. Themes: today's three re-based on ADR-0050, then two more after user review.

### English and Hindi

Film language is chosen separately from the app language. All fixed words come from the i18n files, kept key-identical
by the existing test. Names use the recorded script; a transliteration is offered only where the family has confirmed
one (ADR-0025). The same Noto font files ship to browser and worker, and rendering waits for them. Test names include
conjuncts, long compound names and mixed script. A native reviewer signs off the Hindi, as for the rest of the app.

## 6. Workspace design (Impeccable)

Impeccable is not installed in this environment. Its public `shape`, `operate`, `animate` and `craft-floor` guides
were read from its repository and applied by hand. Its checker, automated context step and reviewers were **not** run.
The repository has no `PRODUCT.md` or `DESIGN.md`; ADR-0050 served as the visual authority.

**Brief**

- **Who and why:** a family member of any age, often on a phone, making something for a birthday, wedding, reunion or
  memorial. They are not video editors. Mode: *operate*, so controls are familiar and the film gets the attention.
- **Outcome:** a watchable film within a minute of arriving; changes afterwards are optional.
- **Direction:** the app's own brand. The dark surround belongs only to the stage. The single distinctive element is
  the **descent strip** under the film: each chapter is as wide as its running time and carries a dot per person.
- **Not:** a multi-track editor, keyframes, a template gallery, or a wizard with many steps.

**Flow:** choose what the film tells and whom it starts with → watch it → adjust a chapter → *Make the film*.

| Screen | Contents |
|---|---|
| Family films (`/t/:treeId/films`) | Films with real progress, download, edit; empty state offers the first film |
| Start a film | Four kinds with length and number of people; one person picker |
| Workspace | Chapters, stage with descent strip, settings for the selected chapter only |
| Phone | Stage first, four large actions; settings open as a sheet |
| Make the film | Shape, quality, size and expected wait from measurements; who appears; one button |

**Rules:** 44 px targets, 16 px text, 14 px minimum. Edits save by themselves with undo. Dragging chapters always has
Move up/Move down. The Player has its own keyboard-accessible controls; sound never starts by itself. Captions are on
by default when there is narration. A text version of the film sits beside it. Making a film continues after the page
closes. Errors say what happened and what to do, not a code.

**States designed:** first film, too few people recorded, loading, saving, offline, preview unsupported (falls back to
the still), queued, drawing with chapter name, cancelled, failed, ready, expiring, expired, withdrawn for privacy,
rendering switched off.

`AnimatedExport` stays beside each chart for the quick still and short video, and gains "Make a longer film". The
Keepsake page links to films. Access uses the existing navigation; no sixth item on the phone bar.

## 7. Photographs, events, sound

- **Photographs** need `can_download` (a film is a copy that leaves the app), as today. Derivatives only, location data
  removed. The document's own privacy applies, and a photo showing a hidden person is not offered by default. Marks
  placed by hand (ADR-0045) can guide the framing. No face detection.
- **Life events** keep their own privacy level. Sensitive categories (health, property, astrology) are never selected
  automatically.
- **Voice:** record in the workspace or choose an existing voice memory. The recording stays an ordinary vault document
  with its own audience. The typed transcript supplies captions; without one, the film says nothing on the family's behalf.
- **Music** lowers under speech, fades at the ends, and is loudness-matched. Off is always available.
- **Computer voices** are out of scope until ADR-0053. Sending names to an outside voice service conflicts with the
  current default (Q7, Q17). Self-hosted Hindi voices need a check of licence, quality, name pronunciation and capacity.

## 8. Privacy and security

| Threat | Control | Negative test |
|---|---|---|
| Film shows more than the maker may see | Payload built by the server as the requester; the client sends ids and choices only | Another member's private person, event and photo never appear in payload or preview |
| Permission changes while queued | Check every `render_subject` again just before drawing | Privacy tightened after queueing → job ends as `privacy_changed` |
| Someone is erased or made private later | On erase: revoke and purge affected films at once. On download: check subjects again; if one is no longer visible, refuse and offer "Make it again" | Old link and new link both refused; bytes gone from the store after erase |
| Living people and children in a file that will be forwarded | D2 defaults; "who appears" shown before making; clear line that a downloaded copy cannot be recalled | Default film of a mixed family contains no living person's date or place |
| Cross-tree or cross-user access | Tree-scoped lookups, composite keys, row-level security; requester-only files | Every endpoint with another tree's film, job, asset, document |
| Text used to attack the page or fetch addresses | Text only, length limits, control and direction characters removed; assets by server-issued id, never a URL | Markup, `file:`, metadata and private addresses as titles and asset ids |
| Malicious audio or image | Existing scan and validation; decode with limits on duration, channels, pixels and time | Truncated, oversized, mislabelled and decompression-bomb files |
| Family data leaves the worker | Environment **allow-list**; no egress except store, database, queue; Node and Chromium get none; private temp directory, removed in every outcome | A render attempting an outside request fails; temp directory empty after kill |
| Exhausting the service | Limits below; process-group kill; heartbeat recovery | Parallel create race; cancel loop; hung renderer |
| Leaks through logs | Codes and ids only, as today | Names absent from logs after a forced failure |

Encryption: today's AES-256-GCM format stays for payloads and small files. Large films use a new versioned format in
1 MiB authenticated segments, each bound to object, position and total, so files stream and support byte ranges
without loading whole. Old objects stay readable. The job directory is on encrypted disk, not memory (today's `/tmp`
of 2 GB counts against the 3 GB container limit).

**Update with the code:** `threat-model.md`, `privacy-model.md`, family-film-rendering.md, go-live checklist.
Films have no public link in this plan.

### Limits (starting values; adjust after Phase 0)

| | HD | Full HD | 4K |
|---|---|---|---|
| Length | 5 min | 5 min | 2 min |
| Active per user | 2 | 1 | 1, admins |
| Per tree per day | 20 | 10 | 2 |
| Wall-clock limit | measured ×2 | measured ×2 | measured ×2 |

Also: 40 photographs, 10 minutes of source sound, one render at a time per worker, a global queue limit, and an owner
switch for each quality. Weighted fair turns so one tree cannot hold the queue.

### Cancellation and recovery

The Python supervisor starts Node in its own process group, reads both output streams continuously, writes a heartbeat,
checks for cancellation every 2 s, and enforces a wall-clock limit. Stopping asks Node to cancel (Remotion's
`cancelSignal`), then kills the group after 5 s. A maintenance task fails or retries once any job without a heartbeat
for 2 minutes. Stages: waiting, preparing, drawing (chapter n of m), finishing, saving.

## 9. Performance

- Compute the plan once per film, not per frame. Draw only what the camera can see, plus a margin.
- Three levels of detail: full card, name only, branch shape.
- Photographs resized to their largest use before drawing; decoded ahead of their scene.
- Lazy-load the Player only in the workspace (the published build is 142 KB before minifying, plus Remotion itself).
- Raw pixels per frame are 2.25× HD at Full HD and 9× at 4K. Real cost depends on scene and machine, so **no render-time
  promise is made here**; Phase 0 measures it and the interface shows estimates from real history.

| Budget | Target |
|---|---|
| Plan for 150 / 500 people | under 100 ms / 500 ms on a mid-range phone |
| Preview starts | under 3 s on 4G, without photographs |
| Preview playback | 30 fps on the reference laptop; at least 24 on the reference phone |
| Existing pages | no added JavaScript outside the workspace |
| Full HD, 2-minute film | aim for under 6 minutes on the chosen worker, **to be confirmed or changed in Phase 0** |

## 10. Dependencies and licences

| Item | Use | Licence position | Action |
|---|---|---|---|
| `remotion`, `@remotion/renderer`, `@remotion/bundler` | In use, 4.0.532 (4.0.551 is current) | Free for individuals, non-profits and for-profit organisations of up to 3 employees; otherwise a company licence | D1 |
| `@remotion/player` | **New**, frontend, same exact version | Same licence. Remotion's terms list embedding the Player among "Automators" uses | D1 |
| Remotion company licence, if needed | — | Reported on Remotion's pages as $0.01 a render, $100 a month minimum | Confirm in writing; check whether stills count and what version 5 changes |
| Remotion licence key | Company licence only | Package code sends event type, key, host, success, still/video, production flag and a random id to `remotion.pro` for each render. No film content | Allow that one address from Node only if required; record in the privacy model |
| Noto Sans/Serif via `@fontsource` | Already in frontend, **new** in renderer | Open Font License | Include notices |
| Chromium, FFmpeg build within Remotion | In use | Several open-source licences; H.264 and AAC patents are a separate matter | Licence review before public launch |
| Music | New content | A traditional raga is not itself a licence for a recording | D4; keep proof for each track |
| Impeccable | Optional design checker for CI | Apache 2.0 | Not required; separate approval |

Camera motion, captions and sound levels need no further package. Version numbers are pinned exactly in both projects
and checked for equality in CI.

The licence text and telemetry fields were read in the published npm packages (4.0.551). Prices came from search
extracts of Remotion's [pricing](https://www.remotion.dev/docs/license/pricing),
[FAQ](https://www.remotion.dev/docs/license/faq) and [terms](https://www.remotion.dev/docs/license/terms) pages, which
this environment could not open directly.

**Content policy.** The site allows styles only from its own files. The Player adds a small `<style>` element at
runtime, which that policy blocks. Phase 0 must show the preview works without it, or with those rules moved to our
stylesheet. The policy is not to be loosened. Sound must be played from `blob:` addresses, which it already allows.

## 11. Infrastructure

| | Now | Plan |
|---|---|---|
| Machine | Optional container on the app VM, 2 CPU / 3 GB | Separate worker VM. Benchmark 4 and 8 vCPU with 8 and 16 GB. 4K needs its own size |
| Disk | 2 GB in memory | Encrypted volume, 20 GB to start, cleared per job |
| Network | Ordinary | Private access to PostgreSQL, Redis (TLS and password) and storage; deny the rest |
| Secrets | Shares the app's settings file | Its own minimal file: database role, queue, store, standard key. No mail, Google or vault key |
| Release | Not built by the deploy workflow | Build, scan and push with the other images; same version check at start; rollback together |
| Monitoring | Job outcome and duration | Queue depth and age, time per stage, memory, cancellations, lost jobs, temp disk, stored bytes; alerts for each |
| Switches | One backend setting | Films on/off, each quality, music, narration, allowed trees |

Because vault-class photographs need the vault key, the API prepares and re-encrypts permitted derivatives as job
assets under the standard key. The worker therefore never holds the vault key.

Photos, artifacts and backups stay in the India region. Expired films are purged in every stored version. Cost is
estimated from Phase 0: machine hours, storage at 90 days, download traffic and any licence.

## 12. Phases

Sizes are relative. Each phase ends in something that can be released or stopped, behind a switch.

### Phase 0: decisions and proof (small)

ADRs 0051–0053 stress-tested; answers to D1–D7. Throwaway trials, with approval to install: Player under the real
content policy; the same frame in Player and server; timed renders of 15, 60, 150 and 500 people at each quality on two
machine sizes; one Hindi film; three family members try the design on their phones.

**Accept when** licence position is written down, the policy question is answered, measured times replace the estimates
in §§8–11, and the owner has approved the design brief.

### Phase 1: make today's engine correct and safe (medium)

F1–F6 (payload facts and line grouping), F8, F9, F11, F13, F14, F16. Main files: `render/renderers.py`, `service.py`,
`payloads.py`, `models/visualization.py`, `documents/retention.py`, `genealogy/service.py` (erase), `cli/maintenance.py`,
`renderer/scripts/render.mjs`, `compositions/*`, `deploy-pilot.yml`, `compose.yml`.

**Accept when**
- a renderer that hangs, with or without output, ends within 10 s of its limit and leaves no process or file;
- cancelling ends drawing within 10 s;
- killing the worker mid-render never leaves a job running for more than 3 minutes;
- erasing a person removes every film containing them from storage;
- deleting exports or sending parallel requests does not exceed a quota;
- biological and adoptive parents have separate lines in the video;
- a Hindi export contains no English fixed text and no broken letters;
- all five existing charts still export, through the same API.

### Phase 2: one layout for app and film (medium)

Create `shared/film/layout`, adapters, neutral types, parameters. Change the frontend build context in the Dockerfile
and the CI, scan and deploy workflows. Remove the byte-copy and its test once both import one file.

**Accept when** coordinates and paths for the saved test families match the previous version exactly, chart visual
baselines are unchanged, and generated families (remarriage, cousin marriage, half-siblings, adoption, skipped
generation, single parent, three spouses) show no overlap, duplicate or missing connector.

### Phase 3: film engine on the server (large)

Planner, camera, scenes for the three tree journeys, three shapes, HD and Full HD, two languages, `film_project`,
subject tracking for films, "who appears". New jobs only for test trees.

**Accept when** the §5 readability contract passes at every rest stop for families of 15 to 500 in every shape and
language; every included person is shown or counted in a labelled summary; identical input gives an identical plan;
length, size, sound track and frame rate are verified by `ffprobe`; and a two-minute Full HD film meets the time agreed
in Phase 0.

### Phase 4: workspace and preview (large)

Films list, start, workspace, phone layout, Player, autosave, progress, link from `AnimatedExport` and Keepsake.

**Accept when** five of six test users, including two over 60, make a film without help; the first preview plays within
a minute of opening; chosen frames of preview and file match within the agreed visual tolerance; WCAG 2.2 AA checks,
keyboard use and a screen reader pass; nothing on the page needs a loosened content policy; other pages load no more code.

### Phase 5: documentary, photographs, sound (large)

Photo, event, place, voice and closing scenes; asset delivery to the worker; captions; music catalogue; own recordings.

**Accept when** every asset passes the maker's permission at creation, drawing and download; every spoken part has a
caption or a visible note that none exists; speech stays clear over music and output does not clip; each track has its
proof of licence; removing a photograph's permission withdraws affected films.

### Phase 6: scale, 4K and pilot (medium)

Segmented encryption and streamed downloads (earlier if Phase 0 shows need), separate worker in staging, load and
failure drills, 4K if D7 agrees, runbook, gradual opening: staff trees → invited families → all.

**Accept when** ten queued films from five trees finish in fair turns without slowing the app beyond its current
targets; memory stays under 80% of the limit; download memory does not grow with file size; restore, rollback, key and
expiry drills pass; and two pilot weeks show at least 98% success apart from user cancellations.

## 13. Changes to existing code

| Area | Change | Compatibility |
|---|---|---|
| `renderer/src/compositions/*` | Same five kept; facts, language and fonts corrected; `FamilyTree` uses shared lines | Same ids and inputs; older payloads accepted until the queue is empty |
| `renderer/scripts/render.mjs` | Format, quality, cancel, assets, stages; allow-list gains film compositions | Existing arguments unchanged |
| `render/*` backend | Supervisor, payload v2, subjects, quotas, expiry | Current endpoints and fields unchanged; additions only |
| `chart_type` | Existing values unchanged; films identified by `film_id` | Migration with downgrade |
| `frontend/src/lib/family*` | Thin adapters over shared code | Imports elsewhere unchanged |
| `AnimatedExport.tsx` | Link to films; plain-language errors; expiry | Same quick export |
| `ops/factory` | Manifest, lockfile, config and baseline changes are made by a person, as its rules require | — |

Pull requests stay small and go to both repositories. Generated API types are refreshed with each API change.

## 14. Testing

| Level | Covers |
|---|---|
| Unit and generated cases | Layout, unique connector keys, route endpoints, folding, planner, camera continuity, text fitting by whole letters, timings |
| Golden families | Joint family, remarriage, cousin marriage, adoption, in-laws, single parent, separate groups; 15, 60, 150, 500 people |
| Composition | Fixed frames in each shape, theme and language, compared with approved pictures |
| Real render | Short clip of each film in CI at HD; Full HD and 500 people nightly; 4K before release. `ffprobe` for codec, size, length, sound |
| Backend | Drafts, conflicts, idempotency, quotas under parallel requests, supervisor with hanging and noisy fake renderers, recovery, expiry |
| Authorisation | Every row of §8, per endpoint and per role |
| Migration | Up, down, up; row-level security on new tables |
| Frontend | Workspace states, autosave clash, undo, phone sheet, key-identical English and Hindi |
| End to end | Start → preview → edit → make → download; cancel; failure and retry; permission removed; Hindi on a phone; one run with the real renderer |
| Accessibility | axe, keyboard, screen reader, 200% text, reduced motion, captions |
| Load and faults | Full queue, killed worker, full disk, storage and Redis outage, slow phone |

Fictional families only. `make check` before each push; CI's renderer job keeps a hard time limit.

## 15. Main risks

| Risk | Response |
|---|---|
| Licence cost or terms do not suit | Decided in Phase 0, before dependent work. The planner and layout do not depend on Remotion and could move |
| Preview differs from the file | One codebase, same fonts, frame comparison in CI; exact still on request |
| Very large families make dull or long films | Chapters, main line, one film per branch; 5-minute limit |
| Rendering cost grows | Measured limits, one job per worker, switches for each quality |
| Sharing outside the app exposes relatives | Careful defaults, "who appears", retention; honest that copies cannot be recalled |
| Shared code disturbs current charts | Exact coordinate comparison before anything moves |
| Work grows without end | Each phase can ship alone. Not in this plan: public film links, computer voices, generated text or pictures, animated faces, multi-track editing |

## 16. Approval requested

Approve Phase 0 only: the three ADRs, the owner decisions, and throwaway trials that install packages outside the
product code. Phase 1 can follow independently, since it repairs what already exists.
