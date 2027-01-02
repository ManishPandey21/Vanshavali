# System administration: design brief and screen plan

- Status: **Plan approved by the owner**, 1 Jan 2027; **drawings approved**, 2 Jan 2027. Steps 1 (permission, frame, Data tables) and 2 (Accounts, Activity) are built and switched off; the other steps are not built.
- Method: Impeccable `shape` (Operate mode). The project has no `PRODUCT.md`, so the facts below come
  from the code, ADR-0002, ADR-0006, ADR-0028 and the privacy model.
- Decision record: [ADR-0057](../adr/0057-view-only-system-administration.md) (accepted), threat T135.

## 1. Owner's decisions (1 Jan 2027)
| Question | Decision |
|---|---|
| Family data | **Structure and counts only.** No family row is ever shown. |
| Main jobs | Look at data tables, help users with accounts, watch system health, manage suggestion lists. |
| Changes | **Look only.** No screen changes data in the first version. |

**One consequence to note.** "Manage suggestion lists" and "look only" meet halfway: the first version
shows the lists but cannot edit them. Editing follows ADR-0028, where a second administrator must
approve every change, and needs its own go-ahead.

## 2. Job and audience
A named person who runs Vanshavali, at a desk, usually because something looks wrong: a user cannot
sign in, a film is stuck, or a number seems off. They know the product, not SQL. A phone must work for
a quick check; the desktop is the main place.

Success: they answer "is it working, and where is the problem?" within a minute, without seeing any
family's private information and without being able to break anything.

## 3. What each table shows
All 88 tables are listed. Each belongs to one group, fixed in code:

| Group | Tables | Structure and count | Rows |
|---|---|---|---|
| **Reference** | 7: `geo_snapshot`, `geo_unit`, `geo_unit_alias`, `pincode_office`, `panchang_day`, `vocabulary`, `vocabulary_term` | Yes | Yes, in full |
| **Accounts** | 9: `app_user`, `user_session`, `external_identity`, `user_phone`, `user_consent`, `notification_contact`, `platform_capability_grant`, `auth_token`, `phone_code` | Yes | Yes, masked; never for `auth_token` and `phone_code` |
| **Family** | 71: the 66 tables under row-level security, and `tree`, `tree_membership`, `tree_invitation`, `profile_claim_invite`, `calendar_feed` | Yes | **Never** |
| **Audit** | 1: `audit_event` | Yes | Only on the Activity screen, and only entries that belong to no family |

Rules:
- **Closed by default.** A table with no group shows its structure only, and a test fails until someone
  classifies it. The same holds for a new column in a table whose rows can be opened.
- **The server masks, not the screen.** Password hashes, tokens, encrypted values and lookup keys are
  never sent, only the word "Hidden". Email shows as `a•••@example.com`, phone as its stored hint.
- **Counts are for the whole platform,** never per family. Counts from 1 to 9 show as "fewer than 10".
- **No SQL box, no export, no copy-all.**

## 4. Navigation
Reached from the account menu ("System administration"), shown only to people who hold the permission.
Anyone else gets the ordinary "page not found". It sits outside every family and uses `/admin`.

Desktop: a left rail with six entries. Phone: the same six behind one menu button, with the current
name beside it. The header always reads **System administration · View only**.

