# ADR-0037: Family chart shows couples, son/daughter and each spouse's own family line

- Status: Accepted · Date: 2026-12-12 (design approved by the product owner from a mockup)
- Relates to: ADR-0003 (no inference), ADR-0034 (complete family graph and its layout),
  ADR-0035 (everyday family views).

## Context

In the tree chart every parent → child edge was drawn on its own, from the centre of each parent's
card. With two parents a child had two lines, and partners sat only 24 px apart. Families found it
hard to tell husband and wife, sons and daughters, and which grandparents belonged to the wife and
which to the husband, particularly once the wife's own parents were added to the tree.

## Decision

Presentation only: nothing below changes data, the API or authorisation, and nothing is inferred.
Every connection drawn is a recorded parent edge or union.

1. **Couples.** Partners on one row are joined by a double line with a marriage ring between them
   (dashed when divorced or separated). In a husband–wife couple the husband is on the left. The gap
   between partners is `COUPLE_GAP` (48 px) so the ring fits.
2. **Children hang from the couple.** When both recorded parents of a child are a couple drawn side
   by side, the child is drawn once from the ring: trunk, sibling bar, one drop per child. A child
   with one recorded parent, or with parents who are not a couple in the chart, hangs from the
   bottom of that parent's card. Adoptive/step/ritual lineage keeps its dash on the child's drop.
   An edge that contradicts the rows (child on or above the parent's row) keeps the old arc.
3. **Son / Daughter.** Every child drawn under a parent carries a "Son", "Daughter" or "Child" tag
   from the recorded sex at birth (never guessed from a name). The card's side bar keeps its shape
   for status (solid living, broken deceased, outline unknown) and takes a colour for sex, also
   shown as a ♂ / ♀ mark and in the accessible name, so colour is never the only cue.
4. **Family lines.** A person with no parents in the chart starts a line; a child follows the
   father's line, else the mother's (or the only parent's). The wife in a founding couple is drawn in
   her husband's line. Each line has a colour (≥ 3:1 on white), used for its parent→child lines and
   for the borders of people born into it. A wife's parents are therefore a different colour from
   her husband's and visibly connect to her. Someone with no parents in the chart who is the partner
   of someone who has them (or a founding wife) is "married in": plain border, parchment fill.
5. **Placement.** In the complete-family layout a child married to someone whose own parents are in
   the graph comes last among their siblings, towards where the in-laws are placed.
6. **née and marriage year** (approved from a second mockup, 12 Dec 2026). The family graph sends
   two more recorded facts, with no schema change:
   - `PersonSummary.birth_surname`: the surname of a recorded `birth` name, only when the person's
     main name (preferred, else first recorded) is a `married` name with a different surname. Shown
     on the card as "née Mishra" / "मायके का उपनाम मिश्रा" in the birth family's colour.
   - `FamilyGraphLink.start_year` and `GraphUnion.start_year`: for unions, the year of the relationship's recorded start date,
     shown above the ring as "m. 1992" / "विवाह 1992", and in both partners' accessible names.
   Privacy: both follow the person's visibility; the year needs *both* partners visible (never to a
   placeholder); on public views neither is sent for a protected (living) person. Disproven or
   superseded records are ignored. See privacy-model and threat T74.
7. **Sides and crossings** (approved from a third mockup, 12 Dec 2026).
   - The User Family Tree no longer sorts each generation by birth year. The starting person's
     ancestors are laid out as a pedigree: in every couple the husband stands on the left and the
     wife on the right, so the husband's parents (the father's side) are always on the left and
     the wife's parents (the mother's side) on the right, each couple close enough for its ring.
     A lone recorded parent stands straight above the child. The starting person, their spouse
     and descendants use the descendants layout (husband left). An ancestor reached by two routes
     is placed once; anyone else returned (an ancestor's other spouse) goes at the end of their row.
   - Where one family's horizontal bar crosses another family's vertical line, in any chart view,
     the bar hops over it with a small semicircle; a real junction stays a plain corner.

## Consequences

- The father-first rule for line colour is a drawing convention for Indian family charts, not a
  statement about descent; descent rules for property stay in branches (ADR-0010) and are untouched.
- The focused ancestor/descendant graphs send the same year on their unions (`GraphUnion`, which
  replaces the untyped dictionaries `GraphOut.unions` used to carry), under the same rule: only
  between two named people, and never on a public view if either partner is protected.
- Six line colours are cycled; very large trees reuse colours for distant lines.
- Code: `frontend/src/lib/familyLines.ts` (units, lines, married-in), `TreeChart.tsx` (drawing),
  `familyLayout.ts` / `treeLayout.ts` (husband left, couple gap, sibling order, the User Family
  Tree pedigree `layoutFamilyTree`), crossing hops (`familyLines.ts` `hops`, `barPath`), landing
  `GrowingTree.tsx` (same rings and tags).

### Production routing integration (13 December 2026)

Crossing marks are computed in `routeFamilyUnits` after lane and side-channel
assignment, from the paths actually rendered. This includes individually routed
parallel/mixed-lineage and stray parent facts. Logical family grouping does not
compute unused preliminary bridge geometry. The scan starts at a binary-searched
left boundary, excludes real junctions, and retains safe skipped-generation routes.

Regression coverage includes the User Family Tree pedigree, true adjacent-family
crossings, parallel-parent ports, and the absence of phantom crossings after a
long link is rerouted around intervening cards. Complete-family generation blocks,
privacy filtering, saved arrangements and typed relationship facts remain intact.
