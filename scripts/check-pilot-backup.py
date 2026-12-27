"""Restore trusted D1 exports into memory. Never print application data."""
from pathlib import Path
import hashlib
import sqlite3
import sys

root = Path(__file__).resolve().parents[1]
migrations = sorted((root/"migrations").glob("*.sql"))
if len(sys.argv) not in (2,3):
    raise SystemExit("Usage: python scripts/check-pilot-backup.py before.sql [after.sql]")


def require(condition, explanation):
    if not condition:
        raise ValueError(explanation)


def check(db):
    require(db.execute("PRAGMA integrity_check").fetchall() == [("ok",)], "integrity")
    require(not db.execute("PRAGMA foreign_key_check").fetchall(), "foreign keys")
    require(db.execute("""SELECT count(*) FROM journal_entries j JOIN books b
       ON j.family_id=b.family_id AND j.book_id=b.id WHERE j.currency<>b.currency""").fetchone()[0] == 0, "currency")


def restore(name):
    db = sqlite3.connect(":memory:")
    db.executescript(Path(name).read_text())
    db.execute("PRAGMA foreign_keys=ON")
    check(db)
    applied = [name for name, in db.execute("SELECT name FROM d1_migrations ORDER BY id")]
    require(applied == [m.name for m in migrations[:len(applied)]] and len(applied)>=30, "migration order")
    print("Restored",len(applied),"migrations with verified integrity, currencies and foreign keys")
    return db,len(applied)


def fingerprint(db,columns):
    rows = {}
    for table,names in columns.items():
        query='SELECT '+','.join('"'+n+'"' for n in names)+' FROM "'+table+'"'
        rows[table]=sorted(hashlib.sha256(repr(row).encode()).digest() for row in db.execute(query))
    return rows


def main():
    db,start=restore(sys.argv[1])
    tables=[name for name, in db.execute("SELECT name FROM sqlite_schema WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT IN ('d1_migrations','_cf_KV')")]
    columns={table:[row[1] for row in db.execute('PRAGMA table_info("'+table+'")')] for table in tables}
    baseline=fingerprint(db,columns)
    for migration in migrations[start:]:
        db.executescript(migration.read_text())
        check(db)
        require(fingerprint(db,columns)==baseline, "migration changed original data")
        print("Verified",migration.name)
    if len(sys.argv)==3:
        after,end=restore(sys.argv[2])
        require(end==len(migrations), "missing migrations")
        current=fingerprint(after,columns)
        differences=[table for table in tables if baseline[table]!=current[table]]
        require(not differences, "changed rows")
        def schema(connection):
            # Compare actual definitions, including trigger bodies and partial indexes.
            return {(kind,name,sql) for kind,name,sql in connection.execute(
                "SELECT type,name,sql FROM sqlite_schema WHERE name NOT LIKE 'sqlite_%'")}
        require(schema(after)==schema(db), "schema definitions")
        # New tables and columns also have to match what the migrations produced.
        all_columns={name:[r[1] for r in db.execute('PRAGMA table_info("'+name+'")')]
                     for kind,name,_ in schema(db) if kind=="table" and name not in ("d1_migrations","_cf_KV")}
        require(fingerprint(after,all_columns)==fingerprint(db,all_columns), "post-migration data")
    print("Verified",len(tables),"original application tables,",sum(map(len,baseline.values())),"rows")


try:
    main()
except (sqlite3.Error, OSError, ValueError, UnicodeError) as exc:
    # SQL exceptions may echo a literal from an export. Emit only our own labels.
    reason = str(exc) if type(exc) is ValueError and str(exc) in {
        "integrity","foreign keys","currency","migration order","migration changed original data",
        "missing migrations","changed rows","schema definitions","post-migration data"
    } else "invalid or unreadable export"
    raise SystemExit("Restore failed: "+reason) from None
