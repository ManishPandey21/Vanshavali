# UX audit of 24 December 2026: implementation report

Every observation was worked on; [tracker.md](tracker.md) has one row for each. The code is on a branch in draft pull
requests. **Nothing has been deployed to production.** Some items cannot be finished without the owner; they are listed
below.

## What a family notices

1. **Repair.** "Start" goes to registration, wrong addresses say so, "Sign in" is no longer cut off on phones,
   invitations are really emailed and can be sent again, and public pages can be found and previewed.
2. **Simplify.** Six menu items instead of 28. The tree opens on close family with grandparents. Adding someone starts
   with "whose relative?". Profiles have five sections and one Edit button. Mobile number sign-in.
3. **Return.** The home page shows this week in the family and asks one question. One switch covers all birthdays,
   anniversaries and barsi. The calendar starts today.
4. **Grow.** Ask a relative by WhatsApp, a weekly letter, voice memories, album scan with face tags, pictures to share,
   a life story written from the record, a poster and a family book.

![First visit](screens/1-first-visit.jpg)
![Family on a phone](screens/2-family-on-a-phone.jpg)
![Coming back](screens/3-coming-back.jpg)
![A relative joins](screens/4-a-relative-joins.jpg)
![Home and tree on a computer](screens/5-computer-home-and-tree.jpg)
![Whole family and profile on a computer](screens/6-computer-whole-family-and-profile.jpg)

## Test results

| Check | Result |
|---|---|
| Backend (rules, permissions, cross-tree access, migrations) | 1,213 passed, 17 skipped (text recognition, the video renderer and star tables are not installed here; CI is where they run) |
| Frontend components | 498 passed |
| Browser journeys on the real stack | 89 journeys. The last full run had 1 failure (faded names on a photo); it was fixed and that file passes |
| Accessibility (axe, WCAG 2.2 A/AA; keyboard; 320 px and 200% zoom) | Passed, English and Hindi |
| Page sweep on a phone, English at 390 px and Hindi at 320 px, 65 pages | No sideways scrolling, text codes, raw dates or server errors |
| Visual comparison of public screens | Updated and looked at |
| Lint, types, production build | Passed |

The migrations add columns, tables and notice kinds; each has a downgrade. No family record is changed by them.

### Journeys the audit could not test

| Journey | How it was checked |
|---|---|
| Signed-in phone layout | Every page in both languages |
| Registration, verification email, welcome steps | Followed from the demo to the first tree |
| Invitation, claim link, approval | `family-joins.spec.ts`, two accounts |
| Uploads, photos, album scan, voice | `family-joins`, `memories`, `birth-certificate` |
| Duplicates, merge and undo | `family-joins.spec.ts` |
| Video export | `heritage-visualization.spec.ts`, with the test renderer; no full film was rendered |
| Restore people | `everyday-editing`, `full-tree-and-removal` |
| Notifications | `family-joins.spec.ts` |
| Viewer and contributor | `viewer-denied`, `full-tree-and-removal`, `family-joins` |

This testing found nine more defects, all fixed; they are listed in the tracker.

## Not tested

- Real phones, and voice recording on a real iPhone. Phones were emulated in Chromium.
- Screen readers (TalkBack, VoiceOver). Only automated and keyboard checks were done.
- Real email, SMS, WhatsApp and Google sign-in. Test providers were used.
- Speed on the live site and on a mid-range phone.
- Any session with real families.

## What only the owner can do

| Needed | Why |
|---|---|
| Approve deployment | Nothing goes live without it |
| Name and address of the operator, support and grievance contacts; legal review of terms and privacy notice | The pages leave these out until they are set |
| Mail account | Verification, invitations, reminders and the weekly letter |
| SMS or WhatsApp provider and registered message texts (DLT); Google keys | Mobile and Google sign-in |
| Legal check of the map boundaries | The outlines are not from the Survey of India |
| Calendar approvals A-1 to A-7, A-9 to A-11 | Tithi dates stay off until then |
| Native speakers: the Hindi text, and relationship words in six languages | The six languages are drafts, off in production |
| Real family stories with consent; payment details; a print partner | Left out rather than invented |
| Five-person usability study | The audit's own way to confirm the result |

## Known limits

- The CI security check fails on a new Pillow advisory (CVE-2026-137940) that has no fixed version yet; `main` has the
  same library. The fault is in `ImageMath`, which the application does not use. Wait for a release, or accept it by
  name; the check was not weakened here. A second advisory, for pypdf, was fixed by upgrading it.
- An account made with a mobile number only cannot accept an emailed invitation or add an email later, and losing the
  number loses the account. Someone given a recycled number who also knows the owner's name could get in unless two-step
  verification is on.
- Setting up SMS for reminders also turns on mobile sign-in unless `VSH_PHONE_SIGN_IN_ENABLED=false`.
- "All family dates" does not cover tithi dates.
- Screens are in English and Hindi only.
