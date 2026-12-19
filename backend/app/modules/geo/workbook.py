"""Turn the "India — administrative and postal reference" workbook into importable CSV files.

The workbook (``India_States_Districts_Cities_PIN_Coordinates.xlsx``) is a third-party bundle of
an LGD snapshot and an India Post PIN directory mirror. It is not loaded directly: this module
writes the four CSV files that :mod:`app.modules.geo.formats` already recognises, so the usual
staged import, change report, activation and rollback (ADR-0019 §3) stay the only way into the
database, and the operator can read exactly what will be imported.

What is extracted, and what is deliberately left out:

* ``States_UTs`` → ``states.csv``; ``Districts`` → ``districts.csv`` (stage 1; the workbook has no
  sub-districts or villages, so those levels stay empty until LGD's own files are loaded).
* ``Cities_PIN`` → ``urban_bodies.csv`` (stage 2). The sheet repeats an urban body once per PIN;
  it becomes one row per LGD code. A body listed under several districts, or under a district the
  workbook does not list, is placed under its state rather than guessed into one district.
* ``Postal_Locations`` → ``pincodes.csv`` (stage 3): post offices with their postal district and
  state names, and each office's own latitude and longitude (ADR-0038) when they fall inside India;
  a point outside is left blank and reported. PINs and codes stay text.
* The per-PIN representative points in ``Cities_PIN`` are not read: they belong to one post office,
  not to the town.

Rows that cannot be used are left out and listed, with the reason, in ``extract-report.csv``;
``provenance.json`` records the workbook's checksum, its own source notes and the counts.
Nothing here touches the database.
"""

from __future__ import annotations

import csv
import hashlib
import json
import re
import zipfile
from collections import Counter
from collections.abc import Iterator
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from app.modules.geo.formats import clean_code, clean_text, india_point, norm_header

MAX_WORKBOOK_BYTES = 64 * 1024 * 1024
# a zip bomb inflates far beyond its size on disk; the real workbook unpacks to about 90 MB
MAX_UNPACKED_BYTES = 768 * 1024 * 1024
MAX_ZIP_ENTRIES = 200
HEADER_SCAN_ROWS = 12
_PIN = re.compile(r"^[1-9]\d{5}$")
_CODE_SPLIT = re.compile(r"[;,/\s]+")

# sheet -> canonical column -> accepted normalised header spellings
_SHEETS: dict[str, dict[str, tuple[str, ...]]] = {
    "States_UTs": {
        "state_code": ("statelgdcode",),
        "state_name": ("stateunionterritory", "stateut"),
    },
    "Districts": {
        "state_code": ("statelgdcode",),
        "district_code": ("districtlgdcode",),
        "district_name": ("district",),
    },
    "Cities_PIN": {
        "state_code": ("statelgdcode",),
        "district_codes": ("districtlgdcodes", "districtlgdcode"),
        "ulb_code": ("urbanbodylgdcode",),
        "ulb_name": ("cityurbanbody", "urbanbody"),
        "ulb_type": ("urbanbodytype",),
    },
    "Postal_Locations": {
        "state": ("postalstate",),
        "district": ("postaldistrict",),
        "office_name": ("postofficelocality", "postoffice"),
        "pincode": ("pincode",),
        "office_type": ("officetype",),
        "delivery": ("delivery",),
        "circle": ("postalcircle",),
        "region": ("postalregion",),
        "division": ("postaldivision",),
        "latitude": ("latitude",),
        "longitude": ("longitude",),
    },
}
_REQUIRED: dict[str, tuple[str, ...]] = {
    "States_UTs": ("state_code", "state_name"),
    "Districts": ("state_code", "district_code", "district_name"),
    "Cities_PIN": ("state_code", "ulb_code", "ulb_name"),
    "Postal_Locations": ("state", "district", "office_name", "pincode"),
}

# Output headers: spellings the importer's tolerant reader already accepts (geo/formats.py).
STATES_HEADER = ["State Code", "State Name (In English)"]
DISTRICTS_HEADER = ["State Code", "District Code", "District Name (In English)"]
URBAN_HEADER = [
    "State Code",
    "District Code",
    "Local Body Code",
    "Local Body Name (In English)",
    "Local Body Type Name",
]
PIN_HEADER = [
    "Pincode",
    "OfficeName",
    "OfficeType",
    "Delivery",
    "DivisionName",
    "RegionName",
    "CircleName",
    "District",
    "StateName",
    "Latitude",
    "Longitude",
]

