"""The administrative and postal reference workbook → importable CSVs → staged import (ADR-0019).

The workbook is built here, synthetically, with the real one's quirks: title rows above the
header, codes stored as text, an urban body repeated once per PIN, a body listed under two
districts, a post office with a bad PIN, and a postal district label (CUTTACK) that LGD spells
differently (Kataka) and that only the curated alias file links.
"""

from __future__ import annotations

import csv
import json
import zipfile
from pathlib import Path
from typing import Any

import pytest
from openpyxl import Workbook

from app.modules.geo import importer
from app.modules.geo.formats import india_point
from app.modules.geo.workbook import WorkbookError, extract, sha256_of
from tests.conftest import ApiClient, owner_session

ALIASES = Path(importer.__file__).parent / "aliases.json"


def build(
    path: Path, *, drop: str | None = None, extra_rows: dict[str, list[list[Any]]] | None = None
) -> Path:
    wb = Workbook()
    wb.remove(wb.active)
    sheets: dict[str, list[list[Any]]] = {
        "Read_Me": [
            ["India administrative and postal reference"],
            ["Topic", "Details"],
            ["Administrative snapshot", "8 December 2026; third-party redistribution of LGD data."],
        ],
        "States_UTs": [
            ["States and union territories"],
            [],
            ["S.No.", "State LGD code", "State/Union Territory"],
            [1, "9", "Uttar Pradesh"],
            [2, "21", "Odisha"],
        ],
        "Districts": [
            ["Districts"],
            ["State LGD code", "State/Union Territory", "District LGD code", "District"],
            ["9", "Uttar Pradesh", "9901", "Prayagraj"],
            ["9", "Uttar Pradesh", "9902", "Pratapgarh"],
            ["21", "Odisha", "350", "Kataka"],
        ],
        "Cities_PIN": [
            ["Cities and PIN codes"],
            [
                "State LGD code",
                "District LGD codes",
                "Urban body LGD code",
                "City/Urban body",
                "Urban body type",
                "PIN code",
                "Latitude",
                "Longitude",
            ],
            ["9", "9901", "800001", "Prayagraj", "Municipal Corporation", "211001", 25.4, 81.8],
            ["9", "9901", "800001", "Prayagraj", "Municipal Corporation", "211002", 25.4, 81.8],
            ["9", "9901; 9902", "800002", "Lalgopalganj", "Nagar Panchayat", "", None, None],
            ["21", "350", "250501", "Kataka", "Municipal Corporation", "753001", 20.5, 85.9],
        ],
        "Postal_Locations": [
            ["Post offices"],
            [
                "Postal circle",
                "Postal region",
                "Postal division",
                "Post office/locality",
                "PIN code",
                "Office type",
                "Delivery",
                "Postal district",
                "Postal state",
                "Latitude",
                "Longitude",
            ],
            [
                "UP",
                "Allahabad",
                "Allahabad",
                "Phulpur S.O",
                "212402",
                "SO",
                "Delivery",
                "PRAYAGRAJ",
                "UTTAR PRADESH",
                25.5,
                82.0,
            ],
            [
                "Odisha",
                "Cuttack",
                "Cuttack",
                "Bajrakabari Road S.O",
                "753001",
                "PO",
                "Non Delivery",
                "CUTTACK",
                "ODISHA",
                20.468512,
                85.879001,
            ],
            # latitude and longitude swapped: not a point in India, so left blank and reported
            [
                "UP",
                "Allahabad",
                "Allahabad",
                "Swapped B.O",
                "212402",
                "BO",
                "Delivery",
                "PRAYAGRAJ",
                "UTTAR PRADESH",
                82.0,
                25.5,
            ],
            [
                "UP",
                "Allahabad",
                "Allahabad",
                "Nowhere B.O",
                "012345",
                "BO",
                "Delivery",
                "PRAYAGRAJ",
                "UTTAR PRADESH",
                None,
                None,
            ],
        ],
    }
    for name, rows in sheets.items():
        if name == drop:
            continue
        ws = wb.create_sheet(name)
        for r in rows + (extra_rows or {}).get(name, []):
            ws.append(r)
    wb.save(path)
    return path


