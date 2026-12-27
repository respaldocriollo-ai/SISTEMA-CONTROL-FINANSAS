#!/usr/bin/env python3
"""Independent checks for Chromium-downloaded fiscal workpaper PDF/XLSX files."""
from pathlib import Path
import re
import subprocess
import sys

from openpyxl import load_workbook


def fail(message: str) -> None:
    raise AssertionError(message)


def read_pdf(path: Path) -> str:
    if not path.is_file():
        fail(f"missing PDF: {path.name}")
    result = subprocess.run(["pdftotext", "-layout", str(path), "-"], check=True,
                            stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    return result.stdout


def read_xlsx(path: Path) -> tuple[set[str], list[tuple[object, ...]]]:
    if not path.is_file():
        fail(f"missing XLSX: {path.name}")
    workbook = load_workbook(path, data_only=True, read_only=True)
    names = set(workbook.sheetnames)
    rows = [tuple(row) for sheet in workbook.worksheets for row in sheet.iter_rows(values_only=True)]
    workbook.close()
    return names, rows


def contains_amount(row: tuple[object, ...], amount: float) -> bool:
    return any(isinstance(value, (int, float)) and abs(float(value) - amount) < 1e-9 for value in row)


def verify_method_rows(rows: list[tuple[object, ...]], method: str, kind: str,
                       amount: float, label: str) -> None:
    matches = [row for row in rows if method in row and kind in row]
    if not matches or not any(contains_amount(row, amount) for row in matches):
        fail(f"{label} XLSX missing {kind}/{method} amount {amount:g}")


def verify_pdf_rows(text: str, method: str, kind: str, amount: str, label: str) -> None:
    pattern = re.compile(rf"\b{re.escape(kind)}\b.*{re.escape(method)}.*\b{re.escape(amount)}\b", re.I)
    if not any(pattern.search(" ".join(line.split())) for line in text.splitlines()):
        fail(f"{label} PDF missing {kind}/{method} amount {amount}")


def verify_tax_export(pdf_text: str, rows: list[tuple[object, ...]], locale: str,
                      expected: tuple[str, ...] | None, label: str) -> None:
    if locale == "es":
        title = "Bases e impuestos consignados en documentos"
        note = "no calcula impuestos"
        labels = ("Base emitida", "Impuesto emitido", "Base en créditos", "Impuesto en créditos",
                  "Base anulada", "Impuesto anulado", "Base documental neta", "Impuesto documental neto")
        unavailable = "No disponible en documentos antiguos"
    else:
        title = "Document stated bases and taxes"
        note = "does not calculate taxes"
        labels = ("Issued base", "Issued tax", "Credit base", "Credit tax", "Voided base", "Voided tax",
                  "Net document base", "Net document tax")
        unavailable = "Unavailable in older documents"
    flat = " ".join(pdf_text.split())
    if title not in flat or note not in flat or not any(title in row for row in rows):
        fail(f"{label} output is missing the tax section or its scope note")
    if expected is None:
        if unavailable not in flat or not any(unavailable in row for row in rows):
            fail(f"{label} output must mark legacy tax fields unavailable")
        return

    pdf_lines = [" ".join(line.split()) for line in pdf_text.splitlines()]
    for field, amount in zip(labels, expected):
        if not any("USD" in line and field in line and amount in line for line in pdf_lines):
            fail(f"{label} PDF missing stated tax value {field}={amount}")
    header = next((row for row in rows if all(field in row for field in labels)), None)
    if header is None:
        fail(f"{label} XLSX has no tax column header")
    start = rows.index(header)
    expected_values = tuple(float(amount) for amount in expected)
    tax_rows = [row for row in rows[start + 1:] if len(row) >= len(labels) + 2 and row[1] == "USD"
                and (row[0] == "Total" or row[0] == "Clinic")]
    if len(tax_rows) < 2:
        fail(f"{label} XLSX is missing total/project tax rows")
    for row in tax_rows[:2]:
        actual = tuple(row[index + 2] for index in range(len(labels)))
        if actual != expected_values:
            fail(f"{label} XLSX has inconsistent tax values: {actual!r}")


def main() -> None:
    if len(sys.argv) != 9:
        fail("expected PDF/XLSX pairs: known-off, known-on, legacy-on, english-on")
    paths = [Path(value) for value in sys.argv[1:]]
    off_pdf, off_xlsx, on_pdf, on_xlsx, legacy_pdf, legacy_xlsx, en_pdf, en_xlsx = paths

    off_text = read_pdf(off_pdf)
    off_flat = " ".join(off_text.split())
    _, off_rows = read_xlsx(off_xlsx)
    for text, flat, rows, label in [(off_text, off_flat, off_rows, "Spanish off")]:
        if "Cobros y devoluciones documentales por método" in flat:
            fail(f"{label} PDF unexpectedly includes optional method section")
        if any("Cobros y devoluciones documentales por método" in row for row in rows):
            fail(f"{label} XLSX unexpectedly includes optional method section")
        if "Efectivo" in text or "Transferencia" in text or any(
                cell in ("Efectivo", "Transferencia") for row in rows for cell in row):
            fail(f"{label} output unexpectedly exposes payment-method detail while unchecked")
    monthly_tax = ("6.00", "1.00", "1.00", "0.20", "0.00", "0.00", "5.00", "0.80")
    verify_tax_export(off_text, off_rows, "es", monthly_tax, "Spanish monthly")

    on_text = read_pdf(on_pdf)
    on_flat = " ".join(on_text.split())
    _, on_rows = read_xlsx(on_xlsx)
    for label, text, flat, rows in [("Spanish on", on_text, on_flat, on_rows)]:
        if "Cobros y devoluciones documentales por método" not in flat or not any(
                "Cobros y devoluciones documentales por método" in row for row in rows):
            fail(f"{label} output lacks the optional section title")
        verify_pdf_rows(text, "Efectivo", "Cobro", "1.00", label)
        verify_pdf_rows(text, "Transferencia", "Cobro", "3.00", label)
        verify_pdf_rows(text, "Efectivo", "Devolución", "0.10", label)
        verify_method_rows(rows, "Efectivo", "Cobro", 1.0, label)
        verify_method_rows(rows, "Transferencia", "Cobro", 3.0, label)
        verify_method_rows(rows, "Efectivo", "Devolución", 0.1, label)
        verify_tax_export(text, rows, "es", monthly_tax, label)

    legacy_text = read_pdf(legacy_pdf)
    legacy_flat = " ".join(legacy_text.split())
    _, legacy_rows = read_xlsx(legacy_xlsx)
    legacy_label = "Sin desglose (registro antiguo)"
    if legacy_label not in legacy_flat or not any(legacy_label in row for row in legacy_rows):
        fail("legacy outputs do not label missing lines as unclassified")
    verify_pdf_rows(legacy_text, legacy_label, "Cobro", "4.00", "legacy Spanish")
    verify_pdf_rows(legacy_text, legacy_label, "Devolución", "0.10", "legacy Spanish")
    verify_method_rows(legacy_rows, legacy_label, "Cobro", 4.0, "legacy Spanish")
    verify_method_rows(legacy_rows, legacy_label, "Devolución", 0.1, "legacy Spanish")
    verify_tax_export(legacy_text, legacy_rows, "es", None, "legacy Spanish monthly")

    en_text = read_pdf(en_pdf)
    en_flat = " ".join(en_text.split())
    _, en_rows = read_xlsx(en_xlsx)
    if "Document collections and refunds by method" not in en_flat or not any(
            "Document collections and refunds by method" in row for row in en_rows):
        fail("English output lacks the optional section title")
    verify_pdf_rows(en_text, "Cash", "Collection", "1.00", "English")
    verify_pdf_rows(en_text, "Transfer", "Collection", "3.00", "English")
    verify_pdf_rows(en_text, "Cash", "Refund", "0.10", "English")
    verify_method_rows(en_rows, "Cash", "Collection", 1.0, "English")
    verify_method_rows(en_rows, "Transfer", "Collection", 3.0, "English")
    verify_method_rows(en_rows, "Cash", "Refund", 0.1, "English")
    verify_tax_export(en_text, en_rows, "en", monthly_tax, "English monthly")

    print("PASS: eight real Chromium PDF/XLSX downloads reconcile methods and document tax fields")


if __name__ == "__main__":
    main()
