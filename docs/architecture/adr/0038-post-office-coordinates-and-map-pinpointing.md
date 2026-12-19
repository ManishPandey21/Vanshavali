# ADR-0038: India Post details, post-office coordinates and pinpointing a place on a street map

- Status: Accepted · Date: 2026-12-19 (decided by the product owner after the location workbook review)
- Amends: ADR-0019 §1 ("coordinates" out of scope) and §9; ADR-0015 and ADR-0017 ("no tile server").
- Relates to: ADR-0006 (privacy levels), ADR-0015 (place coordinates, precision, coordinate privacy).

## Context

The location workbook reviewed on 19 Dec 2026 carries the India Post PIN directory with a latitude
and longitude for most post offices. ADR-0019 left those coordinates out: an office point is not a
village or house location, and ADR-0015 keeps coordinates user-entered. Families still had no
practical way to record *where* a place is: the place editor asks for latitude and longitude as
numbers, and the family map (ADR-0017) has no street detail to find a house on.

The product owner decided:

1. India Post is the most reliable public source for post offices, PIN codes and their locality,
   district and state names in India; its details are to be accepted and used.
2. Post-office coordinates are kept.
3. A family member can open a map there and pinpoint their own place, home or house.

## Decision

### 1. India Post details are reference data, shown as India Post's
- The PIN directory keeps every office's own name, type, delivery status, postal district and
  postal state as India Post publishes them, whether or not the district matches LGD (ADR-0019's
  curated aliases still link them where the code is the same).
- In the place editor, a PIN shows its post offices. Choosing one ("Use this post office") fills,
  for the user to review before saving:
  - the locality, from the office name without its office-type suffix (`Rampur B.O` → `Rampur`);
  - the district and state, from LGD when the PIN matched one, otherwise India Post's own names;
  - the source (`geocoding_source`): `India Post: <office>, PIN <pin>`;
  - the map's starting point (§3), when the office has coordinates.
- It never fills an LGD code: a post office is not an LGD unit (ADR-0019 §6 unchanged).

### 2. Post-office coordinates are imported, checked and labelled
- `pincode_office` gains nullable `latitude` and `longitude`. The importer and the workbook
  extractor read them when present; a pair outside India's bounding box (latitude 6–38, longitude
  68–98), a non-number or half a pair is stored as no coordinates and counted in the change report.
- The API returns them on each office. Every interface that shows one calls it the **post office
  location (approximate)**. It is never described as the village or town.
- They are never copied into a family's place without the user's action (§3), and never used to
  infer anything (ADR-0003).

### 3. Pinpointing a place on a street map
- The place editor's coordinates section gains **Find on map**. The map opens at, in order: the
  place's own coordinates; the chosen post office; India.
- The map shows a fixed centre cross. The user pans and zooms (drag, pinch, arrow keys, +/−), or
  taps a point to bring it to the centre, then presses **Use this point**. Latitude and longitude
  are filled (six decimals, ~0.1 m) for review; nothing is saved until the form is saved.
- Precision is proposed from the zoom level: `exact` at street level (zoom ≥ 17), otherwise
  `approximate`. The user can change it. Taking the post-office point unchanged is allowed and is
  always `approximate`, with India Post as the source.
- The number fields stay, for anyone who prefers to type, and as the accessible alternative.
- A family's coordinates keep every ADR-0015 protection: `coordinate_privacy` rounds them for
  viewers below its level, a coarsened view cannot be written back, public pages never get them.
  When a user pins an `exact` point on a home, ancestral house or other dwelling and the place has
  no coordinate privacy, the editor says who will see it and points to the privacy setting (privacy
  managers set it, as today).

### 4. Street-map images: one configurable provider, loaded only after consent
- Tiles come from one provider set at build time: `VITE_MAP_TILE_URL` (default OpenStreetMap's
  standard tiles, `https://tile.openstreetmap.org/{z}/{x}/{y}.png`) and
  `VITE_MAP_TILE_ATTRIBUTION`. `off` removes the map; the number fields remain.
- The provider sees the requesting IP address and the map area being viewed, which on this screen
  is near the family's place. So the map loads nothing until the user has read that notice and
  pressed **Show street map** once in this browser (remembered locally; withdrawable). It loads
  only in the editor, never when anyone merely views a place, a person or the family map.
- No geocoder or place search is called: names, PINs and tree data are never sent to the provider.
- Tile images are requested with `referrerPolicy="strict-origin"`: OpenStreetMap refuses
  requests without a referrer, and this sends only the site's origin, never a page path or tree id.
  Every other request keeps `Referrer-Policy: no-referrer`.
- The CSP's `img-src` allows exactly the provider's origin (`https://tile.openstreetmap.org` by
  default). An operator who changes the provider changes that one line (runbook).
- The map code (Leaflet) is loaded on demand, so pages that do not open the map do not download it.
- Attribution (© OpenStreetMap contributors) is shown on the map, as the provider's licence
  requires. A heavier deployment should use a commercial or self-hosted provider: OpenStreetMap's
  tile usage policy allows only light use.

### 5. Unchanged
- The family map (ADR-0017) stays a projected plot without tiles; its "open in OpenStreetMap" link
  per point stays.
- LGD units still carry no coordinates.

## Consequences
- Families can record where a house or village actually is, starting from a known post office.
- One third party (the tile provider) can see the area a consenting editor looks at. This is
  stated at the point of consent, and an operator can remove it (`off`) or self-host.
- A migration adds two nullable columns to the reference table; the application role still only
  reads it.

## Alternatives considered
- **Keep coordinates out (ADR-0019 as written).** Rejected by the product owner: it left families
  typing decimal degrees.
- **Draw a post office's point as the village's location automatically.** Rejected: a B.O may be in
  the village, a S.O often is not; the family decides.
- **A map without tiles (the ADR-0017 plot) for pinpointing.** Rejected: without streets and
  buildings no one can find a house.
- **Self-hosted tiles only.** Kept as an operator option; too heavy as the default for a pilot.
- **Reverse geocoding the pinned point.** Rejected: it would send the family's point to a service.

## Stress test
1. *Could the post-office point be mistaken for the village?* Every label says "post office
   location (approximate)"; using it unchanged forces `approximate` and India Post as the source.
2. *Does pinpointing a living family's house leak it?* Inside the app, coordinate privacy applies
   as before, and the editor prompts for it on exact home pins. Outside, the tile provider sees an
   IP and an area, only after consent, only in the editor; no family data is sent.
3. *What if the provider is down or blocked?* The map shows that it could not load; the number
   fields and "Use the post office location" still work.
4. *What if India Post coordinates are wrong (swapped, zero, outside India)?* Out-of-box pairs are
   dropped at import and counted; the user sees the map and moves the point.
5. *Does an old browser setting decide for everyone?* Consent is per browser and per user action;
   it can be withdrawn from the map itself.
6. *Keyboard and screen-reader users?* The map is keyboard pannable, the centre point is announced
   with its coordinates, and the number fields remain.
