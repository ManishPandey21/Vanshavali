# Vanshavali usability implementation

Date: 6 December 2026. Local changes based on commit `1f99b97f10f16e607162ee159c377a2df73e303b`. Not deployed to vanshavali.app. Production records were not changed.

## Delivered behavior

The default **User Family Tree** starts at the signed-in user's approved linked profile. It combines all supported ancestor and descendant generations, including recorded partners. **Complete Family Tree** is available in one click from the home panorama and tree toolbar; it includes visible collateral and disconnected branches. A user without a linked profile is asked to choose a starting person. Explicit ancestor/descendant links remain supported.

Both scopes respect access controls, lineage filters, a maximum depth of 25 generations and the existing 500-person render limit. A truncation notice identifies the limit; “Complete” describes scope rather than unlimited rendering. The complete graph filters private people before limiting/counting, so unrelated hidden records do not affect its notice. Every returned component is laid out.

| Plan area | Implemented |
|---|---|
| U01 / U12: controlled verification | Synthetic API/browser fixtures; desktop 1280px and mobile 390px screenshots and reload checks; privacy, review-policy, history and migration regressions |
| U02: everyday profile edits | Header Edit profile; Overview birth/death and Places actions; visible Overview/Family/Events/Photos; labelled More sections menu; optional name research details |
| U03: birth date/time | Reuses the canonical preferred event; removes the generic event question while editing birth/death; retains date precision, original wording, time source, precision and zone; no inferred timezone |
| U04 / U05: connections | Explicit Connect existing with parent/spouse/child/sibling selection; editable type/endpoints/evidence/notes/partnership grouping; directional sentence; atomic correction with stable UUID/provenance and stale-version detection |
| U05 / U06: recovery | Connection removal stored in protected history with durable inverse operation; checks current visibility, write scope, review policy and child grouping before restoration; existing soft person removal and Restore people preserved |
| U06: removal clarity | Profile actions disclosure; clearer named connection/person confirmations and recovery destinations; child-grouping warning; removed linked profile no longer used as a navigation root |
| U07: chart navigation | Responsive chart height, readable opening scale, fit/centre controls, explicit pan guidance, selection/text-drag isolation |
| U08: ancestral village / directory | Overview Places summary and contextual ancestral-village editor; empty/error directory explanation with free-text fallback; original place spelling retained |
| U09: residence | Explicit current and optional primary markers, one principal per flagged event, one primary per person, prior residence history retained, independent private postal address and birthplace |
| U10: arrangement | Explicit Arrange cards mode; pointer/touch and Alt+arrow movement; snap grid; rerouted connectors; undo/redo/reset; account/tree/root/view-scoped browser persistence |
| U11: supporting flows | Simpler search explanations; viewer/contributor roles first with advanced disclosure; photo previous/next/count/captions and upload destination; home task links |

Dirty everyday dialogs ask before discarding through their close/backdrop/Escape/Cancel actions. Save failures retain drafts. Person/name/event editors send revision preconditions; the server locks and checks the current revision and review state before applying. Existing clients without these optional preconditions remain compatible. Atomic relationship correction requires one.

## Design and data boundaries

See [ADR-0035](adr/0035-everyday-family-editing.md). Current-residence markers default false for existing/imported events and follow ADDRESS redaction. Selecting a new primary never erases the previous event. Flagged residence events have one principal, avoiding ambiguous household-wide changes. The private full address is independent.

Layout preferences contain stable IDs and coordinates in localStorage. They remain private to the account and browser; they are not synchronized between devices. Moving a card cannot change genealogy. Shared layouts and visual reparenting were not introduced.

Connection recovery metadata is excluded from returned history field changes and audit text. Recovery retains stable citation targets and provenance, rejects intervening regrouping, and follows current authorization. Endpoint replacement of a partnership with grouped children is refused until those children are explicitly reassigned. Permanent data erasure remains separate.

OpenAPI and generated frontend types include the additive graph/correction routes, residence markers and edit revision fields. The reversible migration is `a28e1d94c610` after `b7f2c4e8d915`. Deployments must run `alembic upgrade head` before serving the new backend/frontend. Downgrade removes only the two marker columns; back up classifications before downgrading.

## Verification

- Frontend typecheck, lint, all **217 unit tests** (45 files), and production build pass locally. Build retains its existing large-chunk warning.
- English/Hindi WCAG scans, mobile scans, keyboard/focus/reflow checks, viewer denial and the existing family-building browser flow pass. Updated assertions reflect the visible primary tabs, User Family Tree title and Partnership label.
- New browser flow passes at 1280px and 390px: personal/complete scopes, ancestor and descendant visibility, disconnected branch visibility, persisted arrangement, birth year/time, ancestry, residence, relationship correction and person removal/restoration.
- Final backend regression: **715 passed, 1 skipped, 1 deselected** (the known baseline OCR failure described below). Ruff and mypy pass.
- API checks cover atomic rollback, stale edits, residence history/primary selection, hidden occupancy markers, invisible complete-tree components, protected connection recovery and child grouping.
- Migration round-trip checks upgrade from empty, compare ORM metadata, downgrade and upgrade again.
- Full backend baseline: 712 passed, 1 skipped, one OCR fixture failed (`test_birth_certificate_image_produces_masked_proposals`: 5 proposals versus expected at least 8). The identical failure reproduces on untouched base commit in this environment. It is not reported as a passing check.

## Follow-up validation and boundaries

The original November review remains the historical baseline. These implementation checks use synthetic local records, not the user's family. They do not establish physical-phone behavior, real upload delivery, invitation email delivery, cross-device synchronization or results from the five-person usability study. Run that study with elders and Hindi-first users before claiming the plan's task-completion targets.

The broader proposed plan also includes branch-wide ancestral-fact bulk application with a reviewed target preview, richer before/after relationship diagrams, more detailed removal impact counts, and expert result/access previews. Those extensions remain separate follow-up work; the delivered editors operate on explicitly selected individual facts and connections. In-app navigation draft protection and physical-device assistive-technology testing also remain follow-ups.


## Production integration, 6 December 2026

Integrated with upstream main `97b456421ade6bc3c05973ce72d4c982b0d127ff` before release. The default personal chart combines ancestor and descendant walks (25-generation / 500-person focused-view bound). The one-click Complete Family Tree now uses ADR-0034's paginated whole-tree graph, including disconnected groups, and retains its complete/partial/loading status and large-tree virtualization; it is not limited to the earlier 500-person overview. Existing connected-family URLs and lifecycle exclusions are preserved. Complete/Connected scope buttons explicitly select their matching scope. Private arrangement is available in these views as well as the personal chart.

The newer granular birth editors, field visibility guards, reminder rescheduling, encrypted address/contact records and separate permanent-deletion action are retained. Everyday editing ADR was renumbered 0035 to avoid colliding with upstream ADR-0028. The migration follows lifecycle revision `b7f2c4e8d915`.


The release security gate required React Router 7.18.5, which is now locked and verified with the production dependency audit. It addresses [the vendored decoder advisory](https://github.com/advisories/GHSA-qhgm-jj2j-75wj) and [the route-manifest expansion advisory](https://github.com/advisories/GHSA-2rq8-3rm6-2w8f). No security gate was disabled. Synthetic staging (not a copy of family records) verified migration from the previous production image, preserved synthetic record counts, enforced RLS, exercised login/graphs/residence save-reload and checked the previous image's readiness against the migrated schema.
