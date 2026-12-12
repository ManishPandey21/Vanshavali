# ADR-0036: Optional, self-declared social classification with suggestion lists

- Status: Accepted · Date: 2026-12-09 (decided by the product owner)
- Amends: ADR-0018 §2 ("community, jati and religion get no vocabulary") for community and
  sub-community. Religion is unchanged: it still has no list.
- Relates to: ADR-0003 (assertions, no inference), ADR-0006 (authorisation), ADR-0026 (heritage
  vocabularies), open question Q4.

## Context

Families asked to record, in one place and from lists, the details many Indian family histories
carry: community, sub-community or regional tradition, lineage (vansh), gotra, clan (kul) and the
government category. The owner supplied a reference sheet of names.

ADR-0018 deliberately offered no list for community and jati, because a list steers people towards
caste categories. That risk is real. The owner has decided the lists are worth having, provided
the fields stay optional, neutral and unranked, and nothing is ever inferred.

## Decision

1. **Six optional details, each its own fact.** On a person's Heritage tab a section, "Social
   classification", holds community, sub-community / regional tradition (`jati_or_subgroup`),
   lineage / vansh (`vansh`, new), gotra, clan / kul (`kula_or_vamsha`) and government category
   (`government_category`, new). The section is closed until opened, unless something is already
   recorded in it. None of the six appears in onboarding, add-person or any required step, and the
   "not yet recorded" prompts on the Heritage tab no longer list them.
2. **Lists only suggest.** Community (`community`), sub-community (`sub_community`), vansh
   (`vansha`), gotra and kul (`kula`) are searchable suggestion lists; a person's own words are
   always accepted and stored as typed (ADR-0018 §6). Every field also takes "Prefer not to say",
   "Not applicable" and "Unknown" (the existing value statuses). Lists are alphabetical. No list
   entry carries a parent, a scope or any attribute linking it to another list: sub-community
   suggestions are **not** filtered by the chosen community.
3. **Government category is a closed list for a person only.** General, OBC, SC, ST, or "Prefer
   not to say"; nothing is pre-selected and free text is refused (`closed_list_value`). It is not
   recorded for a branch (`person_only_attribute`) and is not a research finding: it needs
   `person.write`, so a researcher cannot propose one. It is what the person states; the app does
   not check or certify it.
4. **Who can see what.**

   | Detail | Living / protected person | Deceased person | Public page |
   |---|---|---|---|
   | Community | tree members | same as the profile | never |
   | Sub-community | tree admins | tree admins | never |
   | Government category | the person (after claiming the profile) and the tree owner | tree admins | never |
   | Vansh, gotra, kul | same as the profile | same as the profile | as other heritage, only for a deceased person on a public tree |

   The government category has its own field group (`government_category`), so its audience can be
   changed on the Privacy tab like any other. When it is hidden from a viewer, the heritage answer
   does not even list it among the hidden details: saying "hidden from you" would itself say a
   category is recorded.
5. **No inference, no use.** Nothing reads these values to fill in, filter, rank, match, group or
   count anything: no varna field exists, no field is derived from a name, place, relative or
   another field, and search, statistics, the family graph and matching do not use them. The
   government category is not written to GEDCOM files; community and sub-community remain outside
   GEDCOM as before.
6. **Vansh is separated from kul.** The earlier `kula` list held only vansh traditions
   (Suryavanshi, Chandravanshi …). They move to the new `vansha` list; `kula` now holds clan names.
   Entries dropped from `kula` are retired, not deleted, so values already stored under "Kula /
   vamsha" keep resolving and stay where the family put them. Nothing is moved automatically.

## What is not included

- **Varna.** Left out by the owner's choice: it is a ranking, and the reference sheet itself says
  communities do not map onto it.
- **Rows of the sheet that are not community names**: "Scheduled Caste communities" (a
  placeholder), "Gupta" (a surname), "Bania" (an umbrella label), "Madhva" (a religious
  affiliation).
- **State-specific categories and EWS / creamy-layer distinctions.** The owner asked for four
  values.

## Stress test

- *A list steers people into caste categories.* Mitigated, not removed: closed section, no
  prompts, free text always accepted, neutral alphabetical order, explicit "you never have to fill
  this in". The residual risk is accepted by the owner.
- *The lists are wrong or incomplete.* Most names come from a sheet that marks them "not
  independently verified". The lists are labelled as suggestions, not a complete list; the stored
  value is the family's own text; a wrong entry is retired by a pack change.
- *Someone records another person's category.* Possible for anyone who may edit that person, as
  with every other fact about a relative who is not a user. The value is then visible only to that
  person and the tree owner, so a contributor who saves it does not see it again. The person can
  change or remove it after claiming the profile.
- *The category leaks through a side door.* Every reader of heritage values goes through
  `assertion_allows`; the review-history redaction uses the same attribute-to-group map; the
  archive export is the exporter's own view; GEDCOM export only writes attributes that have a tag.
  Negative tests cover the profile, by-id access, exports, public pages and another tree.
- *Existing "Jati / sub-group" and "Kula / vamsha" values.* Only the labels change; values, their
  privacy and their history are untouched.

## Consequences

- No schema change: `assertion.attribute` is free text and the field group lives in
  `person.field_privacy`. Run `python -m app.cli.masterdata load` on deploy to load the new lists.
- The Hindi labels in the new lists were written by the implementer and need a native-speaker
  review before wide release.
- Vansh has no GEDCOM tag yet, so a vansh value is not exported to GEDCOM (values left under
  `kula_or_vamsha` still export as `_IND_KULA`). Adding a tag is a GEDCOM decision (ADR-0008).

## Tests

`backend/tests/test_social_classification.py`, `backend/tests/test_masterdata.py`,
`frontend/src/components/heritage/HeritageProfile.test.tsx`, `e2e/tests/social-classification.spec.ts`.
