# ADR-0043: Sign in and register with a mobile number and a one-time code

- Status: Accepted · Date: 2026-12-24
- Amends: ADR-0005 (accounts need an email and password), ADR-0012 (external sign-in), ADR-0016 (message providers)

## Context
The UX audit found that registration needs an email address and a password of ten or more characters.
Many elders have a mobile number and no email. Google sign-in (ADR-0012) does not help them. We need
accounts that work with a phone number alone, without weakening the accounts that exist.

## Decision

### Availability
- **Off unless a message provider is configured.** Codes go by SMS (`VSH_SMS_BACKEND`), or by WhatsApp
  when only WhatsApp is configured. Meta's Cloud API needs its own approved *authentication* template,
  so with `meta` the feature stays off until `VSH_WHATSAPP_META_OTP_TEMPLATE` is set.
  `VSH_PHONE_SIGN_IN_ENABLED=false` turns it off while keeping SMS reminders.
- `GET /auth/providers` gains `phone`. The SPA shows nothing when it is false, and the sign-in and
  linking routes answer `404`.

### Schema
- `app_user.email` becomes **nullable**. A check constraint allows `email_verified_at` only with an
  email. An account is usable when it is active and either has a verified email or has no email at
  all; only a proven phone number creates the second kind, so an unverified email account still gets
  no session.
- `user_phone`: one per account. The number is AES-GCM encrypted (SYSTEM key, bound to the account),
  with a masked hint and a **keyed HMAC** `phone_lookup`, unique across accounts. The HMAC key is
  derived from the standard data key and not from the signing key: the signing key can be rotated
  freely today, and rotating it must not lock every phone account out.
- `phone_code`: one row per code sent. Stores the HMAC of the code, the SHA-256 of a random
  *challenge* token, the encrypted number, its purpose, attempts and expiry. No tree data, so neither
  table is under row-level security (like `notification_contact`).
- The migration's downgrade is refused while any account has no email or any phone is linked.

### The code
- Six random digits, valid 10 minutes, at most 5 wrong answers, single use. A code is only accepted
  together with the **challenge** returned to the browser that asked for it. Someone else asking for a
  code for the same number cannot use up its owner's attempts or answer with a code they saw.
- Codes and full numbers are never logged, audited or returned by the API. A provider failure removes
  the code and answers `503 phone_code_not_sent`.
- **No enumeration.** `POST /auth/phone/start` never looks at accounts: every valid number gets a code
  and the same answer. Only somebody who has entered the right code learns whether the number has an
  account (`409 phone_name_required` asks a newcomer for a name; the same code is then sent again
  with it). Sign-in and registration are therefore one flow with two entrances.

### Cost and abuse
- Only `+91` by default (`VSH_PHONE_COUNTRY_CODES`). Ten-digit Indian mobile numbers (first digit
  6–9), with or without `0`, `91`, `0091` or `+91`, and in Devanagari digits, become E.164.
- Per number: 60 s between codes (`VSH_PHONE_CODE_RESEND_SECONDS`), 5 an hour, 10 a day. Per IP: `VSH_PHONE_CODES_PER_IP_PER_HOUR` (30,
  because Indian mobile carriers put many people behind one address). Whole service:
  `VSH_PHONE_CODES_PER_DAY` (1000); reaching it answers `503` and logs an error for the operator.
- Answering codes shares the per-IP one-time-token limit.

### Two-step verification
An account with TOTP must also give its TOTP code (`401 mfa_required`, same code kept). A wrong one
counts against the phone code's attempts and the shared TOTP limit. `mfa_verified_at` is **never** set
by a phone session, so it cannot reach platform administration (ADR-0028 §7).

### Linking a phone to an existing account
- Only from inside a signed-in account, after fresh proof (current password, plus TOTP when on), and
  after the code sent to the new number is entered. Nothing else links a number: not a matching
  reminder number, not a contact on a family profile, not a tree invitation.
- A number already used by another account is refused (`409 phone_in_use`), and only after its code.
- Adding, replacing and removing are audited without the number, and the account's email address gets a
  notice.
- **Accounts without an email** have no password they know. Wherever a password is asked as fresh
  proof (close account, turn off two-step, change number), they use a code sent to their own number
  instead. They cannot remove their only number, but can replace it.

### Recycled numbers
An Indian number that is given up can be issued to someone else, normally only after at least 90 days.
That person must not walk into the previous owner's family tree.
- `user_phone.confirmed_at` records the last time the number was proven by a code. After
  `VSH_PHONE_RECHECK_DAYS` (90) it no longer signs in on its own. Sessions last at most 30 days, so a
  regular phone user re-proves the number well within that time.
- After the right code, a stale number answers `409 phone_recheck_required` and says only whether the
  account has an email:
  - *With an email*: sign in by email or Google and confirm the number again on the account page.
  - *Without*: type the name on the account. Wrong answers use up the code's attempts.
  - *"This is my new number"*: the number is taken off the old account and a new account is created.
    The old account and its trees are untouched; it is told by email if it has one.
- Residual: somebody who holds the recycled number **and** knows the account holder's name can enter a
  phone-only account. We accept this against locking out an elder who opens the app once a year for a
  shraddha. Two-step verification closes it.

## Stress test
- *SIM swap?* A phone code is weaker than a password plus TOTP. It is opt-in for email accounts, TOTP
  still applies, and it never opens platform administration.
- *Can a stolen, unlocked session add the thief's phone?* It needs the password, and TOTP when on.
- *Can an attacker use up the daily cap?* The per-IP and per-number limits slow it; the operator is
  alerted. Email and Google sign-in keep working.
- *Someone registers with a number that already has an account?* The holder has proven the number, so
  they are signed in. The name they typed is ignored.
- *Two codes answered at once for a new number?* An advisory lock on the number serialises them.
- *Email features for an account with no email?* Tree invitations are bound to an email address and
  answer `403 invitation_needs_email`; email reminders are refused (`422 no_account_email`) in favour
  of a verified phone; member and claim lists show a blank email.

## Consequences
- `UserOut.email` and `claimant_email` can be null; clients must handle it. `UserOut.phone_hint` and
  `phone_recheck` are for the account holder only.
- Operators need a DLT-registered sender and template for Indian SMS before switching this on.
- If the provider is switched off later, phone-only accounts cannot sign in. Check
  `SELECT count(*) FROM app_user WHERE email IS NULL AND is_active` first.
- Future work: let a phone-only account add an email address. Until then it cannot accept an emailed
  tree invitation, and losing the number means losing the account.

## Alternatives rejected
- **A placeholder email** (`<id>@phone.invalid`): every feature that sends mail would have to
  remember it is fake, and it would leak into member lists. Null makes the type checker find them.
- **Reusing `notification_contact`**: opting in to reminders is not consent to sign in with a number,
  and a number may serve reminders for several accounts.
- **Telling an unknown number "no account" before the code**: reveals who uses the service.
- **A hosted verification API (Twilio Verify, Firebase)**: another processor, and it bypasses the
  channel adapters operators already configure.
