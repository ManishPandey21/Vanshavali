# ADR-0050: One family card, one brand and comfortable reading

- Status: Accepted · Date: 2026-12-25 (from the UI/UX audit of the same day, commissioned and approved by the product owner)
- Amends: ADR-0037, ADR-0048, ADR-0049 (how a person is drawn; layout and line colours are unchanged), ADR-0011 (how long a sketched family is kept)

## Decision

1. **One family card.** A person looks the same in the tree, search, lists and printing: photo or
   initials, name, what they are to the reader, years, and one mark for living or passed away. Three
   sizes: *full* (tree cards, panels), *compact* (rows, results) and *dot* (a chart zoomed far out,
   where branch names are written instead of people's names). A family of up to 40 people keeps its
   names further out, alone on the card in larger letters. A branch name never covers a card.
2. **One meaning for each colour, in every view and chart.** Rust is the brand, the chosen person and
   the father's line; purple is the mother's family (ADR-0049). Living is leaf green and a solid mark;
   passed away is umber and a broken mark. Blue and pink mean sex at birth only on the small ♂ / ♀ sign.
   Colour is never the only sign.
3. **One brand.** Noto Serif with Noto Serif Devanagari for headings, Noto Sans for text, one accent
   (rust #9a3412) and one button shape on public pages, in the app and on Jyotish. Jyotish keeps its
   night sky as an illustration. Playfair Display and EB Garamond are removed.
4. **Reading comfort.** 16 px body text, 14 px minimum, 44 px touch targets, no faded text. An "Aa"
   control offers three text sizes; it is a preference of the device (localStorage), like the language.
5. **Content first.** On a phone the tree, chart, story or list is visible without scrolling. Controls
   move to a bottom sheet or float over the chart; at most two visible actions plus "…". The home page
   shows the reader's family first for a family of any size, and the news after it. On a phone the
   tree opens with everyone in it where a name is then still 11 px or more; otherwise with the person
   and their spouse whole and as many relatives around them as fit.
   No letters are smaller than 11 px in that first view, so a phone shows name, relation and years in
   larger letters without the photo until the reader zooms in, and the reader's text size enlarges
   the chart too. A line on a close-family card is never cut: the letters come down together, to
   14 px at the least. The controls on a card answer to a fingertip (44 px) and look as before.
6. **Who is who.** `POST /people-context` returns parents, partner, birth place and the relation to
   the reader for up to 60 people, computed as the caller from what their pages already show. Hidden
   people are absent, and a hidden parent is not named. `GET /start-person` says whose family the
   tree opens on: the reader, else the person with the most recorded relatives. Neither stores anything.
7. **A sketched family survives the email link.** "Try it now" names are kept in this browser for 48
   hours (localStorage with a time stamp) instead of one tab, and erased when saved, cleared or expired.
   They are still not sent to the server before the family statement is confirmed.
   Built as written, and also erased at sign-out. A 6-digit code in the sign-up email, typed on the same
   page, would avoid the new tab altogether; it needs new storage, so it stays an option for the owner.

## Consequences

No schema change. The clear cost is `people-context`, one relationship calculation per person; it is
batched, limited to 60 and reuses the edges it has read. Threats T100 and T101.
