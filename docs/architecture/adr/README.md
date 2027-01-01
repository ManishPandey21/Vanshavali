# Architecture Decision Records

Format: Status / Context / Decision / Consequences / Alternatives. Statuses go *Proposed →
Accepted → Superseded by NNNN*. Stress-test a new ADR against the requirements (PRS) before
accepting it. The superseded project-start drafts (typed edges, provenance, property) were folded
into 0003, 0009 and 0010.

| # | Title | Status |
|---|---|---|
| 0001 | [Application architecture: modular monolith, SPA + FastAPI](0001-application-architecture.md) | Accepted |
| 0002 | [PostgreSQL as the canonical store; tree = tenant](0002-database-choice.md) | Accepted |
| 0003 | [Genealogy relationship, event and assertion model](0003-genealogy-relationship-model.md) | Accepted |
| 0004 | [Document storage, scanning and encryption](0004-document-storage.md) | Accepted |
| 0005 | [Authentication: server-side sessions](0005-authentication.md) | Accepted |
| 0006 | [Authorisation and privacy evaluation](0006-authorization.md) | Accepted; amendment of 9 Nov 2026 (Family Admin nominations) Accepted |
| 0007 | [Search in PostgreSQL](0007-search.md) | Accepted |
| 0008 | [GEDCOM 7 interoperability and Indian extensions](0008-gedcom.md) | Accepted |
| 0009 | [OCR / AI extraction and provenance](0009-ocr-ai-provenance.md) | Accepted |
| 0010 | [Ancestral property model](0010-property-model.md) | Accepted |
| 0011 | [Onboarding, family-data attestation and shareable claim invites](0011-onboarding-attestation-claim-invites.md) | Accepted |
| 0012 | [Sign in with Google (OIDC) and forced password change](0012-google-sign-in.md) | Accepted |
| 0013 | [Importing photos with a GEDCOM file](0013-gedcom-photo-import.md) | Accepted |
| 0014 | [Pilot hosting: one VM with Docker Compose, managed PostgreSQL and S3, in India](0014-pilot-hosting.md) | Accepted (provider to confirm) |
| 0015 | [Important life events, geo-tagged places and event photo albums](0015-life-events-geotags-event-media.md) | Accepted |
| 0016 | [Event reminders and notification delivery (email, SMS, WhatsApp)](0016-reminders-and-notifications.md) | Accepted |
| 0017 | [Visualization data APIs and Remotion animated exports](0017-visualizations-and-animated-exports.md) | Accepted |
| 0018 | [Master data: controlled values vs extensible vocabularies](0018-master-data-vocabularies.md) | Accepted |
| 0019 | [Indian geography reference data (LGD) and place cascades](0019-india-geography-reference-lgd.md) | Accepted |
| 0020 | [Smart Add Relative, provisional people and recorded age order](0020-smart-add-relative-provisional-people-age-order.md) | Accepted |
| 0021 | [Change proposals, family review and duplicates at entry](0021-change-proposals-family-review.md) | Accepted |
| 0022 | [Indian family calendar: tithi dates, Punyatithi reminders, family calendar and ICS feed](0022-family-calendar-tithi-punyatithi.md) | Accepted |
| 0025 | [Name transliteration suggestions](0025-name-transliteration-suggestions.md) | Accepted |
| 0026 | [Cultural depth: pravara, devak and kuladevata, regional kinship packs, family traditions](0026-cultural-depth-heritage-vocabularies-kinship-packs-traditions.md) | Accepted |
| 0027 | [Record visibility and selective sharing for family media and records](0027-record-visibility-and-selective-sharing.md) | Accepted (implementation in progress) |
| 0028 | [Super Admin master-data console: global terms published from the interface (Option B)](0028-super-admin-master-data-console.md) | Accepted (implementation in progress) |
| 0029 | [Agent ticket factory (Infra Code Factory) for locally verified draft PRs](0029-agent-ticket-factory.md) | Proposed |
| 0030 | [Factory changed-test gate inside the builder command](0030-factory-changed-test-gate.md) | Proposed |
| 0031 | [Family profile fields, private addresses and communications](0031-family-profile-addresses-and-communications.md) | Accepted — phased rollout; legacy access retained until explicit conversion |
| 0032 | [Anonymous landing-page visitor estimate with a first-party cookie](0032-landing-visitor-measurement-cookie.md) | Accepted (measurement off until the activation conditions hold) |
| 0033 | [Retention of sign-in records and audit-log network identifiers](0033-sign-in-and-audit-network-retention.md) | Accepted |
| 0034 | [Person lifecycle (remove, restore, permanently delete) and the complete family graph](0034-person-lifecycle-and-complete-family-graph.md) | Accepted |
| 0035 | [Everyday family editing and personal tree views](0035-everyday-family-editing.md) | Accepted |
| 0036 | [Optional, self-declared social classification with suggestion lists](0036-optional-social-classification.md) | Accepted (amends ADR-0018 §2) |
| 0037 | [Family chart shows couples, son/daughter and each spouse's own family line](0037-family-chart-couples-and-family-lines.md) | Accepted |
| 0038 | [India Post details, post-office coordinates and pinpointing a place on a street map](0038-post-office-coordinates-and-map-pinpointing.md) | Accepted (amends ADR-0019 §1, ADR-0015, ADR-0017) |
| 0039 | [Parent-first ranks and constrained complete-family layout](0038-complete-family-layout-constraints.md) | Accepted |
| 0040 | [Re-centring the fan chart from the fan, and expanding the family tree branch by branch](0040-fan-recentring-and-expandable-family-tree.md) | Accepted |
| 0041 | [Email, phone and mother tongue on a simpler add-person form](0041-add-person-contacts-and-mother-tongue.md) | Accepted |
| 0042 | [Family-first navigation, a family home, and profile photos](0042-family-first-navigation-home-and-portraits.md) | Accepted |
| 0043 | [Sign in and register with a mobile number and a one-time code](0043-phone-number-sign-in.md) | Accepted (amends ADR-0005, ADR-0012, ADR-0016) |
| 0044 | [Ask a relative: one question by link, answered without an account](0044-ask-a-relative.md) | Accepted |
| 0045 | [Voice memories, album-page scanning and names on photos](0045-voice-memories-and-photo-names.md) | Accepted |
| 0046 | [Weekly family letter, one switch for all family dates, and inviter reminders](0046-family-letter-and-all-dates-switch.md) | Accepted (amends ADR-0016 §1, §2; ADR-0022 §5) |
| 0047 | [State outlines and rivers under the family map, bundled with the app](0047-bundled-outline-under-the-family-map.md) | Accepted (amends ADR-0017) |
| 0048 | [One layout engine and one line per family in every family chart](0048-one-layout-engine-for-every-family-chart.md) | Accepted (amends ADR-0037, ADR-0039, ADR-0040 §5) |
| 0049 | [Paternal, maternal and marriage lines; in-law branches closed by default](0049-line-colours-and-in-law-branches.md) | Accepted (amends ADR-0034, ADR-0037, ADR-0038, ADR-0040, ADR-0048) |
| 0050 | [One family card, one brand and comfortable reading](0050-one-family-card-one-brand-and-reading-comfort.md) | Accepted (amends ADR-0011, ADR-0037, ADR-0048, ADR-0049) |
| 0051 | [Family films: shared drawing code, a moving camera, HyperFrames, and renders that always end](0051-family-films-shared-drawing-camera-and-reliable-rendering.md) | Accepted (amends ADR-0017, ADR-0048) |
| 0052 | [Privacy, withdrawal and retention of family films](0052-privacy-withdrawal-and-retention-of-family-films.md) | Accepted (amends ADR-0017, ADR-0027) |
| 0055 | [Family films grow the family, end on a relationship, and carry music of their own](0055-films-that-grow-the-family.md) | Accepted (amends ADR-0051 §3, ADR-0053 §3) |
| 0053 | [Music and narration in family films](0053-music-and-narration-in-family-films.md) | Accepted |
| 0054 | [Personal-data notice, separate permissions and a guardian's consent for children](0054-personal-data-consent.md) | Accepted; wording awaits legal review (amends ADR-0006, ADR-0011, ADR-0033) |
| 0056 | [A house address on a life event, with India Post PIN lookup](0056-house-address-on-life-events.md) | Accepted (amends ADR-0031 §4, ADR-0015) |
| 0057 | [A view-only system administration area](0057-view-only-system-administration.md) | Proposed (extends ADR-0028 §7–§8) |
