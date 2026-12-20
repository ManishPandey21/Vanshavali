# ADR-0041: Email, phone and mother tongue on a simpler add-person form

- Status: Accepted · Date: 2026-12-20
- Relates to: ADR-0018 (master data; a chosen value keeps its label), ADR-0026 §8 (no static
  fallback lists), ADR-0031 (encrypted person contact methods), ADR-0006 (authorisation),
  ADR-0020 (Smart Add uses the same new-person body).

## Context

Families asked for three things on "Add a person": an email address and a phone number, the
person's mother tongue chosen from the languages of India (with a way to name one that is not
listed), and a shorter form. Until now contact details could be entered only afterwards, on the
profile's Addresses & contacts tab, and the form showed every field at once (names, status, sex,
privacy, branch, occupation, birth date, time, time zone and place).

Contact methods already exist (ADR-0031): typed per kind, validated, AES-GCM encrypted, masked until
an audited reveal, revisioned, behind the `contact` field group (tree admins only by default). There
was no mother-tongue field; `person.primary_language` is an unused 16-character code with no "Other"
text and no list behind it.

## Decision

1. **Email and phone become contact methods, never person columns.** `PersonCreate` accepts optional
   `email` and `phone`. In the same transaction as the person they are stored through
   `profile_details.create_contact` as the preferred `email` and `mobile` methods: encrypted,
   masked, revisioned, audited (`person_contact.created`), and edited, revealed or removed only on
   the Addresses & contacts tab. They are not echoed on the person, not kept in any other column,
   and nothing is sent to them or subscribed (a typed number is not a verified destination).
   Validation is the server's existing rule (an email shape; E.164 for phones); the API removes
   spaces, hyphens, dots and brackets from a phone number but guesses no country code. An invalid
   value rejects the whole request: no person is created.
2. **The form reads Indian numbers.** "98765 43210", "098765 43210" and "91 98765 43210" become
   `+919876543210`, and the form shows "Will be saved as …" before saving. Numbers starting with `+`
   or `00` keep their own country code. The contact editor uses the same rule.
3. **Write-only at creation.** Living-person contacts are visible to tree admins only. A contributor
   who adds a person may record the email and phone they know, but only for the person created in
   that request (`review_policy.is_new_person`), and cannot read them back: the create response
   carries no contact, and listing or revealing stays behind the `contact` field gate. Every later
   write needs read access, as before. The form does not offer the fields for a deceased person.
4. **Mother tongue is a person detail with a list and "Other".** Two columns on `person`:
   `mother_tongue` (the label as chosen or typed, ≤ 120) and `mother_tongue_code` (an entry of the
   new `mother_tongue` vocabulary, or NULL for "Other"); a check constraint keeps a label with every
   code. The server checks that a code names a real entry. Typing only searches: a value counts once
   a list entry or "Other" is chosen; changing the label without a code drops the link; clearing the
   label clears both. Nothing is inferred from names, places or relatives, and existing people get
   no value. Permanent deletion clears both columns.
5. **The list: languages spoken in India, alphabetical, closed.** The `mother_tongue` pack has the 22
   Eighth-Schedule languages (ISO codes as in the `language` pack), the 99 non-scheduled languages of
   the 2011 Census (English included) and mother tongues families commonly name that the census counts
   under a scheduled language (Bhojpuri, Rajasthani, Magahi, Tulu's neighbours …), plus Indian Sign
   Language: 162 entries, each with an English and a Hindi label and searchable by alias and in
   either script. Each entry carries only `group` (`scheduled`, `non_scheduled`, `other`); it is not
   a ranking. `allows_custom` is false: "Other" is stored on the person, not added to the list. If the
   vocabulary service is unavailable the field is plain text, saved as an "Other" language
   (ADR-0026 §8). Hindi labels await native-speaker review, like the `language` pack.
6. **Who sees the mother tongue.** It belongs to the `heritage` field group: by default the person's
   own level for living and deceased people, overridable per person on the Privacy tab, and shown on a
   public page only where heritage already is (deceased people). A hidden value is sent as `null`
   with `heritage` in `redacted_fields`. GEDCOM export does not write it (no tag).
7. **A shorter form; advanced details one click away.** Shown at once: names, living status, sex,
   date of birth (and of death), email, phone and mother tongue. Under "More details" (a disclosure
   button, closed by default): birth time and time zone, place of birth (and death), occupation,
   family branch and privacy. The closed section states the privacy that will apply ("Tree default
   (Tree members)"), opens by itself when it holds a value, and opens when a field inside it has an
   error. Nothing is dropped and no default changes: a person saved without opening it gets the
   tree's default privacy, as before. The Add relative dialog uses the same form.

## Consequences

- Contact details enter the encrypted store at the moment they are known, with no plaintext copy.
- A contributor can record but not read a living relative's contact details; admins see them.
- The migration (`e5b8c2d4f017`) adds two nullable columns; its downgrade refuses while any mother
  tongue is recorded, rather than dropping family data.
- Existing E2E flows that set birth time, birth place or branch on the add form now open
  "More details" first.

## Alternatives considered

- **Mother tongue as a heritage assertion** (like `family_language`): gives provenance and several
  claims, but a person's own first language is a single profile detail entered with the person; an
  assertion would add a second editor and review path for a simple field.
- **Reusing `primary_language`**: a 16-character code cannot hold an "Other" language, and "primary
  language" is not the same question as "mother tongue".
- **Extending the `language` pack**: that list drives name languages and scripts; 160 entries
  without scripts would clutter name entry.
- **Refusing contacts from users who cannot read them**: safer by one step, but it would block the
  common case (a contributor adding a living cousin) and push people to free-text notes, which are
  less protected.

## Deployment verification

Form contacts are created after branch membership/cache and provisional creator access
are established, so branch-scoped contributors and managers retain their permitted
creation flow. A vocabulary outage preserves the active mother-tongue label as editable
Other text; clearing that fallback clears both submitted fields. Regressions cover
both branch roles, unchanged later contact restrictions, saved labels and pending queries.
