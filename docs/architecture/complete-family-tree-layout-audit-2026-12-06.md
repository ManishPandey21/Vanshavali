# Complete Family Tree: linking and layout audit

Date: 6 December 2026. Reviewed commit: `2a5310795457e482f9557359c2ed37cc60931dfa`.
Scope: `scope=all` and `scope=connected`; audit and patch recommendations only.

## Evidence and limits

Read `familyLayout.ts`, `treeLayout.ts`, `FullFamilyTree.tsx`, `TreeChart.tsx`,
`api/hooks/familyGraph.ts`, backend `genealogy/familygraph.py`, relationship creation,
graph schemas and existing tests. Examined the supplied screenshot showing 113 visible
people, eight generation levels and two displayed groups.

Ran the eight existing `familyLayout.test.ts` tests and seven `FullFamilyTree.test.tsx`
tests: all 15 passed. A targeted adjacency assertion against the four-person union-path
fixture failed as expected, reproducing a missing invariant. Ran isolated probes
against the actual TypeScript layout functions and Python `_generations()` function
using synthetic people. These reproduce failures that the current tests miss.
No production family records, privacy rules or layout implementation were changed.

The screenshot is not a graph payload. This audit does not certify that all 113 people's
stored relationships match their intended family history, nor that every reported edge
case occurs in that family. Specific screenshot-to-record claims require the viewer's
authorised, fully merged graph response and a comparison with their authorised relationship
list. Do not use unrestricted production database access to bypass that visibility boundary.

## A. Linking and data integrity

| Check | Result from source inspection |
| --- | --- |
| Biological parent direction | Correct mapping: `person_a_id` remains the parent/source and `person_b_id` remains the child/target. Parent types are not symmetric-normalised. See `backend/app/modules/genealogy/service.py:888`, `:953`, `:988`; `familygraph.py:109`, `:368`, `:555`. |
| Union links | Spouse, partner, divorced spouse and separated spouse are all `UNION_TYPES`; each retained record becomes `kind=union`. See `backend/app/models/enums.py:130`; `familygraph.py:558`. Co-parenthood alone does not create a union, correctly. |
| Missing records | Disproven/superseded relationships and absent people are intentionally excluded. Hidden people have restricted traversal and anonymous aliases. Thus “every relationship” means every relationship allowed by these existing rules, not every database row. See `familygraph.py:108`, `:127`, `:180`, `:219`. |
| Exact duplicates | Relationship UUIDs are deduplicated while building adjacency; database uniqueness is `(tree_id,type,a,b)`. A retained relationship is sent on the page containing its later endpoint. This avoids duplicate delivery across normal pages. See `backend/app/models/genealogy.py:232`; `familygraph.py:124`, `:366`, `:550`. |
| Multiple types for one pair | Allowed by that uniqueness constraint. A biological and adoptive parent fact for the same pair, or spouse and separated-spouse records for one pair, can both reach the client. They are distinct facts, but layout adjacency and rendering do not consistently handle them as such; see findings 9–10. |
| Components | A plan indexes both endpoints within the same component. No backend output relationship crosses displayed component IDs by construction. Hidden aliases can represent the same hidden real person separately in different privacy-limited groups: these are viewer-authorised display components, not necessarily the database's physical connected components. See `familygraph.py:214`, `:306`, `:354`, `:533`; existing privacy tests `backend/tests/test_family_graph.py:335`. |
| Client merging | The hook concatenates node/edge/link pages; backend pages are the source of uniqueness. It correctly restarts on `graph_changed`, but does not independently validate endpoints, revision/offset continuity or duplicate keys. See `frontend/src/api/hooks/familyGraph.ts:57`, `:66`. |
| Generations | Valid acyclic contracted graphs receive increasing layers, normalised relative to the seed. Longer-than-one-row parent edges are possible. Unconditional union/sibling contraction can instead produce same-row or inverted parent edges; see finding 1. |

The frontend also silently drops missing-endpoint and cross-component relationships
(`familyLayout.ts:186`, `:232`). This is a safe rendering fallback, not proof that the
input was consistent. Add invariant diagnostics; do not automatically join components.

## B–C. Concrete findings and recommended minimal patches

