"""Count SQLite VM operations for one synthetic 14-day cash cut, on identical data."""
import datetime
import json
from pathlib import Path
import sqlite3
import subprocess

root = Path(__file__).resolve().parents[1]
source = "src/cash-cut-report.ts"


def query(text):
    return "WITH permitted AS MATERIALIZED (" + text.split("WITH permitted AS MATERIALIZED (", 1)[1].split("`", 1)[0]


def database():
    db = sqlite3.connect(":memory:")
    db.execute("PRAGMA foreign_keys=ON")
    for path in sorted((root/"migrations").glob("*.sql")):
        db.executescript(path.read_text())
    db.executescript("""
        INSERT INTO families VALUES ('home','Home');
        INSERT INTO users VALUES ('a','Owner','x',NULL);
        INSERT INTO family_memberships VALUES ('home','a','owner',NULL);
        INSERT INTO books(family_id,id,kind,name,currency,time_zone)
          VALUES ('home','one','project','Example','USD','UTC');
        INSERT INTO ledger_accounts(family_id,book_id,id,name,kind)
          VALUES ('home','one','fees','Fees','income');
    """)
    return db


def add_box(db, index, density):
    box = "box-"+str(index)
    db.execute("INSERT INTO ledger_accounts(family_id,book_id,id,name,kind) VALUES('home','one',?,?,'cash')",(box,box))
    lines=json.dumps([dict(accountId=box,method="cash",amountMinor=900),
                      dict(accountId=box,method="transfer",amountMinor=500)])
    for day in range(366):
        date=(datetime.date(2024,1,1)+datetime.timedelta(days=day)).isoformat()
        db.executemany("""INSERT INTO journal_entries(family_id,book_id,id,actor_id,effective_date,
          created_at,currency,amount_minor,kind,cash_account_id,category_account_id,idempotency_key,
          request_hash,payment_lines,attendance_record)
          VALUES('home','one',?,'a',?,?,'USD',1400,'income',?,'fees',?,'hash',?,1)""",
          [(f"{box}-{day}-{i}",date,1704067200000+day*86400000+i,box,f"{box}-{day}-{i}",lines)
           for i in range(density)])
    db.commit()


def measure(db,sql,user):
    blocks=0
    def count():
        nonlocal blocks
        blocks+=1
        return 0
    expanded = "freeSummary" in sql
    params=[user,"home","one","box-0",user,user]+["2024-02-16","2024-02-29"]*(7 if expanded else 5)
    db.set_progress_handler(count,100)
    try:
        result=db.execute(sql,params).fetchall()
    finally:
        db.set_progress_handler(None,0)
    if expanded:
        # This fixture has no non-cash visits or change events.
        if any(row[-2:] != (None, None) for row in result):
            raise ValueError("Unexpected activity")
        result = [row[:-2] for row in result]
    return result,blocks*100


def main():
    prior=query(subprocess.check_output(["git","show","2084d6b:"+source],cwd=root,text=True))
    candidate=query((root/source).read_text())
    for daily in (6,12,24,48):
        db=database()
        for n in range(1,9):
            add_box(db,n-1,daily)
            if n not in (1,2,4,8):
                continue
            counts={}
            for user in ("a","no-grant"):
                left,old=measure(db,prior,user)
                right,new=measure(db,candidate,user)
                if left!=right or len(right)!=(14 if user=="a" else 0):
                    raise ValueError("Inconsistent or unauthorized results")
                counts[user]=[old,new]
            print(json.dumps(dict(boxes=n,daily=daily,steps=counts)),flush=True)
        db.close()


if __name__=="__main__":
    main()
