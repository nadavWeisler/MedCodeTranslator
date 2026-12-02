#!/usr/bin/env python3
"""Import the official CMS FY2018 ICD-10-CM General Equivalence Mappings.

Replaces the previous 64-row agent-authored sample in
``data/vocabularies/icd9_to_icd10_gem.json`` with the diagnosis GEMs from:

  https://www.cms.gov/Medicare/Coding/ICD10/Downloads/2018-ICD-10-CM-General-Equivalence-Mappings.zip

Both official directions are stored (I9→I10 and I10→I9). They are not inverses
of each other. No-map rows (flag 2 = 1, target NoDx) are omitted. By default
every usable official row is shipped, including FY2018 targets that are absent
from the bundled vocabularies. Those targets are shown and cannot be opened.
Pass ``--filter-to-vocab`` to drop them instead. The archived official zip is
left complete.

This script does not invent mappings. It does not include SNOMED CT or ATC
crosswalks.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import sys
import zipfile
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_ZIP = (
    ROOT
    / "data"
    / "vocabularies"
    / "sources"
    / "2018-ICD-10-CM-General-Equivalence-Mappings.zip"
)
DEFAULT_OUT = ROOT / "data" / "vocabularies" / "icd9_to_icd10_gem.json"
DEFAULT_ICD9 = ROOT / "data" / "vocabularies" / "icd9.json"
DEFAULT_ICD10 = ROOT / "data" / "vocabularies" / "icd10.json"
DEFAULT_METADATA = ROOT / "data" / "vocabularies" / "source-metadata.json"
CMS_GEM_URL = (
    "https://www.cms.gov/Medicare/Coding/ICD10/Downloads/"
    "2018-ICD-10-CM-General-Equivalence-Mappings.zip"
)
CMS_GEM_PAGE = "https://www.cms.gov/medicare/coding-billing/icd-10-codes/2018-icd-10-cm-gem"
PROVENANCE_KEY = "cms-icd10cm-gem-2018"
I9_FILE = "2018_I9gem.txt"
I10_FILE = "2018_I10gem.txt"


def utc_now() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


def add_icd_decimal(code: str, *, min_prefix: int = 3) -> str:
    """Insert the conventional decimal in an undotted ICD diagnosis code.

    ICD-9-CM and ICD-10-CM diagnosis codes are stored in the official GEM
    files without a decimal. The app vocabularies use dotted form
    (``250.00``, ``E11.9``, ``I10``). Codes of length <= 3 have no decimal.
    """
    raw = code.strip()
    if not raw or raw.lower() == "nodx" or "nodx" in raw.lower():
        return raw
    if "." in raw:
        return raw
    if len(raw) <= min_prefix:
        return raw
    return f"{raw[:min_prefix]}.{raw[min_prefix:]}"


def parse_flags(flags: str) -> dict[str, str | bool]:
    padded = (flags or "").strip().ljust(5, "0")[:5]
    return {
        "approximate": padded[0] == "1",
        "no_map": padded[1] == "1",
        "combination": padded[2] == "1",
        "scenario": padded[3],
        "choice": padded[4],
        "flags": padded,
    }


def parse_gem_text(raw: str, direction: str) -> list[dict]:
    """Parse a CMS diagnosis GEM text file (space-delimited source, target, flags)."""
    rows: list[dict] = []
    for line_no, line in enumerate(raw.splitlines(), 1):
        stripped = line.strip()
        if not stripped:
            continue
        parts = stripped.split()
        if len(parts) < 3:
            raise ValueError(f"{direction} line {line_no} is not source/target/flags: {line!r}")
        source, target, flags = parts[0], parts[1], parts[2]
        parsed_flags = parse_flags(flags)
        # ICD-9-CM in this repo is stored without a decimal (0010, 25000).
        # ICD-10-CM is stored with a decimal (A00.0, E11.9). Match those forms
        # so SQLite joins onto the bundled vocabularies succeed.
        if direction == "i9_to_i10":
            icd9_code = source.strip().upper()
            icd10_code = add_icd_decimal(target.upper())
        elif direction == "i10_to_i9":
            icd10_code = add_icd_decimal(source.upper())
            icd9_code = target.strip().upper()
        else:
            raise ValueError(f"Unknown direction: {direction}")
        rows.append(
            {
                "direction": direction,
                "icd9_code": icd9_code,
                "icd10_code": icd10_code,
                **parsed_flags,
            }
        )
    return rows


def load_gems_from_zip(zip_path: Path) -> tuple[list[dict], list[dict]]:
    with zipfile.ZipFile(zip_path) as zf:
        names = set(zf.namelist())
        missing = {I9_FILE, I10_FILE} - names
        if missing:
            raise FileNotFoundError(f"{zip_path} is missing {sorted(missing)}; contains {sorted(names)}")
        i9 = parse_gem_text(zf.read(I9_FILE).decode("latin-1"), "i9_to_i10")
        i10 = parse_gem_text(zf.read(I10_FILE).decode("latin-1"), "i10_to_i9")
    return i9, i10


def assign_cardinality(rows: list[dict]) -> list[dict]:
    """Compute pair cardinality within one official direction, ignoring no-map rows."""
    usable = [row for row in rows if not row["no_map"]]
    from_key = "icd9_code" if (usable and usable[0]["direction"] == "i9_to_i10") else "icd10_code"
    to_key = "icd10_code" if from_key == "icd9_code" else "icd9_code"
    from_counts = Counter(row[from_key] for row in usable)
    to_counts = Counter(row[to_key] for row in usable)
    out: list[dict] = []
    for row in usable:
        from_count = from_counts[row[from_key]]
        to_count = to_counts[row[to_key]]
        # from_count is rows that share this source. One source with several
        # targets is 1:many. to_count is rows that share this target. Several
        # sources for one target is many:1.
        if from_count == 1 and to_count == 1:
            cardinality = "1:1"
        elif from_count > 1 and to_count == 1:
            cardinality = "1:many"
        elif from_count == 1 and to_count > 1:
            cardinality = "many:1"
        else:
            cardinality = "many:many"
        item = {
            "direction": row["direction"],
            "icd9_code": row["icd9_code"],
            "icd10_code": row["icd10_code"],
            "cardinality": cardinality,
            "is_one_to_one": cardinality == "1:1",
            "is_one_to_many": cardinality == "1:many",
            "is_many_to_one": cardinality == "many:1",
            "approximate": row["approximate"],
            "combination": row["combination"],
        }
        if row["combination"]:
            item["scenario"] = row["scenario"]
            item["choice"] = row["choice"]
        out.append(item)
    return out


def load_code_set(path: Path) -> set[str]:
    data = json.loads(path.read_text(encoding="utf-8"))
    return {str(item.get("code", "")).strip() for item in data if item.get("code")}


def filter_to_vocab(rows: list[dict], icd9: set[str], icd10: set[str]) -> tuple[list[dict], int]:
    kept = [row for row in rows if row["icd9_code"] in icd9 and row["icd10_code"] in icd10]
    return kept, len(rows) - len(kept)



def flags_token(row: dict) -> str:
    token = ""
    if row["approximate"]:
        token += "A"
    if row["combination"]:
        token += "C"
    return token


def compact_row(row: dict) -> list:
    item = [row["direction"], row["icd9_code"], row["icd10_code"], row["cardinality"], flags_token(row)]
    if row["combination"]:
        item.extend([str(row.get("scenario", "0")), str(row.get("choice", "0"))])
    return item


def compact_payload(rows: list[dict], *, sha256: str, retrieved_at: str) -> dict:
    return {
        "format": "cms-gem-v1",
        "source": CMS_GEM_URL,
        "dataset_version": "FY2018 ICD-10-CM General Equivalence Mappings (diagnosis)",
        "source_sha256": sha256,
        "retrieved_at_utc": retrieved_at,
        "row_count": len(rows),
        "rows": [compact_row(row) for row in rows],
    }


def expand_compact_payload(payload) -> list[dict]:
    """Expand the shipped cms-gem-v1 envelope (or a legacy object array) to row dicts."""
    if isinstance(payload, list):
        return payload
    if not isinstance(payload, dict) or payload.get("format") != "cms-gem-v1":
        raise ValueError("GEM file must be a cms-gem-v1 object or a legacy array")
    out: list[dict] = []
    for item in payload.get("rows") or []:
        direction, icd9_code, icd10_code, cardinality, token, *rest = item
        approximate = "A" in token
        combination = "C" in token
        row = {
            "direction": direction,
            "icd9_code": icd9_code,
            "icd10_code": icd10_code,
            "cardinality": cardinality,
            "is_one_to_one": cardinality == "1:1",
            "is_one_to_many": cardinality == "1:many",
            "is_many_to_one": cardinality == "many:1",
            "approximate": approximate,
            "combination": combination,
        }
        if combination and len(rest) >= 2:
            row["scenario"] = rest[0]
            row["choice"] = rest[1]
        out.append(row)
    return out


def write_json(path: Path, data: object) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")


def update_metadata(
    metadata_path: Path,
    *,
    shipped_count: int,
    official_usable: int,
    official_total: int,
    dropped_vintage: int,
    missing_vocab: int,
    no_map_count: int,
    sha256: str,
    retrieved_at: str,
) -> None:
    metadata = json.loads(metadata_path.read_text(encoding="utf-8"))
    keys = metadata.setdefault("provenance_keys", {})
    keys.pop("agent-authored-icd9-icd10-gem", None)
    keys[PROVENANCE_KEY] = {
        "kind": "retrieved",
        "label_key": "source_chip_cms",
        "authoritative": True,
        "url": CMS_GEM_URL,
    }
    sources = metadata.setdefault("sources", [])
    entry = {
        "dataset": "icd9_to_icd10_gem",
        "provenance_key": PROVENANCE_KEY,
        "provider": "U.S. Centers for Medicare & Medicaid Services (CMS)",
        "url": CMS_GEM_URL,
        "dataset_version": "FY2018 ICD-10-CM General Equivalence Mappings (diagnosis)",
        "source_revision": (
            "Official CMS diagnosis GEMs from 2018_I9gem.txt and 2018_I10gem.txt "
            "inside 2018-ICD-10-CM-General-Equivalence-Mappings.zip. "
            "Both official directions are stored; they are not inverses. "
            "No-map (NoDx) rows are omitted. Usable rows are shipped even when an "
            "FY2018 ICD-10-CM target is absent from the bundled FY2025 vocabulary. "
            "CMS last published these GEMs for FY2018; later ICD-10-CM codes have no official GEM."
        ),
        "last_updated_utc": retrieved_at,
        "retrieved_at_utc": retrieved_at,
        "record_count": shipped_count,
        "official_row_count": official_total,
        "official_usable_row_count": official_usable,
        "no_map_row_count": no_map_count,
        "dropped_for_vocab_mismatch": dropped_vintage,
        "rows_missing_bundled_code": missing_vocab,
        "source_sha256": sha256,
        "license_text": (
            "CMS / U.S. government public distribution of the FY2018 ICD-10-CM GEMs. "
            "Attribute CMS. These mappings are a translation reference, not a clinical recommendation."
        ),
        "attribution_text": (
            "ICD-9-CM ↔ ICD-10-CM General Equivalence Mappings: CMS FY2018 diagnosis GEMs. "
            f"Source: {CMS_GEM_URL}"
        ),
    }
    replaced = False
    for index, existing in enumerate(sources):
        if existing.get("dataset") == "icd9_to_icd10_gem":
            sources[index] = entry
            replaced = True
            break
    if not replaced:
        sources.append(entry)
    metadata_path.write_text(json.dumps(metadata, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--zip", type=Path, default=DEFAULT_ZIP, dest="zip_path")
    parser.add_argument("--out", type=Path, default=DEFAULT_OUT)
    parser.add_argument("--icd9-json", type=Path, default=DEFAULT_ICD9)
    parser.add_argument("--icd10-json", type=Path, default=DEFAULT_ICD10)
    parser.add_argument("--metadata", type=Path, default=DEFAULT_METADATA)
    parser.add_argument(
        "--filter-to-vocab",
        action="store_true",
        help="Drop official rows whose ICD-9 or ICD-10 code is missing from the bundled vocabularies",
    )
    parser.add_argument("--skip-metadata", action="store_true")
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    if not args.zip_path.exists():
        print(f"ERROR: official GEM zip not found at {args.zip_path}", file=sys.stderr)
        return 1

    sha256 = hashlib.sha256(args.zip_path.read_bytes()).hexdigest()
    i9_raw, i10_raw = load_gems_from_zip(args.zip_path)
    official_total = len(i9_raw) + len(i10_raw)
    no_map_count = sum(1 for row in i9_raw + i10_raw if row["no_map"])
    usable = assign_cardinality(i9_raw) + assign_cardinality(i10_raw)
    official_usable = len(usable)

    dropped = 0
    shipped = usable
    if args.filter_to_vocab:
        icd9 = load_code_set(args.icd9_json)
        icd10 = load_code_set(args.icd10_json)
        shipped, dropped = filter_to_vocab(usable, icd9, icd10)

    shipped.sort(key=lambda row: (row["direction"], row["icd9_code"], row["icd10_code"], row.get("scenario", ""), row.get("choice", "")))
    missing_vocab = 0
    if args.icd9_json.exists() and args.icd10_json.exists():
        icd9_codes = load_code_set(args.icd9_json)
        icd10_codes = load_code_set(args.icd10_json)
        missing_vocab = sum(
            1 for row in shipped
            if row["icd9_code"] not in icd9_codes or row["icd10_code"] not in icd10_codes
        )
    retrieved_at = utc_now()
    write_json(args.out, compact_payload(shipped, sha256=sha256, retrieved_at=retrieved_at))
    if not args.skip_metadata:
        update_metadata(
            args.metadata,
            shipped_count=len(shipped),
            official_usable=official_usable,
            official_total=official_total,
            dropped_vintage=dropped,
            missing_vocab=missing_vocab,
            no_map_count=no_map_count,
            sha256=sha256,
            retrieved_at=retrieved_at,
        )

    by_dir = Counter(row["direction"] for row in shipped)
    print(f"Official zip SHA-256: {sha256}")
    print(f"Official rows: {official_total} (no-map {no_map_count}, usable {official_usable})")
    print(f"Shipped rows: {len(shipped)} (dropped for vocab mismatch: {dropped})")
    print(f"  i9_to_i10: {by_dir.get('i9_to_i10', 0)}")
    print(f"  i10_to_i9: {by_dir.get('i10_to_i9', 0)}")
    print(f"Wrote {args.out}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
