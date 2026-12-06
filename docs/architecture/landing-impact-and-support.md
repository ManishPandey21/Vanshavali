# Landing-page community impact and voluntary support

Status: implementation proposal (12 November 2026). This is not approval to collect funds.
The visitor cookie is decided in [ADR-0032](adr/0032-landing-visitor-measurement-cookie.md) (Accepted 13 Nov 2026), including the conditions for switching it on.

## Visitor statistics

- `GET /api/v1/public/site-impact` reports `family_trees`: the count of non-deleted tree rows, **not** deduplicated households or people.
- `unique_visitors_30d` is an **approximate 30-day count of distinct browsers**, never an assertion of unique people. It is `null` if measurement is disabled or storage fails, never an invented zero.
- To enable this, set `VSH_VISITOR_STATS_ENABLED=true` and provide working Redis. The setting is **off by default**, pending notice/privacy review.
- The server issues a random, signed first-party HttpOnly cookie under `/api/v1/public`, expiring after 90 days (`Secure` follows `VSH_COOKIE_SECURE`, like the session cookie). Requests sending Global Privacy Control (`Sec-GPC: 1`) or Do Not Track (`DNT: 1`) are not counted and receive no cookie. At most 20 *new* browsers are counted per client address per hour, so a cookie-less script cannot inflate the figure cheaply; the response is `Cache-Control: no-store`. The browser identifier is HMAC-hashed before Redis. Daily HyperLogLog buckets expire after 35 days. Neither IP addresses, user agents, family names, tree identifiers, or profiles are submitted to the impact store.
- Reading the counter also records a visit; repeated reads by a browser with a valid cookie count once. Incognito windows, deleted cookies, multiple devices and disabled cookies can count separately. HyperLogLog counts are estimates and bots may affect them. This is **not** verified human traffic or a lifetime visitor count.
- The counter is entirely aggregate and does not query the `person`, `relationship`, `document` or `tree_membership` tables.
- Before activation, review retention and visitor privacy disclosures, bot mitigation, API rate limiting and possible abuse of the public endpoint. The release may show the family-tree count while leaving unique visitors unavailable.

## Total family members: feasibility only (6 December 2026)

Feasible, but **not implemented**. The existing public response contains only tree and
visitor counts; no member-total field or UI has been added.

- Count `person` records joined to non-deleted `tree` rows, excluding removed/erased
  people and records with `merged_into_id` set. Include active provisional profiles
  if the intended metric is every member recorded in a tree. This counts family-tree
  profiles, not registered user accounts or verified distinct humans.
- The same human recorded independently in two trees counts twice. A distinct-human
  total would require a separate cross-tree identity policy and cannot be inferred
  reliably from names.
- `person` is protected by PostgreSQL tree-isolation RLS. A direct anonymous count
  from the current public handler would not see every tree. A future implementation
  should publish a cached aggregate from a narrowly scoped maintenance job, with only
  the number readable by the public API. Do not weaken tree isolation or give the
  web application unrestricted access to private records for this statistic.
- Return only the site-wide aggregate, without tree/person identifiers or filters.
  Review small-count disclosure and refresh frequency, and test multiple trees,
  deleted trees, removed/merged people and RLS before shipping it.

## Donations

- The landing page offers five presets: ₹10, ₹50, ₹100, ₹1,000 and ₹10,000, plus **Other amount / अन्य राशि** for a voluntary whole-rupee amount between ₹1 and ₹1,00,000. The input rejects fractions, negative values, zero, exponent notation and oversized values.
- Each choice needs its **own** hosted Razorpay checkout page/payment link configured for the correct fixed amount. Set `VITE_DONATION_LINK_10`, `VITE_DONATION_LINK_50`, `VITE_DONATION_LINK_100`, `VITE_DONATION_LINK_1000`, and `VITE_DONATION_LINK_10000` in the **frontend build environment**. Links must use HTTPS on an allowlisted Razorpay domain.
- For **Other amount**, set `VITE_DONATION_LINK_CUSTOM` to an approved HTTPS hosted payment page that explicitly lets the donor enter an amount. The typed number is a local preview only; it is **not** passed as a query parameter, used to construct checkout URLs, or treated as a payment instruction. The donor must enter and confirm the intended amount again on the hosted page. This avoids trusting client-entered amounts or misrepresenting the charged amount. The payment provider must independently enforce its own limits.
- An unconfigured choice displays an unavailable message; the interface never simulates a successful payment.
- Vanshavali handles no card credentials, payment identifiers or webhook receipts in this increment. The provider is responsible for secure checkout and receipts. Payment verification, refund policy, bookkeeping, tax treatment and beneficiary disclosures must be reviewed before enabling.
- Donation is voluntary and does not confer access to private family records.
- Never claim 80G tax deductibility or charitable status without formal verification. Label the activity “Support Vanshavali” until its legal and financial arrangements are confirmed.

## Verification and release

- Check that the API returns active trees only and contains no private family data.
- Check that repeat visits with the same cookie do not increase the 30-day browser estimate, that a separate cookie does increase it, and that Redis outages produce `null` without breaking the landing page.
- The bottom of the landing-page footer shows the approximate 30-day visitor count, using the same API result as the support section. While loading it shows a translated loading message; when the count is `null` or the request fails, it shows “Currently unavailable” (English/Hindi), never an invented zero. The support section continues to hide its visitor figure while it is `null`.
- Check English and Hindi translations, keyboard/radio focus, mobile layout, the disabled checkout state, and safe fixed-amount and variable-amount checkout URLs. Test boundary and malformed custom amounts, including fraction, sign, whitespace, exponent notation, and direct URL abuse. Confirm the provider independently validates the amount and that the browser does not collect payment details.
- Threat and privacy controls: `docs/security/threat-model.md` (LP-*) and `docs/security/privacy-model.md`.
- Run backend lint, typing, pytest, frontend lint/typecheck/Vitest/build and Playwright accessibility/visual E2E tests. No deployment or payment activation without CI and a human checkout review.
