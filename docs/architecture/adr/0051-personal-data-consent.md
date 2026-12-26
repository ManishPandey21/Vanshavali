# ADR-0051: Personal-data notice, separate permissions and a guardian's consent for children

- Status: Accepted by the owner for implementation (26 December 2026). **The wording awaits legal review; not to be deployed before it**
- Date: 2026-12-26
- Amends: ADR-0011 (attestation, claims), ADR-0006 (field privacy), ADR-0033 (retention)
- Relates to: open question Q13, privacy model, threats T124–T129

## Context
Until now the product asked for consent in two places only: once per tree before adding relatives, and
when a relative claims a profile. Nobody was given a notice about their own account, nothing was
optional, a child's data rested on the adder's word, and the privacy notice promised a withdrawal
that no page offered. The owner supplied an English and Hindi notice and asked for purpose-specific
consent, separate optional permissions, verifiable parental consent, withdrawal, versioned records
and a re-confirmation for existing members.

## Decision

### 1. One notice, one required consent, five optional permissions
The server owns the text (`app/modules/consent/statements.py`), as in ADR-0011. The notice is the
owner's wording. Beneath it stand five permissions, all **off** until ticked, each with an effect the
server enforces on the profile linked to that account:

| Permission | Without it |
|---|---|
| `contact` | contact details and address: only the person and the tree's owner |
| `birth_details` | full birth date, time, place and astrology: the same |
| `community` | community, jati, religion, government category and heritage: the same |
| `photo` | the profile photo is not shown to other members |
| `messages` | no reminders or family letter are sent |

A permission never widens anything: the person's privacy level and field settings still apply on top.
Turning on a reminder or the letter is itself a clear act, so it records `messages`.

### 2. Who is asked, and when
`GET /auth/me` carries `consent_state`:
- `required`: a new account that has not answered. Family trees answer `403 consent_required`.
- `due`: an account from before this notice, or one that accepted an older version. The page is shown
  after sign-in and may be postponed for that visit. Nothing is taken away: s.5(2) of the Act lets
  existing processing go on after notice until consent is withdrawn.
- `withdrawn`: as `required`, with ways to consent again or close the account.
- `given`.

Existing accounts are marked by the migration (`app_user.predates_notice`), not by a date, so the
moment of deployment does not matter. Until such a person answers, their optional permissions count
as **not asked** and nothing about their profile changes.

### 3. Records
`user_consent` is account-level: purpose, version, language, the **exact wording**, its SHA-256, how it
was given, when it was given and when withdrawn. A row is never edited except to set `withdrawn_at`,
and never deleted while the account row exists. The accepted text of a tree statement and of a claim is
now stored too (`statement_text`), and earlier rows are filled in from their hashes. No internet
address is kept in these rows; the audit event has it, under ADR-0033's one-year limit.
Changing a word means a new version; the old text stays in the rows that accepted it.

### 4. Withdrawal
`/account#permissions` shows every permission with a switch, the history with the wording accepted,
the statements given for each tree and the consents given for children. Withdrawing the main consent
closes the family trees to that account at once, turns every optional permission, reminder, letter and
calendar feed off, and keeps the record. It does not erase: the page says so and offers closing the
account and the grievance address. It takes one dialog, no reason and no waiting.

### 5. Children
A child is someone recorded as born less than 18 years ago. Their name, sex, year of birth and place in
the tree stay. Until a parent or guardian consents, everything else (every field group, the profile photo,
occupation and life events) is visible to tree admins only, and other members cannot add events. This is decided when reading, so nothing stored changes and consent restores the view.

Consent is given by a signed-in adult who confirms being 18 or older and the parent or guardian:
- **recorded parent**: their approved profile is recorded as the child's parent or guardian in the
  tree. The consent counts at once.
- **anyone else**, a member or somebody with a private link (`/guardian#token`), files a request
  (`profile_claim` of kind `guardian`). It counts only after a tree admin who is **not** the same person
  confirms they know them. It gives no access to the tree.

The link's holder can also cancel it or ask for the child to be removed (ADR-0011's paths). An admin may
still record a paper consent in the ledger. Whoever consented can withdraw it, member or not.

"Verifiable" here means a proven email or mobile number plus the family's confirmation. It is **not** an
identity document or a DigiLocker token; whether it meets Rule 10 of the DPDP Rules is a question for
counsel. At 18 the restriction ends with minority and the person can claim the profile themselves.

### 6. Other relatives
The statement before adding people is now the third paragraph of the notice (new version, asked once
per tree). A living adult's own consent remains the claim link, with "this is not me" and "remove me".
Tree admins get one page, `/t/:id/admin/permissions`: who has answered, who was asked, who was not, with
the link to send. It says nothing a member below admin can see.

## Consequences
- Every new account sees one more page. No tree call works before it, including for API clients.
- One indexed query per tree request; the profile and child checks run only where they can matter.
- A relative who declines `community` or `birth_details` disappears from the matching lists and reminders of
  others. The page says this next to the box.
- Children's photo, occupation, events, heritage and notes narrow to admins in existing families until a parent answers.
- Photographs in which a child or a declining person appears are **not** hidden; only the profile photo is.

## Alternatives considered
- **One box for everything.** Rejected: consent must be specific, and optional uses must be free to refuse.
- **Locking existing members out until they agree.** Rejected: the Act does not require it and families
  would lose access to their own records.
- **Hiding children without consent altogether.** Rejected: it would break parent lines across existing trees.
- **Collecting identity papers.** Rejected: far more sensitive data than the profile they would protect.

## For counsel
See `docs/release/consent-legal-review-2026-12-26.md`.
