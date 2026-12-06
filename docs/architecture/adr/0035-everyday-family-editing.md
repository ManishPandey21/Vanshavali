# ADR-0035: Everyday family editing and personal tree views

Date: 2026-12-06. Status: accepted for the user-approved usability implementation.

## Decision

The default User Family Tree is rooted at the viewer's explicitly linked person and includes both ancestors and descendants, including recorded partners. It requests the supported maximum depth, with the existing 500-node rendering bound and a visible truncation notice. Complete Family Tree is a one-click, separate scope including all visible people and collateral/disconnected branches, within the same rendering bound. Users without a linked profile choose a person; the app does not claim a guessed elder is the user.

Both scopes use server authorization and existing serializers. Complete-tree selection filters invisible/deleted/concealed people before returning nodes or edges. Hidden unrelated records must not affect visible counts or the truncation indicator. The frontend lays out every returned component; it must not discard ancestors simply because descendants are also present.

Direct birth editing reuses the preferred birth event. Residence and ancestry remain distinct from a private postal address. Relationship corrections reuse validated server mutations, with atomic replacement where endpoints change. Layout arrangements are private presentation preferences, never genealogy mutations.

## Stress test and trade-offs

- No linked profile: show a clear choose/claim prompt rather than label another person's tree as the user's.
- Large trees: “complete” names the scope, not an unlimited render; explain the cap and offer directory/search/focus navigation.
- Multiple marriages, pedigree collapse and disconnected branches: retain all returned edges; use generation rows and stable person IDs, not a single-root spanning tree that drops components.
- Privacy: never use raw people responses or client-side inference to reveal protected facts. Existing field redaction and proposal policy remain authoritative.
- Older ancestor/descendant links remain valid. Explicit URL scope overrides defaults and survives navigation.
- Manual positions may become stale after genealogy edits; ignore absent IDs and retain automatic positions for new nodes. Reset is always available.

## Consequences

New graph routes are additive. No relationship or date schema is flattened to support simpler forms. Model-changing residence and recovery work must document its migrations and privacy behavior before release. This ADR supplements ADRs 0003, 0020 and 0027 and the November usability plan.


## Residence schema and privacy

Residence events gain non-null `is_current_residence` and `is_primary_residence` markers, both false for existing/imported events. Current/primary events have exactly one principal; primary implies current. Multiple current residences are allowed, with at most one primary selected through the service. A per-person row lock precedes residence event locks; selecting a primary demotes the previous primary while retaining its place, dates and history. No full postal address is copied or inferred. Both markers are redacted when ADDRESS access is denied, and Places summary excludes redacted events. Migration `a28e1d94c610` adds these fields and supports downgrade.

## Corrections, recovery and concurrency

Relationship correction locks the original row, requires its expected revision, validates the replacement in the same transaction, and retains its UUID/provenance. A partnership with grouped children cannot replace endpoints until those children are explicitly regrouped. A failed correction rolls back the original removal. Child grouping mutations require endpoint visibility, scoped relationship permission and direct-edit policy for every affected child edge; grouping is rechecked after locking.

Connection removal stores provenance and affected child IDs in protected revision metadata. History excludes this internal metadata from returned field changes. Recovery reuses the original UUID, revalidates constraints and permission/review policy, and rejects an existing connection or subsequent child-grouping change. It does not bypass erasure. Existing citation targets retain the stable record ID. Ordinary person removal remains the existing soft-delete/Restore people flow. A removed linked profile is omitted from tree navigation responses until restored; its claim is retained.

Everyday person, name and event editors submit expected revisions. Update services lock/refresh before checking direct-edit policy and reject stale versions with 409; the dialog retains the unsaved draft. Optional preconditions keep existing API clients compatible. Relationship correction requires a precondition.

## Layout storage

Manual positions live in localStorage scoped by authenticated account, tree, root and view. They are private to that browser, not synchronized across devices, and contain person IDs and coordinates only. Reset/undo/redo affect presentation. No shared arrangement or visual reparenting is introduced.


## Production integration, 6 December 2026

Integrated with upstream main `97b456421ade6bc3c05973ce72d4c982b0d127ff` before release. The default personal chart combines ancestor and descendant walks (25-generation / 500-person focused-view bound). The one-click Complete Family Tree now uses ADR-0034's paginated whole-tree graph, including disconnected groups, and retains its complete/partial/loading status and large-tree virtualization; it is not limited to the earlier 500-person overview. Existing connected-family URLs and lifecycle exclusions are preserved. Complete/Connected scope buttons explicitly select their matching scope. Private arrangement is available in these views as well as the personal chart.

The newer granular birth editors, field visibility guards, reminder rescheduling, encrypted address/contact records and separate permanent-deletion action are retained. Everyday editing ADR was renumbered 0035 to avoid colliding with upstream ADR-0028. The migration follows lifecycle revision `b7f2c4e8d915`.