### 1. Parent direction is not a hard constraint in backend generation assignment — P1

**Sources:** `backend/app/modules/genealogy/familygraph.py:248`–`:262`, `:269`–`:297`.

All union and explicit-sibling endpoints are contracted before checking ancestry. Parent
edges inside the resulting equivalence class are omitted from the layering DAG. When
contraction creates a cycle, an incoming edge is ignored to finish topological sorting.
The original relationship is still emitted, so layering can contradict that relationship.

**Reproduced:** parent `A→B` plus union `A–B` gives generations `(0,0)`.
`A→B→C` plus union `A–C` gives `(0,1,0)` for stable IDs 1,2,3: `B→C` points upward.
These are incompatible row constraints, not relationships the layout should rewrite.
Such conflicts can also arise transitively through larger union/sibling equivalence classes.

**Patch:** build the parent DAG first. Accept a same-row merge only if contracting its
classes preserves acyclicity and leaves no parent edge internal to a class. Apply merges
in a stable order. Retain incompatible recorded unions/sibling links as cross-row links.
Assert every retained parent edge has `generation[target] > generation[source]` whenever
the parent graph itself is acyclic. If the parent graph contains a genuine cycle, surface
a data conflict rather than silently presenting the ordering as valid. Never reverse,
delete or invent a relationship to obtain a layout.

### 2. A rigid partner block does not guarantee adjacent partners — P1

**Source:** `frontend/src/lib/familyLayout.ts:74`–`:84`.

Block formation is a breadth-first walk of the entire same-row union component. It
guarantees a contiguous union-connected block, not adjacency for each recorded pair.

**Reproduced:** unions `A–B`, `A–C`, `B–D` produce `[A,B,C,D]` at x positions
`0,208,416,624`. Both `A–C` and `B–D` are non-adjacent. This particular union graph is
a simple path: `[C,A,B,D]` would keep every pair adjacent without changing any facts.

**Patch:** explicitly order path-shaped union components by walking from a stable endpoint.
Handle a two-partner person as `[partner, person, partner]` when feasible. For branching
or cyclic union networks, choose a documented deterministic arrangement and route secondary
unions separately. Do not promise universal adjacency: one person with three partners has
only two immediate neighbours in a single row. No one-card-per-person ordering can satisfy
all such unions.

### 3. Founder walk fixes avoidable crossings before relaxation begins — P1

**Sources:** `familyLayout.ts:90`–`:117`, `:133`–`:158`.

The walk establishes row order permanently. Relaxation changes x coordinates but cannot
swap blocks, even if that order forces crossings.

**Reproduced:** `P→A`, `P→B`, `Q→A`, no unions. The layout puts `P,Q` above `A,B`,
with x coordinates `52,260` and `0,208`. The edges `P→B` and `Q→A` have opposite
endpoint order. Swapping the child row to `B,A` removes that avoidable order crossing.

**Patch:** add bounded alternating parent/child median or barycentre ordering sweeps at
block level before compaction. Use stable tie-breaks and retain changes only when a
deterministic crossing/displacement score improves. Use exact recorded parent sets for
child clusters; do not infer a marriage from a shared child.

### 4. Sibling traversal and partner ownership do not preserve child clusters — P2

**Sources:** `familyLayout.ts:98`–`:102`, `:147`–`:154`.

Explicit siblings are walked before children. A block already visited through another
partner's family cannot be placed again under a later parent. Neither the ordering nor
relaxation enforces a contiguous cluster for children sharing the same parent set.

**Reproduced:** `P→A`, `P→C`, explicit sibling link `A–B` produces child-row order
`A,B,C`. `B` has no recorded parent edge from `P`; it is inserted between the two
recorded children. This is not permission to invent `P→B`.

**Patch:** prioritise exact parent-set clusters during row ordering, and use explicit
sibling links as a secondary preference. Half-siblings and remarriages need separate
recorded-parent-set clusters rather than a single inferred family unit.

### 5. Shared routing height visually joins unrelated families — P1

**Source:** `frontend/src/components/tree/TreeChart.tsx:336`–`:352`, `:449`–`:450`.

