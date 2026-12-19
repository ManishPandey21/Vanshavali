# Runbook: Indian geography reference data (LGD, India Post)

Decision: [ADR-0019](../architecture/adr/0019-india-geography-reference-lgd.md). Code:
`backend/app/modules/geo`, CLI `python -m app.cli.geo`.

The place cascade (State → District → Sub-district → Village/Town, village search, PIN suggestions)
reads **reference data that an operator loads by hand**. The application never downloads anything,
and it can only read these tables (the app role has `SELECT` only). Until a snapshot is active, the
`/geo` endpoints answer 404 and the UI keeps its free-text place fields.

## 1. Get the files

Download on a workstation, not on the server:

| Stage | Source | Files (CSV) |
|---|---|---|
| 1 | Local Government Directory (lgdirectory.gov.in → Download Directory) | States, Districts, Sub-districts |
| 2 | the same, per state | Villages of the state; Urban Local Bodies of the state |
| 3 | data.gov.in, "All India Pincode Directory" (India Post) | the national CSV |

Both are published under the Government Open Data Licence – India (GODL-India). Note the source URL
and download date for each file, and record its checksum:

```bash
sha256sum states.csv districts.csv subdistricts.csv
```

The importer matches column headers tolerantly (case, spacing and punctuation are ignored, and
title lines above the header are skipped). It refuses a file it does not recognise rather than
guessing; if LGD changes its layout, add the new header spelling to `geo/formats.py` by code review.
Merges and splits are not in the plain downloads: when LGD's change reports list them, prepare a
small `successors.csv` (`level,lgd_code,successor_codes`, codes separated by `;`) and pass it with
the stage it belongs to.

### From the administrative and postal reference workbook

A reviewed XLSX bundle (`India_States_Districts_Cities_PIN_Coordinates.xlsx`) carries an LGD
snapshot of states, districts and urban bodies, and a mirror of the India Post PIN directory. It has
no sub-districts or villages: load those from LGD later, as stage 1 and 2 of a newer snapshot.
Convert it on a workstation first; nothing touches the database:

```bash
sha256sum India_States_Districts_Cities_PIN_Coordinates.xlsx
uv run python -m app.cli.geo extract-workbook --file India_States_Districts_Cities_PIN_Coordinates.xlsx \
  --sha256 <hex> --out wb-out/
```

It refuses a workbook whose checksum differs, that is not a plain `.xlsx` (macro or binary parts, too
many parts, unpacking to more than 768 MB), or that lacks the `States_UTs`, `Districts`,
`Cities_PIN` and `Postal_Locations` sheets. It writes `states.csv`, `districts.csv`,
`urban_bodies.csv` and `pincodes.csv`, prints the import commands with each file's checksum, and
leaves two files to read before importing:

- `extract-report.csv`: rows left out (a PIN that is not six digits, an urban body code listed with
  different details) and rows adjusted (an urban body listed under several districts is placed
  under its state);
- `provenance.json`: the checksums, counts and the workbook's own *Read_Me* source notes.

Post-office coordinates are extracted (ADR-0038): a pair is kept only when both values parse and
fall inside India, otherwise it is left blank and listed under adjustments in `extract-report.csv`;
the per-PIN points in `Cities_PIN` are not read. The data comes through public mirrors, not from LGD
and India Post directly: confirm the mirror against the official publication before a production
load, and pass the mirror's address as `--source-url` (stage 1 and 2: the LGD catalogue; stage 3:
the PIN mirror). The December 2026 workbook imported as 36 states, 790 districts, 5,050 urban
bodies and 157,046 post offices; with the curated district aliases, 327 offices (districts whose
territory was redrawn) match no LGD district, which is expected.

**District spellings.** India Post keeps older or different district names (Cuttack for LGD's
Kataka). Stage 3's change report lists each unmatched `district, state`. When the label is the same
district under another spelling or a rename *with the same LGD code*, add it to
`backend/app/modules/geo/aliases.json` (level, code, name, source) by code review; never add one for
a district whose territory was redrawn. Aliases load at the end of every import, so re-run stage 3
into a fresh snapshot (or `discard` and re-import) to use new ones.

## 2. Stage a snapshot

