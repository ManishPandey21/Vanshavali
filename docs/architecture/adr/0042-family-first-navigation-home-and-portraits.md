# ADR-0042: Family-first navigation, a family home, and profile photos

- Status: Accepted · Date: 2026-12-24
- Relates to: ADR-0006 (authorisation), ADR-0011 (claim links), ADR-0027 (record sharing), ADR-0034
  (complete family graph), ADR-0035 (everyday editing), ADR-0041 (add-person form), privacy model,
  threats T95 to T98

## Context
The UX audit of 24 December 2026 found that the product shows its whole machinery at once: some 25
menu entries, eleven profile tabs, eight requests for the first page, initials where faces should be,
an invitation that reached nobody because no email was sent, and a tree that opened on a chooser.
Families came once and did not return. The change must not loosen who sees what.

## Decision

### 1. Six destinations
Home, Tree, People, Memories, Calendar, Invite. Everything else is under More (grouped by what a
family does) and Settings. On a phone the first four and More sit at the bottom of the screen; search
and notifications are in the top bar. Every old address keeps working. Optional sections with nothing
in them are left out of the menu; `GET /trees/{id}/modules` reports only what the caller may see, so
the menu never betrays a hidden record. Hiding a control is never the protection: the server refuses.

### 2. One request for Home
`GET /trees/{id}/home` returns what happened this fortnight, the next dates, one question someone can
answer, the caller's own family line and the counts. It is computed as the caller through the same
serialisers as the pages it links to. A detail that is hidden from the caller is never reported as
missing in a way that reveals it: a field already marked redacted counts as present, and a photo they
may not open is not mentioned.

"Completeness" is the number of people without a birth date, a photo, a place or parents. It is not a
score and nobody is ranked.

### 3. Profile photos
`person.portrait_document_id` refers to a photo in the vault, in the same tree (composite foreign
key) and tagged with that person. There is no separate copy and no new audience: **the photo's own
sharing decides who sees the portrait.** A viewer who may not open the photo gets `null`, exactly as
if there were none. Choosing a photo needs `person.write` and access to its content; tagging narrows
the photo to what the person allows (ADR-0027 §5). Untagging, deleting or erasing clears it. Public
pages never carry one.

*Amended 25 Dec 2026 (UX audit item 48):* the photo's owner may move and zoom it in the round frame.
A changed frame is saved through the normal upload as a second photo, with the same sharing and the
same people, and the portrait refers to that one. The original is not altered and there is no new
column. A photo shared with chosen people (`SELECTED_MEMBERS`, `CUSTOM`) is used whole, without a copy.

`POST /trees/{id}/photo-thumbnails` signs links for a page of thumbnails at once: bound to the user,
at most five minutes, only for photos the caller may open. Ids that are refused are left out without
a reason. One audit entry is written for the page, with a count.

### 4. Invitations that arrive
An email invitation is now emailed: inviter, tree name, link, expiry, and nothing about relatives.
Limits: 30 an hour for one member, 5 a day to one address. Only a hash of a link is stored, so "send
again" and "copy link" issue a new token, which kills the old one, and the caller must still be able
to grant those roles. The WhatsApp route uses the claim links of ADR-0011: one person, one use, an
administrator approves. We did not add an open "anyone with the link may join" address.

Access is offered as Can view, Can add and Can manage; the full list of roles is under Advanced. No
permission changed.

### 5. The person who starts a tree is on it
Onboarding links the first person added to the account, with the claim and approval an administrator
could already make by hand (both are audited). "This is me" does the same for an administrator in one
step; everyone else still sends a request. It is offered only on living, unclaimed profiles, and only
to someone with no profile in the tree.

### 6. Pictures and the family book
Relationship cards, greetings, the five-generation poster and the printed book are drawn in the
browser from what the reader already sees. Nothing is uploaded and no public address is created. No
date of a living person is ever printed. The reader sees the picture before sharing it.

### 7. Measuring without watching
`app_user.signup_source` holds `draft` when the account began from the tree on the home page. It is
read only in aggregate by `python -m app.cli.metrics`, which prints counts. There is no visitor
tracking, so people who try the tree and leave are not counted.

### 8. What the Tree page opens on (amended 2026-12-25)
The first release of this ADR opened the Tree page on the close family, put every other view in a
menu, and shrank the whole family until it fitted. In use this was a step back: the family people had
been looking at was gone from the page, and a family of 40 opened with cards 19 pixels wide on a
phone. The owner asked for the earlier tree back.

- Tree opens the full chart around the reader (ancestors, descendants and both sides). With nobody
  linked it opens the whole family. The close family stays on Home and is one tap away.
- A large family opens at 75 % size or more around its starting person. Fitting everyone on screen is
  a button, never the first view; the small map shows where you are.
- The views are visible buttons from tablet width up. On a phone they are a sheet that closes on choice.
- Two fingers zoom the chart.

## Consequences
- One nullable column on `person` and one on `app_user`, with a downgrade.
- A picture that has been shared is a copy we cannot take back; hence no living person's dates.
- Bookmarks to old profile tabs open the section that now holds them.

## Alternatives not taken
- **A copy of the photo as an avatar:** faster, but a second audience to keep in step with the first.
- **An open join link:** simplest on WhatsApp, but a forwarded link would admit strangers to a tree
  with living people in it.
- **A completeness percentage:** rewards invented data.