Every parent edge between a pair of generation rows uses the same midpoint y. Overlapping
horizontal segments become one apparent rail, and unrelated verticals appear attached to it.
There are no family-specific ports, lanes, junctions or edge labels to disambiguate this.

**Patch:** route each exact recorded parent-set/child cluster through its own deterministic
lane and junction, preserving lineage styling. Share a trunk only for edges belonging to
that cluster. A union junction must never introduce an unrecorded second parent.

### 6. Long edges can pass through intervening cards; inverted edges are disguised — P1

**Source:** `TreeChart.tsx:339`–`:352`.

The renderer swaps source and target geometrically to connect the upper card to the lower
one, so an inverted parent assignment looks like an ordinary downward parent line. For
edges spanning multiple rows, its midpoint can run through an intervening generation.

**Reproduced geometry:** in `A→B→C` plus `A→C`, all cards are at x=0 and y=`0,132,264`.
`A→C` is routed at x=92 with midpoint y=166, inside B's rectangle `[0,184]×[132,200]`.
The backend may legitimately produce skipped-row edges when row-equality constraints and
different ancestry depths cannot all be represented by adjacent layers.

**Patch:** validate source/target rank before drawing normal parent paths. Route long edges
through stable side channels or dummy routing vertices in every intervening row. Dummy
vertices are geometry only, never person cards or fabricated relationships.

### 7. Non-adjacent union strokes run behind intervening people — P1

**Source:** `TreeChart.tsx:427`–`:445`.

Same-row unions are drawn as two straight lines between card sides regardless of distance.
For finding 2's `A–C`, these lines pass behind B and reappear on the other side, making the
visible fragments ambiguous. Cross-row union curves also have no obstacle avoidance.

**Patch:** use side-to-side straight lines only for adjacent partners in the same block.
Use a separate deterministic arc/lane for other unions, with endpoint highlighting or
labels on selection. Use unique relationship/type-aware render keys for distinct facts.

### 8. Saved arrangements bypass every automatic-layout guarantee — P1

**Sources:** `TreeChart.tsx:77`–`:99`, `:257`–`:278`, `:308`–`:313`, `:406`–`:412`.

Persisted individual x/y positions are blindly overlaid on the automatic layout. Dragging
and Alt+Arrow can move one partner independently, change a person's row, or overlap cards.
Existing positions remain active even when “Arrange cards” is off. Group bounds and
`layout.rows` are inherited from the automatic layout and become stale after these moves.

**Patch:** first diagnose the screenshot with saved arrangements disabled/reset. For complete
views, constrain movement to the assigned generation row and move the rigid block together;
run collision resolution after a move. Recompute bounds and row indexes. Version saved
arrangements against the layout policy so obsolete coordinates do not survive an algorithm
fix. Do not silently wipe a user's saved arrangement without an explicit reset/migration policy.

### 9. Multiple relationship types bias placement — P2

**Sources:** `familyLayout.ts:48`–`:58`, `:110`–`:111`, `:147`–`:154`.

Traversal sorting deduplicates child IDs, but `parents`, `children`, descendant counts and
relaxation weights do not. The same pair with biological and adoptive records contributes
twice to averaging and main-line priority, although it is still only one geometric neighbour.

**Patch:** use unique neighbour IDs for layout calculations. Preserve all typed facts in
the output and give them an explicit rendering policy; do not delete records as “duplicates”.

### 10. Union render keys collide for distinct types on the same pair — P2

**Sources:** `familygraph.py:565`; `familyLayout.ts:233`; `TreeChart.tsx:439`, `:443`.

The graph supports multiple relationship types for one pair, but union SVG keys contain
only the endpoint IDs. For example, spouse and separated-spouse facts for the same pair
can produce duplicate React keys and coincident lines with different styles.

**Patch:** use canonical endpoint/type keys at minimum; preferably retain a privacy-safe
relationship identity when evolving the graph contract. Determine visible parallel-fact
styling explicitly instead of relying on SVG overdraw order.

### 11. Shelf packing trades a huge width for poorly used vertical space — P2

**Sources:** `familyLayout.ts:200`–`:221`, `:169`–`:172`.

