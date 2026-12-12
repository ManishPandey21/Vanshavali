# ADR-0038: Parent-first ranks and constrained complete-family layout

Status: Accepted, 6 December 2026, implementing the owner's approved layout audit.

The complete graph keeps its authorised nodes, typed relationships, placeholders and
component boundaries. Parent direction is a hard rank constraint. Union/sibling row
equality is accepted only when contraction preserves the parent DAG; incompatible
links remain recorded cross-row links. A genuine parent cycle is reported as a graph
conflict instead of silently reversing a relationship for presentation.

Union-connected blocks remain rigid. Path-shaped partner networks are ordered from
an endpoint; branching networks cannot guarantee every pair is adjacent with one card
per person. Deterministic block-ordering sweeps reduce crossings before horizontal
compaction. Separate routes distinguish unrelated families, long parent edges and
non-adjacent unions. Geometry never creates a relationship or a person.

Complete-view card movement reorders rigid blocks within their generation and
component, resolving collisions inside the existing row bounds. Its saved preferences
use a new storage version; legacy free-form preferences remain stored under the old
key but cannot override the corrected generation/block constraints.

Keep the layoutFamily() signature and public graph API. Optional internal block
metadata serves constrained movement. No privacy, permissions or canonical family
facts change. Validate generation conflicts, partner chains, pedigree collapse,
disconnected groups, deterministic ordering, edge/card collisions and saved movement.

Tradeoffs: row ordering is heuristic, so unavoidable crossings remain. Large groups
still need pan/zoom. Routing channels have bounded space and can become dense; no
claim of a universally planar genealogy is made.

Integration with ADR-0037 retains its 48px couple gap, marriage rings, recorded years,
birth-surname labels and family-line colours. Clear ancestor branches may leave more
space between partners; a ring is permitted only when no card occupies that bridge.
Family junctions use distinct lanes and side channels across skipped generations.
Exceptional mixed/parallel parent facts use individual routes per child, without
disabling ordinary siblings' ring routes. Parallel union facts retain their separate
paths with one ring and one label of unique recorded years. These drawing rules never
add a parent, a union or a marriage year to the data.
