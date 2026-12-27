"""Exercise every migration after the pilot baseline on synthetic databases only."""
from contextlib import closing
from datetime import date, timedelta
import hashlib
import json
from pathlib import Path
import sqlite3
from tempfile import TemporaryDirectory

ROOT = Path(__file__).resolve().parents[1]
BASELINE = 30
MIGRATIONS = sorted((ROOT / "migrations").glob("[0-9][0-9][0-9][0-9]_*.sql"))


def check(db):
    assert db.execute("PRAGMA foreign_keys").fetchone() == (1,)
    assert db.execute("PRAGMA integrity_check").fetchall() == [("ok",)]
    assert not db.execute("PRAGMA foreign_key_check").fetchall()
    for name, in db.execute("SELECT name FROM sqlite_schema WHERE type='view'"):
        db.execute(f'SELECT * FROM "{name}" LIMIT 0')


def fingerprint(db, names):
    result = {}
    for name in names:
        digest = hashlib.sha256()
        count = 0
        for row in db.execute(f'SELECT * FROM "{name}" ORDER BY rowid'):
            digest.update(repr(row).encode())
            digest.update(b"\n")
            count += 1
        result[name] = (count, digest.hexdigest())
    return result


def tables(db):
    return [row[0] for row in db.execute("SELECT name FROM sqlite_schema WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name")]


def snapshot(db):
    schema = db.execute("SELECT type,name,sql FROM sqlite_schema ORDER BY type,name").fetchall()
    return schema, fingerprint(db,tables(db))


def seed(db):
    db.execute("INSERT INTO users VALUES ('owner','Demo','x',NULL)")
    for family, currency in [("demo", "USD"), ("second", "JPY")]:
        db.execute("INSERT INTO families VALUES (?,?)",(family,family))
        db.execute("INSERT INTO family_memberships VALUES (?,'owner','owner',NULL)",(family,))
        db.execute("INSERT INTO books(family_id,id,kind,name,currency,time_zone) VALUES (?,'shop','project','Shop',?,'UTC')",(family,currency))
        for key,kind in [("till","cash"),("bank","cash"),("sale","income"),("goods","expense")]:
            db.execute("INSERT INTO ledger_accounts(family_id,book_id,id,name,kind) VALUES (?,'shop',?,?,?)",(family,key,key,kind))
        for i in range(366):
            day=(date(2024,1,1)+timedelta(days=i)).isoformat()
            for kind,category,amount in [("income","sale",1200),("expense","goods",500)]:
                key=f"{category}-{i}"
                lines=json.dumps([{"accountId":"till","amountMinor":str(amount-200),"method":"cash"},
                                  {"accountId":"bank","amountMinor":"200","method":"transfer"}])
                db.execute("""INSERT INTO journal_entries(family_id,book_id,id,actor_id,effective_date,created_at,currency,
                  amount_minor,kind,cash_account_id,category_account_id,idempotency_key,request_hash,payment_lines)
                  VALUES (?,'shop',?,'owner',?,?,?, ?,?,'till',?,?,'hash',?)""",
                  (family,key,day,i+1,currency,amount,kind,category,key,lines))
        db.execute("""INSERT INTO obligations VALUES (?,'shop','bill','payable','invoice','Supplier',
                   400,'2024-12-31','Goods','owner',1,'bill')""",(family,))
        db.execute("""INSERT INTO inventory_items(family_id,book_id,id,name,sku,unit,search_key,minimum_milli,
                   actor_id,updated_at,creator_id,idempotency_key)
                   VALUES (?,'shop','item','Goods','REF','unit','goods',500,'owner',1,'owner','item')""",(family,))
    db.commit()


def restore(db, path):
    expected = snapshot(db)
    with closing(sqlite3.connect(path)) as copy, closing(sqlite3.connect(":memory:")) as restored:
        db.backup(copy)
        copy.backup(restored)
        restored.execute("PRAGMA foreign_keys=ON")
        check(restored)
        assert snapshot(restored) == expected


def main():
    assert [int(p.name[:4]) for p in MIGRATIONS] == list(range(1,len(MIGRATIONS)+1))
    with TemporaryDirectory() as directory, closing(sqlite3.connect(":memory:")) as db:
        db.execute("PRAGMA foreign_keys=ON")
        for migration in MIGRATIONS[:BASELINE]:
            db.executescript(migration.read_text())
        seed(db)
        check(db)
        baseline = fingerprint(db,tables(db))
        restore(db,Path(directory)/"baseline.db")
        for migration in MIGRATIONS[BASELINE:]:
            db.executescript(migration.read_text())
            check(db)
            assert fingerprint(db,baseline) == baseline,migration.name
            restore(db,Path(directory)/migration.with_suffix(".db").name)
            print(migration.name,"verified")
        for family in ("demo","second"):
            for view,column in [("cash_lines_v2","signed_minor"),("result_lines_v2","result_minor")]:
                total=db.execute(f"SELECT SUM({column}) FROM {view} WHERE family_id=?",(family,)).fetchone()[0]
                assert total == 366*700
            assert db.execute("SELECT paid_minor,revision FROM obligation_status WHERE family_id=?",(family,)).fetchone()==(0,1)
        print(len(baseline),"prior tables unchanged,",sum(n for n,_ in baseline.values()),"rows checked")


if __name__=="__main__":
    main()
