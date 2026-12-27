"""Restore trusted D1 exports into memory. Never print application data."""
from pathlib import Path
import hashlib
import sqlite3
import sys

root = Path(__file__).resolve().parents[1]
migrations = sorted((root/"migrations").glob("*.sql"))
if len(sys.argv) not in (2,3):
    raise SystemExit("Usage: python scripts/check-pilot-backup.py before.sql [after.sql]")


def check(db):
    assert db.execute("PRAGMA integrity_check").fetchall() == [("ok",)]
    assert not db.execute("PRAGMA foreign_key_check").fetchall()
    assert db.execute("""SELECT count(*) FROM journal_entries j JOIN books b
       ON j.family_id=b.family_id AND j.book_id=b.id WHERE j.currency<>b.currency""").fetchone()[0] == 0


def restore(name):
    db = sqlite3.connect(":memory:")
    db.executescript(Path(name).read_text())
    db.execute("PRAGMA foreign_keys=ON")
    check(db)
    applied = [name for name, in db.execute("SELECT name FROM d1_migrations ORDER BY id")]
    assert applied == [m.name for m in migrations[:len(applied)]] and len(applied)>=30
    print("Restored",len(applied),"migrations with verified integrity, currencies and foreign keys")
    return db,len(applied)


def fingerprint(db,columns):
    rows = {}
    for table,names in columns.items():
        query='SELECT '+','.join('"'+n+'"' for n in names)+' FROM "'+table+'"'
        rows[table]=sorted(hashlib.sha256(repr(row).encode()).digest() for row in db.execute(query))
    return rows


db,start=restore(sys.argv[1])
tables=[name for name, in db.execute("SELECT name FROM sqlite_schema WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT IN ('d1_migrations','_cf_KV')")]
columns={table:[row[1] for row in db.execute('PRAGMA table_info("'+table+'")')] for table in tables}
baseline=fingerprint(db,columns)
for migration in migrations[start:]:
    db.executescript(migration.read_text())
    check(db)
    assert fingerprint(db,columns)==baseline, migration.name
    print("Verified",migration.name)
if len(sys.argv)==3:
    after,end=restore(sys.argv[2])
    assert end==len(migrations)
    current=fingerprint(after,columns)
    differences=[table for table in tables if baseline[table]!=current[table]]
    assert not differences, ("Review intervening changes in tables", differences)
    expected={(kind,name) for kind,name in db.execute("SELECT type,name FROM sqlite_schema WHERE name NOT LIKE 'sqlite_%'")}
    actual={(kind,name) for kind,name in after.execute("SELECT type,name FROM sqlite_schema WHERE name NOT LIKE 'sqlite_%'")}
    assert actual==expected
print("Verified",len(tables),"original application tables,",sum(map(len,baseline.values())),"rows")
