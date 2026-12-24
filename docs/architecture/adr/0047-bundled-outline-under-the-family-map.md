# ADR-0047: State outlines and rivers under the family map, bundled with the app

- Status: Accepted · Date: 2026-12-24
- Amends: ADR-0017 ("Maps without third parties": a projected plot with a graticule)
- Relates to: ADR-0015 (geotags, coordinate privacy), ADR-0038 (the opt-in street map for
  pinpointing one place, unchanged)

## Context

The family map drew dots, migration lines and a latitude grid on an empty background. It kept its
promise (no map tiles, so no outside company learns which villages a family looks at), but nobody
could tell where the dots were (UX audit, observation B9).

## Decision

1. **Outlines are data in the app, not tiles.** `frontend/src/lib/geoOutline.data.json` (under
   200 kB, about 60 kB compressed) is a chunk of its own, fetched from the app's own origin only
   when a map is drawn. Every `MapPreview` uses it: the family map, a person's Charts tab and the
   Places page. The Content-Security-Policy does not change. If the chunk cannot load, the map
   still works, on the plain grid.
2. **What is drawn:** the coast of the world between 56° S and 70° N, India's 36 states and union
   territories, India's external boundary, and 26 rivers. No boundary of any other country is
   drawn. State names appear when the state is wide enough on screen to hold its name; river names
   appear on a closer map. A name never covers a family's place or another name.
3. **India's external boundary is the one the Survey of India depicts.** Natural Earth's default
   boundary is not, so Natural Earth supplies only coast and rivers. States and the boundary come
   from DataMeet, whose outline has all of Jammu & Kashmir and Ladakh, with Pakistan-occupied
   Kashmir, Gilgit, the Shaksgam valley, the Siachen glacier and Aksai Chin, and all of Arunachal
   Pradesh. This is checked twice, on named places: the build script refuses to write an outline
   that fails, and `geoOutline.test.ts` tests the file that ships. The outline's area is 3.276 million
   km², against the official 3.287 million km² (0.3 % less, from simplification).
4. **The country is never cut off.** When a family's places in India are more than about 12° apart
   the map shows all of India. A single village is shown with at least 4° around it. A place abroad
   is shown on its own coast.
5. **Decorative for assistive technology.** The outline is `aria-hidden`; every place is still a
   labelled button and a row in the table. The drawing is now a `group`, not an `img`, because an
   image may not contain buttons.
6. **Downloads.** The family map gains PNG, SVG and print. The outline uses fixed colours, never
   theme variables, so a file looks like the screen. The licence's credit is written into the file.
   A download holds only the points the viewer already sees, rounded where they are rounded.

## Sources and licences

| Layer | Source (pinned commit) | Licence |
|---|---|---|
| States, union territories, external boundary | [DataMeet `maps`, `States/Admin2`](https://github.com/datameet/maps/tree/b3fbbde595310b397a55d718e0958ce249a4fa1f/States) | CC BY 4.0 (repository README; its LICENSE file is MIT). Credited under every map and in every download |
| Coast and land | [Natural Earth 1:50m `land`](https://github.com/nvkelso/natural-earth-vector/tree/ca96624a56bd078437bca8184e78163e5039ad19) | Public domain |
| Rivers | Natural Earth 1:10m `rivers_lake_centerlines`, same commit | Public domain |

Changes made: simplified (states to about 1.4 km, rivers 3 km, land 9 km), small coastal islands
dropped (Lakshadweep and Diu kept), rounded to a grid, state codes and river keys added.
Rebuild with `cd frontend && node scripts/build-family-map.mjs` (needs network access; runs a pinned
mapshaper through npx; not part of `npm run build`).

**Caveat: simplified, not for legal use.** The outline is for finding one's bearings. It is not an
official Survey of India map, has not been certified by the Survey of India, and must not be used to
decide a boundary. State borders are as DataMeet records them; later changes need a rebuild.

**Open point for the owner, before production.** ADR-0017 left boundaries out because drawing
India's external boundary has legal requirements. Publishing a map that does not conform to the Survey
of India's is an offence (Criminal Law Amendment Act 1961), and the 2021 national geospatial guidelines
name the Survey of India's own published maps or digital boundary data as the standard for political
maps. This outline was checked against that depiction on named places and area, but it was not made
from the Survey's own file, which could not be reached while building. Compare it with the Survey's
published political map, or swap in the Survey's boundary file (only the `Admin2` source in the
script changes), and take legal advice.

## Alternatives considered

- **Map tiles.** Rejected for this map: a tile provider would learn where every family's villages
  are. The street map of ADR-0038 stays opt-in and for one place at a time.
- **Natural Earth's India point-of-view countries file.** Has the right external boundary but no
  states, and would need joining to a second dataset's edges.
- **District boundaries.** Too large, and they change often.

## Consequences

- No personal data, API, database or permission changes.
- New states or renamed ones need a rebuild and a translation (`familyMap.state`); a test fails if
  a name is missing.
