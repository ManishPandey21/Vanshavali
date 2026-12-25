# ADR-0044: Ask a relative: one question by link, answered without an account

- Status: Accepted · Date: 2026-12-24
- Relates to: ADR-0004 (provenance), ADR-0006 (authorisation), ADR-0011 (claim links), ADR-0021
  (family review), ADR-0026 (kinship words), privacy model, threats T90 and T94

## Context
The facts a tree is missing are usually known by an elder who will never create an account. The UX
audit asks for: "Ask Papa on WhatsApp: when was Dada born?", answered on a phone without signing in,
and returned to the profile for approval. A link that needs no account is a bearer token that can be
forwarded, and whatever comes back is written by someone we cannot identify.

## Decision

### 1. The question
`relative_question` is tree-scoped, under row-level security, and tied to one person. The kind comes
from a fixed list (birth date, birth place, death date, father's, mother's or spouse's name, native
village, occupation, memory, free text). Only a memory or a free question carries the asker's own
wording (300 characters). **Asking needs the right to record the answer:** `person.write` on the
person (branch scope applies) and sight of the field the answer would fill. Viewers cannot ask.
Questions are refused about recorded minors, about someone with an open removal request, and about the
death of someone not recorded as deceased.

### 2. The link
- `{public_base_url}/answer#<token>`: the token is in the fragment, so it reaches no server, proxy,
  log, `Referer` or link-preview fetch. The page sends it in a POST body, never in a URL.
- The token is the tree id (base64url) followed by 256 random bits. The tree id only lets the server
  bind the tree for row-level security before it looks up the hash, so no lookup outside RLS is
  needed. It is opaque and grants nothing. Only a SHA-256 hash of the whole token is stored.
- 14 days, one answer, revocable. Asking again issues a new token and kills the old one.
- **The asker's rights are checked again on every request.** If they have left the tree, lost write
  access, or can no longer see the person, the link is dead (404).
- Limits: 30 requests a minute per address (high enough for a family behind one mobile gateway), 10
  a minute per token, 30 questions an hour per asker. Responses are `no-store` and `noindex`.

### 3. What the link holder sees
Only the asker's display name, the tree's name, the name the asker chose for the subject, and the
question. Never dates, relatives, ids, the subject's recorded name, or who the asker meant to ask.
Expired and used links return a code and nothing else.

**Living people.** For anyone living, or of unknown status and not presumed dead, the chosen name and
any custom wording may not contain a recorded surname or the full recorded name (422
`label_shows_full_name`). A kin word or first name is enough for the family. The form suggests those.
When the person asked *is* the subject, the page says "you" and names nobody. No label may contain a
run of three or more digits, so it cannot carry a year or phone number. This check is a guard rail
for a well-meaning asker, not a content filter: free wording can still say something private, and
the form shows exactly what will be read before it is sent.

### 4. The answer
A date (day, month and year; month and year; year; or "about" a year) and/or plain text, or "I don't
know", with the answerer's own name. Text is length-limited, stripped of control and invisible
formatting characters (joiners needed by Indic scripts stay), stored and shown as text, never as
HTML, and never turned into links. The name is a claim, not an identity. We do not store the
answerer's IP address or browser. The asker gets an in-app notice that names no answer.

### 5. A member decides
An answer changes nothing until the asker (or a tree admin) accepts it. Accepting runs the existing
service functions **as the accepting member**, so permissions, audit, revisions and validation are
those of an edit typed by hand; in a family that reviews such changes it becomes a change proposal.
Evidence is `FAMILY_RECOLLECTION`, with who answered and who confirmed in the provenance. The server
never replaces a recorded value:

| Situation | Result |
|---|---|
| Nothing recorded | Recorded as the fact |
| Birth or death has a different value | A competing, non-preferred event |
| Native village already recorded | A further heritage claim |
| No parent of that sex, or no spouse | A new person (status unknown) and the link |
| A placeholder parent or spouse without a name | Given the name |
| Such a relative already recorded, or a parent of unrecorded sex | A note; nobody is changed |
| Occupation already recorded, memory, free question | A dated, signed note |

A spouse's sex is never inferred. A date told in words keeps the words and gets no year.

### 6. Keeping and deleting
Dismissing deletes the answer and the answerer's name at once. Removing or erasing a person deletes
every question about them. Merging two people moves questions to the survivor. An answer is withheld
from an asker who may no longer see that field.

### 7. Suggested questions
`GET /trees/{id}/questions/suggestions` walks outwards from the member's own profile: parents,
grandparents, great-grandparents, then others, most useful fact first. It uses only people the member
may see and edit and fields they may see, and skips anything already asked. A hidden record is never
reported as missing. The suggested recipient is a living, visible adult: the person themselves, or
the relative through whom the member reaches them. Skipping is remembered on the device only.

## Consequences
- Anyone holding the link can answer in someone else's name. A human reads every answer, the name is
  shown as given, and nothing is overwritten, so a false answer costs a dismissal.
- The question text itself travels through the messaging app the user chooses. Unlike a claim link it
  says who it is about, as the asker worded it. This is the purpose of the feature, and §3 limits it.
- We never collect the relative's phone number: `wa.me` opens without one.

## Rejected
- **Writing the answer straight to the record**: an anonymous writer must not change family data.
- **A lookup that bypasses RLS** to find the tree from the token: it widens what a bug can reach.
- **Showing the recorded value for confirmation** ("we have 1930, is it right?"): it would disclose
  data to whoever holds the link.
