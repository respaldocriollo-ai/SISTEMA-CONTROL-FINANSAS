#!/usr/bin/env python3
"""Open Chromium-generated fiscal period PDFs/XLSX and independently reconcile stated tax fields."""
from collections import Counter
import json
from pathlib import Path
import re
import subprocess
import sys

from openpyxl import load_workbook


def fail(message: str) -> None:
    raise AssertionError(message)


def read_pdf(path: Path) -> str:
    result = subprocess.run(["pdftotext", "-layout", str(path), "-"], check=True,
                            stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    return result.stdout


def read_xlsx(path: Path) -> list[tuple[object, ...]]:
    workbook = load_workbook(path, data_only=True, read_only=True)
    try:
        return [tuple(row) for sheet in workbook.worksheets for row in sheet.iter_rows(values_only=True)]
    finally:
        workbook.close()


def labels(locale: str) -> tuple[str, str, tuple[str, ...], str]:
    if locale == "es":
        return ("Bases e impuestos consignados en documentos", "Importes copiados de comprobantes importados",
                ("Base emitida", "Impuesto emitido", "Base en créditos", "Impuesto en créditos",
                 "Base anulada", "Impuesto anulado", "Base documental neta", "Impuesto documental neto"),
                "No disponible en documentos antiguos")
    return ("Document stated bases and taxes", "Values copied from imported documents",
            ("Issued base", "Issued tax", "Credit base", "Credit tax", "Voided base", "Voided tax",
             "Net document base", "Net document tax"), "Unavailable in older documents")


BASE_MINOR = (600, 100, 100, 20, 0, 0, 500, 80)


def expected_values(count: int) -> tuple[float, ...]:
    return tuple(value * count / 100 for value in BASE_MINOR)


def check_pdf(path: Path, case: dict, heading: str, note: str, fields: tuple[str, ...], unavailable: str) -> None:
    text = read_pdf(path)
    normalized = [" ".join(line.split()) for line in text.splitlines()]
    flat = " ".join(text.split())
    if heading not in flat or note not in flat:
        fail(f"{path.name}: missing bilingual tax heading or scope note")
    if case["available"]:
        count = case["count"]
        for field, amount in zip(fields, BASE_MINOR):
            values = []
            for line in normalized:
                match = re.search(rf"\bUSD\s*(?:\|\s*)?{re.escape(field)}\s*(?:\|\s*)?(-?\d[\d,]*\.\d{{2}})\s*$", line)
                if match:
                    values.append(float(match.group(1).replace(",", "")))
            wanted = Counter({amount / 100: count})
            wanted[amount * count / 100] += 2
            if Counter(values) != wanted:
                relevant = [line for line in normalized if field in line or ("USD" in line and ".00" in line)]
                fail(f"{path.name}: PDF {field} rows are {Counter(values)}, expected {wanted}; lines={relevant!r}")
    else:
        rows = [line for line in normalized if "USD" in line and unavailable in line]
        expected_rows = case["count"] + 2
        if len(rows) != expected_rows:
            fail(f"{path.name}: PDF has {len(rows)} unavailable rows; expected {expected_rows}")


def check_xlsx(path: Path, case: dict, heading: str, note: str, fields: tuple[str, ...], unavailable: str) -> None:
    rows = read_xlsx(path)
    flat = " ".join(str(cell) for row in rows for cell in row if cell is not None)
    if heading not in flat or note not in flat:
        fail(f"{path.name}: missing bilingual tax heading or scope note")
    header = next((row for row in rows if all(field in row for field in fields)), None)
    if header is None:
        fail(f"{path.name}: missing tax columns in summary sheet")
    start = rows.index(header)
    tax_rows = [row for row in rows[start + 1:] if len(row) >= 3 and row[1] == "USD"
                and (row[0] in ("Total", "Clinic") or re.fullmatch(r"2024-\d{2}", str(row[0] or "")))]
    expected_rows = case["count"] + 2
    if len(tax_rows) != expected_rows:
        sample = [(row[0], row[1], row[2]) for row in rows[start + 1:start + 18] if len(row) > 2]
        fail(f"{path.name}: XLSX has {len(tax_rows)} tax rows; expected {expected_rows}; nearby={sample!r}")
    if not case["available"]:
        if any(row[2] != unavailable or any(isinstance(value, (int, float)) for value in row[3:10]) for row in tax_rows):
            fail(f"{path.name}: unavailable legacy tax rows contain amounts")
        return

    monthly = expected_values(1)
    aggregate = expected_values(case["count"])
    for field_index in range(len(fields)):
        actual = Counter(float(row[field_index + 2]) for row in tax_rows if isinstance(row[field_index + 2], (int, float)))
        expected = Counter({monthly[field_index]: case["count"]})
        expected[aggregate[field_index]] += 2
        if actual != expected:
            fail(f"{path.name}: XLSX {fields[field_index]} rows are {actual}, expected {expected}")


def main() -> None:
    if len(sys.argv) != 2:
        fail("expected a manifest path")
    manifest = json.loads(Path(sys.argv[1]).read_text(encoding="utf8"))
    if len(manifest) != 24:
        fail(f"expected 24 actual exports, found {len(manifest)}")
    for case in manifest:
        heading, note, fields, unavailable = labels(case["locale"])
        path = Path(case["path"])
        if not path.is_file() or path.stat().st_size < 500:
            fail(f"{path.name}: export is missing or unexpectedly small")
        if case["format"] == "pdf":
            check_pdf(path, case, heading, note, fields, unavailable)
        else:
            check_xlsx(path, case, heading, note, fields, unavailable)
    print("PASS: 24 Chromium PDF/XLSX files reconcile stated base, tax and net values across month, half-year, year, ES/EN and legacy-unavailable cases")


if __name__ == "__main__":
    main()
