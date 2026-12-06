# Vanshavali usability review and improvement plan

Review date: 10 November 2026 (India). Original status: proposed improvement plan. Local implementation updated on 6 December 2026; see [implementation report](usability-implementation-2026-12-06.md). The live review below remains a record of the original observations.

## 1. Outcome and scope

Vanshavali has a strong foundation: readable styling, a consistent bottom navigation, multilingual search, guided relative creation, rich date precision, and a recoverable person-removal model. Everyday editing is fragmented across sections, relationship correction is difficult to discover, and the tree does not distinguish clearly between viewing, arranging cards, and changing family connections.

The recommended order is: make everyday edits discoverable; make relationship correction and recovery safe; clarify current residence and ancestral origins; then improve chart arrangement and secondary features.

This document combines the initial live review and an extended review of editing records, person removal, relationship assignment/correction, card movement, current location, ancestral village, and birth date/time. It records observations separately from recommendations and local implementation facts.

### Method and limits

- Live site: [vanshavali.app](https://vanshavali.app/), signed in to the supplied account with owner/family-admin access. Password entry was performed by the user.
- Initial review included the landing page, directory, English and Hindi search, profiles, Family, chart/family views, relationship lookup, invitations, photos, and a simulated 390 × 844 phone viewport. This was browser resizing, not testing on physical phones.
- Extended review opened person-removal and relationship-removal confirmations, existing-person assignment, address editing, ancestral-village entry, and the birth-event editor. All were cancelled before submission. Date precision was changed temporarily to Year only; its preview updated, and the draft was discarded.
- An individual chart card was dragged: it stayed in position and text became selected. Background dragging successfully panned the entire chart. Fit to screen was exercised.
- Restore people was opened and showed no removed people. No person was deleted or restored during this review.
- No family records, relationships, dates, addresses, heritage facts, permissions, or invitations were saved or changed. No production write-path, failure-recovery, permission-boundary, or persistence test is claimed to have passed.
- Local source was inspected at commit `1f99b97`. It supports the implementation analysis below but is not proof that the deployed site runs that exact revision.
- Screenshots were inspected during the review. This document deliberately omits private addresses, full birth details, photographs, and account-specific record URLs.

Evidence labels: **Live** = observed in the browser; **Source** = verified in local code; **Proposed** = recommended future behavior; **Unverified** = requires a controlled test.

## 2. Feature findings

| ID | Feature | Observed behavior and implication | Evidence |
|---|---|---|---|
| F01 | Editing basic records | Overview > Edit details edits living status, sex, occupation, gender identity, contact, address, and notes. Names have a separate editor. A single obvious route to edit all ordinary profile details is missing. | Live; [S1] |
| F02 | Birth date/time | Overview displays birth information, but its Edit details dialog excludes it. Events > Edit Birth supports date precision, calendar, original wording, birth time, source, time precision, time zone, and place. These capabilities exist; the route is the usability problem. | Live; [S1], [S2] |
| F03 | Birth editor complexity | Edit Birth starts with an unselected “What happened?” chooser despite already editing a birth and showing a disabled Birth event type. Many research fields precede the main task. Exact time is disabled for unknown source and explained. Year-only preview worked. | Live; [S2] |
| F04 | Person removal | Remove opens a confirmation stating the person will be hidden and can be restored “from the audit trail.” A separate More > Restore people destination exists. Copy and navigation disagree. The confirmation does not preview family impact. | Live; [S3], [S4] |
| F05 | Assign an existing relative | Family > Add parent offers A new person / Someone already in the tree, relationship type, subtype, and a person search. The feature exists but is buried behind an add-person-first flow. The guided Add a relative flow is simpler than the older detailed forms. | Live; [S5] |
| F06 | Change a relationship | Family shows Add and Remove relationship actions; no direct edit/change action was found. An update hook exists locally without callers found in the inspected source. Correcting a link should not require users to discover a remove-and-recreate workaround. | Live; [S6], [S7] |
| F07 | Remove a relationship | Confirmation says both people stay in the tree. It does not name the two people or describe downstream grouping changes. Local code deletes the relationship row; this is different from recoverable person removal. Removing a union clears associated child union grouping while retaining parent links. | Live confirmation; Source deletion semantics [S6], [S8] |
| F08 | Move cards | Dragging a card did not reposition it; it selected label text. Dragging empty space moved the chart. Local chart layout is automatic, with card-origin pointer drags excluded from panning. No manual card-position persistence was found in this component. | Live; [S9] |
| F09 | Chart visibility | At the review viewport, the selected/root card could fall partly behind the fixed bottom navigation. Fit to screen did not resolve its visibility in the page viewport. This may be chart-container/page-height interaction; root cause remains unverified. | Live; source sizing/fit entry points [S9] |
| F10 | Current location | Overview edits a free-text Address. A distinct, clearly labelled current city/village field was not found in the reviewed profile. Local source has residential address and Residence events, but no explicit current-residence marker was found in the inspected genealogy paths. | Live; Source [S1], [S2] |
| F11 | Ancestral village | Heritage > Ancestral village (mool gaon) opens a place-aware heritage assertion with status, evidence, privacy, preferred value, and notes. “Value” should say “Ancestral village”; “Who can see this person?” should describe the fact being edited. Person and branch heritage are separate in local implementation. | Live; [S10], [S15] |
| F12 | Village directory availability | Expanding Find in the Local Government Directory produced no visible picker or explanation, including after subsequent observations. Local PlaceCascade returns no UI when states are unavailable, empty, or errored. The deployed reason was not diagnosed. | Live symptom; possible source path [S11] |
| F13 | Profile navigation | Fourteen tabs require horizontal scrolling. Only the first few are visible on a phone-sized screen, hiding many useful features. | Live |
| F14 | Adding people | Standalone Add person leads with name type, script, and evidence fields. Guided Add a relative starts with familiar bilingual relationship choices and a much shorter form. | Live |
| F15 | Search and kinship | “मनीष” found the corresponding Latin-script name. A father connection was correctly explained. Result copy exposes fuzzy-match similarity scores; relationship copy includes “generation(s)” and graph terminology. | Live, limited examples only |
| F16 | Photos and invitations | Photo viewing offers Close and Open in the document vault, without visible previous/next navigation. Invitations present nine roles together, starting with powerful administrative roles. | Live; no invitation sent |

## 3. Proposed product behavior

### A. Make profile editing direct and consistent — P1

Add a visible Edit profile action and inline actions on Birth, Current location, Ancestral village, Names, and Contact. Each action opens the relevant existing editor or a simpler focused editor. Keep one canonical write path for each fact; do not introduce a second birth-date field on Person that diverges from the preferred birth event.

Keep Overview, Family, Events, and Photos visible. Put remaining sections in a labelled More sections menu with the current selection visible. Include Heritage and Places in that menu with short descriptions. Preserve deep links, browser Back, selected tabs, and keyboard navigation.

Use progressive disclosure: name and status first; optional dates next; evidence, original wording, alternate scripts, and specialist fields expandable. Keep expert capabilities accessible without requiring every family member to understand them. Consolidate the guided and detailed add-relative routes so the same task does not lead to unrelated form designs.

Acceptance:

- A user can open the birth, current-location, or ancestral-village editor from Overview in one action.
- All profile sections remain discoverable at 390 px width without relying on an unexplained horizontal scrollbar.
- Cancel leaves saved information unchanged; closing a dirty form prompts to discard or continue editing.
- Save shows progress, prevents duplicate submission, reports errors beside the relevant field, and refreshes dependent profile/tree views.
- A stale edit does not silently overwrite another contributor's changes; show a conflict and retain the user's draft.

### B. Edit birth date, time, and place without losing evidence — P1

Use a focused Birth details editor, reusing the event model. Hide “What happened?” and general event-type questions when editing an existing birth. Present date and precision first, optional time with an AM/PM option or clearly labelled 24-hour input, time zone, and birthplace. Put source wording and evidence details behind an expansion.

Keep unknown dates and approximate dates first-class. Do not invent a day/month, infer a birth time, or silently assign a zone from the viewer's location. Suggest IST where appropriate, requiring selection or explicit acceptance. Preserve certificate and kundli alternatives and visibly identify the preferred record.

Acceptance:

- Exact, year-only, circa, range, and unknown dates save and reload with the same meaning.
- Invalid dates and inconsistent ranges receive clear inline errors. Original source text is preserved.
- A known time cannot accidentally be saved with unknown precision/source through an unnoticed default; any necessary clarification is explicit.
- AM/PM conversion, midnight, noon, time zone changes, and unknown time are covered in tests.
- Updating the preferred birth event refreshes Overview, lifespan, tree card, timeline, and permitted derived views consistently.
- Changing a preferred record does not erase alternative assertions or their citations.

### C. Assign and correct relationships — P1

Give every editable relationship an Actions menu with Edit relationship, Replace connected person, and Remove connection. Give Add a relative an explicit choice between Create new person and Connect existing person. Search results should include enough permitted context to distinguish people with the same name: approximate lifespan, parent/spouse context, and branch.

The review step must read as a sentence: “Person A is a biological parent of Person B,” with direction clear, followed by a small before/after family preview. Show relationship type, optional culturally specific subtype, evidence, and the relevant marriage/partnership grouping. Offer father/mother labels where recorded facts support them, while retaining a neutral parent option.

Support three distinct operations: change type on an existing connection; replace the incorrectly connected person; move a child to the correct partnership grouping. Preserve parentage unless the user explicitly reviews a parentage change. Derived full/half-sibling relationships should explain which parent links determine them and lead to correcting those links.

Implementation constraint: the current backend disallows changes across parent/non-parent categories [S8]. A general correction cannot be implemented as two unrelated browser requests that first delete and then add. Define a transactional server operation where needed, with validation and audit history. Reuse the existing update path for supported changes.

Acceptance:

- Connect an existing parent/spouse/child without creating a duplicate person.
- Detect self-links, cycles, duplicate edges, unsupported combinations, and contradictory parent assignments before commitment; preserve the draft on error.
- Show clear confirmation for replacement and affected child-grouping changes.
- A failed correction leaves the original graph intact; repeated submission does not duplicate edges.
- Tree chart, Family, relationship lookup, and derived sibling labels update after a successful edit and after reload.
- Viewer/researcher/contributor/admin behavior follows actual permissions; hidden relatives are not exposed in previews or error messages.

### D. Person removal, connection removal, and recovery — P1

Use separate labels: Remove person from tree, Remove connection, and Permanently erase data. Keep permanent erasure in its separate existing account/consent process; this plan does not merge it with ordinary family editing.

Move ordinary person removal into an Actions menu. Its confirmation should name the person, summarize permitted impact, state that descendants are not being selected for deletion, and link to More > Restore people for users allowed to restore. Explain the outcome when the person is the viewer's claimed profile or the current tree root.

Connection removal should name both people and the connection direction. For a partnership, show the number of affected child groupings and explain retained parent links. Add durable connection recovery or an audited inverse operation before advertising Undo. A toast alone is not sufficient if it cannot restore the correct graph after navigation or concurrency.

Acceptance:

- Cancel changes nothing. Confirmation text accurately matches the operation.
- In a disposable test tree, removing/restoring a person retains the intended names, events, heritage, links, and documents, with access checks maintained.
- Recovery destination and permissions are clear; a contributor who cannot restore is told who can.
- Connection recovery restores relationship attributes, citations and grouping, or reports a conflict without overwriting intervening edits.
- Family counts, search, chart, claimed-profile links, and current selection handle removal and restoration consistently.

### E. Current residence and ancestral places — P1/P2

Add a Places summary to Overview with three distinct concepts: Birthplace, Lives in, and Ancestral village (mool gaon). Keep a private full postal address separate from the city/village summary.

Proposed default: represent Lives in as an explicitly designated current Residence record with place, optional dates and a clear current marker; preserve historical residences and moves. Allow multiple simultaneous residences with one optional primary display location. Decide the exact canonical schema in an ADR before building. Do not automatically interpret an imported Address or arbitrary Residence event as current.

Improve place entry with village/town, tehsil/subdistrict, district, state and country context, local-script names, historical/original wording, optional PIN assistance, and “My place is not listed.” Precise coordinates remain optional. Neither a place suggestion nor a city selection should overwrite the private postal address.

Make ancestral village directly editable from Overview and Heritage. Identify whether it applies to this person or a named branch. Offer explicit, reviewed application to selected relatives/branch members; never silently infer ancestry or overwrite alternatives from a surname or relationship.

Acceptance:

- Current city, private full address, birth place and ancestral village can differ and display independently.
- Moving residence preserves the previous location/history. Imported records remain unchanged until reviewed.
- Selecting a place shows administrative context and preserves the family's original spelling.
- Empty/error/unavailable directory states show a plain-language explanation and free-text fallback; the expander never opens to unexplained blank content.
- Privacy controls say “Who can see this location/fact?” and respect existing living-person restrictions; introducing a city summary does not automatically widen access.
- Person and branch scope is explicit. Bulk application previews targets, avoids duplicates, and reports each result.

### F. Chart navigation and card arrangement — P1 for visibility, P2 for arrangement

First fix the visible chart height: account for the header, controls, fixed bottom navigation, and any open person panel. Add labelled Centre on me, Centre on selected person, Fit visible family, and Reset view actions. Show a short gesture hint within reach: “Drag empty space to move the view.” Prevent accidental text selection during chart gestures without removing accessible names.

Then add an explicit Arrange cards mode if manual layout is implemented. Dragging in that mode changes presentation only. Provide handles, snap/alignment, connector rerouting, keyboard movement, undo/redo, and Reset automatic layout. Keep normal selection and panning predictable outside arrangement mode.

Proposed persistence: per-user, per-tree/root/view layout preferences keyed to stable person identities. Handle repeated appearances of a person in a chart explicitly. New or removed nodes must not corrupt saved layouts. Saving a shared family layout should be a separate, permission-aware action. Layout must never change parentage, sibling age order, or partnership membership.

If visual reparenting is later offered, make it a separately labelled relationship operation that opens the same reviewed correction flow from section C. Dropping a card near another card must not silently create or replace a family connection.

Acceptance:

- Selected/root card and toolbar are visible at the initial viewport on desktop and phone; Fit works with the actual available space.
- Background pan, card selection, collapse, zoom and arrangement do not trigger one another accidentally.
- Arranged positions persist after reload for the intended scope; Reset restores automatic layout.
- Keyboard and touch alternatives exist; focused cards are brought into the unobscured viewport.
- Large and multi-partnership families, long Indic names, repeated ancestors, and permission-hidden nodes remain usable.
- Existing 10k-tree/500-node rendering requirements are retained; new layout work does not fetch/render the entire tree unboundedly [S16].

### G. Supporting improvements — P2

- Search: replace numeric similarity explanations with “Similar spelling” or “Matched Hindi/English spelling”; retain expert detail only on request. Add clear result counts and no-result guidance.
- Invitations: lead with Can view / Can contribute; expand advanced roles and explain combinations. Preview access before sending; do not change underlying role semantics silently.
- Photos: add previous/next, photo count, captions, upload discoverability, and a clearly named source/document link. Test permissions and failures for actual upload separately.
- Heritage: use context-specific labels and keep common entries visible; hide rarely used research controls until requested.
- Onboarding: expose a short task checklist: identify yourself, add/connect relatives, record places, add photos, invite family.
- Accessibility/localization: visible focus, labelled icons, readable dates, meaningful empty/loading/error states, adequate touch targets, English/Hindi parity, and tested Indic-name wrapping. The initial chart's controls had accessible names once loaded; this review does not classify them as permanently unlabelled.

## 4. Delivery sequence and ownership

Effort sizes are relative planning estimates, not delivery commitments: S = focused copy/UI change; M = coordinated UI/API behavior; L = model or interaction work with migration and broad regression coverage. Assign named owners when scheduling.

| Order / ticket | Deliverable | Priority / effort | Dependency | Suggested owner |
|---|---|---|---|---|
| U01 | Reproduce viewport clipping, blank directory, and edit discoverability on a disposable fixture; capture baselines | P1 / S | None | QA + frontend |
| U02 | Profile navigation and direct edit entry points | P1 / M | U01 | Frontend + product |
| U03 | Focused birth editor with canonical-event save path | P1 / M | U02 | Frontend + backend |
| U04 | Explicit Connect existing person and reviewed relationship editor | P1 / M | U02 | Frontend + backend |
| U05 | Transactional replacement/grouping correction and durable connection recovery | P1 / L | U04; relationship ADR | Backend + frontend |
| U06 | Removal impact previews, correct restore links, recovery browser tests | P1 / M | U01; U05 for connection Undo | Frontend + backend + QA |
| U07 | Chart viewport, focus, gesture hints, fit/centre controls | P1 / M | U01 | Frontend |
| U08 | Contextual ancestral-village form and reliable directory fallback | P1 / M | U02 | Frontend + geography-data operations |
| U09 | Current-residence model, migration/import policy, Places summary | P2 / L | Residence/privacy ADR; U02 | Backend + frontend |
| U10 | Explicit Arrange cards mode with personal persistence and reset | P2 / L | U07; layout ADR | Frontend + backend |
| U11 | Invitation, search-copy, photo-viewer and onboarding refinements | P2 / M | U02 | Frontend + product |
| U12 | Integrated mobile, Hindi, accessibility, role and persistence verification | P1 / M | Relevant tickets above | QA + frontend + backend |

Release A: U01–U04, U07–U08, and accurate removal/recovery copy from U06. This makes existing capabilities easier to use without waiting for new models.

Release B: U05–U06 and U09. Ship complete relationship correction/recovery and residence semantics together with their server validation and migration coverage.

Release C: U10–U11, after arrangement semantics are settled. U12 is a release gate for each release, not a final cleanup task.

## 5. Architecture decisions and boundaries

Before implementing model changes, follow the repository's [agent guide](../../CLAUDE.md) and existing ADRs. This plan is a product proposal, not a replacement for the required ADR review.

| Decision | Proposed direction | Must settle before |
|---|---|---|
| Residence canonical record | Explicit current Residence designation, optional primary among simultaneous residences, separate private postal address | U09 schema/API work |
| Relationship correction/recovery | Transactional corrections and audited durable recovery, retaining provenance and handling concurrent changes | U05 |
| Personal chart layout | Presentation preferences scoped to viewer/tree/root/view; shared layout separate | U10 |
| Heritage scope | Keep person and branch assertions independent; explicit reviewed application only | Any bulk heritage behavior |
| Birth editing | Reuse preferred birth event and existing precision/source model | U03 |

Update OpenAPI/types for API changes; use reversible migrations and maintain domain/data-model documentation where applicable. Privacy-sensitive changes need the existing threat/privacy-model updates and negative authorization tests. Do not simplify by flattening approximate dates, dropping provenance, or broadening access.

## 6. Verification plan

Use a disposable, access-controlled test environment with synthetic relatives. Do not run destructive acceptance scenarios against the reviewed family tree. Include biological/adoptive/step/foster connections, multiple partnerships, full/half siblings, duplicate names, missing dates, alternate birth assertions, person/branch heritage, and private/minor profiles.

| Scenario | Required proof |
|---|---|
| Edit name/status/address | Save, reload, History/audit evidence as applicable, and dependent display updates |
| Edit birth date/time | All precision modes, source/time rules, calendar preservation, zone handling, preferred alternatives, cancel, validation failures |
| Assign relation | Existing-person selection, no duplicate creation, correct direction, correct partnership, duplicate/cycle errors |
| Correct relation | Type change, replacement, child-group reassignment, derived sibling update, rollback on failed request |
| Remove/restore person | Cancel, confirmed soft removal, no descendant cascade, restore integrity, roles, claimed/root profile handling |
| Remove/recover connection | Accurate impact, retained people, affected union grouping, durable recovery and concurrent-change conflicts |
| Current residence | New city, move/history, simultaneous residence, primary choice, address independence, imported ambiguous records |
| Ancestral village | Person/branch scope, Hindi and historical names, directory unavailable/error/empty, unlisted location, retained alternatives |
| Chart | Pan/zoom/fit/centre/collapse, selected card visibility, arrangement isolation/persistence/reset, touch and keyboard |
| Failure handling | Offline/timeout/server validation/403/stale edit; retained draft, no false success or partial graph updates |
| Privacy | Viewer/contributor/researcher/admin matrix, cross-tree denial, hidden relatives in previews, living/minor location/date restrictions |
| Usability | First-time and elder users complete the main tasks without coaching on desktop and real phones, in English/Hindi |

Existing tests to extend rather than duplicate: [genealogy tests](../../backend/tests/test_genealogy.py), [heritage/family tests](../../backend/tests/test_heritage_family.py), [core browser flow](../../e2e/tests/core-flow.spec.ts), [LGD browser tests](../../e2e/tests/lgd-places.spec.ts), [removal/claim tests](../../e2e/tests/claim-removal.spec.ts), and [accessibility browser tests](../../e2e/tests/a11y.spec.ts). These files were inspected as implementation evidence; their suites were not run for this document-only review.

Proposed usability targets, to validate against a measured baseline: at least 90% unassisted completion of edit birth/connect existing relative/add ancestral village tasks; birth edit reachable in one action from Overview; zero silent graph changes from layout gestures; zero unexplained blank directory states; all mutation acceptance cases pass reload and failure checks. Recruit at least five representative users, including elders and a Hindi-first user. Record task completion, time, wrong turns, and confidence; a small study is directional rather than statistical proof.

## 7. Evidence index

Live observations are from the authenticated UI on the review date. Routes used included tree Overview, People, person Overview/Family/Events/Heritage/Photos, tree Chart/Family, relationship lookup, invitations, and administration Restore people. No saved mutation was used as evidence. Source anchors below refer to local revision `1f99b97` and should be rechecked against the deployment before implementation.

- **S1:** [Overview display and editor](../../frontend/src/pages/tree/person/OverviewTab.tsx#L81), [basic-details form](../../frontend/src/pages/tree/person/OverviewTab.tsx#L332), [residential address](../../frontend/src/pages/tree/person/OverviewTab.tsx#L411).
- **S2:** [birth event date/time editor](../../frontend/src/pages/tree/person/EventDialog.tsx#L174), [time and zone](../../frontend/src/pages/tree/person/EventDialog.tsx#L262), [event edit action](../../frontend/src/pages/tree/person/EventsTab.tsx#L148).
- **S3:** [person removal confirmation](../../frontend/src/pages/tree/person/PersonProfilePage.tsx#L166), [confirmation copy](../../frontend/src/i18n/locales/en.json#L310).
- **S4:** [soft removal and restoration](../../backend/app/modules/genealogy/service.py#L679), [Restore people screen](../../frontend/src/pages/tree/AdminPages.tsx#L626).
- **S5:** [new/existing relative dialog](../../frontend/src/pages/tree/person/AddRelativeDialog.tsx#L30), [relationship creation/grouping](../../frontend/src/pages/tree/person/AddRelativeDialog.tsx#L78).
- **S6:** [Family actions](../../frontend/src/pages/tree/person/FamilyTab.tsx#L100), [connection-removal confirmation](../../frontend/src/pages/tree/person/FamilyTab.tsx#L137).
- **S7:** [relationship update hook](../../frontend/src/api/hooks/people.ts#L275).
- **S8:** [relationship update restrictions and grouping](../../backend/app/modules/genealogy/service.py#L830), [relationship deletion](../../backend/app/modules/genealogy/service.py#L864).
- **S9:** [automatic chart layout](../../frontend/src/components/tree/TreeChart.tsx#L48), [fit/open behavior](../../frontend/src/components/tree/TreeChart.tsx#L62), [drag behavior](../../frontend/src/components/tree/TreeChart.tsx#L114).
- **S10:** [heritage attributes](../../frontend/src/components/heritage/HeritageProfile.tsx#L72), [heritage assertion editor](../../frontend/src/components/heritage/HeritageProfile.tsx#L280).
- **S11:** [directory loading/empty/error handling](../../frontend/src/components/geo/PlaceCascade.tsx#L162), [place-picker integration](../../frontend/src/components/pickers.tsx#L219).
- **S15:** [person/branch heritage independence test](../../backend/tests/test_heritage_family.py#L100).
- **S16:** [tree-size and bounded-rendering requirement](open-questions.md#L31).

## 8. Outstanding validation

Saving edits, deleting/restoring people, correcting/removing/recovering relationships, residence persistence, and actual upload/invitation delivery remain unverified in the live account. Diagnose the blank directory against deployed configuration/data and reproduce chart visibility on physical devices before calling either a confirmed root-cause bug. Compare local/deployed revisions before estimating implementation effort. The proposed schema and layout decisions above can be refined during implementation planning without delaying the direct-edit and copy improvements.