Shelf width is the largest component's entire width, with no aspect-ratio target. If the
first group fills that width, even a tiny disconnected group starts below the full height
of the largest family. Short components waste space beneath themselves on mixed-height
shelves. Components each normalise their own oldest generation to y=0: there is no global
chronological row equivalence between disconnected groups, and none should be inferred.

**Patch:** deterministic best-fit packing of padded component rectangles against a small
set of target widths; select by compactness/aspect ratio. Preserve component IDs/labels and
keep components visibly separate. Include label and arc extents in bounds. Within each
component keep actual generation rows coherent; do not align unrelated histories by birth year.

### 12. Keyboard navigation assumes the next row is exactly 132px away — P2

**Sources:** `frontend/src/lib/treeLayout.ts:181`–`:187`; `familyLayout.ts:209`–`:212`.

New shelves start after component height plus 112px, not on the previous shelf's 132px
lattice. Rows with generation gaps and manually moved cards also violate this assumption.

**Reproduced:** a 1,224px-wide group at y=0 puts a second group at y=180; Down from the
first row returns null instead of reaching that next visual row.

**Patch:** find the nearest greater/smaller occupied visual y first, then the closest x
within that row; explicitly decide whether keyboard movement may cross group boundaries.

### 13. Initial framing intentionally hides most of a large tree — P2 usability

**Sources:** `frontend/src/components/tree/FullFamilyTree.tsx:181`;
`TreeChart.tsx:128`–`:142`, `:157`–`:170`, `:395`–`:397`.

The chart uses a relatively short viewport and a minimum opening scale of 0.75. Instead
of fitting the whole family, it centres a readable portion around the viewer or fallback
person. `overflow-hidden` crops everything else. This explains top/side cut-off cards in
the screenshot without proving that those cards were assigned the wrong generation.
During paging the layout is recomputed, but only a root anchor is held fixed; other cards
can move as union blocks and components grow.

**Patch:** expose an obvious overview/fit action and group navigation, and consider a
larger/fullscreen canvas. Maintain readable mode separately from overview mode. Anchor
the person the reader actually centred on during incremental loading, not always the
fallback root. Do not use viewport changes as a substitute for fixing rank/order/routing.

## D. Root cause of the supplied screenshot

The clearest code-supported explanation for the continuous cross-chart horizontal rails
is shared midpoint routing (finding 5), amplified by fixed row ordering (3) and individual
parent-to-child paths rather than family-specific junctions. Poor couple placement is
explained by breadth-first union-block order (2) and straight union strokes through other
cards (7). Apparent floating/incoherent cards can come from saved individual positions (8),
large parent-centering errors after order is frozen (3–4), or valid longer-rank edges (6).

The screenshot actually shows several regularly spaced horizontal card rows. It does not
establish a specific generation inversion. Backend contradictory-cohort failures (1) are
confirmed synthetic edge cases, not a verified diagnosis of the Pandey family records.
The crop of a 113-person tree in a short viewport also hides the topology needed to judge
all components and generations (13). The screenshot's “complete” status and small size do
not suggest pagination as the leading cause, although hidden placeholders can add nodes.

## E. Minimal patch sequence, preserving `layoutFamily()`

1. Add graph invariant checks/tests first: unique node IDs, valid endpoints, same-component
   endpoints, relationship classification, positive parent rank deltas. Preserve visibility
   exclusions and anonymous aliases. Report inconsistencies without joining hidden groups.
2. Fix backend rank construction to prioritise parent direction over optional same-row
   constraints. Keep nonconflicting couples/siblings together; retain cross-row links when
   constraints conflict. No new required API fields are necessary for this change.
3. Within `familyLayout.ts`, deduplicate geometric adjacency, order union paths explicitly,
   and add a bounded deterministic crossing-reduction pass between walk order and horizontal
   compaction. Keep block widths and minimum-gap constraints hard. Retain exact parent-set
   child clusters where feasible and use stable tie-breaks.
4. Fix renderer routing and saved-position constraints. Layout-only patches cannot remove
   merged rails, long-edge/card collisions or arbitrary persisted y overrides.
5. Improve padded component packing and keyboard navigation. Keep the same exported
   `layoutFamily(data): Layout` signature; optional internal geometry metadata may be added
   later without changing its callers.

