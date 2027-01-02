# Privacy model

Status: **implemented** in `backend/app/authz/privacy.py` and enforced server-side by every
serialiser. The UI only mirrors these decisions. It never enforces them.
Authoritative requirements: PRS §6, §30, §31, §32, §54, §58 ("Privacy" acceptance criterion).

## 1. Principles
1. **Living people are private by default.** A person is *protected* when `profile_status` is
   `living`, or `unknown` with a birth date less than 110 years ago or no birth date at all, or when
   they are a minor.
2. **Minors (under 18, using the youngest age the recorded birth date allows) are never public**,
   whatever the person or tree settings say.
3. **Least visibility.** Seeing a person does not mean seeing their sensitive fields, documents or
   property.
4. **No inference.** Gotra, jati/caste, community, religion and kuladevata are never derived from
   surnames, places, languages or relatives (`tests/test_heritage_family.py::test_gotra_is_never_inferred_from_surname`).
5. **Data minimisation.** No government ID numbers are collected. Aadhaar-shaped numbers are masked
   in OCR output.
6. **Sign in with Google keeps the minimum** (ADR-0012): only Google's stable subject id and the
   email at the time of linking are stored (`external_identity`), plus the name and email used to
   create the account. No Google tokens, profile photo or contacts are requested or kept; the scopes
   are `openid email profile`.
7. **Subject control (DPDP Act 2023).** Claimed-profile owners control their own privacy settings.
   A consent ledger, erasure and account closure exist (see §5).

## 2. Privacy levels (PRS §6)
From most open to most restricted:

| Level | Who can see it |
|---|---|
| `PUBLIC_DECEASED_ONLY` | Everyone, **only** if the tree's public mode is `DECEASED_ONLY` and the person is deceased and not protected. Otherwise, any tree member (including researchers). |
| `INVITED_RESEARCHER` | Any member, including `RESEARCHER` |
| `TREE_MEMBERS` (default for people) | Any member except researcher-only memberships |
| `FAMILY_BRANCH` | Admins, plus members whose branch scope or linked person shares a branch with the subject |
| `PRIVATE_TREE_ADMINS` | `OWNER`, `FAMILY_ADMIN` (plus the claimed profile owner) |
| `PRIVATE_SELF` | The claimed profile owner, plus the tree `OWNER` as archive custodian |
| `CUSTOM` | Admins, plus users holding an explicit `access_grant` |

Explicit grants (`access_grant`, per person, document or property, with an optional expiry) raise
visibility for one member. Documents also distinguish `view` from `download`. A grant belongs to the
member's membership (ADR-0027 §3): it is deleted with it (removed, or account closed), inviting the
same person again does not restore it, and it can never name a member of another tree. Privacy
managers see, create and revoke grants only on records they can see themselves (threat T53).

**Shareable records (ADR-0027).** Documents, photos, recordings and family traditions take a
record audience instead (traditions have no separate download right):

