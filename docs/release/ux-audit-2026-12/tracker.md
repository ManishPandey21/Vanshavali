# UX audit of 24 December 2026: implementation tracker

One row per observation. **Done** means implemented, covered by the automated suites and seen working in
a browser on the development stack (test provider for SMS and email). **Partial** and **Owner** say what is left. "Owner" items need a decision, an account or a
person outside the code. Nothing has been deployed to production.

Design records: ADR-0042 (navigation, home, portraits, invitations, pictures), 0043 (phone sign-in),
0044 (ask a relative), 0045 (voice memories, album scan), 0046 (family letter, all-dates switch), 0047
(map outlines).

## Stage 1: Repair

| ID | What was wrong | What was done | Status |
|---|---|---|---|
| A1 | Start buttons opened the sign-in page | Every start button goes to `/register`; "Sign in" is the only link to sign in | Done |
| A2 | Donate button before payments work | Revised 2026-12-31 at the owner's request: a Donate button in the public navbar and one floating bottom-right on every page lead to /support. Until a payment address is configured that page offers no amount, says contributions open soon and links to Contact | Done. **Owner:** payment details |
| A3 | Site hidden from search, no link preview | Only public pages may be indexed (server header); preview picture and text, sitemap, robots | Done. **Owner:** check with the live address after deployment |
| A4 | No support or grievance contact, no terms | Contact page, terms page and "who runs this site", filled from settings; blank entries are not shown | Partial. **Owner:** names, addresses, legal review of the terms |
| B7 | "This is me" on a deceased person | Offered only on living, unclaimed profiles to someone with no profile; an owner is linked at once | Done |
| B12 | Fan legend colour of the root person | One colour in chart and legend | Done |
| C2 | No way to resend an invitation | Email is really sent; Send again, Copy link, Cancel; the inviter is told 3 days before it ends | Done. **Owner:** live mail account |
| D1 | "Sign in" cut off on phones | Header with logo, language, Sign in and menu; Jyotish moved into the menu | Done |

## Stage 2: Simplify

| ID | What was wrong | What was done | Status |
|---|---|---|---|
| A5 | Email and password only | Mobile number with a one-time code, in both languages. Google sign-in already existed and shows once its keys are set | Done. **Owner:** Google keys, an SMS provider, registered message texts |
| A6 | Registration forgot the demo | "Your 4 relatives are ready to save", small tree, name filled in; saved into the new tree | Done |
| A7 | No show/hide password | On every password box | Done |
| A8 | Wrong addresses showed the home page | A "page not found" screen with ways on | Done |
| A9 | Home page about 25 phone screens long | Shortened; rituals moved to Guides; phone menu | Done |
| B1 | 28 pages in the sidebar | Six items, then More and Settings; four and More along the bottom of a phone; search and notifications on top | Done |
| B2 | Default chart hard to read, several toolbars | Close family opens first, grandparents included; one View menu; charts open fitted | Done |
| B3 | No faces | Profile photo in header, cards, lists, search, pickers and tree; photo gallery with thumbnails | Done |
| B4 | "Nothing to complete" | Counts and filters for missing birth date, photo, place and parents; filters exclude each other | Done |
| B5 | "Whole family" opened on a corner | Opens fitted, small map of the whole, search that moves to a person | Done |
| B6 | 15 profile sections, edit links everywhere | Story, Family, Photos, Events, More; one Edit button | Done |
| B8 | "Add person" was a long form | Whose relative, which relation, then the Add a relative dialog | Done |
| C1 | Invitations by email only | One Invite page: WhatsApp link first, list of living relatives who have not joined, email below | Done |
| C3 | Five roles at once | Can view, Can add, Can manage; the rest under Advanced | Done |
| C6 | Result in English only | English and Indian words together | Done. **Owner:** native-speaker check of six draft languages |
| D2 | Small touch targets | 44 px for buttons, chips, zoom controls and footer links | Done |

## Stage 3: Return

