# UI/UX audit of 25 December 2026: compliance report

Every observation of the audit, what was done about it, how it was checked, and what is still open.
Nothing described here has been merged or deployed to production.

## Result

| | Before | After first fixes | Now | Audit's target |
|---|---|---|---|---|
| Design review (out of 40) | 23 | 26 | **29** | about 30 |
| Technical review (out of 20) | 14 | 14 | **16** | about 17 |

Two reviewers, separate from the people who made the changes, scored the finished work with the
Impeccable method. "Now" was scored on commit `a41badf`. Most of the points they still raised were
fixed afterwards (see "Fresh audit") and have **not** been scored again. The target is therefore not
claimed as reached.

- 65 of 65 numbered observations are implemented and checked in a browser. Two of them also need
  something only the owner can give (6 and 20).
- 21 of 21 polish points are done.
- No login method, permission rule or stored data structure was changed. There is no database migration.

## How each item was checked

"Done" means a browser test opens the page and checks the behaviour, and the page was looked at in
screenshots. The tests are in `e2e/tests/`; the name in the table is the file. Pages were photographed at
390 px (phone), 820 px (tablet) and 1440 px (desktop), in English and Hindi: 366 pictures, none with
sideways scrolling, a page error or a missing heading.

| Item | What was wrong | What was done | Status | Browser test | Picture |
|---|---|---|---|---|---|
| 1 | Front page picture showed a sachet and another brand | The owner's own picture (Ganesha in a family courtyard, with the Vanshavali name), filling the whole section under a brown shade; separate tablet and phone compositions; the words measure at least 4.5:1 against the picture; old files deleted | Done | audit-pub | [before / after](compliance/01-home-page-phone.jpg) |
| 2 | Names lost when signing up by email | Kept on the device for 48 hours across tabs, cleared once saved. The 6-digit email code (the audit's larger option) is not built | Done | audit-join |  |
| 3 | Father and mother not joined | Setup asks "Are they married to each other?"; a known co-parent is offered before a new spouse | Done | audit-join |  |
| 4 | Waiting relative told "No family trees yet" | Waiting card with a WhatsApp reminder, message on approval, "You're in" for the owner. SMS needs registered templates | Done | audit-join |  |
| 5 | Invitation opened a bare sign-in | "You have been invited", create account first; the waiting invitation is remembered | Done | audit-join | [before / after](compliance/05-invitation.jpg) |
| 6 | No way to contact you | The page is built and shows an address, WhatsApp and grievance contact as soon as they are set | Done, needs your input | audit-pub | [before / after](compliance/06-contact.jpg) |
| 7 | Kundali form accepted nothing | Removed; one plain "coming soon" line | Done | audit-pub | [before / after](compliance/07-jyotish.jpg) |
| 8 | Technical English errors for Hindi readers | Fields checked first; every server error code has English and Hindi wording, enforced by a test | Done | audit-join, audit-home | [before / after](compliance/08-sign-in.jpg) |
| 9 | Large family unreadable | Opens at a readable size on the reader or a sensible person; small map; branch names when far out | Done | audit-chart | [before / after](compliance/09-large-tree.jpg) |
| 10 | No pinch zoom | Pinch, double tap, full screen, and a free edge for scrolling the page | Done | audit-chart |  |
| 11 | View menu stayed open | Bottom sheet that closes on choice; lineage under Advanced | Done | audit-chart |  |
| 12 | First tree hid the mother | A small family is fitted to the phone; soft edges when there is more | Done | audit-chart | [before / after](compliance/12-home-phone.jpg) |
| 13 | Tree changed its look between views | One family card; one meaning for each colour in every view, chart and export (ADR-0050) | Done | audit-chart | [before / after](compliance/13-tree-cards.jpg) |
| 14 | Long names broke the page | Names wrap anywhere; 30-letter names tested at four widths | Done | audit-people | [before / after](compliance/16-person.jpg) |
| 15 | Impossible birth years saved | Future births refused by the server; a child older than a parent is questioned, not refused | Done | audit-people |  |
| 16 | Wall of buttons on a person | "Edit" and "View in tree", the rest under "…"; "Which one is you?" asked once | Done | audit-people | [before / after](compliance/16-person.jpg) |
| 17 | Faint text | Full-strength colours; no contrast failure found by axe | Done | audit-pub |  |
| 18 | Language flipped after sign-in | The language chosen on the device stays | Done | audit-join | [before / after](compliance/08-sign-in.jpg) |
| 19 | Setup restarted on refresh | The step is kept in the address | Done | audit-join |  |
| 20 | Permission wording | Limited to living relatives and shortened, as a new version members confirm once | Done, needs your input | audit-join |  |
| 21 | Relatives abroad | "Indian mobile numbers only" said first, email offered | Done | audit-join | [before / after](compliance/08-sign-in.jpg) |
| 22 | Sign-up form pushed down | Tree preview folded to one line | Done | audit-pub | [before / after](compliance/08-sign-in.jpg) |
| 23 | Phones never saw a sample family | A small live tree stays in sight while typing | Done | audit-pub |  |
| 24 | "+ Father" boxes did nothing | A tap goes to that field | Done | audit-pub |  |
| 25 | "Claim" wording | "This is me" and "Requests to join" in both languages | Done | audit-join |  |
| 26 | Dead invitation links asked for an account | The link is checked first, without naming anyone | Done | audit-join | [before / after](compliance/05-invitation.jpg) |
| 27 | Public family page was a bare list | Small tree of shared people only, and "Start your own" | Done | audit-pub |  |
| 28 | /support not found | Shows a "contributions open soon" page with a link to Contact (revised 2026-12-31) | Done | audit-pub |  |
| 29 | Large tree opened on someone unconnected | Starts from the best connected person | Done | audit-chart | [before / after](compliance/09-large-tree.jpg) |
| 30 | Too many controls above the tree | One search, floating zoom and fit | Done | audit-chart | [before / after](compliance/09-large-tree.jpg) |
| 31 | Person details on a phone | A sheet over the tree | Done | audit-chart |  |
| 32 | Panel close button hidden | Not reproduced on the audited build; position checked and covered by a test | Done | audit-chart |  |
| 33 | Focus lost on closing | Focus returns to the person's card | Done | audit-chart |  |
| 34 | Keyboard use at small zoom | The chart zooms to the focused card, with a clear ring | Done | audit-chart |  |
| 35 | Legend was an essay | Drawn samples of each line and colour | Done | audit-chart |  |
| 36 | Chart colours | One colour meaning everywhere | Done | audit-chart | [before / after](compliance/37-charts.jpg) |
| 37 | Charts started below their controls | Chart first, options in a sheet | Done | audit-chart | [before / after](compliance/37-charts.jpg) |
| 38 | Grey buttons without a reason | Starts with a person, or says what to choose | Done | audit-chart |  |
| 39 | "Edit" opened nothing | Pencil on every row; Edit goes to the exact fact | Done | audit-people | [before / after](compliance/16-person.jpg) |
| 40 | Long add-relative form | Name, surname, relation, living or not; the rest folded | Done | audit-people | [before / after](compliance/40-add-person.jpg) |
| 41 | Adding a first birth | The short birth form | Done | audit-people |  |
| 42 | Same names look alike | "Son of … · village" wherever people are chosen | Done | audit-people | [before / after](compliance/42-people.jpg) |
| 43 | Header search silent until Enter | Suggests while typing (desktop header; phones open the search page) | Done | audit-people | [before / after](compliance/42-people.jpg) |
| 44 | People page filters | One Filter button; badges only for exceptions | Done | audit-people | [before / after](compliance/42-people.jpg) |
| 45 | Long forms before empty lists | Filters hidden until there are records | Done | audit-people | [before / after](compliance/45-events.jpg) |
| 46 | Discard warning | "Keep editing" or "Discard"; this was already in the code, now covered by a browser test | Done | audit-people |  |
| 47 | Two kinds of removal | One removal that can be undone; permanent deletion kept apart | Done | audit-people |  |
| 48 | Profile photo | Round preview, move and zoom; the original is kept | Done | audit-people |  |
| 49 | Merging duplicates | Two cards to choose from, differences in words | Done | audit-people |  |
| 50 | History and Activity | Who did what, in plain sentences | Done | audit-people | [before / after](compliance/50-activity.jpg) |
| 51 | More menu | Three plain groups with one line each | Done | audit-home | [before / after](compliance/51-homes.jpg) |
| 52 | New family's Home | The tree comes first | Done | audit-home | [before / after](compliance/12-home-phone.jpg) |
| 53 | Empty Tree page | "Add first person" | Done | audit-chart |  |
| 54 | Viewers met dead ends | Words written for viewers | Done | audit-home |  |
| 55 | Members on phones | Stacked cards with their actions | Done | audit-home | [before / after](compliance/55-members.jpg) |
| 56 | "Request failed (500)" | Plain message and "Try again" | Done | audit-home |  |
| 57 | Focus after a failed sign-in | Moves to the wrong field | Done | audit-join |  |
| 58 | English inside Hindi | Calendar, reminders and timeline composed in Hindi | Done | audit-home | [before / after](compliance/58-calendar.jpg) |
| 59 | Small text | 14 px minimum, body 16 px, "Aa" size control | Done | audit-home | [before / after](compliance/59-settings.jpg) |
| 60 | Faint search box | The shared input style | Done | audit-chart |  |
| 61 | Faint text over images | Stronger overlay and text | Done | audit-pub | [before / after](compliance/07-jyotish.jpg) |
| 62 | Slow after sign-in | Page frame at once: first paint about 2.7 s to 0.9 s on a slow phone | Done | audit-home |  |
| 63 | Home jumped while loading | Space is kept while loading | Done | audit-home |  |
| 64 | 200 people downloaded to pick one | The server returns the starting person | Done | audit-chart |  |
| 65 | Printed public pages had blanks | All content shown (checked by print emulation, not on paper) | Done | audit-pub |  |

## Polish points

| Point | What was done | Status |
|---|---|---|
| "When was Pita born?" on English pages | The person's name or the English relation word is used | Done |
| Hindi labels repeated in "Try it now" | The word is shown once | Done |
| Heavy outline around headings | Not found on this version; a browser check confirms no outline | Done |
| Very long Jyotish page on phones | Reference lists fold: about 12,800 px became about 7,800 | Done |
| No confirmation after signing out | "You are signed out." | Done |
| Long names cut in "Try it now" | Names wrap in full | Done |
| "Click" wording on phones | Touch wording on phones; desktop keyboard help keeps "double-click" | Done |
| "This week" showing a date 15 days away | The heading says how many days it covers | Done |
| Office words | Replaced with plain words | Done |
| Browser-blue sliders and clear buttons | Follow the site's own colour | Done |
| "Add event" wrapped on tablets | Stays on one line at 820 px | Done |
| "1 person shown · Show fewer" on empty trees | Hidden | Done |
| Unavailable public tree without a heading | Heading, reason and a way on | Done |
| 28 px close buttons | 44 px | Done |
| Dialogs focused the close button | The first field is focused | Done |
| 70 endless animations on Jyotish | 17, with a stop button, resting when out of sight | Done |
| Two undefined colours | Defined | Done |
| Two English-only chart labels | Translated | Done |
| Phone held sideways: bars took 31% | At least four fifths of the height is left for the page | Done; on the tree page the controls still fill the first screen |
| Very long hint lines | Limited to about 70 characters | Done |
| Hindi fonts downloaded for one word | English public pages download none | Done |

## The five decisions that make it feel premium

| Decision | Status |
|---|---|
| One family card | Done for the tree, charts and exports (ADR-0050); lists and search use the same name, relation and year line |
| One brand from the front page to the app | Done: one heading typeface in both scripts, one button shape, one accent |
| Content first, controls second | Done on phones held upright. Sideways, the tree still starts below its controls |
| Moments worth remembering | Done: first tree, first relative who joins, first face named |
| Comfortable for every age | Done: 16 px body, 14 px minimum in pages, "Aa" size control. Names inside charts can be smaller: 11 px at the smallest on a phone, about 9 px in the outer rings on a desktop |

**One word for each thing:** Ask a relative, Albums, Family timeline (everyone), Life story (one person),
Add brother or sister, This is me, Requests to join. "Lifespans" remains only as the name of one chart.

## Fresh audit of the finished work

The first round raised 25 design and 14 technical findings. The second round found 19 of the 25 and 11 of
the 14 fully fixed. What it still raised:

| Finding | What was done | Status |
|---|---|---|
| A new brother was not visible in the default tree | A button says "Show Nisha's brothers and sisters". The approved arrangement of cards is unchanged | Fixed, tested |
| Children stayed "not linked" when the marriage was recorded later | They are shown under the marriage. Nothing stored is changed, and unclear cases are left apart | Fixed, tested |
| Setup let the marriage question be skipped | It must be answered; "Not sure" was added | Fixed, tested |
| Search box did not take the cursor | It does, from every page | Fixed, tested |
| No help once signed in | "Help and guides" in the account menu | Fixed, tested |
| "Send again" for a link never sent | "Share the link" | Fixed |
| Sideways scrolling at 320 px with the largest text | Reminders, Property and Account fit | Fixed, tested |
| Focus lost when a page cannot open | Goes to the message | Fixed, tested |
| On a slow device the list of names could change under the finger and give the wrong person (found by GitHub's browser test) | A list for an earlier text is no longer offered, in every search-and-choose field | Fixed, tested |
| Fan chart names left their shapes on phones; small centre name on desktop | Larger centre on both | Fixed; phone tested |
| A failed reminder setting was shown as "Off" | No state is shown | Fixed, no test of its own |
| Failed albums were not mentioned | An error is shown | Fixed, no test of its own |
| "Draft word" note even on common relation words | Goes away when a Hindi speaker has reviewed the words | Open: owner |
| "Sister" does not record the sex | The audit did not ask for it, and it changes what is stored | Open: owner |
| 150 people zoomed right out are a thin strip | Names appear on zooming in | Open |
| Long names break inside a word at 320 px with the largest text | | Open, minor |
| Phone held sideways: tree starts below its controls | | Open, minor |
| Account menu covers a link on Home while it is open | Closes on a tap outside | Open, minor |

## Test results

| Check | Result |
|---|---|
| Server tests | All pass |
| App tests | 660 of 660 |
| Browser tests | 161 of 161, on the final version |
| Accessibility scan (axe), 51 pages in each language | No violations on the pages; one small touch-target remark with the account menu open |
| Layout movement while loading | Home 0.198 to 0.003, tree 0.617 to 0.004 (good is under 0.1) |
| First content on a slow phone | About 2.7 s to 0.9 s |
| Main content on a slow phone | 3.3 to 3.7 s on Home, 4.0 to 4.7 s on the tree (good is under 2.5 s) |

## Needed from the owner

1. Give the contact email or WhatsApp number and the grievance contact (item 6).
2. Have the shortened permission wording read by a lawyer. Members will be asked to confirm it once (item 20).
3. Decide when mobile sign-in and SMS notices start; they need registered SMS templates (item 4).
4. Decide whether Jyotish stays public before the calculator works.
5. Ask a native Hindi speaker to read the new Hindi and the relation words.
6. Decide whether choosing "Sister" or "Brother" should also record the sex.
7. Decide whether to add the six-digit email code, the audit's larger option for item 2.

## Not tested

Real phones, iPhone Safari, Firefox, a screen reader, paper printing, real SMS, WhatsApp or email
delivery, and Google sign-in. No relatives took part; watching five people aged 15 to 75 use it is still the
best next check. Home printed straight from the browser is cut at the right; "Print and frame" is the page
made for paper.

The original profile photo is kept beside the round one, so each profile photo is stored twice (item 48).
The activity page still also lists page views (item 50).
