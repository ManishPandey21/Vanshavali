# Notification providers (reminders)

Design: [ADR-0016](../architecture/adr/0016-reminders-and-notifications.md),
[event-reminder-model.md](../architecture/event-reminder-model.md).

## Status

| Channel | Implemented | Default | Needs |
|---|---|---|---|
| Email | Yes, end to end (existing mailer: console / file / SMTP) | on | SMTP already required in production (email runbook) |
| SMS | Adapter + `mock`; Twilio adapter written against the public REST API, **not yet exercised against the live service** | `disabled` | Twilio account, an Indian sender ID with **DLT registration** (TRAI) and a registered template, or another Indian aggregator (adapter to add) |
| WhatsApp | Adapter + `mock`; Twilio (WhatsApp) and Meta WhatsApp Business Cloud API adapters, **not yet exercised live** | `disabled` | A WhatsApp Business account, a verified sender number, an **approved template** for business-initiated messages |

A channel that is disabled, or enabled without all of its settings, is not mentioned in the UI
(`GET /notification-channels`) and the API refuses it (`422 channel_unavailable`).

The weekly family letter (ADR-0046) uses the email and WhatsApp channels above. Its emails carry
`List-Unsubscribe` and `List-Unsubscribe-Post`, so `/api/v1/digest/unsubscribe/{token}` must be
reachable from the internet at `VSH_PUBLIC_BASE_URL`. Over WhatsApp the same template is used with
`{{1}}` = "weekly family news", `{{2}}` = counts ("3 new photos"), `{{3}}` = link.

## Settings (environment / secret manager — never in the repository)

| Variable | Purpose |
|---|---|
| `VSH_SMS_BACKEND` | `disabled` \| `mock` \| `twilio` |
| `VSH_WHATSAPP_BACKEND` | `disabled` \| `mock` \| `twilio` \| `meta` |
| `VSH_NOTIFICATION_OUTBOX_DIR` | `mock` writes JSON here (tests, E2E, demos). Production refuses `mock` |
| `VSH_TWILIO_ACCOUNT_SID`, `VSH_TWILIO_AUTH_TOKEN` | Twilio credentials (**secret**) |
| `VSH_TWILIO_SMS_FROM` | E.164 sender, or a Messaging Service SID (`MG…`, recommended for DLT) |
| `VSH_TWILIO_WHATSAPP_FROM` | WhatsApp-enabled sender (sent as `whatsapp:+…`) |
| `VSH_WHATSAPP_META_TOKEN` | Meta Cloud API access token (**secret**, system user token) |
| `VSH_WHATSAPP_META_PHONE_NUMBER_ID` | Sender phone number id |
| `VSH_WHATSAPP_META_TEMPLATE`, `VSH_WHATSAPP_META_TEMPLATE_LANGUAGE` | Approved template (default `family_reminder`, `en`) |
| `VSH_PROVIDER_TIMEOUT_SECONDS` | HTTP timeout (15) |
| `VSH_REMINDER_GRACE_HOURS` | Missed fires still delivered after downtime (36) |

### WhatsApp template (Meta)
Business-initiated messages must use an approved template. Submit, category **Utility**:

```
Vanshavali: family reminder ({{1}}) {{2}}. Open: {{3}}
```
`{{1}}` = birthday / anniversary / remembrance / event, `{{2}}` = "in 7 days, 12 Mar 2027",
`{{3}}` = link. Codes (confirming a reminder number, and phone sign-in, ADR-0043) need a separate
**Authentication** template with a copy-code button: set its name in `VSH_WHATSAPP_META_OTP_TEMPLATE`.
Phone sign-in stays off over Meta until it is set.

### SMS in India (DLT)
Commercial SMS to Indian numbers must use a DLT-registered entity, header (sender ID) and content
template. Register two templates (reminder, verification code) with the wording in
`app/modules/notifications/service.py` (`_LABELS[...]["short"]` and the code message). Use a Twilio
Messaging Service configured with the DLT entity and template ids, or add an adapter for an Indian
aggregator (MSG91, Gupshup, …): implement `send(OutboundMessage) -> SendResult` in
`app/modules/notifications/channels.py` and register it in `provider_for`.

### Phone sign-in codes (ADR-0043)
Configuring SMS also turns on "Use my mobile number" on the sign-in and register pages
(`VSH_PHONE_SIGN_IN_ENABLED=false` prevents it). Before that:
1. Register the two code texts (English and Hindi, `_message` in `app/modules/identity/phone.py`) as
   DLT templates. Carriers drop messages whose text differs from the template.
2. Set `VSH_PHONE_CODES_PER_DAY` from the SMS budget, and alert on
   `vsh_events_total{event="phone_code_daily_cap"}` and a rising `phone_code_failed`.
3. In the provider's console, allow India only.

### "Your request was approved" (ADR-0011, amendment of 25 Dec 2026)
A relative who signs in by phone only gets one text when an admin lets them in. Register its English
and Hindi texts (`_approved_message` in `app/modules/identity/phone.py`, with your site's address) as
DLT templates too. Failures are counted as `vsh_events_total{event="claim_approved_sms_failed"}` and
never stop the approval.

Before switching the provider off, count the accounts that have no other way in:
`SELECT count(*) FROM app_user WHERE email IS NULL AND is_active;`

## Running the scheduler
- Pilot compose: service `reminders` (`python -m app.cli.reminders tick --loop --interval 300`).
- Elsewhere: cron every 5 minutes `python -m app.cli.reminders tick`. Idempotent; safe on two hosts.
- Deliveries run on the normal worker queue (`python -m app.cli.worker`).

## Monitoring
`vsh_events_total{event=~"notification_(sent|retrying|failed|cancelled)"}` in `/metrics`. Alert on a
rising `notification_failed` rate (provider outage or expired credentials). Delivery history per
member: `GET /trees/{t}/notifications`. Logs carry the delivery id, channel, attempt and error code
only — never the address or message.

## Go-live checklist for a provider
1. Credentials in the secret manager; `VSH_*_BACKEND` set; restart API, worker and scheduler.
2. Send yourself a verification code (`POST /me/notification-contacts`) and a test reminder
   ("Send me a test" on the reminders page).
3. Check the provider console shows delivery, and `notification_delivery.status = sent`.
4. Record the provider, DLT/template ids and the date in the release notes.
