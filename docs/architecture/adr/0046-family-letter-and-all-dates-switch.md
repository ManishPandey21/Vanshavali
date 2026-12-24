# ADR-0046: Weekly family letter, one switch for all family dates, and inviter reminders

- Status: Accepted · Date: 2026-12-24
- Relates to: ADR-0016 (reminders and notifications; amends §1 and §2), ADR-0022 (family calendar;
  amends what the page says while tithi days are off), ADR-0021 (in-app notices), ADR-0006
  (authorisation).

## Context

The UX audit found that relatives have no reason to come back: reminders are set one event at a time
and none exist by default, nothing tells a member that the tree has changed, and an unanswered
invitation ends without the inviter knowing. It also found the pages naming things that do not work
("SMS: not available", "the calendar engine has not been switched on for this site"), and a calendar
that opens on days already past.

ADR-0016's rules stay: opt-in per member and tree, composed as the recipient at send time, at most
one delivery per occurrence, no names to third-party messaging providers.

## Decision

1. **Weekly family letter.** Off by default; each member turns it on per tree and picks a weekday.
   It uses the tree preference's send hour and time zone, and email or WhatsApp.
   - *Content:* birthdays, wedding anniversaries and barsi of the next 14 days; people and photos
     others added and members who joined in the last 7 days; one missing fact as a question.
   - *Composed when it is sent*, as the member, through the same serialisers as the pages. Nothing of
     the text is stored. A week without news sends nothing; a question alone is not news.
   - *The question* is only about someone the member can see, never a minor, and never about a fact
     that is recorded but hidden from them (asking would reveal something about it). It stays the
     same all week.
   - *Stopping it* takes one click with no sign-in. The link carries a signed token for one
     membership, valid 400 days, that can only switch the letter off. `POST` acts (RFC 8058
     `List-Unsubscribe-Post`); `GET` only opens a page, so link scanners cannot unsubscribe anyone.
     In the visible link the token is in the URL fragment.
   - *WhatsApp* gets counts and a link, no names. There is no tracking pixel or rewritten link.
   - A letter more than the grace period late is skipped, not sent.
2. **One switch for all family birthdays and barsi** is a flag on the member's preference, not rows.
   Once a day the scheduler works out, as the member, which dates fall on their lead days. So a
   relative added later is covered, and a date that becomes hidden is not.
   - It covers recorded births, weddings and deaths with a full Gregorian date. Cremation, burial and
     memorial events are left out, so one death is one reminder.
   - Because nobody picked these dates, some are left out: the birthday of someone who has died, and
     the anniversary of a couple where a partner has died or who have parted. A member can still set
     a reminder for any of them.
   - The member's own reminder for an event wins, and pausing it is how one date is left out.
   - A date the member may not see never creates a delivery, not even a cancelled one, because the
     row itself would tell them the day.
3. **Same delivery table.** `notification_delivery.source` is `reminder`, `all_dates`, `digest` or
   `invitation`. Partial unique indexes give each source its own at-most-once key. Each delivery is
   checked again when sent: membership, the choice still on, visibility, the date unchanged.
4. **What does not work is not mentioned.** A channel is available only when switched on *and*
   configured. With only email there is no channel choice. The calendar page says nothing about tithi
   days until a month system is offered; a tree admin reads one plain sentence in settings. This
   changes words only: `VSH_LUNAR_CALENDAR_ENABLED` stays off and the approval gates of ADR-0022 are
   untouched.
5. **The inviter is told 3 days before an unanswered invitation ends.** This covers tree invitations
   and "claim your profile" links. They get one in-app notice per expiry date and, if they receive
   reminder emails for the tree, one email. It is sent only while the invitation is open and the
   inviter could still make it. The invited person is sent nothing. The words are built when read, so
   an old notice says what has happened since. `expiry_reminded_for` holds the expiry date already
   told, so a renewed invitation is told again.
6. **The calendar opens on today** and runs to the end of the month after next. Entries within a
   month say "Today", "Tomorrow" or "In 3 days". "Earlier" goes back up to a year.

## Alternatives considered

- *One reminder row per event for the switch:* hundreds of rows per member, to be kept in step with
  every new person, date edit and privacy change. Rejected.
- *Storing the composed letter:* a second copy of family data with its own retention. Rejected.
- *Unsubscribing on GET:* mail scanners open links, and would silently stop the letter. Rejected.

## Consequences

- The daily look costs one pass over the tree's dated events for each member with the switch on.
- Tithi (lunar) dates are not covered by the switch; an individual tithi reminder still works once
  offered.
- A letter forwarded to someone else lets them stop it for that member, and nothing more.
