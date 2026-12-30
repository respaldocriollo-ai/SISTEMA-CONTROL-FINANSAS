"""Read actual browser-generated synthetic files with independent consumers."""
from decimal import Decimal
from io import BytesIO
from subprocess import check_output
import sys

from openpyxl import load_workbook

data = sys.stdin.buffer.read()
if sys.argv[1] == "xlsx":
    workbook = load_workbook(BytesIO(data), read_only=True, data_only=False)
    sheet = workbook.active
    assert sheet["B4"].value == "USD"
    assert Decimal(str(sheet["B6"].value)) == Decimal("12.34")
    assert Decimal(str(sheet["B7"].value)) == Decimal("-12.34")
    rows = list(sheet)
    assert not any(c.data_type == "f" for row in rows for c in row)
    detail = [row for row in rows if any("Detalle exportado de prueba" in str(c.value) for c in row)]
    assert len(detail) == 1
    text = " ".join(str(c.value) for c in detail[0])
    workbook.close()
elif sys.argv[1] == "pdf":
    text = " ".join(check_output(["pdftotext", "-raw", "-", "-"], input=data).decode().split())
    assert "Egresos totales USD 12.34" in text
    assert "Neto del período USD -12.34" in text
    assert "Detalle exportado de prueba" in text
else:
    raise ValueError("Unsupported report format")
assert "Efectivo: 8.34 USD" in text
assert "Tarjeta de crédito: 4.00 USD" in text
print(sys.argv[1], "verified with an independent reader")