| ID | What was wrong | What was done | Status |
|---|---|---|---|
| B9 | Map was a blank grid | State outlines, coast and rivers, bundled with the app; no outside request | Done. **Owner:** boundary data is not from the Survey of India: legal check before production |
| B10 | System language on screen | Activity, duplicates, devices and file checks in sentences | Done |
| B11 | Empty modules in the menu | Hidden until used; offered together under "Add to your family record" | Done |
| C4 | Overview showed a chart and counts | "This week in your family", next dates, one question | Done |
| C5 | Generic "grow your archive" | Specific questions; "Ask Papa on WhatsApp"; answered without an account; a member accepts it | Done |
| C7 | Relationship result could not be shared | Picture for WhatsApp, seen before it is sent | Done |
| C8 | Setup messages shown to families | Tithi and unavailable channels are not mentioned until they work | Partial. **Owner:** tithi stays off until the calendar approvals (A-1 to A-7, A-9 to A-11) are signed |
| C9 | Reminders one at a time | One switch for all birthdays, anniversaries and barsi, also in the welcome steps | Done |
| D3 | First visit painted late | Headline first, smaller phone picture, one language at a time, pages loaded when opened | Partial. **Owner:** Lighthouse on a real mid-range phone and the live site |
| D5 | No manifest | Manifest, icons, theme colour | Done |

## Found while testing journeys the audit could not reach

| What was wrong | What was done | Status |
|---|---|---|
| Saving the first person of an empty tree left you on the "Whose relative" screen | Goes to the new profile | Done |
| Nobody was told that a relative had claimed a profile; they could wait for ever | Notice and email to admins; notice and email to the relative on approval (ADR-0011 amendment) | Done |
| Notices under the bell were in English only | Written in Hindi for Hindi readers | Done |
| Map picker showed a text code, two labels were missing | Fixed; a test now checks that every text asked for in the code exists | Done |
| Long names cut off in the phone tree | Wider card, names wrap | Done |
| Home and calendar could differ by a day for a reader outside India | Both count on the reader's own clock | Done |
| Names faded to unreadable while placing a face on a photo | Only the frames fade | Done |
| "Ask a relative" first offered a question already answered | Starts with something missing | Done |
| Changing language left server-written names in the old language | Reloaded at once | Done |

## Priority 3

| ID | What was wrong | What was done | Status |
|---|---|---|---|
| A10 | Small public counts | Hidden until they are large enough | Done. **Owner:** real family stories, with their consent |
| A11 | Jyotish button on every profile | Moved into Astrology | Done |
| B13 | Stray scroll bar, long legend | Removed; legend behind "?" | Done |
| B14 | Dates as 2026-12-24 | Day, month name, year, everywhere people read them | Done |
| B15 | LGD codes look like PIN codes | Labelled and explained; codes without a level are marked unchecked | Done |
| C10 | Calendar opened on past days | Opens today; "In 3 days" | Done |
| D4 | Eight requests on Overview | One | Done |

## Stage 4: Grow

| # | Feature | What was done | Status |
|---|---|---|---|
| 1 | Ask a relative | Question by WhatsApp link, answer without an account, accept on the profile | Done |
| 2 | Weekly digest | Weekly family letter, off until chosen, one tap to stop | Done. **Owner:** live mail account |
| 3 | Voice memories | Record or upload on a profile, play, write down the words | Done. **Owner:** try on a real iPhone |
| 4 | Shareable cards | Relationship, birthday, anniversary, remembrance, five-generation poster; no living person's dates | Done |
| 5 | Living biography | Life story written from the record, grows as facts are added | Done |
| 6 | Gentle progress | "Your father's side: 1 of 2 grandparents named" | Done |
| 7 | Photo scan and tag | Cut an album page into prints, name people, place a face | Done |
| 8 | More languages | Relationship words in Bhojpuri, Marathi, Gujarati, Bengali, Tamil, Telugu, marked as drafts and off in production. Screens stay in English and Hindi | Partial. **Owner:** native-speaker review, then full screen translation |
| 9 | Printed keepsake | Poster picture and a family book to print or save as PDF | Partial. **Owner:** a print partner, if copies are to be sold |

## First ten minutes, and measuring

| Item | What was done | Status |
|---|---|---|
| Demo → register → tree with empty places for grandparents → ask someone → one reminder switch | Whole path works on a phone; the new owner is linked to their own profile | Done |
| Four numbers | `python -m app.cli.metrics`: counts only. Visitors who leave the demo are not tracked, so it counts registrations that came from the demo, not demo starts | Done |
