#!/usr/bin/env python3
"""Generate and independently verify dense annual cash-cut exports locally.

Requires the checkout's scripts/bench-cash-local.mjs, openpyxl and pdftotext.
All output remains under this temporary checkout's artifacts/dense-annual/.
"""
from __future__ import annotations

import argparse
from collections import Counter
from datetime import date, timedelta
from decimal import Decimal
import os
from pathlib import Path
import re
import subprocess
import sys

from openpyxl import load_workbook


ROOT = Path(__file__).resolve().parents[1]
YEAR_DATES = [(date(2024, 1, 1) + timedelta(days=offset)).isoformat() for offset in range(366)]
METHOD_HEADERS = ("Efectivo", "Transferencia", "Depósito bancario", "Tarjeta de crédito", "Tarjeta de débito", "Otro")


def require(condition: bool, message: str) -> None:
    if not condition:
        raise AssertionError(message)


def money(value: object) -> Decimal:
    require(isinstance(value, (int, float, Decimal)), f"Expected numeric amount, got {value!r}")
    return Decimal(str(value)).quantize(Decimal("0.01"))


def verify_box(folder: Path, box_number: int, density: int) -> dict[str, object]:
    account = f"box-{box_number}"
    pdf_path = folder / f"annual-{account}.pdf"
    xlsx_path = folder / f"annual-{account}.xlsx"
    for path in (pdf_path, xlsx_path):
        require(path.is_file() and path.stat().st_size > 0, f"Missing/empty export: {path}")

    workbook = load_workbook(xlsx_path, data_only=True, read_only=True)
    require(workbook.sheetnames == ["Detalle diario", "Resumen", "Atenciones y finanzas"],
            f"Unexpected workbook sheets for {account}: {workbook.sheetnames}")
    daily_iter = workbook["Detalle diario"].iter_rows(values_only=True)
    daily_header = next(daily_iter)
    daily_rows = list(daily_iter)
    require(len(daily_rows) == 366, f"{account}: expected 366 daily rows, found {len(daily_rows)}")
    daily_index = {name: daily_header.index(name) for name in
                   ("Fecha", "Atenciones", "Atenciones con pago detallado", "Cierre")}
    dates = [row[daily_index["Fecha"]] for row in daily_rows]
    require(dates == YEAR_DATES, f"{account}: daily sheet is not the exact ordered leap year")
    require(all(row[daily_index["Atenciones"]] == "Sin registro" for row in daily_rows),
            f"{account}: missing manual counts must stay explicitly unrecorded")
    require(all(row[daily_index["Atenciones con pago detallado"]] == density for row in daily_rows),
            f"{account}: itemized count is not {density} on every one of 366 days")
    require(all(row[daily_index["Cierre"]] == "Sin cierre" for row in daily_rows),
            f"{account}: fixture unexpectedly claims saved cash closes")

    summary_rows = list(workbook["Resumen"].iter_rows(values_only=True))
    summary = {row[0]: row[1] for row in summary_rows if len(row) >= 2 and row[0]}
    expected_visits = 366 * density
    require(summary.get("Caja o profesional") == account, f"{account}: summary is scoped to another box")
    require(summary.get("Atenciones registradas") == "Sin registro",
            f"{account}: absent manual count was presented as a numeric count")
    require(summary.get("Atenciones con pago detallado") == expected_visits,
            f"{account}: summary itemized count is incorrect")
    require(summary.get("Días con conteo") == 0 and summary.get("Días con cierre") == 0 and
            summary.get("Días del período") == 366, f"{account}: annual coverage summary is incorrect")

    detail_iter = workbook["Atenciones y finanzas"].iter_rows(values_only=True)
    detail_header = next(detail_iter)
    detail_rows = list(detail_iter)
    require(len(detail_rows) == expected_visits, f"{account}: expected {expected_visits} detail rows, found {len(detail_rows)}")
    detail_index = {name: detail_header.index(name) for name in
                    ("Fecha", "Referencia de operación", "Importe neto", *METHOD_HEADERS)}
    refs = [row[detail_index["Referencia de operación"]] for row in detail_rows]
    expected_refs = {f"{account}-{day_index}-{visit_index}"
                     for day_index in range(366) for visit_index in range(density)}
    require(len(set(refs)) == expected_visits and set(refs) == expected_refs,
            f"{account}: detail rows are missing, duplicated, or include another box")
    per_day = Counter(row[detail_index["Fecha"]] for row in detail_rows)
    require(per_day == Counter({day: density for day in YEAR_DATES}),
            f"{account}: detailed visits do not cover each day at the expected density")
    expected_per_visit = {"Importe neto": Decimal("14.00"), "Efectivo": Decimal("9.00"),
                          "Transferencia": Decimal("5.00"), "Depósito bancario": Decimal("0.00"),
                          "Tarjeta de crédito": Decimal("0.00"), "Tarjeta de débito": Decimal("0.00"),
                          "Otro": Decimal("0.00")}
    for row in detail_rows:
        for column, expected in expected_per_visit.items():
            require(money(row[detail_index[column]]) == expected,
                    f"{account}: unexpected per-visit {column} for {row[detail_index['Referencia de operación']]}")
    exact_totals = {column: sum((money(row[detail_index[column]]) for row in detail_rows), Decimal(0))
                    for column in expected_per_visit}
    require(exact_totals == {"Importe neto": Decimal("14.00") * expected_visits,
                             "Efectivo": Decimal("9.00") * expected_visits,
                             "Transferencia": Decimal("5.00") * expected_visits,
                             "Depósito bancario": Decimal(0), "Tarjeta de crédito": Decimal(0),
                             "Tarjeta de débito": Decimal(0), "Otro": Decimal(0)},
            f"{account}: exact Excel payment sums are incorrect: {exact_totals}")
    workbook.close()

    pdf = subprocess.run(["pdftotext", "-layout", str(pdf_path), "-"], check=True,
                         capture_output=True, text=True, encoding="utf-8").stdout
    require(f"Caja o profesional | {account}" in pdf, f"{account}: PDF is not scoped to its own account")
    require("Atenciones registradas | Sin registro" in pdf,
            f"{account}: PDF presents missing manual count as a numeric value")
    require(f"Atenciones con pago detallado | {expected_visits}" in pdf,
            f"{account}: PDF annual itemized count is incorrect")
    pdf_dates = set(re.findall(r"(?m)^2024-\d{2}-\d{2}\b", pdf))
    require(pdf_dates == set(YEAR_DATES), f"{account}: PDF does not visibly contain all 366 days")
    pdf_refs = re.findall(r"Referencia de operación:\s*(box-\d+-\d+-\d+)", pdf)
    require(len(pdf_refs) == expected_visits and set(pdf_refs) == expected_refs,
            f"{account}: PDF detail count or box isolation is incorrect")
    for label, expression, expected_per_visit in (
            ("gross", r"Importe neto:\s*([0-9]+\.[0-9]{2})\s+USD", Decimal("14.00")),
            ("cash", r"Efectivo:\s*([0-9]+\.[0-9]{2})\s+USD", Decimal("9.00")),
            ("transfer", r"Transferencia:\s*([0-9]+\.[0-9]{2})\s+USD", Decimal("5.00"))):
        values = [Decimal(value) for value in re.findall(expression, pdf)]
        require(len(values) == expected_visits,
                f"{account}: PDF has wrong number of {label} amount rows ({len(values)})")
        require(all(value == expected_per_visit for value in values) and
                sum(values, Decimal(0)) == expected_per_visit * expected_visits,
                f"{account}: PDF {label} exact sum failed")
    for other in range(8):
        if other != box_number:
            require(f"box-{other}-" not in pdf, f"{account}: PDF leaks detail from box-{other}")
    return {"account": account, "days": 366, "daily_visits": density, "visit_rows": expected_visits,
            "net_usd": str(exact_totals["Importe neto"]), "cash_usd": str(exact_totals["Efectivo"]),
            "transfer_usd": str(exact_totals["Transferencia"])}


