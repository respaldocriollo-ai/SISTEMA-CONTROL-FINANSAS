"""Independently read the two synthetic files produced by bench-cash-local.mjs."""
import json
from datetime import date, timedelta
from pathlib import Path
import re
import subprocess
import sys

from openpyxl import load_workbook

root = Path(sys.argv[1])
run = json.loads((root / "samples.json").read_text())
daily = run["result"]["density"]
expected = {f"box-0-{i}-{j}": str(date(2024, 1, 1) + timedelta(days=i))
            for i in range(366) for j in range(daily)}
with (root / "annual.xlsx").open("rb") as source:
    book = load_workbook(source, read_only=True, data_only=False)
    days = list(book.worksheets[0].values)[1:]
    assert len(days) == 366
    for i, row in enumerate(days):
        assert row[0] == expected[f"box-0-{i}-0"] and row[2] == daily
    visits = book.worksheets[2].values
    header = next(visits)
    assert header[4:7] == ("Importe neto", "Efectivo", "Transferencia")
    seen = set()
    for row in visits:
        key = row[2]
        assert key not in seen and expected[key] == row[0]
        assert row[4:11] == (14, 9, 5, 0, 0, 0, 0)
        seen.add(key)
    assert seen == expected.keys()
    book.close()
pdf = " ".join(subprocess.check_output(["pdftotext", "-raw", str(root / "annual.pdf"), "-"]).decode().split())
pairs = re.findall(r"(\d{4}-\d\d-\d\d) Atenciones Referencia de operación: (box-\d+-\d+-\d+)", pdf)
assert len(pairs) == len(expected)
assert {ref: day for day, ref in pairs} == expected
assert pdf.count("Importe neto: 14.00 USD") == len(expected)
assert pdf.count("Pagos Efectivo: 9.00 USD; Transferencia: 5.00 USD") == len(expected)
print(f"Verified 366 days, {len(expected)} unique mixed receipts in each file and no cross-register rows")
