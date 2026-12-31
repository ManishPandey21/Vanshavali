# ADR-0051: Family films: shared drawing code, a moving camera, and renders that always end

- Status: Accepted · Date: 2026-12-26 (owner approved Phases 0 and 1 of the
  [plan](../family-heritage-video-engine-plan.md))
- Changed the same day: the owner chose **HyperFrames** (HeyGen) as the video engine in place of Remotion (§8)
- Amends: ADR-0017 (renders and licence), ADR-0048 (one layout engine). Relates to: ADR-0049, ADR-0050, ADR-0052
- Measurements: [family-films-phase-0-1-report.md](../family-films-phase-0-1-report.md)

## Context
A film of a family tree drew everyone in one 1280-pixel picture: 37 pixels a card for 60 people. It
stopped at 60 people without saying so. Its lines came from a second copy of the layout code and a
third way of drawing, which knew neither the kind of parent nor the kind of union, so a birth parent and
an adoptive parent could share one line. A hung render was never stopped, cancelling did not stop
the work, and a killed worker left its job "running" for ever.

## Decision

### 1. One drawing, imported and not copied
The renderer imports the app's own chart modules (`treeLayout`, `familyLines`, `familyRoutes`,
`cardText` and the line-drawing component) from `frontend/src`. The copy in `renderer/src` is gone. A film,
the still preview and the page on screen therefore draw the same lines from the same facts.

- The plan proposed moving these files to a new `shared/` folder. **Rejected:** several open branches
  change them, the frontend image is built from `./frontend` alone, and a move buys nothing that an import
  does not. Only the renderer's build needs to see the other folder, and its image is already built
  from the repository root.
- What may be imported is limited by a test: the real imports may reach only a named list of files and
  React. A page component or an API call can never enter the renderer.
- React resolves from the renderer's own packages in both the bundle and the type check.

### 2. Lines say what is recorded
The payload carries each parent fact's type and lineage and each union's type and year. Biological,
adoptive, step and foster parents never share a line, and each kind has its own stroke. A double line with a ring is a
recorded marriage; divorced and separated couples have a broken one; two parents without a recorded union have a
single plain line. A film whose picture uses a stroke that needs explaining shows a key.

### 3. The camera moves; the family is not shrunk
*Amended by [ADR-0055](0055-films-that-grow-the-family.md): the family grows on screen, and names are at least 20 px.*

A planner turns the finished layout into stops. Each stop shows a parent couple and some of their children at
a size that can be read, waits while the names are read, then travels to the next along one smooth zoom-and-pan
path (van Wijk and Nuij, 2003). The film ends on the whole shape of the family.

| Rule | Value |
|---|---|
| Name height while the camera rests | at least 24 px at 1280×720 (36 px at 1080 lines) |
| A name that cannot be read | is not drawn: a card becomes a plain block instead of tiny letters |
| Reading time | 1.2 s plus 0.45 s for each new name |
| Longest film | 5 minutes |

The plan is a pure function of the payload: the same family always gives the same film. It is computed once, not
once a frame.

### 4. Nobody is dropped in silence
- Up to 500 people are in one tree film, the limit the graph API already has. A larger family is **refused with a clear message**
  and not cut.
- If five minutes are not enough to stop at everyone, the closest relatives of the starting person come first. The
  rest stay in the closing picture, the film says how many, and the job records it (`notes`) for the export panel.
- Charts with a fixed shape (fan, pedigree, lifespans, life events) report anyone or anything beyond their limits in the same way.

### 5. A render always ends
A supervisor in the worker owns the render process:

- it reads both output streams continuously, so a full pipe cannot block it and a silent renderer cannot hide;
- it checks a wall-clock limit twice a second, and asks every two seconds whether the job is still wanted;
- to stop, it asks the process to end, waits 5 seconds, then kills **every process the render started**.
  Chromium runs in process groups of its own, so killing one group is not enough: the supervisor records descendants while they run;
- if the worker itself is killed, the renderer sees its input close, kills its children and exits;
- it writes a heartbeat. A running job with none for two minutes is put back in the queue once, then failed as `worker_lost`. This check
  runs when anyone looks at the job, when a new one is made, when a worker starts, and in maintenance.

### 6. Quotas count work, not rows
Each accepted request adds one row to `render_usage`, which deleting an export does not touch. The
count and the insert happen under one advisory lock per tree.

### 7. What the renderer may touch
Its environment is an **allow-list** (path, locale, temporary directory, browser, concurrency). Proxy settings
send every address except this machine to a dead port. Pictures must be `data:image/…`; anything else is refused before
Chromium starts.

### 8. HyperFrames films the page
[HyperFrames](https://github.com/heygen-com/hyperframes) opens a web page in Chromium, asks it for one moment in time after another, and
encodes the pictures with FFmpeg. Our page (`renderer/src/film.tsx`) draws the same React components as before for the frame it is asked for.

| Question | Answer |
|---|---|
| What is used | The library `@hyperframes/producer`, exact version, on our own render worker. Not HeyGen's cloud, not their command line, no account |
| Licence and cost | Apache-2.0: no fee per film, per person or per company size. FFmpeg (GPL build) runs as a separate program; H.264 patents are a separate question, as with every encoder |
| Does family data leave? | No. Usage reporting is in their command line only, which is not installed. The page may reach its own local server only, and a film renders with the network switched off entirely (CI does this in the worker's image) |
| Family words that look like addresses or markup | HyperFrames looks for addresses in a page and fetches them before filming. The payload is therefore embedded as Base64, so a name can be neither. A test proves it |
| A flawed picture | `strict`: a missing typeface or picture fails the job instead of giving a flawed film |
| Length | Worked out before the page opens, by the same planner the page uses |
| Known faults in its packages | `npm audit` lists 12 (7 high) on 2026-12-26, all from `domutils` and `css-what`: slow or failing work on **deeply nested HTML**. Our page is a fixed, flat document and family data is Base64 inside it, so family data cannot reach them. Not overridden, because the fixed versions are new major versions. Checked again at each upgrade |
| Upgrades | It releases several times a day. The version is exact, a few days old when adopted, and changed on purpose with the renderer's tests |

**Rejected:** rewriting the drawings as HyperFrames' own HTML and GSAP timelines. That would be a second drawing of the family (against §1) and adds a
library with its own licence. Also rejected: HeyGen's cloud rendering, which would send family data to a third party.

## Stress test
| Question | Answer |
|---|---|
| Can a change to the page break the film? | Yes, and CI finds it: the renderer job type-checks, bundles and renders against the same files. That is the point of one drawing |
| Can the camera hide a wrong line? | No. The same routes are drawn; the camera only chooses what is in view |
| Does a retry after a lost worker render twice? | The job row is locked and must be `queued`; a second copy of the queue entry finds it running or finished and skips |
| What if the database is down during a render? | "Is it still wanted?" cannot be answered, so the render goes on until its limit. Storing the result needs the database, so nothing is published |
| What if a process ID is reused before the kill? | Each recorded process is matched on its start time as well |
| Why not refuse films longer than 5 minutes? | The family still wants a film. Closest relatives first, with an honest count, is more useful than an error |

## Consequences
- The renderer cannot be built without the `frontend/src` folder beside it. Its image and CI already have both.
- Remotion and its licence question are gone from the product. Node 22.19 or later and FFmpeg are needed on the worker.
- A preview in the browser can draw the same components at the time of a slider, without another library. That preview, other shapes, Full HD and the documentary are later phases.