def rows(p: Path) -> list[dict[str, str]]:
    with p.open(encoding="utf-8", newline="") as f:
        return list(csv.DictReader(f))


def test_the_workbook_becomes_reviewable_csvs_with_post_office_points_only(tmp_path: Path) -> None:
    wb = build(tmp_path / "wb.xlsx")
    out = tmp_path / "out"
    r = extract(wb, sha256_of(wb), out)

    assert r.counts == {"states": 2, "districts": 3, "urban_bodies": 3, "post_offices": 3}
    assert rows(out / "states.csv")[1] == {"State Code": "21", "State Name (In English)": "Odisha"}
    bodies = {b["Local Body Code"]: b for b in rows(out / "urban_bodies.csv")}
    # one row per LGD code, although the sheet repeats Prayagraj once per PIN
    assert bodies["800001"]["District Code"] == "9901"
    assert bodies["800001"]["Local Body Type Name"] == "Municipal Corporation"
    # listed under two districts: placed under its state, not guessed into one
    assert bodies["800002"]["District Code"] == ""
    assert r.adjustments == {
        "Cities_PIN: listed in several districts; placed under its state": 1,
        "Postal_Locations: coordinates not a point inside India; left blank": 1,
    }
    # a PIN with a leading zero is not a PIN; reported, not imported
    assert r.rejected == {"Postal_Locations: PIN must be six digits not starting with 0": 1}
    report = rows(out / "extract-report.csv")
    assert {(x["action"], x["code"]) for x in report} == {
        ("adjusted", "800002"),
        ("adjusted", "212402"),
        ("rejected", "012345"),
    }

    pins = rows(out / "pincodes.csv")
    assert pins[1]["Pincode"] == "753001" and pins[1]["District"] == "CUTTACK"
    everything = "".join(p.read_text(encoding="utf-8") for p in out.glob("*.csv"))
    # each post office keeps its own point (ADR-0038); the town's representative point is not read
    assert (pins[1]["Latitude"], pins[1]["Longitude"]) == ("20.468512", "85.879001")
    assert (pins[2]["Latitude"], pins[2]["Longitude"]) == ("", "")
    assert "85.9" not in everything and "Latitude" not in (out / "urban_bodies.csv").read_text(
        encoding="utf-8"
    )

    prov = json.loads((out / "provenance.json").read_text(encoding="utf-8"))
    assert prov["workbook_sha256"] == sha256_of(wb)
    assert prov["files"]["pincodes.csv"] == sha256_of(out / "pincodes.csv")
    assert prov["workbook_notes"]["Administrative snapshot"].startswith("8 December 2026")
    assert "ADR-0038" in prov["coordinates"]


def test_extracted_files_import_and_answer_search_and_pin(owner: ApiClient, tmp_path: Path) -> None:
    wb = build(tmp_path / "wb.xlsx")
    out = tmp_path / "out"
    extract(wb, sha256_of(wb), out)

    def files(stage: int) -> list[tuple[Path, str]]:
        names = {1: ("states.csv", "districts.csv"), 2: ("urban_bodies.csv",), 3: ("pincodes.csv",)}[stage]
        return [(out / n, sha256_of(out / n)) for n in names]

    with owner_session() as db:
        for stage in (1, 2, 3):
            importer.import_files(db, stage=stage, snapshot="2026-12", files=files(stage), operator="op")
        importer.activate(db, "2026-12", operator="op")
        db.commit()

    towns = owner.get(
        "/geo/units", params={"level": "urban_body", "parent": "9901", "parent_level": "district"}
    )
    assert [u["name_en"] for u in towns.json()["items"]] == ["Prayagraj"]
    under_state = owner.get(
        "/geo/units", params={"level": "urban_body", "parent": "9", "parent_level": "state"}
    )
    assert "Lalgopalganj" in [u["name_en"] for u in under_state.json()["items"]]
    # the postal district label CUTTACK reaches LGD's Kataka only through the curated alias
    pin = owner.get("/geo/pincodes/753001").json()
    assert [(d["name_en"], d["lgd_code"]) for d in pin["districts"]] == [("Kataka", "350")]
    assert pin["offices"][0]["district_lgd_code"] == "350"
    # the office's own approximate point, for the family to start pinpointing from
    assert (pin["offices"][0]["latitude"], pin["offices"][0]["longitude"]) == (20.468512, 85.879001)
    offices = {o["office_name"]: o for o in owner.get("/geo/pincodes/212402").json()["offices"]}
    assert offices["Phulpur S.O"]["latitude"] == 25.5 and offices["Swapped B.O"]["latitude"] is None
    # and a family's everyday name for the city finds its district
    hits = owner.get("/geo/units", params={"q": "Cuttack"}).json()["items"]
    assert hits[0]["name_en"] == "Kataka" and hits[0]["level"] == "district"
    assert hits[0]["match"] == {"reason": "alias", "text": "Cuttack"}


