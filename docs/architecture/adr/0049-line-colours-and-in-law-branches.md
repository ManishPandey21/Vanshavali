# ADR-0049: Paternal, maternal and marriage lines; in-law branches closed by default

- Status: Accepted · Date: 2026-12-25 (rules given by the product owner)
- Amends: ADR-0034 (the whole family opens with every branch drawn), ADR-0037 (which colour a birth
  family gets), ADR-0038 (rows), ADR-0040 (where the family control is offered)

## Decision

1. **Marriage** is a double line with a ring, for recorded marriages only.
2. **Parents to children** is one single solid line. It leaves the ring between the parents (or the
   one recorded parent's card), and branches at right angles to all their children. The product owner
   confirmed this form with a picture; a separate stroke from each parent was tried and dropped.
3. **The line's colour says whose family it is**, relative to the chosen person: rust for their own
   line, which comes down through the father; purple for the family their mother was born into; other
   colours for the families of in-laws, once opened. Card borders match. Children are in their father's
   line, or their mother's where only she is recorded. Someone who married in has a lighter card. Colour
   is never the only sign: every line starts at the parents' ring and ends at the child.
4. **A chart is about one person's family** (`familyFocus.ts`): the person's ancestors, everyone
   descended from those, and all their partners and children. Someone who married in (a wife, a
   daughter's husband) is shown with their partner and children, but their own parents, ancestors and
   siblings stay closed. The two linked boxes above their card (ADR-0040; grey while
   closed, dark while open), the F key or the person panel open and close that family. The boxes stand
   on the outer corner of a couple: left for the partner on the left, right for the one on the right.
   Opening goes all the way up; people who married into the opened family stay closed too.
5. **The person's own mother is not an in-law of theirs**, so both sides of their own ancestry are
   shown by default. *Both sides / Father's side / Mother's side* narrows it: the other parent's card
   stays, their family closes. The choice is in the address (`side`), so a link keeps it.
6. **Nothing is silently missing.** The whole and connected family say how many people are in closed
   branches and offer to open all. Search finds them and opens the branch. The list view names
   everybody. A group without the chosen person is about its ancestor with the most descendants.
7. The family control is now also offered in *Descendants* (`more_family` is computed there too).
   It uses the existing branch endpoint, permission checks and redaction.
8. Both partners show the − / + that folds the children they share.
9. A key to the lines is always shown under the chart, and is part of downloads and printouts.

## Consequences

- The whole family opens smaller and with fewer crossings. The status line still counts everyone.
- The rendered picture payload carries each person's sex at birth, already sent to the same reader.

## Alternatives considered

- *Two lines, one per parent, to every child*: this is the doubling ADR-0048 removed.
- *Blue from the father and pink from the mother, joining between the cards*: extra strokes at every
  couple, and it hides which family a wife comes from.
- *Closing the mother's family too*: grandparents on the mother's side are close family. "Father's
  side" gives that view in one tap.

## Rows (amends ADR-0038)

The server's row numbers left some families far above the person they belong to: a wife's parents
with another child of their own stayed in the top row, with a line down through every generation in
between. `_tighten` now moves each such family, as a whole, until its nearest parent-child link spans
one row. Children are still always below their parents, and partners still share a row wherever the
recorded facts allow it.

## Placement (amends ADR-0048)

Where families cross, the engine's up and down passes could push a few cards thousands of pixels
away. It now remembers the state with the shortest lines and returns to it when they start to grow.
