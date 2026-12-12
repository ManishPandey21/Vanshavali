# Complete Family Tree layout correction

Implements the [approved audit](complete-family-tree-layout-audit-2026-12-06.md) and
[ADR-0037](adr/0037-complete-family-layout-constraints.md). The graph API and
`layoutFamily()` signature are unchanged. No family records, permissions or privacy
filtering were altered.

## Changes

- Parent direction takes precedence over same-row union/sibling constraints. Incompatible
  unions stay recorded cross-row links; genuine ancestry cycles produce a structured error.
- Partner paths have adjacent partners, and geometric neighbours are weighted once even
  when multiple typed facts exist. Deterministic ordering sweeps reduce crossings before
  horizontal compaction. Explicit siblings with missing parents no longer interrupt the
  founder walk's recorded child clusters.
- Component packing tries bounded deterministic shelf widths and reserves side channels.
  Arrow navigation uses actual occupied rows, including generation gaps and other shelves.
- Different parent sets have separate routing lanes; long/cross-row links use component
  side channels; non-adjacent unions go above the cards. Typed parallel parent/union facts
  have distinct ports/offsets and unique keys, so one style cannot conceal another.
- Complete-view arrangement moves rigid blocks horizontally inside the original row and
  component bounds, resolves collisions and retains assigned y coordinates. Preferences
  use `:rows-v2`; legacy free-form preferences remain stored but are not applied. Reset
  restores automatic positions. Focused ancestor/descendant free-form behaviour is retained.
- Larger complete-view canvas, visible desktop “Fit to screen” text and separated group
  headings improve framing. English/Hindi help explains the constrained movement.

## Verification

- Frontend: 283 tests across 54 files passed; lint, TypeScript and production build checked.
- Backend graph suite: all 29 tests passed, covering pagination, visibility, hidden people,
  lifecycle and new generation conflicts. Ruff and mypy passed for changed backend code.
- Full backend on production Python 3.11: 958 passed, one skipped, one unrelated OCR fixture
  failed (`test_birth_certificate_image_produces_masked_proposals`, 5 proposals vs at least 8).
  The identical failure was reproduced on untouched base commit `2a53107` in its own local
  database. It is not reported as a passing full suite.
- Eight relevant real-browser flows passed, including synthetic 113-person/eight-generation/
  two-component layout at desktop and mobile sizes, adjacency, non-overlap, old-preference
  isolation, keyboard arrangement, saved reload/reset, connected/all scope, paging,
  ordinary editing and removal/deletion/privacy protections. Screenshots inspected.
- An additional 100 deterministic mixed parent/union/sibling DAG probes preserved every
  parent edge's increasing generation.
- Independent specification and standards reviews found two issues (parallel-fact overdraw
  and focused cross-row spouse rendering); both were fixed, tested and rechecked.

## Limits

Some graphs necessarily have crossings. A person with three partners cannot be adjacent
to every partner in a single row while appearing once; secondary union routes make those
relationships traceable. Rank conflicts do not change the underlying records. Very large
families still need overview/pan/zoom; this change does not claim a globally optimal layout.

The prior audit's file/line references describe its pinned base commit. This implementation
supersedes the behaviour described there. Production deployment is a separate release action.
