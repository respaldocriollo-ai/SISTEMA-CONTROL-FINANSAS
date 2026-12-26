"""Verify a synthetic browser run in a separate reader, never use real reports."""
import csv
from decimal import Decimal
import json
from pathlib import Path
import subprocess
import sys

from openpyxl import load_workbook

root = Path(sys.argv[1])
catalog = json.loads(Path("shared/currency-catalog.json").read_text())["currencies"]
digits = {row["code"]: row["digits"] for row in catalog}
verified = set()
for path in sorted(root.glob("*.csv")):
    code = path.stem
    places = digits[code]
    fraction = "." + "1234"[:places] if places else ""
    net = "15" + ("." + "0" * places if places else "")
    expected = ["20" + fraction, "5" + fraction, net]
    with path.open(encoding="utf-8-sig") as handle:
        delimiter = ";" if ";" in handle.readline() else ","
        handle.seek(0)
        rows = list(csv.reader(handle, delimiter=delimiter))
    assert rows[3][1] == code
    assert [row[1].replace(",", ".") for row in rows[4:7]] == expected, (code, rows[4:7])
    workbook = load_workbook(path.with_suffix(".xlsx"), read_only=True)
    cells = list(workbook.active.values)
    assert cells[3][1] == code
    assert [Decimal(str(row[1])) for row in cells[4:7]] == list(map(Decimal,expected)), code
    workbook.close()
    text = " ".join(subprocess.check_output(["pdftotext", str(path.with_suffix(".pdf")), "-"]).decode().split())
    for amount in expected:
        assert code + " " + amount in text, (code,amount)
    for kind in ("income", "expense"):
        marker = "Matriz " + code + " " + kind
        assert marker in text and any(marker in str(cell) for row in rows for cell in row) and any(marker in str(cell) for row in cells for cell in row), (code,kind)
    verified.add(code)
if len(sys.argv)>2:
    assert len(verified) == int(sys.argv[2])
assert verified
print("Verified CSV, XLSX and PDF totals and details in",len(verified),"currencies.")
