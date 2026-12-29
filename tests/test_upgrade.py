import sqlite3
import unittest
from contextlib import closing
from pathlib import Path
from runpy import run_path

upgrade = run_path(str(Path(__file__).resolve().parents[1]/"scripts/rehearse-upgrade.py"))


class InterruptionTests(unittest.TestCase):
    def test_d1_compound_limit_on_schema_and_cash_cut(self):
        root = Path(__file__).resolve().parents[1]
        with closing(sqlite3.connect(":memory:")) as db:
            db.setlimit(sqlite3.SQLITE_LIMIT_COMPOUND_SELECT, 5)
            for migration in upgrade["MIGRATIONS"]:
                db.executescript(migration.read_text())
            db.execute("SELECT * FROM book_postings_v2 LIMIT 0")
            source = (root/"src/cash-cut-report.ts").read_text()
            start = source.index("WITH permitted AS MATERIALIZED (")
            query = source[start:source.index("`", start)]
            db.execute("EXPLAIN " + query, [None] * query.count("?"))

    def test_trigger_and_quoted_semicolons(self):
        with closing(sqlite3.connect(":memory:")) as db:
            db.execute("PRAGMA foreign_keys=ON")
            sql = """CREATE TABLE ledger(id INTEGER PRIMARY KEY, note TEXT);
            CREATE TRIGGER audit AFTER INSERT ON ledger WHEN NEW.id=1 BEGIN
                INSERT INTO ledger VALUES (2,'ok;ok');
                INSERT INTO ledger VALUES (3,'next');
            END;
            INSERT INTO ledger VALUES (1,'hello');"""
            self.assertEqual(upgrade["interrupt_and_retry"](db,sql),3)
            self.assertEqual(db.execute("SELECT COUNT(*) FROM ledger").fetchone()[0],3)

    def test_reject_escape(self):
        with closing(sqlite3.connect(":memory:")) as db:
            with self.assertRaisesRegex(RuntimeError,"Unexpected migration commit"):
                upgrade["interrupt_and_retry"](db,"CREATE TABLE sample(id); COMMIT;")

    def test_reject_corrupt_reference(self):
        with closing(sqlite3.connect(":memory:")) as db:
            db.execute("PRAGMA foreign_keys=ON")
            with self.assertRaisesRegex(RuntimeError,"Orphaned rows"):
                upgrade["interrupt_and_retry"](db,"""
                    CREATE TABLE parent(id INTEGER PRIMARY KEY);
                    CREATE TABLE child(pid REFERENCES parent(id) DEFERRABLE INITIALLY DEFERRED);
                    INSERT INTO child VALUES(1);
                """)


if __name__ == "__main__":
    unittest.main()
