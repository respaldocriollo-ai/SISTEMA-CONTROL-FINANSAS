"""Independent openpyxl and pdftotext checks for synthetic statements and forecasts."""
from decimal import Decimal as D
import json
from pathlib import Path
import subprocess
import sys
from openpyxl import load_workbook

catalog = json.loads(Path("shared/currency-catalog.json").read_text())["currencies"]
digits = {row["code"]: row["digits"] for row in catalog}


def check_export(path):
    code = path.stem
    unit = D(1).scaleb(-digits[code])
    book = load_workbook(path, read_only=True)
    try:
        sheets = [list(sheet.values) for sheet in book]
        assert len(sheets) == 2, (code,book.sheetnames)
        details, summary = sorted(sheets,key=lambda rows:len(rows[0]),reverse=True)
        pdf = " ".join(subprocess.check_output(["pdftotext",str(path.with_suffix(".pdf")),"-"]).decode().split())
        assert code in pdf
        rows = details[1:]
        if path.parent.name == "statements":
            assert len(rows) == 5 and summary[2][1] == code
            assert D(str(summary[4][1])) == 0
            # 15 original + 8.01 borrowed - 2.01 principal - .01 interest - 3.01 card payment.
            closing = D(18)-2*unit
            assert D(str(summary[8][1])) == closing, (code,summary)
            balance = D(0)
            for row in rows:
                balance += D(str(row[4] or 0))-D(str(row[5] or 0))
                assert D(str(row[6])) == balance
            assert balance == closing and "cash "+code in pdf
            for kind in ("income","expense"):
                assert kind+" "+code in pdf
        else:
            assert len(rows) == 12 and summary[0][1] == code
            assert "2028-02-29" in pdf and "2028-12-31" in pdf
            for i,row in enumerate(rows):
                payment,principal,interest,fee,opening,balance = map(lambda x:D(str(x)),row[2:])
                assert (principal,interest,fee) == (100,12-i,unit), (code,i,row)
                assert payment == principal+interest+fee
                assert opening == 1200-i*100 and balance == opening-100
            assert D(str(summary[7][1])) == 1278+12*unit
    finally:
        book.close()


root = Path(sys.argv[1])
for folder in ("statements","schedules"):
    paths = sorted((root/folder).glob("*.xlsx"))
    assert len(paths)==int(sys.argv[2]), (folder,len(paths))
    for path in paths:
        check_export(path)
    print(folder,len(paths),"workbooks and corresponding PDFs verified")