Do not simply increase `SWEEPS`, change `H_GAP`, sort everyone by age, align all disconnected
groups to a common “generation zero”, or suppress problematic edges. None resolves the
underlying constraints, and age ordering is not a substitute for genealogy.

## F. Regression test plan

| Layer | Data shape and assertions |
| --- | --- |
| `familyLayout.test.ts` | Path unions `A–B,A–C,B–D`: every feasible union adjacent; shuffled input yields the same positions. |
| `familyLayout.test.ts` | Two- and three-partner stars, triangle and extended remarriage chains: one card per ID, no overlaps, documented fallback for impossible adjacency. |
| `familyLayout.test.ts` | `P→A,P→B,Q→A`: zero avoidable order crossings after ordering passes. |
| `familyLayout.test.ts` | Full siblings, explicit sibling with unknown parents, half-siblings and children of separate unions: exact parent-set clusters; no invented parent edges. |
| `familyLayout.test.ts` | Biological/adoptive facts for the same pair: geometric neighbour weighting unchanged; both original typed facts retained. |
| `familyLayout.test.ts` | Negative and skipped generations, hidden cards, isolated people, other-only links: finite bounds and correct node/edge preservation. |
| `familyLayout.test.ts` | One wide/deep group plus tiny groups; several tall/narrow groups: padded bounds do not intersect and packing waste is measured. |
| `familyLayout.test.ts` | Determinism across repeated runs and permuted equivalent inputs; no input mutation. Large fixtures should include marriages, pedigree collapse, several components and many partners, not only a 5,000-node ternary tree. |
| Backend graph tests | Every allowed parent record appears exactly once with its original direction/type; every retained union has the right kind; endpoints share a component. Exercise page sizes 1, 3 and 500, plus filtered/hidden/removed records. |
| Backend rank tests | Same-class parent, cycle introduced by union/sibling contraction, unequal ancestry paths and cross-generation marriage. Assert positive parent deltas where parent edges form a DAG and deterministic conflict handling otherwise. |
| Renderer tests | Independent families between the same rows do not share a bus; long edges avoid intervening card rectangles; non-adjacent unions avoid cards; parallel facts have unique render keys. |
| Renderer/interaction tests | Persisted positions, reset, drag, Alt+Arrow, row-gap/shelf navigation, stale saved positions after algorithm changes, rootless `all` scope and incremental page arrival. |
| Browser/visual | Representative eight-generation, 100+ person, two-group synthetic fixture at desktop/mobile; overview, readable mode, pan/zoom, selected-edge highlighting and arrangement reset. Do not use real family data in snapshots. |

Current test gaps: `familyLayout.test.ts:84` checks only Sita's row, not adjacency to her
recorded partner; its second-marriage test therefore misses the failure it claims to cover.
The disconnected-group test checks rectangle separation, not packing quality or row
navigation. The large test contains no unions. Passing these tests establishes placement
coverage and basic non-overlap, not correct family organisation.

## G. Cleaner alternative for larger multi-group trees

Use a deterministic layered DAG layout with explicit family junctions and constrained
blocks, retaining the public API:

1. Validate the authorised graph and compute parent-first ranks as above.
2. Form rigid same-row couple/union blocks with explicit feasible internal ordering.
   For branching union networks, select stable primary adjacency and route secondary
   union links; universal pairwise adjacency is impossible without repeated person cards.
3. Build geometric junctions from exact recorded parent sets and child clusters. A junction
   is not a new marriage, parent or person. Preserve each edge's provenance/type styling.
4. Split long edges into dummy routing vertices on intervening layers.
5. Alternate deterministic median/barycentre ordering sweeps, then adjacent block swaps
   only when they improve crossings. Compact x coordinates under hard non-overlap constraints
   and soft parent-centering/previous-position constraints.
6. Assign nonintersecting edge channels where possible, accepting that some graph topologies
   necessarily cross. Pack padded component rectangles separately with stable labels.
7. Map geometry back to the existing `Layout` nodes/edges/couples/groups, with an internal
   route lookup or optional route metadata used by `TreeChart`.

This is a larger change than the minimal fixes, but separates rank correctness, ordering,
coordinate assignment and routing. The existing six position-only sweeps cannot solve
all four problems, regardless of how many times they run.
