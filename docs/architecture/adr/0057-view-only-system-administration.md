# ADR-0057: A view-only system administration area

- Status: **Accepted**. The owner approved the plan on 1 January 2027 and the drawings on 2 January 2027. Step 1 (permission, frame, Data tables) is built; the rest is not
- Date: 2027-01-01
- Extends: ADR-0028 §7–§8 (platform capabilities, no access to family trees)
- Relates to: ADR-0002 (row-level security), ADR-0006 (authorisation), ADR-0033 (audit retention), ADR-0054 (consent)
- Screens: [brief](../system-admin-console/brief.md)

## Context

Whoever runs Vanshavali has no screen that says whether it works, what the database holds, or why a user
cannot sign in. Today that takes a shell and SQL as the schema owner, which shows every family's private
data and can change it. The privacy model promises that a platform administrator cannot read a family's tree.

## Decision

1. **Look only.** The area has read endpoints only. No SQL box, no export.
2. **A new capability, `system.read`.** Held through `platform_capability_grant`, granted by the operator CLI to
   a named person. It is separate from `master_data.admin`, and `is_system_admin` still grants nothing.
   Requests follow ADR-0028: 404 without the capability or while the area is switched off; 403
   `admin_mfa_required` without a password + authenticator sign-in within 12 hours.
   The switch `VSH_SYSTEM_ADMIN_ENABLED` is off by default and separate from the master-data switch.
   Suggestion lists are shown, view only, to a holder of either capability.
3. **Every table has one group, fixed in code:** reference (7), accounts (9), family (71), audit (1). All
   show structure and platform-wide counts. Rows:
   - *reference*: yes;
   - *accounts*: masked; never for `auth_token` or `phone_code`;
   - *family*: never;
   - *audit*: only entries with no `tree_id`, on the Activity screen, without network addresses, `summary` or `details`.
4. **Closed by default.** Each column of a table whose rows can be opened is listed as shown, masked or hidden.
   An unlisted table shows structure only, an unlisted column is hidden, and a test fails for both.
5. **The server masks.** Hidden values never leave the database query: the query selects listed columns only.
   Secrets, tokens, hashes, encrypted values, lookup keys, provider subjects, network addresses, browser
   strings and free-text reasons are hidden. Names, emails and phone hints are masked.
6. **No way from a masked row to an account.** An account opens only after its full email address is typed.
   The lookup is a `POST`, so the address stays out of URLs and logs, and it is rate-limited.
   An account shows the number of families joined, never which.
7. **Numbers come from narrow functions.** The application role cannot count family rows (row-level security).
   `SECURITY DEFINER` functions with a pinned `search_path` return only: how many tables were counted, and job
   counts by state and fixed reason code. They take no table name, tree or person as an argument. Counts are
   stored once a day in `platform_table_count` (`app.cli.maintenance count-tables`, kept for 400 days), which the
   application role can only read. Counts from 1 to 9
   are returned as "fewer than 10", and a change is withheld when it would reveal such a count.
8. **Looking is recorded.** Opening a page of rows or an account writes an audit entry with the table name or
   account id, never the values or the address searched.

## Consequences

- One migration: the capability value, `platform_table_count`, the functions and their grants, with a downgrade.
- New module `backend/app/modules/sysadmin`. It binds no tree and imports no tree-scoped model; the existing
  import-boundary test is extended to it.
- Changing anything (retry a job, sign a user out, edit a list) needs an amendment and a step-up code.
- Support cannot look inside a family's records. A family must describe or share the problem itself.

## Stress test

| Question | Answer |
|---|---|
| Could counts reveal a family? | They are platform-wide and small ones are withheld. On a platform with very few families, totals still say something; the switch stays off until the owner accepts that. |
| Column names of family tables? | They are structure, not data, and the source is known to the operator anyway. |
| A masked email plus joining date could identify someone. | Possibly, to someone who already knows them. Dates are shown to the day only and each page is recorded. Accepted as residual risk. |
| Can an administrator test whether an address has an account? | Yes; that is the job. It needs two-step sign-in, is rate-limited and is recorded. |
| `tree`, `tree_membership` and invitations are not under row-level security. | They are grouped as family, so rows are refused by the list, and tests name each of them. |
| A future migration adds a table with personal data. | It is closed until classified, and the build fails. |
| A bug passes a table name into SQL. | Names are looked up in the fixed list and the query is built from the model, never from request text. |
| Why not a ready-made database viewer? | It would connect with broad rights, show family rows, allow edits and bypass masking and the audit. |

## Alternatives rejected

- All rows for all families: breaks the privacy promise and needs new consent wording.
- Rows with a family's approval: useful for support, but a larger feature; may return as its own ADR.
- Editing rows: skips validation, history and review, and can break relationships.

## As built: step 1

- `/admin/system/session`, `/tables`, `/tables/{name}` and `/tables/{name}/rows`, all `GET`. The lists of groups
  and columns are in `backend/app/modules/sysadmin/catalogue.py`.
- Account and owner ids are hidden in the accounts tables, so that two masked rows cannot be joined to follow
  one person. In `panchang_day` the place and the sunrise and sunset times are hidden: they say where a family asked from.
- Dates in tables whose rows are open are given to the day. Facts such as "email confirmed" are yes or no.
- Only account tables with a yes-or-no column can be filtered, and they cannot be searched by text.
- The side menu lists only the screens that exist.

## As built: step 2, Accounts and Activity

- `POST /admin/system/accounts/lookup` and `GET /admin/system/activity`, in `sysadmin/people.py`. The lookup is the
  only `POST` in the area and changes nothing but the audit trail. It has its own limit, 10 a minute
  (`VSH_SYSTEM_ADMIN_LOOKUPS_PER_MINUTE`), besides the limit for the whole area.
- The answer repeats the address that was typed, and has no name and no account id. A closed account cannot be found,
  because closing replaces its address. An account made with a phone number only has no address, so it cannot be found either.
- **Number of families.** Section 7 is about platform-wide counts; this one is for one person. `families_joined` in the
  identity module returns one whole number and nothing else, so `sysadmin` still imports no family model. Deleted
  families are not counted. It is given exactly, because it concerns the person who asked for help.
- **Password or not.** An account made with Google or a phone number starts with a random password nobody knows, and no
  column says so. `password_was_set` compares the time of the password with the time the service was linked: within
  five seconds means never chosen.
- **The reason** is the first that applies: switched off, address not confirmed, temporary password, two-step sign-in
  on, no password, consent missing, nothing found. The server sends a code; the sentence is in the app, in both languages.
- A lookup that finds nothing is recorded too, without the address, so that repeated guessing can be seen. Opening the
  area is recorded once for each sign-in.
- **Activity** reads named columns only. It shows a fixed list of actions with no `tree_id`; a new action stays out until it
  is listed. From `details` only a real table name, a known capability and the grant (shown as the holder's name) are
  used. This narrows section 3: free text in `details` is never shown. Period up to 365 days, 50 entries a page.
- `signup_source` is hidden in the accounts table as well: the model says it is never shown for a person.
