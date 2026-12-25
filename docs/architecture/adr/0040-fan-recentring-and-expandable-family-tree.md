# ADR-0040: Re-centring the fan chart from the fan, and expanding the family tree branch by branch

- Status: Accepted · Date: 2026-12-19 (requested by the product owner with reference screenshots)
- Relates to: ADR-0003 (no inference), ADR-0006 (privacy levels), ADR-0017 (visualisations),
  ADR-0034 (complete family graph and its layout), ADR-0037 (family chart couples and sides).

## Context

The fan chart answers "whose ancestors are these?" for one starting person. To see the fan of
someone in it (a grandfather, a wife), a family member had to leave the chart, find the person
in the "Root person" picker and start again. Empty slots said "Not recorded" with nothing to do
about it, and the fan was always a half circle.

The User Family Tree (ADR-0037) shows the starting person's ancestors, spouse and descendants. A
wife's parents and sisters, a grandfather's brothers, or one's own brothers and sisters are not on
it. The only other choice was the complete family, which for a large tree is far more than the
person wanted to see. Genealogy charts commonly solve this with a small control on a card that
brings that person's parents and siblings into the view.

## Decision

Presentation and read-only data only. No relationship is created, changed or inferred; every
person and line drawn is a recorded person and a recorded parent edge or union the viewer may see.

### 1. Fan chart

1. **Centre on anyone in the fan.** Selecting a sector opens the person panel, which offers
   "Centre the fan on {name}". Double-clicking a sector does the same. The new centre is written to
   the address (`root=`), as a new history entry, so the browser's Back returns to the previous
   fan. A trail above the chart ("Aarav › Mohan › Hari") steps back to any earlier centre in
   the session. The person page's chart links already open the fan on that person.
2. **Shape.** A "Fan shape" control offers a half circle (default), a wide fan (240°) and a full
   circle (360°). The choice is kept in the address with the other settings (`shape=`) and applies
   to the static exports. Labels keep the existing fitting rules (`fanLabel.ts`).
3. **More on each sector.** Where a sector has room, a second line gives the life years (or
   "Deceased" when no year is visible) under the name, as in the pedigree.
4. **Fill a gap from the fan.** For a member who may add relationships (`can_edit` on the person and
   `RELATIONSHIP_WRITE`), an empty slot offers "Add a parent of {child}", which opens Smart Add
   (ADR-0020) on the child in that slot. Smart Add keeps all its checks; the fan reloads afterwards.
5. **Choosing the centre by search** (amended 19 Dec 2026). The "Centred on" picker searches only
   people the viewer may see (the server's people list) and centres the chart on the one chosen,
   showing that person's ancestors; choosing adds a history entry, like re-centring from the fan.
   Clearing the centre opens the search with the focus in it and draws no chart: it is recorded as
   an empty `root=`, so it never falls back to the viewer's own or a recently viewed person. Only a
   missing `root` uses that default. A `root` naming someone who is not in the tree or not visible
   to the viewer draws nothing and offers the search with a notice, never an error page.

### 2. Expandable User Family Tree

1. **Which cards can expand.** `GraphNode.more_family` is set on a named person when showing their
   *branch* (below) would add a parent or a sibling not already in the graph. Only the User Family
   Tree (`/people/{id}/family-graph`) and branch responses carry it.
2. **What a branch is.** `GET /people/{id}/branch` returns, as a `GraphOut` with direction
   `branch` and generations relative to that person: the person, their recorded parents, those
   parents' recorded children (brothers, sisters and half-siblings), and the partners of all of
   them, with the parent edges and unions between them. One level only: further levels come from
   expanding again.
3. **Same rules as every graph.** The branch is built with the same walk and renderer as the
   ancestor, descendant and family graphs (`engine.graph`, `_render_graph`): the person must be
   readable by the viewer, concealed people are absent, people the viewer may not see are
   placeholders (or absent on a public view), disproven or superseded records are ignored, and the
   lineage filter applies. `more_family` counts only people the branch would actually return:
   a concealed person never sets it, and on a public view only a visible person does. It is a yes
   or no, never a count.
4. **In the chart.** A card with `more_family` shows a small family control above it, labelled
   "Show {name}'s parents and siblings"; once shown, the same control reads "Hide {name}'s family".
   The selected-person panel has the same action as a normal button, and the card answers the `F`
   key, so the action never depends on the pointer. Branches are merged by person id (re-based on
   the person's row); placeholders from a branch are renamed so they never collide with another
   response's. Hiding a branch also hides the branches opened from inside it.
5. **Layout.** Opened branches go into the same User Family Tree layout (ADR-0037 §7), extended:
   a brother or sister stands beside their sibling on the *outer* side (left of a husband, right
   of a wife; the starting person's on the side away from their spouse), with their own partner,
   and the parents' ring moves over all their children shown. A person who married in and whose
   parents were opened gets a second pedigree above them, built the same way and moved outward
   until no card overlaps; their brothers and sisters stand next to them. Anyone else (for
   example the parents of a grandchild's spouse) goes at the end of their row, as before. With
   nothing opened the layout is exactly as before. The view stays where it was and centres on
   the person whose family was opened.
6. **Limits.** A branch is at most the 500-node cap of the graph renderer. Expansions live in the
   page only; reloading starts from the plain User Family Tree.

## Alternatives considered

- **Load the complete family and only draw some of it.** Sends people the viewer did not ask to see
  to the browser and is slow on large trees. Rejected.
- **Lay the expanded view out with the complete-family layout (ADR-0034).** Tried: it places
  siblings well but loses the father's-side-left, mother's-side-right order, and lines cross.
  Rejected.
- **Expand with the existing ancestor and descendant endpoints from the browser.** Needs one call
  for the parents and one per parent for the siblings, and cannot say in advance whether a card has
  anything to show. Rejected for a single server-side branch.
- **A fan that re-centres on a single click.** A click is already "select and show details", and
  re-centring by accident on a phone loses the user's place. Rejected for an explicit action.

## Stress test

- *Does the control reveal that a hidden relative exists?* Only to people who already receive that
  relative as a "private person" placeholder in every other graph; never on a public view and
  never for a concealed person (tests).
- *Can a branch read another tree?* It goes through the same tree context and person lookup as the
  other graph endpoints; a person from another tree is 404 (tests).
- *Does a big family blow up the chart?* Each branch is one level, capped by the renderer; the user
  opens them one at a time and can hide them.
- *Does the layout jump?* No change of layout: the pedigree only grows, and the view centres on the
  person whose family was opened.

## Consequences

- New read endpoint `/people/{id}/branch` and the `GraphNode.more_family` field (OpenAPI and
  generated types updated). No schema change, no migration.
- Code: `genealogy/engine.py` (`branch`, `more_family`), `AncestryChart.tsx` (re-centre, shape,
  second line, add from a gap), `VisualizationsPage.tsx` (trail, `shape=`),
  `TreeViewerPage.tsx`, `TreeChart.tsx` (the family control), `lib/branches.ts` (merging) and
  `lib/treeLayout.ts` (siblings and in-law pedigrees in `layoutFamilyTree`). The first view of the
  User Family Tree now centres the starting person vertically, so their ancestors are not cut off.