@pytest.mark.parametrize(
    ("damage", "message"),
    [
        ("checksum", "does not match"),
        ("not_zip", "not an .xlsx workbook"),
        ("macro", "macros"),
        ("missing_sheet", "missing sheet(s) Districts"),
        ("no_header", "no recognised header row"),
    ],
)
def test_a_wrong_or_unsafe_workbook_is_refused_and_writes_nothing(
    tmp_path: Path, damage: str, message: str
) -> None:
    wb = tmp_path / "wb.xlsx"
    if damage == "not_zip":
        wb.write_text("State Code,State Name\n9,Uttar Pradesh\n", encoding="utf-8")
    elif damage == "missing_sheet":
        build(wb, drop="Districts")
    elif damage == "no_header":
        build(wb, drop="States_UTs")
        from openpyxl import load_workbook

        book = load_workbook(wb)
        ws = book.create_sheet("States_UTs")
        for i in range(15):
            ws.append([f"title {i}"])
        book.save(wb)
    else:
        build(wb)
        if damage == "macro":
            with zipfile.ZipFile(wb, "a") as z:
                z.writestr("xl/vbaProject.bin", b"\x00" * 16)
    digest = "0" * 64 if damage == "checksum" else sha256_of(wb)
    out = tmp_path / "out"
    with pytest.raises(WorkbookError, match=message.replace("(", r"\(").replace(")", r"\)")):
        extract(wb, digest, out)
    assert not out.exists()


def test_curated_aliases_are_reviewed_entries_for_one_code_each() -> None:
    raw = json.loads(ALIASES.read_text(encoding="utf-8"))
    seen: dict[str, str] = {}
    for e in raw["entries"]:
        assert set(e) == {"level", "lgd_code", "name", "source"}, e
        assert e["level"] == "district" and e["lgd_code"].isdigit() and e["source"].strip()
        key = e["name"].casefold()
        # within one state an alias names one district; the same word in two states is fine
        # (Aurangabad, Bihar is a district of its own), so only exact repeats are refused here
        assert seen.get(key) in (None, e["lgd_code"]), f"{e['name']} names two codes"
        seen[key] = e["lgd_code"]
    # districts whose territory was redrawn are left out on purpose: a rename alias would mislead
    assert not {"Warangal Rural", "Warangal Urban", "Shahdara"} & {e["name"] for e in raw["entries"]}


@pytest.mark.parametrize(
    ("lat", "lng", "expected"),
    [
        ("25.4358", "81.8463", (25.4358, 81.8463, False)),
        (" 20.4685121 ", "85.8790019", (20.468512, 85.879002, False)),  # six decimals (~0.1 m)
        ("", "", (None, None, False)),
        ("NA", "na", (None, None, False)),  # India Post's own "not available"
        ("81.8", "25.4", (None, None, True)),  # swapped
        ("0", "0", (None, None, True)),
        ("25.4", "", (None, None, True)),  # half a pair
        ("nan", "81.8", (None, None, True)),
        ("inf", "81.8", (None, None, True)),
        ("25.4N", "81.8E", (None, None, True)),
    ],
)
def test_post_office_points_must_be_inside_india(lat: str, lng: str, expected: tuple[Any, Any, bool]) -> None:
    assert india_point(lat, lng) == expected
