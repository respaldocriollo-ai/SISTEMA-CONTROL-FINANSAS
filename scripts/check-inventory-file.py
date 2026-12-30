"""Independently read synthetic inventory browser downloads and multi-page fixtures."""
import sys
from decimal import Decimal
from io import BytesIO
from subprocess import check_output

from openpyxl import load_workbook

data = sys.stdin.buffer.read()
kind, date, mode = sys.argv[1:]
bulk = mode == "bulk"
count = 125 if bulk else 1
name = '=Té "verde"; en hojas'
if kind == "xlsx":
    workbook = load_workbook(BytesIO(data), data_only=False)
    assert workbook.sheetnames == ["Inventario", "Resumen"]
    sheet, summary = workbook.worksheets
    assert sheet.freeze_panes == "B2"
    assert sheet.auto_filter.ref == f"A1:F{count+1}"
    assert sheet.max_row == count + 1
    assert all(c.data_type != "f" for s in workbook for row in s for c in row)
    assert all(c.data_type == "n" and c.number_format == "#,##0.000"
               for row in list(sheet.rows)[1:] for c in row[3:5])
    assert summary["B2"].value == date
    if bulk:
        assert summary["B1"].value == "=Familia"
        assert [summary[f"B{n}"].value for n in (3,4,5)] == [124, 1, 1]
        assert sheet["A2"].value == "00000"
        assert sheet["D2"].value == 0 and sheet["F2"].value == "Archivado"
        assert Decimal(str(sheet["D3"].value)) == Decimal("0.001")
        assert sheet["F3"].value == "Stock bajo"
        assert sheet["D4"].value == 1_000_000_000
        assert sheet["A126"].value == "00124"
        assert sheet["B126"].value == "東京"
    else:
        assert sheet["A2"].value == "TEC/01"
        assert sheet["B2"].value == name
        assert sheet["C2"].value == "kg"
        assert sheet["D2"].value == 1
        assert Decimal(str(sheet["E2"].value)) == Decimal("1.100")
        assert sheet["F2"].value == "Stock bajo"
    workbook.close()
elif kind == "pdf":
    raw = check_output(["pdftotext", "-raw", "-", "-"], input=data).decode()
    pages = [" ".join(p.split()) for p in raw.split("\f") if p.strip()]
    assert all("Inventario" in p and date in p for p in pages)
    text = " ".join(pages)
    if bulk:
        assert len(pages) > 2
        assert all("Activos 124" in p and "Stock bajo 1" in p and "Archivados 1" in p for p in pages)
        assert "00000 Archivado" in text
        assert "Existencias 0,001" in text and "Existencias 1000000000" in text
        assert "[U+6771][U+4EAC]" in text
        for i in range(count):
            assert text.count(f" {i:05} ") == 1
    else:
        assert "TEC/01" in text and name in text and "Stock bajo" in text
        assert "Existencias 1" in text and "Mínimo 1,1" in text and "kg" in text
else:
    raise ValueError("Unexpected format")
print("Inventory", kind, mode, "verified independently")
