# ADR-0042: Hora at its own name (hora.vanshavali.app), co-hosted on the pilot VM

- Status: Accepted · Date: 2026-12-20
- Amends: ADR-0014 (pilot hosting: one VM, Compose, Caddy edge) — a second, separate application
  now shares the VM and the edge.
- Relates to: the `/jyotish` guide and its "Open Hora" link (`VITE_HORA_URL`, threat LP-HORA),
  ADR-0033 (what Vanshavali logs), threat T30 (client IP behind Caddy).

## Context

Hora (Jyotish Kundali, `github.com/ManishPandey21/Hora`) is a separate chart-casting application:
a Next.js frontend whose server routes call a FastAPI + Swiss Ephemeris engine, with optional AI
readings through an LLM provider key. It has no accounts, no database and no uploads. Vanshavali's
`/jyotish` guide links to it, opening a new tab, at the build-time `VITE_HORA_URL`, and sends it
nothing.

Hora was first served by hand below Vanshavali's own name (`/jyotish/hora`). Two problems with that:
Hora's pages and scripts ran on **Vanshavali's origin**, where Vanshavali's session cookie lives and
its CSP is the only line of defence; and every Hora release meant hand-editing the edge. The owner
asked for Hora at `hora.vanshavali.app`, served from the same VM as Vanshavali (no second VM to pay
for and operate).

## Decision

1. **Own name, own origin.** Hora is served at `HORA_DOMAIN` (`hora.vanshavali.app`), never below
   `VSH_DOMAIN`. A separate origin keeps Hora's scripts away from Vanshavali's cookies, storage and
   API (same-origin policy; Vanshavali's CORS allows only `VSH_DOMAIN`).
2. **Same VM, separate Compose project.** `deploy/pilot/hora/compose.yml` (project `hora`) runs
   `hora-frontend` and `hora-backend`. Vanshavali's `deploy.sh` and `rollback.sh` never touch it, and
   `deploy/pilot/scripts/deploy-hora.sh <tag>` (and `--rollback`) never touches Vanshavali: a broken
   Hora release cannot trigger Vanshavali's automatic rollback, and the other way round. Hora's
   versions are recorded apart (`/var/lib/vanshavali/hora/`). Hora is stateless, so its rollback is
   starting the previous images; it has nothing to back up.
3. **One edge.** Vanshavali's Caddy serves both names, with automatic certificates for each. One
   switch: `HORA_DOMAIN` in `compose.env`. When set, Compose hands Caddy `VSH_HORA_SITE=-site` and the
   Caddyfile imports `sites/hora-site.caddy`; when empty, it imports `sites/hora.caddy`, which adds
   nothing. Hora's site:
   - HSTS, `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, a
     restrictive `Permissions-Policy`; `Server`, `Via` and `X-Powered-By` removed;
   - **`/admin*` and `/api/benchmark*` answer 404.** Hora's benchmark dashboard is an unauthenticated
     operator tool: it lists benchmark subjects, starts paid LLM runs and writes files. Caddy matches
     the cleaned, decoded path, so `..`, `%2F`, `%61` and case variants are refused too;
   - request bodies up to 1 MB (birth details and chart requests are small JSON);
   - 300 s upstream timeout (AI readings, when enabled, are slow).
4. **The old address redirects.** On `VSH_DOMAIN`, `/jyotish/hora` and `/jyotish/hora/...` answer
   308 to the same path and query on `HORA_DOMAIN`, so bookmarks and shared links keep working.
   `/jyotish` itself stays Vanshavali's guide.
5. **Isolation on the VM.**
   - Networks: the engine is on Hora's `internal` network only (no route to the internet, the host
     or Vanshavali). The frontend is on `internal` and on `vanshavali-hora-edge`. That network is
     created by Vanshavali's project and holds only Caddy and Hora's frontend. Hora cannot reach
     Vanshavali's API, Redis or ClamAV. Caddy's pinned address on Vanshavali's network, which is the
     only proxy the API trusts (T30), does not change.
   - Containers: non-root users, read-only root filesystems (tmpfs for `/tmp` and Next.js's cache),
     all capabilities dropped, `no-new-privileges`. Limits of 0.75 CPU and 768 MB each, so Hora
     cannot starve Vanshavali.
   - Secrets: Hora gets none of Vanshavali's. Its only settings file is `/etc/vanshavali/hora.env`
     (mode 600), with the geocoder identity and, optionally, an LLM key.
6. **AI readings stay off unless the operator decides otherwise.** Hora has no accounts, so a key in
   `hora.env` lets any visitor spend it. Enabling it is an operator decision, taken only with a
   monthly spend limit set on the provider key.
7. **Images come from Hora's repository.** `${HORA_IMAGE_PREFIX:-ghcr.io/manishpandey21}/hora-frontend`
   and `hora-backend`, tagged with Hora's commit SHA. They are published by Hora's own workflow, or
   built on the VM and deployed with `SKIP_PULL=1`. Hora is built for the root of its name: an empty
   `NEXT_PUBLIC_BASE_PATH`, with its return link to Vanshavali (`NEXT_PUBLIC_VANSHAVALI_URL`).
8. **Vanshavali links to it.** The frontend image is built with
   `VITE_HORA_URL=https://hora.vanshavali.app`. The link stays a plain new-tab link that carries
   nothing (LP-HORA).
9. **DNS.** An `A` record for `HORA_DOMAIN` points at the VM, like `VSH_DOMAIN`. The go-live
   checklist covers it.

## Consequences

- One more certificate and DNS record. A Caddy restart briefly affects both sites. `deploy-hora.sh`
  recreates Caddy only when its settings changed, for example the first time `HORA_DOMAIN` is set.
- The VM's capacity is shared. Hora's limits are its ceiling. Monitor the VM, not just Vanshavali.
- `HSTS includeSubDomains` on `VSH_DOMAIN` already covers a sibling subdomain. Hora is HTTPS-only,
  so nothing changes for it.
- **Residual: sibling-subdomain cookies.** Hora is on the same registrable domain. If Hora were
  compromised (for example by XSS), its pages could set a cookie with `Domain=vanshavali.app`, which
  the browser would also send to Vanshavali ("cookie tossing").
  - CSRF is not exposed: the token must also arrive in the `X-CSRF-Token` header, which only
    Vanshavali's own origin can send (CORS).
  - A tossed session cookie could still sign a visitor into someone else's account (login fixation).
  - Today's mitigations: Hora sets no cookies, renders no raw HTML and has no user accounts.
  - The full fix is `__Host-` prefixed cookie names, which no other host can set. It is recorded in
    `open-questions.md`.

## Alternatives considered

- **Keep `/jyotish/hora` on Vanshavali's name.** Rejected: a second application's scripts would run
  on Vanshavali's origin, inside its cookie and storage scope.
- **Hora's services inside Vanshavali's Compose project.** Simpler to start, but `deploy.sh`'s
  `up --wait` and automatic rollback would couple the two releases: an unhealthy Hora would roll
  Vanshavali back.
- **A second VM.** Clean isolation, at the cost of another machine and edge to operate during the
  pilot. Hora is stateless, so it can move later: point DNS elsewhere and empty `HORA_DOMAIN`.
