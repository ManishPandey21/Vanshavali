# ADR-0048: One layout engine and one line per family in every family chart

- Status: Accepted · Date: 2026-12-25 (requested by the product owner, with reference pictures)
- Amends: ADR-0037 (which parents share a line), ADR-0038 "Parent-first ranks and constrained
  complete-family layout" (how rows are ordered and placed), ADR-0040 §5 (sibling placement)
- Relates to: ADR-0003 (no inference), ADR-0017 (rendered exports), ADR-0034, ADR-0042 §8

## Context

The close family, the focused charts and the complete family each had their own layout, and the
server's preview picture a fourth. In real trees the lines came out double:

- Two parents shared a line only when a *marriage* was recorded between them. Many families record
  who the parents are and never add the marriage, so each parent drew a bar of their own and every
  generation had two parallel bars.
- A birth parent with lineage "biological" beside one with no lineage noted counted as two kinds of
  relationship, which also split the lines.
- Partners without a recorded marriage were not placed together, so bars crossed whole rows.
- The complete family lost its fold controls, and exports saved a toolbar icon or only what was on
  screen.

## Decision

1. **One engine.** `frontend/src/lib/familyEngine.ts` places everybody in every family chart: close
   family, both sides, whole and connected family, ancestors, descendants, Charts & maps. The
   renderer has a byte-identical copy (a test compares the two files). The server still decides the
   generation of each person; the engine decides only the horizontal order and position.
2. **How it arranges.** Partners form one block. Rows start in family order (eldest child first) and
   are reordered while that lowers the number of crossings, then the spread of brothers and sisters.
   Positions are then solved by least squares, so parents stand over the middle of their children,
   with fixed gaps (24 px between siblings, 48 px between partners). A line that skips a generation
   gets a free place in the row it passes. The result depends only on the data, not on its order.
3. **One line per family.** Two recorded parents of the same kind hang their children from one line.
   No lineage noted on a birth parent means the usual one. Parents of different kinds (birth father,
   adoptive mother) keep a line each, in their own style.
4. **Double line = recorded marriage, only.** Two parents with no recorded marriage are joined by a
   *single plain line*, without a ring. It says that they are both parents of these children, which
   is recorded, and nothing about a marriage. No union is created or stored.
5. **Bars never overlap.** Bars that would share space in one gap get separate heights, ordered to
   cross least; if the gap is too small every generation gap of the chart grows equally. Partners
   who cannot stand side by side (three or more marriages) are joined above the cards.
6. **Folding.** A couple has one − / + control for the children they share. Folding hides their
   descendants and everyone who is then joined to the family only through them, and shows how many.
   It is a view, kept in memory: nothing is stored, and finding a hidden person opens the branches.
7. **Close family** draws a half brother or sister only from the parent they share, using the branch
   and descendant graphs the API already returned to the same reader.
8. **Exports and print** draw the complete chart, whatever part is on screen, without the controls.
   A PNG is limited to the size every browser can draw; the SVG has no limit.

## Consequences

- Cards moved by hand before this change are not applied: they were positions in another layout. The
  storage key is `:rows-v3`; old entries stay unused in the browser.
- Cousin marriages can make a crossing unavoidable. It is drawn with the small arc of ADR-0037.
- A family of 150 is about as wide as its largest generation. Folding, the small map and "Fit to
  screen" are the ways to work with it; cards are never shrunk or overlapped to save width.
- No API, permission or privacy change: only people and facts the reader was already sent are drawn.

## Alternatives considered

- *Hiding the second bar with CSS or by drawing one over the other*: the cards would still be badly
  placed, and a hidden line is a missing relationship.
- *A layout library (ELK, dagre)*: neither keeps partners together with children hanging between
  them without the same pre- and post-processing, and both add a large download.
- *Recording a marriage for every pair of parents*: that is inference (ADR-0003).
