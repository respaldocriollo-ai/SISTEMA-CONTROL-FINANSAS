#!/usr/bin/env python3
"""Independently inspect local cash-cut PDFs and XLSX using pdftotext/openpyxl."""
from __future__ import annotations

import subprocess
import sys
from pathlib import Path
from openpyxl import load_workbook

root = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).resolve().parents[1] / "artifacts"
shared_path = root / "shared-selected.pdf"
internal_pdf_path = root / "internal-selected.pdf"
internal_xlsx_path = root / "internal-selected.xlsx"

def pdf_text(path: Path) -> str:
    result = subprocess.run(["pdftotext", "-layout", str(path), "-"], check=True,
                            capture_output=True, text=True, encoding="utf-8")
    return result.stdout

def require(condition: bool, message: str) -> None:
    if not condition:
        raise AssertionError(message)

for path in (shared_path, internal_pdf_path, internal_xlsx_path):
    require(path.is_file() and path.stat().st_size > 0, f"Missing or empty export: {path.name}")

shared = pdf_text(shared_path)
private_markers = [
    "PRIVATE_PROJECT_NAME", "PRIVATE_OTHER_ACCOUNT", "PRIVATE_ASSISTANT_NAME", "PRIVATE_CLOSURE_NOTE",
    "PRIVATE_VISIT_NOTE", "PRIVATE_ACCOUNT_ID", "PRIVATE_CLOSE_01", "PRIVATE_CLOSE_03",
    "PRIVATE_VISIT_01", "PRIVATE_VISIT_03", "PRIVATE_FINANCE_01", "PRIVATE_FINANCE_03",
    "PRIVATE_CONTRACT_NAME",
]
for marker in private_markers:
    require(marker not in shared, f"Shared PDF leaked {marker}")
for internal_label in ("Proyecto", "Cierre guardado", "Esperado:", "Contado:", "Diferencia:",
                       "Movimientos de financiamiento", "Referencia de operación", "Flujos netos de cierres"):
    require(internal_label not in shared, f"Shared PDF leaked internal section {internal_label}")
for expected in ("Detalle de actividades", "Caja Profesional 1", "2024-03-01", "2024-03-03",
                 "Atención 1", "Atenciones registradas | 2", "Efectivo: 3.00 USD", "Transferencia: 2.00 USD",
                 "Efectivo: 4.00 USD", "Depósito bancario: 1.50 USD"):
    require(expected in shared, f"Shared PDF missing {expected}")
require("2024-03-02" not in shared, "Non-consecutive selection included March 2 in shared PDF")

internal_pdf = pdf_text(internal_pdf_path)
for expected in ("PRIVATE_PROJECT_NAME", "PRIVATE_CLOSE_01", "PRIVATE_CLOSE_03", "PRIVATE_VISIT_01",
                 "PRIVATE_VISIT_03", "PRIVATE_FINANCE_01", "PRIVATE_FINANCE_03", "Esperado:",
                 "Contado:", "Diferencia:", "Efectivo neto: 3.00 USD", "Transferencias netas: 2.00 USD"):
    require(expected in internal_pdf, f"Internal PDF missing {expected}")
for forbidden in ("PRIVATE_ASSISTANT_NAME", "PRIVATE_CLOSURE_NOTE", "PRIVATE_VISIT_NOTE",
                  "PRIVATE_VISIT_02_UNSELECTED", "PRIVATE_FINANCE_02_UNSELECTED"):
    require(forbidden not in internal_pdf, f"Internal PDF leaked or selected forbidden data {forbidden}")
require("2024-03-02" not in internal_pdf, "Non-consecutive selection included March 2 in internal PDF")

workbook = load_workbook(internal_xlsx_path, read_only=True, data_only=True)
require(workbook.sheetnames == ["Detalle diario", "Resumen", "Atenciones y finanzas"],
        f"Unexpected workbook tabs: {workbook.sheetnames}")
daily = workbook["Detalle diario"]
rows = list(daily.iter_rows(values_only=True))
header = rows[0]
require(header[0] == "Fecha" and "Efectivo neto" in header and "Transferencias netas" in header
        and "Depósitos netos" in header, "Daily sheet is missing method columns")
by_date = {row[0]: row for row in rows[1:]}
require(set(by_date) == {"2024-03-01", "2024-03-03"}, f"Wrong selected dates: {set(by_date)}")
indices = {name: header.index(name) for name in ("Esperado", "Contado", "Efectivo neto", "Transferencias netas", "Depósitos netos")}
require(by_date["2024-03-01"][indices["Efectivo neto"]] == 3.0 and
        by_date["2024-03-01"][indices["Transferencias netas"]] == 2.0 and
        by_date["2024-03-01"][indices["Esperado"]] == 103.0 and
        by_date["2024-03-01"][indices["Contado"]] == 103.0,
        "March 1 closure/method values differ in XLSX")
require(by_date["2024-03-03"][indices["Efectivo neto"]] == 4.0 and
        by_date["2024-03-03"][indices["Depósitos netos"]] == 1.5 and
        by_date["2024-03-03"][indices["Contado"]] == 111.5,
        "March 3 closure/method values differ in XLSX")

summary_values = [cell for row in workbook["Resumen"].iter_rows(values_only=True) for cell in row]
require("PRIVATE_PROJECT_NAME" in summary_values and "Flujos netos de cierres guardados" in summary_values,
        "Internal summary lost its project or method totals")
details = list(workbook["Atenciones y finanzas"].iter_rows(values_only=True))
all_text = "\n".join(str(value) for row in details for value in row if value is not None)
for value in ("PRIVATE_VISIT_01", "PRIVATE_VISIT_03", "PRIVATE_FINANCE_01", "PRIVATE_FINANCE_03"):
    require(value in all_text, f"Internal XLSX missing {value}")
for value in ("PRIVATE_VISIT_02_UNSELECTED", "PRIVATE_FINANCE_02_UNSELECTED", "PRIVATE_ASSISTANT_NAME",
              "PRIVATE_CLOSURE_NOTE", "PRIVATE_VISIT_NOTE"):
    require(value not in all_text, f"Internal XLSX leaked or selected forbidden data {value}")
visit_header = details[0]
visit_row = next(row for row in details[1:] if row[2] == "PRIVATE_VISIT_01")
require(visit_row[visit_header.index("Efectivo")] == 3.0 and
        visit_row[visit_header.index("Transferencia")] == 2.0,
        "Mixed cash/transfer attendance amounts differ in XLSX")
workbook.close()
print("PASS: shared PDF privacy, per-visit mixed methods, and March 1/3 selection")
print("PASS: internal PDF/XLSX contain complete selected close and payment-method details")
print("PASS: notes, assistant identity, unrelated account, unselected day, and finance contract text are absent where required")