| # | Screen | Path |
|---|---|---|
| 1 | Overview | `/admin` |
| 2 | Data tables, and one table | `/admin/data`, `/admin/data/:table` |
| 3 | Accounts, and one account | `/admin/accounts`, `/admin/accounts/:id` |
| 4 | System health | `/admin/health` |
| 5 | Suggestion lists, and one list | `/admin/master-data`, `/admin/master-data/:key` (ADR-0028's path) |
| 6 | Activity | `/admin/activity` |

A seventh state, **Confirm it is you**, replaces any screen when the two-step sign-in is missing or older
than 12 hours. It says why, and returns to the same screen afterwards.

## 5. Screens

### 5.1 Overview
Answers "is anything wrong?"
- First: a short list of problems, each linking to its screen. When there are none: "No problems found",
  with the time of the check.
- Then a plain table of totals (accounts, families, people, documents, films) with the change in 30 days.
  Not a wall of number cards.

### 5.2 Data tables (the main screen)
```
System administration · View only                                     [A-] [अ] (MK)
┌──────────────────┬──────────────────────────────────────────────────────────────┐
│ Overview         │ Data tables                                                  │
│ ▌Data tables     │ 88 tables. Family tables show structure and counts only.     │
│ Accounts         │                                                              │
│ System health    │ [Search table or column      ]  Group [All ▾]  Sort [Name ▾] │
│ Suggestion lists │                                                              │
│ Activity         │ Table            What it holds       Group      Rows  30 days│
│                  │ app_user         Accounts            Accounts   1,284    +96 │
│                  │ geo_unit         Places in India     Reference   6.2 L     0 │
│                  │ person           People in families  Family 🔒  18,402 +1,120 │
│                  │ ...                                                          │
└──────────────────┴──────────────────────────────────────────────────────────────┘
```
(Numbers are invented.) The plain description matters as much as the technical name, because the reader does not know SQL.
On a phone each table becomes one row of two lines, with no sideways scrolling.

**One table** has two tabs:
- **Columns:** name, what it holds, type, required or not, whether it is masked, and which table it points to.
- **Rows:** 50 at a time, search or filters on permitted columns, sort, and a detail panel for one row.
  For a family table the tab stays, and says: "These rows belong to families, so they are not shown here.
  Only a family's own members can see them." It is not a greyed-out tab that looks broken.

### 5.3 Accounts
- Starts empty with a search box. The **full email address** must be typed, so the screen cannot be used to
  browse people. Masked rows in Data tables do not link to an account, for the same reason.
- One account: active or not, email confirmed or not, ways to sign in (password, Google, phone), two-step
  sign-in on or off, language, joined date, last seen, number of open sessions, consent version and date,
  and the **number** of families joined, never which ones.
- "Why can't they sign in?" turns these facts into one sentence and the next step the user can take
  themselves, such as asking for a new confirmation email. The administrator can copy that sentence.
- No signing out, resetting, blocking or deleting here in the first version.

### 5.4 System health
One table: part, state (word and icon, never colour alone), last success, waiting, failed in 24 hours.
Parts: website and database, background jobs, film rendering, email, SMS, imports and exports, storage,
backups. Opening a part shows failures grouped by reason code, with no family, person or file name.
Where nothing reports to the app today, the state is "Not measured", never "OK".

### 5.5 Suggestion lists
The lists, their number of terms and status; then one list with its English and Hindi labels, other
spellings, source and status. Editing and the two-person approval arrive with ADR-0028 increments 3 and 4.

### 5.6 Activity
What administrators and operators did: time, who, action, and what was looked at. Opening rows or an
account is recorded too. Entries that belong to a family never appear, and network addresses are not shown.

## 6. Design direction
Use the existing world: same type, parchment ground, kumkum accent, buttons, fields, tabs and dialogs.
Only three things differ, so nobody confuses it with a family page: a dark ink rail, denser rows, and the
constant "View only" label. Accent colour marks the current entry and links only. No charts in the first
version, no decorative cards, no motion beyond state changes.

**Signature:** every table carries a small, always-visible group label (Reference, Accounts, Family,
Audit) with the same word everywhere. The privacy boundary is then something one sees, not a footnote.

New shared parts: `AdminShell`, `DataTable` (sortable headers, sticky header, phone rows), `GroupLabel`,
`MaskedValue`, `StateLabel`. Everything else exists in `frontend/src/components/ui`.

**Avoid:** edit icons that do nothing, rows that scroll sideways on a phone, red and green alone for
state, and a dashboard of large numbers.

## 7. States to design
| State | What is shown |
|---|---|
| No permission | The ordinary "page not found" |
| Two-step sign-in missing or too old | Confirm it is you |
| Loading | Skeleton rows; the rail stays |
| No results | What was searched, and "Clear search" |
| Empty table | "No rows yet", with the columns still visible |
| Count unavailable | "Not available", never 0 |
| Server problem | The existing message with "Try again" |
| Long or Indic values | Wrap to two lines, full value in the detail panel, correct `lang` |

Ranges: 88 tables; up to about 40 columns; from 0 to several lakh rows. Keyboard use throughout, WCAG 2.2
AA, 390 px and up, text enlarged to 200%, English and Hindi together.

## 8. Server rules the screens depend on
1. A **new** permission, `system.read`, separate from `master_data.admin` and from `is_system_admin`. Granted
   only by the operator's command line to a named person, as in ADR-0028 §7.
2. Every request: 404 without the permission, 403 without a recent two-step sign-in. Reading needs no extra
   code, because nothing can be changed.
3. Read endpoints only. Table and column names are matched against the fixed list, never placed in SQL from
   the request.
4. The app's database role cannot count family rows (row-level security returns none). Counts and job states
   therefore come from a few narrow database functions that return **numbers only**.
5. Cursor pages of 50, a time limit on each query, a rate limit, and an off switch that starts **off**.
6. Every row page and account opened writes an audit entry without the values seen.

Tests that must exist: an ordinary user, a family administrator and an `is_system_admin` account each get
404; a holder cannot read any family row, by any path; masked values never appear in a response; table names
carrying SQL are refused; an unclassified table or column fails the build; no endpoint accepts a write.

## 9. Order of work
Each step is its own pull request in both repositories, and none is deployed without the owner's word.

| Step | Contents | Depends on |
|---|---|---|
| 0 | ADR, threat-model and privacy-model entries; clickable drawings for approval | This brief |
| 1 | Permission, admin frame, Confirm it is you, **Data tables** | 0 |
| 2 | Accounts and Activity | 1 |
| 3 | Overview and System health | 1 |
| 4 | Suggestion lists, view only (ADR-0028 increment 2) | 1 |
| Later | Editing lists with two approvers; safe actions such as retrying a job | New go-ahead |

## 10. Open decisions
1. **Who holds the permission?** Named people with their own verified email and authenticator app. At least
   one; two are needed before list editing.
2. **Should people be told?** Recommended: the privacy page gains a line saying administrators can see
   account status but not family records. That wording joins the lawyer's review.
3. **How fresh must totals be?** Recommended: once a day, which also gives the 30-day change. Live counts of
   large tables slow the site.
4. **Backups:** confirm in step 0 which results the app can read. The pilot's alerts live outside it today.
