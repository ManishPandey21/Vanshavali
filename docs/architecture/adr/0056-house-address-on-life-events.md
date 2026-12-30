# ADR-0056: A house address on a life event, with India Post PIN lookup

- Status: Accepted. The owner made the two choices below on 30 December 2026; the rest is open to review in the pull request
- Date: 2026-12-30
- Amends: ADR-0031 §4 (smart address form, first increment), ADR-0015 (event places)
- Relates to: ADR-0019 (LGD), ADR-0038 (India Post details), ADR-0006 (field privacy)

## Context

A life event has one *place*: a tree `Place` (often linked to an LGD unit through "Find in the Local
Government Directory") plus the text as recorded. That is enough for "Lucknow", but families also
want the house: "Flat 4B, Shanti Apartments, Gomti Nagar, Lucknow 226010". Today that text either
goes into the place, where it becomes a tree-wide place name that everyone who can see the place
sees (ADR-0031 §4 forbids private address text in place names), or it is lost.

The product already keeps full house addresses: each person's **Addresses** tab (ADR-0031 §5)
stores building, street, landmark, locality, sub-district, district, state, PIN, post office and
gram panchayat. The private parts are encrypted, there is a revision history, and the person's
`address` field policy decides who can read them. What is missing is a way to:

1. say *which* of those addresses an event happened at; and
2. fill an address from its PIN with India Post's post offices, as ADR-0031 §4 planned and
   ADR-0038 §1 already does for places.

## Owner decisions (30 December 2026)

1. **The address lives on the person's Addresses tab, not inside the event.** An event links to one
   of the principal person's addresses, choosing an existing one or adding a new one from the event
   dialog. There is one copy, one privacy setting and one history.
2. **Every event type that has a place may carry a house address**: residence, migration (the
   destination), birth, marriage, death and the others.

## Decision

### 1. Data

- `event.address_id`: nullable, composite tree foreign key to `person_address`
  `ON DELETE SET NULL (address_id)`. One address per event. The migration's origin stays a place only.
- The address must belong to the event's **principal** participant, be in the same tree and not be
  withdrawn. Any other id is refused with `404 not_found`, so it never confirms that another
  person's or another tree's address exists (IDOR).
- Withdrawing an address leaves the link in place but it reads as no address. Erasing a person
  deletes their addresses, which sets the link to NULL.
- The event's place is unchanged and stays the searchable, mappable part ("Lucknow"). The address
  adds the private detail. Nothing is copied from the address into the place or the other way round.

### 2. Who can read it

- The address on an event is shown only to a viewer who may read the principal's `address` field
  group (`can_view_field(..., FieldGroup.ADDRESS)`), and only when the address's family-address
  source still allows it (`person_address_source_allows`). These are the same checks as the
  Addresses tab, so an event can never show more than the tab does.
- Otherwise the event's `address_id` and `address` are null and `redacted_fields` contains
  `house_address`. The UI then says the address is hidden instead of offering to add one, so an
  edit can't overwrite an address the editor can't see.
- **Public views never carry an address**, whatever the person's settings.
- For a birth, the viewer must also be allowed the birth place detail (`birth_place_detail`).
- The event output carries an allowlisted summary (`EventAddressOut`): building, street, landmark,
  locality, sub-district, district, state, PIN, post office, country, purpose, status. Notes and
  `as_recorded` source text stay on the Addresses tab.
- Only the genealogy event endpoints and the tree-wide life-event list, which both use
  `Serializer.event_out`, carry the address. Calendar, reminders, exports, GEDCOM, charts, films and
  search are unchanged and see no address.

### 3. Who can change it

- Linking, changing or removing the address needs the existing event write rights (`PERSON_WRITE`
  on each participant, review policy) **and** the right to read the principal's addresses. A
  viewer who can't read the address group gets `403 forbidden` when sending `address_id`.
- Adding a new address from the event dialog uses the existing address endpoint
  (`POST /people/{id}/addresses`), with its validation, encryption, history and audit; the event
  is then saved with the new id. There is no second address-writing path.
- An edit cannot change an event's participants, so the principal stays the address's owner. An event with two principals (a joint event) cannot carry a house address: `422`.

### 4. The address form fills from a PIN (first increment of ADR-0031 §4)

One form component serves the Addresses tab and the event dialog:

- After six digits (Indian rule: not starting with 0) and country `IN`, it asks the existing
  `GET /geo/pincodes/{pin}` and lists India Post's offices with their district and state, labelled
  as India Post's, with the snapshot date.
- "Use this post office" fills the post office field and, **only where those fields are still
  empty**, the district and state (from LGD when the PIN matched a unit, otherwise India Post's
  own names), and the PIN itself. It never fills a village, street or house, and never overwrites
  what the user typed; when they differ it shows India Post's value next to the field instead.
- "Find in the Local Government Directory" stays as it is for the place (city, town or village),
  so an address carries both: the LGD-linked place and the India Post details.
- Outside India the PIN is a free postal code with no lookup.

## Consequences

- One migration (add a column, a foreign key and an index), with a downgrade.
- `EventIn`/`EventUpdate` accept `address_id`; `EventOut` returns `address_id`, `address` and the
  `house_address` redaction marker.
- Threat model: an event may now reveal a living person's house address. It inherits the address
  field policy and is never public. Negative tests cover another person's address, another tree's
  address, a withdrawn address, a viewer without address access (read and write) and public trees.

## Stress test

| Question | Answer |
|---|---|
| Why not store the address text on the event? | Two copies drift, and the event would need its own privacy rules for living people. The owner chose a link. |
| A marriage hall isn't the person's address. | It can still be recorded as one of their addresses with purpose "Other" and a note. The place still says the town for everyone allowed to see it. |
| A spouse's event: whose address? | The principal's. A joint home is added to each person's Addresses, as today. |
| An editor can see the event but not the address. | The field shows as hidden and can't be changed. Sending `address_id` is refused (403), so nobody unlinks an address they can't see. |
| Could `address_id` leak existence? | It is null unless the viewer may read it. A wrong id gives the same 404 whether it doesn't exist, is someone else's or is in another tree. |
| Does a PIN prove the family lived there? | No. Offices are suggestions labelled as India Post's; the user chooses, and nothing is filled without a click. |
| What if the person later narrows their address policy? | Each read checks it again; nothing is cached on the event. |
| Merging two people. | The merge moves events to the kept person but leaves addresses where they are, so an address on the merged-away person no longer shows on those events (the link stays, and shows again if the address is moved). Recorded as residual risk T134. |

## Alternatives rejected

- Address text in the place name: makes private text tree-wide and searchable (ADR-0031 §4).
- A separate `event_address` table: adds a second address store with its own encryption and history.
- Copying the address into the event when saved: an edit on the Addresses tab would not reach the event.