Snapshots are named `YYYY-MM` (the LGD download month). Run every stage into the same snapshot,
as the schema owner (the migrate service's database URL), from `backend/`:

```bash
uv run python -m app.cli.geo import --stage 1 --snapshot 2027-02 \
  --file states.csv --sha256 <hex> --file districts.csv --sha256 <hex> \
  --file subdistricts.csv --sha256 <hex> \
  --source-url https://lgdirectory.gov.in/ --downloaded 2027-02-03 --operator "<your name>"
```

```bash
uv run python -m app.cli.geo import --stage 2 --state 9 --snapshot 2027-02 \
  --file villages_9.csv --sha256 <hex> --file ulb_9.csv --sha256 <hex> --operator "<your name>"
```

```bash
uv run python -m app.cli.geo import --stage 3 --snapshot 2027-02 \
  --file pincodes.csv --sha256 <hex> --operator "<your name>"
```

Each import is checked as a whole: one bad row (unknown parent, repeated code, control character,
over-long name, wrong checksum) refuses the file and writes nothing. Only the newest snapshot can
be imported into, and each scope (a level nationally, or a level in one state) only once.

## 3. Review the change report

Every import writes `geo-reports/geo-changes-<snapshot>-stage<n>[-state<code>].csv` and prints a
summary per level: `new`, `renamed`, `moved`, `changed`, `retired`, `merged`, `split`,
`unchanged`; for PIN offices also `unmatched_district` and `duplicates`. Check:

- renames and moves look like real LGD changes (e.g. Allahabad → Prayagraj);
- retirements have successors where LGD records them;
- PIN offices whose district could not be matched (`pin_district_unmatched`): usually a district
  renamed in LGD and not yet in India Post's file. Add a curated alias
  (`geo/aliases.json`, by code review) if it is a lasting spelling difference.

## 4. Activate (and roll back)

```bash
uv run python -m app.cli.geo activate 2027-02 --operator "<your name>"
```

Activation is refused when more than 5% of a scope's units would retire at once. Read the report,
then pass `--accept-large-change` if it is genuine. Activation is written to the audit log
(`geo.snapshot.activated`). Users see the new data immediately (responses carry the snapshot id,
so cached answers revalidate).

Rollback is activating the previous snapshot:

```bash
uv run python -m app.cli.geo activate 2026-11 --operator "<your name>"
```

To throw away a staged or rolled-back snapshot (only the newest, never the active one, and never
one that tree places were linked under):

```bash
uv run python -m app.cli.geo discard 2027-02 --operator "<your name>"
```

`uv run python -m app.cli.geo status` lists snapshots, their status and what each imported.

## 5. What families see

Tree places linked to an LGD code are **never rewritten**. When the active snapshot renames, moves
or retires a linked unit (or renames its district), the place shows a note such as "LGD now lists
this village under Prayagraj, Uttar Pradesh (since 2027-02)", with a button to update the place;
nothing changes until the user does.

**Street map (ADR-0038).** The place editor's "Find on map" uses web map tiles, chosen at build
time: `VITE_MAP_TILE_URL` (https, with `{z}/{x}/{y}`; default OpenStreetMap; `off` hides the map)
and `VITE_MAP_TILE_ATTRIBUTION`. Changing the host also means changing the `img-src` entry in
`frontend/nginx-security-headers.conf`. OpenStreetMap's tile usage policy allows light use only;
for a busy pilot use a commercial or self-hosted provider.

## 6. Switching it off

Set `VSH_GEO_ENABLED=false` and restart the API: `/geo/*` answers 404 and the UI falls back to
free-text place fields. Existing links stay on the places. Same rollback pattern as master data
(ADR-0018).

## 7. Cadence, backups and size

- **Cadence:** quarterly LGD snapshots; PIN data when India Post publishes.
- **Backups:** the tables are in the normal PostgreSQL backup (backup drill). They can also be
  rebuilt from the recorded files: each snapshot stores file names, checksums, source URL and
  download date.
- **Size and speed:** the ADR's targets are cascade children p95 < 50 ms, name search p95 < 150 ms
  and importing the largest state in < 5 min, with an estimated 300–500 MB. A synthetic national-scale
  run met all of them: children 5.9 ms, search 79–88 ms, largest state 14 s, 382 MB
  ([performance.md](performance.md)). Repeat it on the pilot VM before go-live, into a scratch
  database whose name ends in `_bench`:
  `uv run python -m app.cli.geo_benchmark --database-url postgresql+psycopg://…/vsh_geo_bench`.
- **Re-import speed:** re-importing all 157,126 offices into a new snapshot when every row changed
  (adding coordinates) took 21 s for the close-and-insert step on the build container.

## 8. Never in production

`python -m app.cli.geo load-test-fixture` loads the **synthetic** test fixture
(`backend/tests/fixtures/geo`). It is refused when `VSH_ENV=production`.