def verify_folder(folder: Path, density: int) -> None:
    results = [verify_box(folder, box_number, density) for box_number in range(8)]
    expected = {"days": 366, "daily_visits": density, "visit_rows": 366 * density,
                "net_usd": str(Decimal("14.00") * 366 * density),
                "cash_usd": str(Decimal("9.00") * 366 * density),
                "transfer_usd": str(Decimal("5.00") * 366 * density)}
    require(all({key: result[key] for key in expected} == expected for result in results),
            f"Cross-box totals differ at density {density}: {results}")
    print(f"PASS density={density}/day: 8 isolated boxes × 366 days; {366*density:,} exact visit rows per box; "
          f"net=${expected['net_usd']}, cash=${expected['cash_usd']}, transfer=${expected['transfer_usd']} each")


def run_all() -> None:
    artifacts = ROOT / "artifacts" / "dense-annual"
    for density in (6, 12):
        folder = artifacts / f"daily-{density}"
        folder.mkdir(parents=True, exist_ok=True)
        env = os.environ.copy()
        env.update({"FINANSAS_BENCH_ROUNDS": "1", "FINANSAS_BENCH_DAILY": str(density),
                    "FINANSAS_BENCH_BOXES": "8", "FINANSAS_BENCH_DIR": str(folder)})
        print(f"Running local in-memory SQLite annual benchmark at {density} visits/day, 8 boxes", flush=True)
        subprocess.run(["node", str(ROOT / "scripts" / "bench-cash-local.mjs")], cwd=ROOT, env=env, check=True)
        verify_folder(folder, density)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--verify", nargs=2, metavar=("FOLDER", "DENSITY"),
                        help="Verify already generated exports for one density without rerunning Node")
    args = parser.parse_args()
    if args.verify:
        verify_folder(Path(args.verify[0]), int(args.verify[1]))
    else:
        run_all()