OUTPUTS = {
    1: ("states.csv", "districts.csv"),
    2: ("urban_bodies.csv",),
    3: ("pincodes.csv",),
}


class WorkbookError(ValueError):
    """The workbook cannot be used. Nothing was written."""


@dataclass
class Extracted:
    out_dir: Path
    workbook_sha256: str
    files: dict[str, str] = field(default_factory=dict)  # file name -> sha256
    counts: dict[str, int] = field(default_factory=dict)
    adjustments: Counter[str] = field(default_factory=Counter)
    rejected: Counter[str] = field(default_factory=Counter)
    source_notes: dict[str, str] = field(default_factory=dict)


def sha256_of(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def _check_container(path: Path) -> None:
    """Refuse anything that is not a reasonably sized XLSX before an XML parser sees it."""
    size = path.stat().st_size
    if size > MAX_WORKBOOK_BYTES:
        raise WorkbookError(f"{path.name}: {size} bytes is larger than the {MAX_WORKBOOK_BYTES}-byte limit")
    if not zipfile.is_zipfile(path):
        raise WorkbookError(f"{path.name}: not an .xlsx workbook")
    with zipfile.ZipFile(path) as z:
        infos = z.infolist()
        if len(infos) > MAX_ZIP_ENTRIES:
            raise WorkbookError(f"{path.name}: {len(infos)} parts is more than an .xlsx workbook has")
        unpacked = sum(i.file_size for i in infos)
        if unpacked > MAX_UNPACKED_BYTES:
            raise WorkbookError(
                f"{path.name}: unpacks to {unpacked} bytes, over the {MAX_UNPACKED_BYTES}-byte limit"
            )
        names = {i.filename for i in infos}
        if "xl/workbook.xml" not in names:
            raise WorkbookError(f"{path.name}: not an .xlsx workbook (no xl/workbook.xml)")
        if any(n.startswith("xl/vbaProject") or n.endswith(".bin") for n in names):
            raise WorkbookError(f"{path.name}: contains macros or binary parts; refusing it")


def _text(v: Any) -> str:
    """A cell as text. Codes and PINs are text in the workbook; a number that slipped through keeps
    its digits (no float formatting, no lost leading zero beyond what the number already lost)."""
    if v is None:
        return ""
    if isinstance(v, bool):
        return str(v)
    if isinstance(v, int):
        return str(v)
    if isinstance(v, float):
        return str(int(v)) if v.is_integer() else repr(v)
    return str(v)


def _sheet_rows(ws: Any, sheet: str) -> Iterator[tuple[int, dict[str, str]]]:
    """Rows of a sheet as {canonical column: text}, after finding its header row."""
    spec = _SHEETS[sheet]
    cols: dict[str, int] = {}
    rows = ws.iter_rows(values_only=True)
    line = 0
    for row in rows:
        line += 1
        normed = [norm_header(_text(c)) for c in row]
        cols = {}
        for canon, spellings in spec.items():
            for i, h in enumerate(normed):
                if h in spellings:
                    cols[canon] = i
                    break
        if all(c in cols for c in _REQUIRED[sheet]):
            break
        if line >= HEADER_SCAN_ROWS:
            raise WorkbookError(
                f"sheet {sheet}: no recognised header row in the first {HEADER_SCAN_ROWS} rows"
            )
    else:
        raise WorkbookError(f"sheet {sheet}: no recognised header row")
    for row in rows:
        line += 1
        values = {k: _text(row[i]).strip() if i < len(row) else "" for k, i in cols.items()}
        if any(values.values()):
            yield line, values


def _read_me(wb: Any) -> dict[str, str]:
    """The workbook's own topic/details notes (sources, snapshot dates), kept for provenance."""
    if "Read_Me" not in wb.sheetnames:
        return {}
    notes: dict[str, str] = {}
    for row in wb["Read_Me"].iter_rows(values_only=True):
        cells = [_text(c).strip() for c in row if c is not None and _text(c).strip()]
        if len(cells) == 2 and cells[0] != "Topic":
            topic = clean_text(cells[0], what="Read_Me topic", limit=120)
            detail = clean_text(cells[1], what="Read_Me detail", limit=1000)
            if topic and detail:
                notes[topic] = detail
    return notes


class _Report:
    def __init__(self) -> None:
        self.rows: list[dict[str, str]] = []
        self.rejected: Counter[str] = Counter()
        self.adjusted: Counter[str] = Counter()

    def reject(self, sheet: str, line: int, code: str, reason: str) -> None:
        self.rejected[f"{sheet}: {reason}"] += 1
        self.rows.append(
            {"action": "rejected", "sheet": sheet, "row": str(line), "code": code, "reason": reason}
        )

    def adjust(self, sheet: str, line: int, code: str, reason: str) -> None:
        self.adjusted[f"{sheet}: {reason}"] += 1
        self.rows.append(
            {"action": "adjusted", "sheet": sheet, "row": str(line), "code": code, "reason": reason}
        )


def _write(path: Path, header: list[str], rows: list[list[str]]) -> str:
    with path.open("w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(header)
        w.writerows(rows)
    return sha256_of(path)


def extract(path: Path, sha256: str, out_dir: Path) -> Extracted:
    """Check the workbook against ``sha256``, then write the stage CSVs, the report and provenance."""
    import openpyxl  # imported here: only the operator CLI needs it
    from openpyxl.xml import DEFUSEDXML

    if not DEFUSEDXML:  # entity-expansion attacks are blocked only with defusedxml installed
        raise WorkbookError("defusedxml is not installed; refusing to parse a workbook without it")
    if not re.fullmatch(r"[0-9a-fA-F]{64}", sha256 or ""):
        raise WorkbookError("--sha256 must be the workbook's 64-character SHA-256")
    digest = sha256_of(path)
    if digest.lower() != sha256.lower():
        raise WorkbookError(f"{path.name}: checksum {digest} does not match the one given")
    _check_container(path)
    try:
        wb = openpyxl.load_workbook(path, read_only=True, data_only=True)
    except Exception as exc:  # openpyxl raises many types for a damaged file
        raise WorkbookError(f"{path.name}: cannot be read as a workbook ({type(exc).__name__})") from exc
    missing = [s for s in _SHEETS if s not in wb.sheetnames]
    if missing:
        raise WorkbookError(f"{path.name}: missing sheet(s) {', '.join(missing)}; not the expected workbook")

    report = _Report()
    result = Extracted(out_dir=out_dir, workbook_sha256=digest, source_notes=_read_me(wb))

    # ---- stage 1: states and districts
    states: dict[str, str] = {}
    for line, v in _sheet_rows(wb["States_UTs"], "States_UTs"):
        try:
            code = clean_code(v["state_code"], what="state code")
            name = clean_text(v["state_name"], what="state name", required=True) or ""
        except ValueError as exc:
            report.reject("States_UTs", line, v.get("state_code", ""), str(exc))
            continue
        if code in states:
            report.reject("States_UTs", line, code, "state code repeats")
            continue
        states[code] = name
    districts: dict[str, tuple[str, str]] = {}
    for line, v in _sheet_rows(wb["Districts"], "Districts"):
        try:
            st = clean_code(v["state_code"], what="state code")
            code = clean_code(v["district_code"], what="district code")
            name = clean_text(v["district_name"], what="district name", required=True) or ""
        except ValueError as exc:
            report.reject("Districts", line, v.get("district_code", ""), str(exc))
            continue
        if st not in states:
            report.reject("Districts", line, code, f"state {st} is not in States_UTs")
            continue
        if code in districts:
            report.reject("Districts", line, code, "district code repeats")
            continue
        districts[code] = (st, name)

    # ---- stage 2: urban bodies, one row per LGD code
    bodies: dict[str, dict[str, Any]] = {}
    conflicting: set[str] = set()
    for line, v in _sheet_rows(wb["Cities_PIN"], "Cities_PIN"):
        try:
            st = clean_code(v["state_code"], what="state code")
            code = clean_code(v["ulb_code"], what="urban body code")
            name = clean_text(v["ulb_name"], what="urban body name", required=True) or ""
            kind = clean_text(v.get("ulb_type"), what="urban body type", limit=80) or ""
            dcodes = sorted(
                {
                    clean_code(c, what="district code")
                    for c in _CODE_SPLIT.split(v.get("district_codes", ""))
                    if c
                }
            )
        except ValueError as exc:
            report.reject("Cities_PIN", line, v.get("ulb_code", ""), str(exc))
            continue
        if st not in states:
            report.reject("Cities_PIN", line, code, f"state {st} is not in States_UTs")
            continue
        seen = bodies.get(code)
        if seen is None:
            bodies[code] = {"line": line, "state": st, "name": name, "type": kind, "districts": dcodes}
        elif (seen["state"], seen["name"], seen["type"], seen["districts"]) != (st, name, kind, dcodes):
            conflicting.add(code)
            report.reject(
                "Cities_PIN", line, code, "the same urban body code is listed with different details"
            )
    urban_rows: list[list[str]] = []
    for code, b in bodies.items():
        if code in conflicting:
            continue
        district = ""
        if len(b["districts"]) == 1 and districts.get(b["districts"][0], ("",))[0] == b["state"]:
            district = b["districts"][0]
        elif len(b["districts"]) > 1:
            report.adjust(
                "Cities_PIN", b["line"], code, "listed in several districts; placed under its state"
            )
        elif b["districts"]:
            report.adjust(
                "Cities_PIN",
                b["line"],
                code,
                "district not in Districts for this state; placed under its state",
            )
        urban_rows.append([b["state"], district, code, b["name"], b["type"]])

    # ---- stage 3: post offices (names only; coordinates are not extracted)
    pin_rows: list[list[str]] = []
    for line, v in _sheet_rows(wb["Postal_Locations"], "Postal_Locations"):
        pin = v.get("pincode", "")
        if not _PIN.match(pin):
            report.reject("Postal_Locations", line, pin[:20], "PIN must be six digits not starting with 0")
            continue
        try:
            row = [
                pin,
                clean_text(v["office_name"], what="office name", required=True) or "",
                clean_text(v.get("office_type"), what="office type", limit=20) or "",
                clean_text(v.get("delivery"), what="delivery", limit=40) or "",
                clean_text(v.get("division"), what="division", limit=120) or "",
                clean_text(v.get("region"), what="region", limit=120) or "",
                clean_text(v.get("circle"), what="circle", limit=120) or "",
                clean_text(v["district"], what="district", required=True, limit=120) or "",
                clean_text(v["state"], what="state", required=True, limit=120) or "",
            ]
        except ValueError as exc:
            report.reject("Postal_Locations", line, pin, str(exc))
            continue
        lat, lng, dropped = india_point(v.get("latitude"), v.get("longitude"))
        if dropped:
            report.adjust("Postal_Locations", line, pin, "coordinates not a point inside India; left blank")
        row += [f"{lat:.6f}" if lat is not None else "", f"{lng:.6f}" if lng is not None else ""]
        pin_rows.append(row)
    wb.close()

    out_dir.mkdir(parents=True, exist_ok=True)
    result.files["states.csv"] = _write(
        out_dir / "states.csv", STATES_HEADER, [[c, n] for c, n in states.items()]
    )
    result.files["districts.csv"] = _write(
        out_dir / "districts.csv", DISTRICTS_HEADER, [[st, c, n] for c, (st, n) in districts.items()]
    )
    result.files["urban_bodies.csv"] = _write(out_dir / "urban_bodies.csv", URBAN_HEADER, urban_rows)
    result.files["pincodes.csv"] = _write(out_dir / "pincodes.csv", PIN_HEADER, pin_rows)
    with (out_dir / "extract-report.csv").open("w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=["action", "sheet", "row", "code", "reason"])
        w.writeheader()
        w.writerows(report.rows)
    result.counts = {
        "states": len(states),
        "districts": len(districts),
        "urban_bodies": len(urban_rows),
        "post_offices": len(pin_rows),
    }
    result.adjustments = report.adjusted
    result.rejected = report.rejected
    provenance = {
        "workbook": path.name,
        "workbook_sha256": digest,
        "files": result.files,
        "counts": result.counts,
        "adjusted": dict(report.adjusted),
        "rejected": dict(report.rejected),
        "coordinates": (
            "post offices' own points from Postal_Locations, inside India's bounds (ADR-0038); "
            "approximate and unverified; Cities_PIN points not read"
        ),
        "workbook_notes": result.source_notes,
    }
    (out_dir / "provenance.json").write_text(
        json.dumps(provenance, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    return result
