#!/usr/bin/env python3
"""Verify actual Chromium downloads using pdftotext and openpyxl."""
import subprocess
import sys
from pathlib import Path
from openpyxl import load_workbook

root = Path(sys.argv[1])
xlsx_path = root / "chromium-selected.xlsx"
pdf_path = root / "chromium-selected.pdf"
for path in (xlsx_path, pdf_path):
    if not path.is_file() or path.stat().st_size == 0:
        raise AssertionError(f"Chromium did not produce {path.name}")
pdf = subprocess.run(["pdftotext", "-layout", str(pdf_path), "-"], check=True,
                      capture_output=True, text=True, encoding="utf-8").stdout
for value in ("2024-03-01", "2024-03-03", "visit-1", "visit-3", "c1", "c3", "Desglose neto por método"):
    if value not in pdf:
        raise AssertionError(f"PDF download missing {value}")
for value in ("2024-03-02", "visit-2", "c2"):
    if value in pdf:
        raise AssertionError(f"PDF download contains unselected {value}")
for filename, title, selected_only in (("shared-fallback.pdf", "Detalle de actividades", True),
                                       ("permission-fallback.pdf", "Activity details", False),
                                       ("unsupported-fallback.pdf", "Detalle de actividades", False)):
    shared_path = root / filename
    if not shared_path.is_file() or shared_path.stat().st_size == 0:
        raise AssertionError(f"Missing accessible share fallback {filename}")
    shared = subprocess.run(["pdftotext", "-layout", str(shared_path), "-"], check=True,
                            capture_output=True, text=True, encoding="utf-8").stdout
    methods = ("Efectivo:", "Transferencia:") if title.startswith("Detalle") else ("Cash:", "Transfer:")
    for value in (title, "Caja 1", *methods):
        if value not in shared:
            raise AssertionError(f"{filename} missing {value}")
    for private in ("visit-1", "visit-2", "visit-3", "Proyecto |", "Movimientos de financiamiento", "Referencia de cierre"):
        if private in shared:
            raise AssertionError(f"{filename} exposed internal content {private}")
    if selected_only and ("2024-03-02" in shared or "2024-03-03" not in shared):
        raise AssertionError("Shared fallback did not preserve the selected non-consecutive dates")
workbook = load_workbook(xlsx_path, data_only=True, read_only=True)
daily = list(workbook["Detalle diario"].iter_rows(values_only=True))
if {row[0] for row in daily[1:]} != {"2024-03-01", "2024-03-03"}:
    raise AssertionError("XLSX daily sheet does not preserve selected non-consecutive dates")
headers = daily[0]
indexes = {name: headers.index(name) for name in ("Efectivo neto", "Transferencias netas", "Depósitos netos")}
by_date = {row[0]: row for row in daily[1:]}
if by_date["2024-03-01"][indexes["Efectivo neto"]] != 3.0 or by_date["2024-03-01"][indexes["Transferencias netas"]] != 2.0:
    raise AssertionError("XLSX lost mixed cash/transfer totals for March 1")
if by_date["2024-03-03"][indexes["Efectivo neto"]] != 7.0 or by_date["2024-03-03"][indexes["Transferencias netas"]] != 0.5:
    raise AssertionError("XLSX lost mixed cash/transfer totals for March 3")
detail_rows = list(workbook["Atenciones y finanzas"].iter_rows(values_only=True))
refs = {row[2] for row in detail_rows[1:]}
if not {"visit-1", "visit-3"}.issubset(refs) or "visit-2" in refs:
    raise AssertionError(f"XLSX detail selection is wrong: {refs}")
workbook.close()
print("PASS: downloaded PDF/XLSX contain only selected March 1 and March 3 with correct mixed-method amounts")