| Audience (`document.privacy_level`) | Who can see it |
|---|---|
| `ONLY_ME` | The record's owner (their *current* membership). Nobody else, whatever their role. |
| `SELECTED_MEMBERS` | The owner and memberships holding a grant on it. No role-based access. |
| `FAMILY_BRANCH` + `audience_branch_id` | The owner, members of that branch, family admins (ADR-0006's meaning) and grantees. |
| `TREE_MEMBERS` | Every member except researcher-only memberships. |
| legacy levels | As above for people; `CUSTOM`/`PRIVATE_SELF` keep their old meaning until the owner converts them. |

*View* (metadata, thumbnail, preview, playback) and *download* (the original, ZIP and video exports)
are separate: viewers download only when `allow_download` is on or they hold a `download` grant. New
vault documents and records tagged with a protected living person start as `ONLY_ME` without
download. A record is never more open than any protected person tagged in it. Grants belong to one
membership and are deleted with it; no record is public in v1.
A photo in an event's album is never more visible than the event or a protected person in it, and
becomes more private when the event does; each viewer sees only the album photos they may see.
A standalone photo collection has its own audience (new collections are Only me); a viewer sees a
photo in it only if they may see both, and sharing a collection never shares its photos.
Ownership of a document, tradition or collection moves only when its owner offers it to another
member and that member accepts; an offer gives no access, and a record whose owner left cannot be
claimed by anyone, not even through an offer made before they left, nor narrowed to Only me (which
would leave it readable by nobody). Older application code (after a rollback) cannot store a
tradition as the tree owner's `PRIVATE_SELF`: the database stores it as Only me for its author. A
schema downgrade that would widen or discard access to traditions, documents or photo collections, or lift a
takedown suspension, is refused (counts only, no override); roll forward or restore from backup. Members a private record is shared with only read it: the owner alone edits,
withdraws, shares or transfers it. A render (animated export) is downloadable by its requester only.
Global search and the archive export follow the same rule: a collection is a hit or exported only
for someone who may see it, and only the photos they may see are listed in it.
When a record is made more private automatically, its owner is told in the app (which record, never
who caused it or why). A profile hidden after a "remove me" request through a claim link narrows the
records tagging it at once; declining the request never widens them again.
A member may report a record they can see. A family admin may suspend it, without seeing it, which
hides it from everyone but its owner until it is lifted; the owner may appeal, and the appeal is
decided by another admin where there is one. Lifting restores nothing saved before: the record
follows its current audience. The owner is never told who reported it.
A suspension cancels any offer of the record's ownership; the member it was offered to is not told
why, and the owner must make a fresh offer after a lift.

## 3. Field groups and defaults
A person's fields belong to groups. Each group resolves to a level: first a per-person override
(`person.field_privacy`), then the defaults below. A field is never *less* private than the person.

| Group | Protected (living/unknown/minor) default | Deceased default |
|---|---|---|
| `birth_date_full` | PRIVATE_TREE_ADMINS (others see **year only**, `redacted: true`) | person level |
| `birth_time` | PRIVATE_TREE_ADMINS | person level |
| `birth_place_detail` | FAMILY_BRANCH | person level |
| `contact`, `address` | PRIVATE_TREE_ADMINS | PRIVATE_TREE_ADMINS |
| `gender_identity` | PRIVATE_SELF | PRIVATE_TREE_ADMINS |
| `jati` (sub-community / regional tradition) | PRIVATE_TREE_ADMINS | PRIVATE_TREE_ADMINS |
| `government_category` (ADR-0036) | PRIVATE_SELF (the person once they claim the profile, and the tree owner) | PRIVATE_TREE_ADMINS |
| `community`, `religion` | TREE_MEMBERS | person level |
| `heritage` (gotra, pravara, kula…, mother tongue — ADR-0041) | person level | person level |
| `astrology` | PRIVATE_TREE_ADMINS | person level |
| `notes` | person level | person level |

Other life events of protected people are shown with year-level dates only. Residence events fall
under `address`. A house address linked to any event (ADR-0056) also falls under `address` (and,
for a birth, `birth_place_detail` too); when withheld, `address_id` and `address` are null and
`redacted_fields` has `house_address`. Public views never carry it. Responses list the redacted groups in `redacted_fields`, so the UI can say
"hidden by privacy settings" without showing values.

## 4. Enforcement points (all server-side)
| Surface | Mechanism | Tests |
|---|---|---|
| Person/event API | `modules/genealogy/serialize.py` (`Serializer`, `_redact_event_fields`) | `test_privacy.py` |
| Lists, search, duplicates | `can_view_person` filtering **before** pagination. Hidden people are never counted or snippeted. | `test_privacy.py`, `test_search_consent.py` |
| Family views and graphs | Relatives hidden **by privacy** become `{person: null, hidden: true}` placeholders. Public views drop them entirely. Removed and permanently deleted people are never placeholders: they are absent, and nothing is reached through them (ADR-0034 §2; `test_person_lifecycle.py`). | `test_privacy.py::test_admin_only_person_is_invisible_to_viewer_everywhere` |
| Public pages | `ctx.public=True`: deceased and not protected and `PUBLIC_DECEASED_ONLY` only; year-only dates; no provenance, coordinates or notes. `start_person_id` (whose small tree the page opens with) is chosen by counting ties between two *listed* people only, so it reveals nothing about an unlisted relative | `test_privacy.py::test_public_tree_never_exposes_living_or_private`, `::test_public_tree_opens_on_a_listed_person_and_ignores_unlisted_relatives` |
| HTML and hydration | The SPA shell contains no data (ADR-0001). Nginx sets `X-Robots-Tag: noindex, nofollow` on every address except the public pages (`/`, `/guides`, `/jyotish`, `/privacy`, `/terms`, `/contact`); link-preview tags are the same everywhere and name no family | frontend build |
| Heritage | Attribute → group mapping (jati, community, religion) plus per-assertion level | `test_heritage_family.py` |
| Documents and property | Object level plus vault/property permissions (ADR-0004, ADR-0010) | module tests |
| Photos imported with GEDCOM | Each photo becomes a document with its person's privacy level, the strictest of them when one photo shows several people; photos of people who are not imported, or of no one, are not stored (ADR-0013) | `test_gedcom_photos.py::test_photo_privacy_follows_the_person` |
| Operational logs, metrics and job queues | Route templates only (no raw paths or query strings, so no signed tokens), no bodies, cookies or headers; masked email addresses; job descriptions without arguments, and failed jobs expire after 7 days; GEDCOM and storage failures logged by type only; metrics carry fixed low-cardinality labels, never IDs or names; the pilot edge (Caddy) keeps no access log (T18, T31; `docs/operations/monitoring-alerting.md`) | `test_observability.py`, `test_pilot_ops.py` |
| Backups | Database dumps are encrypted with age before leaving the database host; the identity is kept offline. Document objects are already app-encrypted; backup copies stay in an Indian region (ADR-0014, backup-restore runbook) | drill (`deploy/pilot/drill/run-drill.sh`) |
| Exports | GEDCOM export applies the exporter's view. Living people are excluded by default. Sensitive data needs `privacy.manage` and is audited. | `test_gedcom.py` |
| Life events (ADR-0015) | An event's own `privacy_level` is enforced at lookup (`get_event_checked`), so album, reminder and render endpoints 404 for events the viewer may not see; tree-wide listing pages over visible rows only | `test_life_events.py::test_private_events_and_people_never_listed`, `…test_photo_privacy_inherits_from_event_and_person` |
| Event photos (ADR-0015) | A new photo takes the strictest of tree default, event level and principal's level; a looser level is refused; album entries and counts include only documents the viewer may see; vault content rules (STANDARD/VAULT, grants, signed URLs) unchanged | `test_life_events.py` (album tests), `test_render_jobs.py::test_event_timeline_embeds_only_photos_the_requester_may_open` |
| Coordinates (ADR-0015) | `place.coordinate_privacy`: viewers below it get coordinates rounded to 0.1° and precision `approximate`, no geo note; event coordinates at such a place are coarsened too; public pages never get coordinates | `test_life_events.py::test_coordinate_privacy_coarsens_for_lower_roles`, `test_visualization.py::test_map_points_paths_and_coordinate_privacy` |
| Charts and maps (ADR-0017) | Every `/viz/*` endpoint builds on `visible_subjects` and the event serialiser: hidden people are placeholders without names, dates or places; the graph never expands through them; living people keep year-only dates and no birthplace detail | `test_visualization.py::test_viz_endpoints_leak_nothing_hidden` |
| Animated exports (ADR-0017) | The payload is built as the requester, encrypted at rest and purged when the job ends; files open only for the requester, via 5-minute user-bound signed URLs re-authorised at download; tree admins see that the film exists | `test_render_jobs.py` |
| Who is in a film (ADR-0052) | Living people by name only and minors left out, unless someone with `privacy.manage` asks for one film. Each film lists its people, events and documents (ids only); a permanent deletion withdraws it and deletes its files; anyone hidden later blocks the download | `test_render_privacy.py` |
| The relationship a film ends on (ADR-0055) | Chosen by the server among people the film itself names, along lines it draws; nothing when anyone on the way is hidden, an unnamed child or left out. No "Son" / "Daughter" tag on a card without a name. The film's music is made from the times at which people appear and carries no names or facts | `test_render_privacy.py::test_a_film_ends_on_a_relationship_between_people_it_names`, `::test_a_hidden_person_is_never_on_the_way` |
| Reminders (ADR-0016) | Per-user, opt-in; only dates the member can see in full; re-evaluated as the recipient at send time; SMS/WhatsApp texts carry no names, places or notes; delivery records hold no message or address; phone numbers encrypted, masked and verified | `test_reminders.py` |

## 5. Subject rights and deletion (PRS §29, §31, §54)
| Need | Implementation |
|---|---|
| Claim own profile | `POST /people/{id}/claims`, then admin approval. Links the profile. **Grants no extra roles.** |
| Claim via a shared link (ADR-0011) | A member creates a single-use link (`/claim#<token>`, shared via WhatsApp or anything else). The relative signs in, reads a plain-language notice and gives their own consent (server-owned text, 18+ confirmation). This files a claim. Only admin approval creates a membership (the offered role, never wider than the inviter's scope) and writes a `consent_record` with basis `self`. |
| "This isn't me" / "remove me" from a link (ADR-0011) | "This isn't me" cancels the link and changes nothing else. "Remove me" hides the profile from everyone but tree admins at once, freezes new invites and claims, and asks an admin to erase it (the existing irreversible erasure) or keep it (the previous privacy level is restored). A link can never erase anyone by itself. |
| Family-data attestation (ADR-0011) | Before adding anyone, each contributor confirms: the third paragraph of the personal-data notice, that they have the person's consent or other lawful authority (`2026-12-v2`, ADR-0054; legal review open, Q13). Enforced by the server, recorded in `family_data_attestation`, withdrawable in My account. It is an accountability record, **not** the relatives' consent. |
| Control own privacy | Claimant may `PUT /people/{id}/privacy` |
| Consent ledger | `consent_record` (grant, purpose, categories, basis incl. parent/guardian, expiry, withdrawal) |
| Remove a fact / unlink a relationship | Delete event, assertion or relationship (audited) |
| Hide a profile | Set its privacy level (e.g. `PRIVATE_TREE_ADMINS`) |
| Remove from tree | `DELETE /people/{id}`: the person leaves every view at once (no card, no placeholder, no count). Their records and links are kept; a tree admin can restore them (ADR-0034 §1–§2) |
| Permanent delete | `POST /people/{id}/erase` (ADR-0034 §3, replacing "leaves an anonymous placeholder"): irreversible; personal data **and the person's relationship links** are deleted; only an inert tombstone and the audit entry remain, shown nowhere. Nobody else's record is deleted |
| Delete uploaded file | Document soft delete plus retention (restore available) |
| Close account | `POST /auth/close-account`: deactivates, revokes sessions, kills emailed links, leaves trees. Refused for a sole tree owner. |
| Export own data / tree | GEDCOM export (the full archival package is tracked in `IMPLEMENTATION_STATUS.md`) |

**Account emails** (verification, "someone tried to register with your email", password reset) are
transactional only: plain text + simple HTML, no images, tracking pixels or link rewriting, in the
user's preferred language. Registration and reset never reveal whether an email has an account
(threat model T19). Emailed tokens are stored only as SHA-256 hashes and never audited.

**Landing-page privacy promises ("Kept in trust").** The public landing page states four promises;
each is enforced server-side today, and changing the enforcing code means changing the copy
(`landing.trust.*` in both locales) in the same PR:

| Promise | Enforced by |
|---|---|
| Private and invite-only | `default_person_privacy = TREE_MEMBERS`; `level_allows` denies non-members |
| Living relatives protected (birth date/time, contact, address → admins; the person once their claim is approved) | `PROTECTED_DEFAULTS` → `PRIVATE_TREE_ADMINS`; `_is_self` (admin-approved claim) |
| You decide who sees what (roles, per-person level; public pages off by default, deceased-only, marked one by one) | `ROLE_PERMISSIONS`, `Person.privacy_level` / `field_privacy`; `PublicMode.OFF` default; public branch of `level_allows` |
| Your records stay yours (GEDCOM / family archive export) | `gedcom.export` (Owner, Family admin, Contributor) in gedcom and archive services |

**Public privacy notice (`/privacy`).** `frontend/src/pages/public/PrivacyPage.tsx`, copy in
`privacyNotice.*` in both locales, linked from the landing footer. Like "Kept in trust", every
statement must stay true of the code. Change the copy in the same PR as any change to:
- the data collected at sign-up or sign-in;
- cookie or browser-storage keys (a test checks every key is named);
- processors (hosting, email, messaging, Google, payment);
- retention, OCR/AI processing, or subject rights.

The contacts (support, grievance, WhatsApp, postal address) are the owner's published ones, from
`frontend/src/lib/siteInfo.ts` and `site.contact.address`; `ContactDetails.tsx` shows them in the footer, on
`/contact` and here, so they cannot disagree.

**Jyotish guide (`/jyotish`) and the Hora link.** A static public page (`JyotishPage.tsx`, copy in
`jyotish.*`) that reads no family data. Its "Open Hora" button links to Hora (Jyotish Kundali), a
separate chart-casting app, at the build-time `VITE_HORA_URL` (plain HTTPS only; otherwise the page
says "coming soon"). The link opens in a new tab with `noreferrer` and carries nothing from
Vanshavali: no tree, person or birth data is ever sent to Hora by this app. The page says so, and
asks families to record anything they bring back as *calculated*, with its system. A floating
Donate button on the landing and Jyotish pages only links to the landing page's support section. The notice states the retention of
sign-in records and audit network identifiers (ADR-0033) and one gap openly: there is no named
grievance officer (DEFERRED below).

**Landing-page sketch ("plant your tree").** Signed-out visitors can type up to four names (self,
father, mother, paternal grandfather) on the public landing page to preview a tree. The names are
kept only in that browser's `localStorage` for at most 48 hours (`vsh.treeDraft`, ≤120 chars each; also erased on save, Clear and sign-out), are never sent
by the landing page, and are erased on "Clear names", at sign-out, or once onboarding has
saved them. Onboarding only pre-fills its form from the sketch: nothing is created until the user
ticks the family-data statement (ADR-0011), exactly as for typed-in names. No new server data flow.

**Open (Q13):** the lawful basis for living relatives who never claim their profile, and legal review of
the onboarding wording and its Hindi translation.

**DEFERRED:** a formal data-subject-request inbox with SLAs and a grievance officer contact
(DPDP Rules commencement is phased, so this is tracked as a legal workstream). A guardian's consent for a
child is captured since ADR-0054; checking age or identity against a document or a DigiLocker token is not.

## 7. Heritage visualization milestone (ADR-0015, ADR-0016, ADR-0017)
- **Event visibility.** An event can be more private than its person (`event.privacy_level`). That
  level now gates every route that looks the event up, not just its serialisation.
- **Photos inherit privacy.** Event photos are vault documents whose default level is the strictest
  of the tree default, the event and its principal person; uploaders cannot loosen it. Tagging a
  person in a photo requires that the uploader can see the person (404 otherwise).
- **Exact locations are personal data** when they point at a living family's home. Place
  coordinates can be restricted (`coordinate_privacy`); others see ~11 km precision. Maps draw no
  third-party tiles; "open in OpenStreetMap" sends a point to OSM only when the user clicks it.
- **Charts and videos show what the viewer may see, no more.** Hidden relatives are anonymous
  placeholders in every chart, table alternative, map and render payload. A video is rendered from
  a payload built as its requester; other members cannot see or download it. Videos downloaded by a
  member leave the platform's control — the export panel says so before a film is made.
- **Reminders** are opt-in per member and tree, stop when access is revoked, and keep minimal data:
  no message bodies or addresses in delivery history; SMS/WhatsApp (third-party processors) get no
  names, places or notes; phone numbers are encrypted (SYSTEM key), masked, and verified by code.
- **Retention.** Render payloads are deleted when a job ends; films for 90 days (4K: 30 days), or until
  their maker deletes them, someone in them is permanently deleted, or the maker leaves the platform (ADR-0052).
  Delivery history is kept with the tree (deleted with it); an automatic period for it is DEFERRED (proposed: 1 year).


## 8. Smart Add Relative (ADR-0020)

- **No one is created without being seen.** The plan endpoint writes nothing; the user picks a
  recorded relative or explicitly chooses "add as unknown for now" at each step, sees every record
  in a preview, and confirms. An unconfirmed plan leaves no trace.
- **Provisional people** carry no name and no data except what the user enters. Sex at birth is
  "Not recorded" unless the user records it; a kinship term never fills it in. They count as people
  for attestation (ADR-0011): the family-data statement is required before Smart Add can create
  anyone. Their status is protected (unknown, so possibly living).
- **Only the creator and tree admins see a provisional person.** They are created at `CUSTOM`
  privacy with a view grant for the creator (ADR-0020 §7), so the creator can complete the record and
  only tree admins can widen access. While pending (unnamed, or with any relationship lacking
  supporting evidence) they are concealed from everyone else: no anonymous placeholder, count, graph
  node, relationship-path hop, candidate entry or public page reveals that they exist.
- **Completing is not verifying.** A name completes the profile's details; `is_provisional` stays as
  the record of how the person was created, and verification comes only from the relationships'
  existing evidence status.
- **Exports leave out pending provisional people** (GEDCOM and archive, whoever exports), together
  with the relationships that touch them; no placeholder or family link is left pointing at them. The
  archive manifest counts them only for an exporter who could see them.
- **Headline counts and the "To complete" view** (ADR-0020 §8). Branch and household member counts
  and the fan chart's "known" figure never include pending provisional people, for anyone. The
  administrative `provisional_member_count`, the chart's "to complete" figure and the "To complete"
  people view count or list only those the viewer may see (creator, tree admins, grants); for anyone
  else they are 0 or empty.
- **Hidden relatives stay hidden.** Candidate lists contain only people the user may see; a hidden
  parent is reported as a count, never identified, and prevents creating a duplicate parent.
- **Kinship terms are not stored and do not set identity.** "Mama" becomes edges; gender identity is
  never set, and sex at birth is only what the client sends. Candidate lists never drop a relative
  because of their recorded sex at birth.
- **Age order** ("older than") is family knowledge about two people, private to the tree (RLS), and
  deleted with either person. When the calculator orders two people by birth dates it uses only the
  dates the viewer may see (year-only for living people, for most viewers), and never compares a
  person hidden from the viewer.
- **Undo** soft-deletes (restorable) the people an operation created and removes its relationships
  and age-order records; it is limited to the same user for 30 minutes.

## 9. Master data vocabularies (ADR-0018)

- **Suggestions, never facts.** A vocabulary only helps typing. The value stored is what the person
  chose or typed; nothing is filled in, inferred or checked against someone's surname, place or
  relatives.
- **Lists for sensitive identity are optional and unranked (ADR-0036, amending the earlier "no
  lists" rule).** Community and sub-community have suggestion lists and the government category a
  closed list of four values. They live in a section that is closed by default, are never asked
  for, always accept "Prefer not to say", and (except the category) a person's own words. Lists
  are alphabetical; no entry is linked to an entry of another list. Religion still has no list.
- **The government category is the most restricted heritage value.** Default audience: the person
  and the tree owner (tree admins for someone who has died). A viewer who may not read it is not
  told that one is recorded. It is never on a public page, never in a GEDCOM file, never recorded
  for a branch, and cannot be proposed by a researcher.
- **Never used.** No search, filter, statistic, match, ranking or suggestion reads community,
  sub-community, vansh, clan or category, and none is derived from a name, place, relative or
  another field. There is no varna field.
- **A family's own entries are family data.** They are private to the tree (RLS), visible to its
  members only, deleted with the tree, and never copied into the global catalogue by the app. The
  audit log records that an entry was added, not what it says.
- **Global reference data holds no personal data.** Packs are versioned files in the repository,
  loaded by an operator command.

## 10. Name transliteration suggestions (ADR-0025)

- **The typed name is never changed.** A suggestion in the other script is shown, never applied;
  accepting it adds a separate name, which is never the preferred one and never counts as evidence.
- **Names stay on our servers.** Suggestions are computed locally. The text is not logged or stored,
  and no third-party transliteration service is used.
- **No learning across families.** The engine never learns from names other families enter; its name
  list changes only through code review.
- **No inference.** A name's script or spelling never sets sex, gender, community, region or anything
  else about a person.

## 11. Indian geography reference data (ADR-0019)

- **No personal data in the reference tables.** LGD units, aliases and PIN offices are national open
  data (GODL-India, attributed under the cascade, on the About page and in the family archive). They
  hold nothing about any family, and a family's own spelling never enters them.
- **Linking adds nothing about a person.** A village name stays where it was (the place, and the
  person's `BIRTH_PLACE_DETAIL` field group, redacted for protected people as before). LGD gives no
  coordinates. India Post's post-office points are imported (ADR-0038): they locate a public
  building, not a family, and are labelled "post office location (approximate)". The workbook's
  per-PIN points are not read.
- **The street map loads only after consent (ADR-0038).** Map images come from a tile provider
  (OpenStreetMap by default), which sees the user's IP address and the area viewed, which may be near
  a family's home. The map asks first, remembers the answer in this browser only, and can be switched
  off again; tile requests carry only our origin as referrer. No names, PIN codes or family details
  are sent, and no geocoder is used. A pinned point is an ordinary place coordinate: ADR-0015's
  precision and coarsening rules apply, and an exact point on a house, property or land parcel shows
  a reminder about who can see it.
- **Curated aliases are public names, not family spellings.** `geo/aliases.json` holds only India
  Post's and former official names for a district, each with a source; a family's spelling stays on
  their place.
- **Searches stay private.** Place searches go only to our own server, never to a third-party
  geocoder. They are rate-limited per user, and only request paths are logged, never the query.
- **Nothing is rewritten.** A quarterly update never changes a family's record; it shows a note the
  user may act on. The ancestral-village suggestion is offered, never filled.

## 12. Change proposals, revision history and family review (ADR-0021)

- **Revision history holds values, so it is treated like the facts.** It is read through the same
  field-group redaction as the person (a viewer who may only see a birth year sees "birth date
  changed", not the dates). It is left out of archives and GEDCOM, and erasing a person erases
  their history. The audit log keeps recording field names only, never values.
- **Proposals and comments are tree data.** Only the proposer and those who may review every
  target see them, with values redacted for the reader. An erasure removes the erased person's
  values from open proposals and makes those proposals stale.
- **Notifications carry no personal data.** They store ids only; their text is built when read,
  with the reader's current permissions, and nothing is sent outside the app.
- **Family review is not evidence.** `review_state` (unreviewed, family-reviewed, contested) is
  separate from evidence status, so a family's approval never stands in for a document.
- **Duplicate checks never reveal hidden people.** Only people the user can already see are
  compared and shown.

## 13. Heritage depth, kinship words and family traditions (ADR-0026)

- **Offers are explicit.** A family's own entry (a family deity, devak or gotra) is shared with
  the common suggestion lists only when a tree admin offers it, and the shared term never names
  the family. Promotion happens by code review and never changes a family's stored values.
- **No inference.** A gotra never fills in a pravara, community, region or religion; a kinship
  word never sets anyone's sex or age. (Suggestion lists for community and sub-community were added
  later by ADR-0036; they change nothing here: a list entry never fills in another field.)
- **Traditions have their own privacy level**, are never shown on public trees in R4, and are
  exported only as far as the exporter may see them. People linked to an entry are shown only to
  members who may see them.
- **Family words stay in the family.** A tree's own kinship words are visible only inside that
  tree.

## 14. Family calendar, lunar dates and the calendar feed (ADR-0022)

- **Lunar dates are dates.** A tithi date follows the same visibility as the solar date it sits
  beside: for a living person, the birth-date field groups decide who sees it, on the profile, the
  calendar page, the feed and in reminders.
- **Nothing is computed into a record.** A Gregorian date found from a tithi (or the reverse) is a
  suggestion; it is stored only when a person accepts it, with a `derived` note (the convention,
  city and engine version). A redacted (year-only) date drops the tithi and that note with the day.
- **The calendar feed is the member's, and minimal.** One per member and tree, behind a revocable
  random token stored hashed. Each fetch is evaluated as that member at that moment, so leaving
  the tree empties it. By default it carries only the kind of day ("Punyatithi", "Birthday") and a
  link, because calendar apps are third-party services; names are an explicit opt-in per feed.
- **Observance places** are public city coordinates from a fixed list (v1; tree places have no time
  zone yet), used only to compute sunrise and keyed at ~11 km. Cached calendar days (`panchang_day`) contain no family data.
- **No convention is inferred** from a surname, a place or a community; a person chooses it.


## Family Admin nominations (ADR-0006 amendment, 9 Nov 2026)
- **Who sees a nomination:** the Owners, the Family Admins and the nominee. The nominee sees who
  nominated them and the reason (owner decision). No other member sees that a nomination exists.
- **The reason text** is personal comment about a family member. It appears only in the nomination
  itself: never in audit events, notification text or exports.
- **Notifications store ids only** (ADR-0021 §7) and render for the reader at read time.
- **Promotion changes what someone can see.** Approval needs the nominee's own acceptance first,
  because a Family Admin sees `PRIVATE_TREE_ADMINS` data of living relatives. `PRIVATE_SELF` and
  ADR-0027's private audiences stay closed to them.
- **Retention of closed nominations:** the reason text is erased the moment a nomination closes
  (approved, declined by either side, withdrawn, expired or lapsed). The row keeps only ids, the
  status and timestamps, so the notifications and audit events that point to it still resolve. It is
  deleted with the tree.


## Everyday family editing (ADR-0035, 6 Dec 2026)

Current/primary residence markers follow ADDRESS permissions, including living-person defaults; hidden residence fields never become a city-summary bypass. They default false for old/imported events. Current residences have one principal, preventing one household marker from silently changing several people's display locations.

Complete graph applies person visibility before counting or limiting. Unrelated private people do not produce placeholders or affect its truncation notice. Personal graph retains existing family privacy rules. Both graphs use normal field serializers and the 500-node bound.

Deleted-connection recovery metadata contains provenance and child edge IDs and stays in protected revision storage. History field changes omit internal keys. Recovery rechecks endpoints, every child edge, write scope, review policy and intervening grouping changes. It is not a public undo endpoint and cannot restore an erased fact. Private chart positions are browser-local account/tree/root/view preferences; logout/account changes cannot select another account's storage key.

## Platform administrators and global lists (ADR-0028, increment 1)
- **A platform capability is not a tree permission.** Holding `master_data.admin` gives no access to
  any family tree: console code never binds a tree, never imports tree-scoped models, and a holder
  gets the same 404 as any stranger on every `/trees/{id}` route. Their own memberships work as for
  anyone else.
- **Named people only.** A grant records the holder's name and the reason. The operator CLI refuses
  role or shared mailboxes and accounts without a verified email or two-step sign-in. The holder's
  name stays in the grant row; audit events carry only the capability, the grant id and the operator.
- **`UserOut.platform_capabilities`** lists only the caller's own capabilities, and is empty while
  the console is switched off. It never reveals who else holds one.
- **Session data.** `user_session` records when the session was opened with TOTP and when the last
  step-up happened. Both are timestamps only, deleted with the session.

## System administration area (ADR-0057; steps 1 and 2 built, off by default)
- Administrators see the structure of every table and platform-wide counts, never a family's rows.
- Account rows are masked and carry no account id. One account opens only after its full email address is typed. It
  shows how the person can sign in, last seen day, consent, and the number of families joined, never their name or which families. Sign-in secrets are never shown.
- Looking at rows or an account is recorded, without the values or the address typed. The Activity screen shows these
  entries, and grants of the permission; never an entry of a family, a network address or an account id.
- Before the area is switched on, the privacy page must say that administrators can see account status. That wording needs
  legal review with the consent texts.

## Family-profile staged rollout (ADR-0031)

[ADR-0031](../architecture/adr/0031-family-profile-addresses-and-communications.md) is accepted
for phased development. Existing legacy readers, including authorized administrators, retain
access until an explicit, previewed field conversion. Migration `c8f4a2d7e901` moves legacy postal
and contact free text verbatim into tree-scoped AES-GCM records, clears the plaintext columns and
labels legacy address purpose/status/dates unknown. Authorized old clients read/write a compatibility
projection; no old audience is silently declared migrated. Strict field policies and
membership-bound grants remain future work.

Person address lists and encrypted history use the existing address field gate; person contact
lists/history/reveal use the contact field gate. Both require person-write permission to mutate,
use RLS and composite tree foreign keys, and are deleted with person erasure. Lists are cursor
paginated. Address building, street, landmark, post office, gram-panchayat text, postal code, notes,
revision reasons and snapshots are encrypted; audit events contain only identifiers, purpose and
changed field names—not postal content. Contacts are masked by default; explicit reveal is audited,
and revision-history values remain masked. Telegram and Instagram
profile links are produced only from validated handles or fixed-host HTTPS URLs.

Concurrent detail writes serialize on the parent person. Partial unique indexes backstop the one
active legacy record, one primary current address and one preferred contact per kind. A WhatsApp
“same as mobile” action records the source revision; later mobile edits show an outdated-copy prompt
and never silently update or subscribe the person.

Direct birth-event edits require person-write permission **and** visibility of each submitted
birth field group. Date, time/zone/offset and birthplace have separate checks; omitted hidden fields
remain untouched. A contributor may still propose a change for approval by an authorized reviewer
who can see every changed field (ADR-0021); proposal base revisions remain authoritative. Optional
client event revisions reject stale direct saves. Imported claims and extraction retain their
existing workflows; this slice does not claim a complete field-controller migration.

A date edit recomputes existing personal reminders as each recipient and cancels queued old-date
deliveries in the same transaction. Event-row locks order edits and sends; a send already accepted
before an edit cannot be recalled. No edit creates a subscription or channel consent.

Reusable family-address records now have a current pointer plus immutable, encrypted versions.
Linking a person address pins one version; corrections never update linked people silently and an
authorized affected-record preview omits hidden people rather than returning a hidden count. Copying
creates editable values while retaining the source policy ceiling. Source rights are checked at
commit and again when a derivative is listed; source retirement, controller-membership removal and
grant revocation therefore fail closed. Family, branch, ancestral and linked-profile sources are
filtered before cursor pagination. Recently reused identifiers are scoped to the current membership
and reauthorized into the Recent group on every read; they are not a value cache. “My address” is
unavailable without a linked profile.

The canonical heritage `ancestral_village` assertion remains the fact: reuse stores its assertion
and Place reference and preserves the as-recorded label without creating a second ancestry fact or
a residential-street grant. Optional household, branch and property references do not imply
membership, residence, title or any property access.

Smart Add lists only authorized ancestral-village assertions attached to the anchor's recorded
branches. The user must explicitly use a recorded value, choose another, enter a new value or leave
it unknown. Confirmation creates a person heritage assertion only; it never fills birthplace,
residence or branch-derived identity automatically.

A copied record may become an independently shared family address only after explicit consent from
every controller in its version-ancestor chain, each bound to that source version, destination,
exact audience, purpose, notice version and timestamp. The preview names the members who would gain
access and lists every required controller. Normal view/copy permission is not consent. Withdrawal
stops the independent audience and reapplies all source ceilings; already exported information
cannot be recalled. Source-person erasure, branch deletion or explicit ancestral-assertion removal
irreversibly blanks and withdraws every downstream profile/family snapshot and its history. Person
erasure and branch deletion invoke that purge before bulk/cascade deletion, leaving only fail-closed
tombstones. Ordinary source withdrawal, source-family retirement and controller removal are checked
again even after release. Adding a selected-reader grant withdraws the prior chain consents, so the
new audience needs a fresh preview and every source controller's fresh approval. A populated schema
downgrade is refused before it can delete these ciphertexts/consents or forget their ceilings.
Profile contacts never establish verified account contact or messaging consent.

## Landing-page community counts and voluntary support (PR #78; not yet released)

- **Aggregate only.** `GET /api/v1/public/site-impact` returns the number of non-deleted family trees
  and, optionally, an approximate count of distinct browsers over 30 days. No name, identifier or
  per-tree figure is returned.
- **Visitor measurement is opt-in at deployment** ([ADR-0032](../architecture/adr/0032-landing-visitor-measurement-cookie.md); activation needs a public bilingual notice and counsel on Q20) (`VSH_VISITOR_STATS_ENABLED=false` by default) and
  must not be switched on before the visitor privacy notice is reviewed. When on, a random signed
  first-party HttpOnly cookie (90 days, path `/api/v1/public`) identifies the browser; only its HMAC
  digest reaches Redis HyperLogLog buckets that expire after 35 days. IP addresses are used only as a
  short-lived (one-hour) rate-limit key against cookie-less inflation, never stored with the digest.
  User agents, accounts and family data are not used.
- **Browser privacy signals are honoured:** a request with `Sec-GPC: 1` or `DNT: 1` is never counted
  and never receives the cookie; it still sees the aggregate figures.
- **Never presented as people.** The UI labels the figure as browsers, hides it when measurement is
  off or unavailable, and never shows a false zero.
- **Donations** open an external hosted payment page. Vanshavali receives no payment or donor data in
  this increment, and contributing never changes access to any family record.

## Sign-in records and audit network identifiers (ADR-0033)

- **Sign-in records** (`user_session`: time, IP address, browser) are deleted 365 days after the
  session ended (revoked, or its idle or absolute expiry passed). Live sessions are never touched.
- **Audit entries** keep the family's change history (actor, action, target, summary, details,
  time) for the life of the tree. Their `ip` and `user_agent` are erased 365 days after the event.
  No API ever returned those two fields.
- **Enforced by the database.** The append-only trigger allows only that erasure, only on entries
  older than 365 days, with the rest of the row unchanged; `DELETE` is still refused. The settings
  `VSH_SESSION_RECORD_RETENTION_DAYS` / `VSH_AUDIT_NETWORK_RETENTION_DAYS` can lengthen the
  periods but not shorten them below a year.
- Daily cron jobs `purge-sign-in-records` and `scrub-audit-network` run as the app role. Restored
  backups older than the period are cleaned again by the next run.
- Tests: `test_sign_in_audit_retention.py`, `test_migrations.py::test_audit_network_scrub_trigger_upgrade_and_downgrade`.

## Person lifecycle and the complete family graph (ADR-0034)

- **Three states, decided in one place.** A person is active, removed from the tree (restorable) or
  permanently deleted. `app/authz/lifecycle.py` decides whether a person is still part of the tree;
  `app/authz/privacy.py` decides, separately, whether a viewer may see an active person.
- **Absent is not the same as hidden.** A removed or permanently deleted person has no card, no
  anonymous placeholder and no count in the tree views, the family unit, the charts, branch and
  household counts or exports, and nothing is reached through them, for every role including the
  Owner. A placeholder ("Private person") can only stand for an *active* relative the viewer may
  not see. A reference to a person who does not exist never produces one.
- **A family can split.** Removing or deleting the person who links two parts of a family leaves
  two groups. No relative is re-linked to stand in and nobody else is removed.
- **Permanent delete keeps no links.** The tombstone has no name data and no relationships; it is
  not listed, not openable and not restorable, for admins too. Documents, photos and traditions
  stay with their owners and lose only their link to the person.
- **The complete family graph shows what the viewer may see, and says so.** "Whole family" follows
  every recorded relationship with no generation limit, within one tree. Hidden active relatives
  are placeholders under an opaque alias. The walk continues past a hidden person along
  parent/child links only (as the ancestor and descendant views already do) and never through
  their marriage or sibling links into another family. A group in which the viewer may see nobody
  is neither returned nor counted. A hidden or absent person is never a valid starting point (404).
- **Counts are the viewer's counts.** `total_people` and the group sizes count only what this
  viewer receives; they are not the size of the tree.
- **Partial is labelled partial.** The graph arrives in pages; the interface states loading, partly
  loaded, stopped or complete, and only "complete" is described as everyone the viewer may see.
- **Still open:** property interests, reminders and review proposals that point at a removed
  person (ADR-0034 §8).

## Family chart: née surname and marriage year (ADR-0037)

- **Recorded facts only.** "née …" is the surname of a person's recorded *birth* name, sent only
  when their main name is a recorded *married* name with a different surname. It is never derived
  from a parent's, husband's or anyone else's name. The marriage year is the year of the recorded
  start date of a spouse relationship, in the complete family graph and the ancestor/descendant
  graphs alike; nothing is shown when no date is recorded.
- **Same audience as the person.** Both are sent only for people the viewer may already see
  (`visible_subjects`). The marriage year is sent only when the viewer may see *both* partners: a
  marriage to a hidden person (a placeholder) carries no year.
- **Living people in public views.** On a public (shared-link) view neither is sent for a protected
  person (living, or unknown status and not presumed dead); public trees show only deceased people
  in any case, so this is a second safeguard.

## Fan re-centring and family branches (ADR-0040)

- **No new audience.** Re-centring the fan only changes which person's ancestors are asked for; it
  uses the same ancestor graph and the same redaction. A family branch is the person's parents and
  those parents' other children and partners, one level, rendered through the same visibility rules
  as every graph: people the viewer may not see are unnamed placeholders without an id.
- **The "more family" mark is not an oracle.** A card is marked as having more family only when
  the missing parent or sibling is someone the viewer may already see: hidden, concealed-provisional,
  disproven and filtered-out (lineage) relatives never set it. Public (shared-link) trees have no
  branch view.
- **Adding from the fan.** An empty slot offers "Add a parent" only to people allowed to record
  relationships; the new person goes through Smart Add and its usual review, never inferred.

Post-office marker tooltips display imported office names as literal text. A name in
reference data cannot inject tooltip markup or links; map consent and origin-only
tile referrers remain unchanged.

## Add-person contacts and mother tongue (ADR-0041)

- **No new store for contact details.** Email and phone typed on the add-person form become the
  person's preferred encrypted `email`/`mobile` contact methods in the same transaction (masked,
  revisioned, audited, behind the `contact` group: tree admins only by default). They are never
  echoed on the person or kept in plaintext, and are not offered for a deceased person.
- **Write-only for the creator.** Someone allowed to add people may record these for the person
  created in that request even when the `contact` group hides them; they cannot list or reveal them
  afterwards, and every later contact write needs read access as before.
- **Mother tongue** is a `heritage`-group detail (default: the person's own level; per-person
  override on the Privacy tab; public pages only for the deceased). It is entered, never inferred,
  and cleared on permanent deletion.

## Voice memories and names on photos (ADR-0045)

- **No new audience.** A recording or a cut-out print is a document with the usual owner, audience and
  ceiling. Anything about a protected (living) person starts as Only me unless its owner chooses.
- **A transcript is content**, typed by a person. Whoever may play the recording may read it; whoever
  may see only that the record exists may not, in the current text or in earlier versions.
- **Names on photos** are placed by hand and shown only for people the viewer may see. Others are left
  out silently. No software recognises faces or converts speech to text, and nothing is sent to a
  third party.
- **The album page itself is not uploaded**; only the prints the person cuts out are, without the
  camera's metadata (such as location).
- **Deletion.** Unlinking or permanently deleting a person removes their marks. The recording, its
  transcript and the photo remain with their owner, as for other documents, until deleted and purged.

## Ask a relative (ADR-0044)

- **What a link holder learns.** The asker's display name, the tree's name, the name the asker chose
  for the person, and one question. Never dates, relatives, ids, or the recorded name.
- **Living people** (and unknown status, unless presumed dead) are called by a family word or first
  name only; a recorded surname or full name is refused. Asked about themselves, they are "you".
  No questions are sent about recorded minors, or about someone who has asked to be removed.
- **The person answering** gives an answer and a name, with no account. Their IP address and browser
  are not stored; the address is used only in short-lived rate-limit counters. No phone number is collected.
- **Who reads an answer.** The asker and tree admins, and only while they may see that field of the
  person. Once accepted it follows the person's normal privacy rules.
- **Deletion.** Dismissing deletes the answer and name. Removing or erasing the person deletes every
  question about them.
- **Suggestions are not an oracle.** They cover only people the member may see and edit and fields
  they may see; a hidden event counts as recorded, so it is never offered as a gap.

## Mobile number sign-in (ADR-0043)

- **What is stored:** the number (AES-GCM encrypted, bound to the account), a keyed HMAC to find it, a
  masked hint, and when it was last confirmed (`user_phone`). One-time codes are stored only as a keyed
  HMAC (`phone_code`), with the encrypted number they were sent to. A code row is deleted a day after it
  expires, at the next code sent or by the daily `purge-sign-in-records` run, so a number typed by
  someone who never finished does not stay.
- **Who sees it:** only the account holder, masked. Tree members and admins never see a sign-in number;
  for an account without an email the member list shows the name and an empty email.
- **Separate from other numbers:** a reminder number (`notification_contact`) or a contact on a family
  profile is never used to sign in, and a sign-in number is never used for reminders or shown on a profile.
- **Processor:** the configured SMS or WhatsApp provider receives the number and the code, never a name.
- **Closing the account** deletes the number and its codes, and frees the number.
- **Recycled numbers:** see threat T86.

## Family letter, all-dates switch and inviter reminders (ADR-0046)

- **Off until asked for**, per member and tree. Leaving the tree ends both opt-ins.
- **What is kept:** the choices (on/off, weekday, channels), when something was sent and whether it
  arrived. The text of a letter is never stored.
- **What is said:** only what the member could read in the tree at that moment. A date hidden from
  them leaves no trace in their history. The letter never asks about a child or about a fact that is
  recorded but hidden from them.
- **Who else handles it:** the email provider carries names and dates of the letter, as for reminder
  emails; WhatsApp gets counts and a link. No tracking images or rewritten links.
- **Stopping it** needs no sign-in; the link can do nothing but stop that member's letter.
- **An inviter** is reminded about their own invitation; the invited person receives nothing more.

## Family home, profile photos and shared pictures (ADR-0042)

- **Profile photo.** Follows the photo's own sharing. A viewer who may not open it is not told there is
  one. Public pages carry none.
- **"Missing" lists.** Only people the reader can see; a detail hidden from the reader is not listed as
  missing where they are already told it is hidden.
- **Cards, poster and book.** Made on the reader's device. Living people appear by name only, without
  dates or places. Hidden relatives are not named.
- **Invitation email.** Inviter's name, tree's name, link and expiry. No relative is mentioned.
- **How an account began.** `signup_source` records only that the account started from the tree on the
  home page. Used for totals; never shown for a person. Visitors are not tracked.
- **"This is me" by an administrator** links their own account to a living, unclaimed profile at once.
  The claim and its approval are both in the activity record. Everyone else's request waits for review.

## People, history and photo framing (UX audit, 25 Dec 2026)

- **History and activity in sentences.** Names are chosen for each reader. Somebody the reader may not
  see is "a relative who is kept private". Codes sit behind "Details".
- **Framed profile photo.** Moving or zooming a photo stores a second, small photo with the same
  sharing and the same people. The original stays unchanged. A photo shared with chosen people is used
  whole, without a copy. Changing the original's sharing later does not change the copy.
- **Removing and deleting.** The profile offers only "Remove from tree", which can be undone. Permanent
  deletion is on the Removed people page. A person's own deletion request is still handled from the
  Privacy section of their profile.

## Personal-data consent (ADR-0054, 26 Dec 2026)

- **Your own account.** One notice, confirmed before any tree opens, and five optional permissions that
  start off: contact details, birth details, community, profile photo, messages. A permission left off
  narrows those details on the person's own linked profile to them and the tree's owner. It never widens.
- **Existing members** are asked at sign-in and may say "Not now". Until they answer, nothing changes.
- **Children.** Below 18, everything except the name, sex, year of birth and place in the tree is for tree admins only
  until a parent or guardian consents. It is decided when reading; nothing stored changes. A recorded
  parent's consent counts at once; anybody else's waits for an admin who is not the same person.
- **Withdrawal** is in My account, takes one dialog and no reason. It closes the trees, stops reminders,
  the letter and calendar links, and keeps the record. It erases nothing; the page says so.
- **Records** (`user_consent`, `consent_record`, `family_data_attestation`, `profile_claim`) keep the exact
  wording, version, language, time and any withdrawal, for as long as the account row exists.
- **Not covered:** photos in albums, copies already downloaded, messages already sent.
