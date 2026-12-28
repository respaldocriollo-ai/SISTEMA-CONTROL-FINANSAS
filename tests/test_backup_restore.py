"""Run the actual backup verifier with temporary synthetic SQL only."""
from pathlib import Path
import sqlite3
import subprocess
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
CHECK = ROOT / "scripts/check-pilot-backup.py"


def export(count):
    db = sqlite3.connect(":memory:")
    db.execute("CREATE TABLE d1_migrations(id INTEGER PRIMARY KEY,name TEXT)")
    for path in sorted((ROOT/"migrations").glob("*.sql"))[:count]:
        db.executescript(path.read_text())
        db.execute("INSERT INTO d1_migrations(name) VALUES(?)",(path.name,))
    db.execute("INSERT INTO families VALUES ('demo','Private synthetic marker')")
    data="\n".join(db.iterdump())
    db.close()
    return data


class RestoreTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.before = export(53)
        cls.after = export(len(list((ROOT/"migrations").glob("*.sql"))))

    def run_check(self,after,expected=None):
        with tempfile.TemporaryDirectory() as folder:
            a,b=(Path(folder)/s for s in ("before.sql","after.sql"))
            a.write_text(self.before)
            b.write_text(after)
            proc=subprocess.run([sys.executable,"-O",str(CHECK),str(a),str(b)],capture_output=True,text=True)
        self.assertNotIn("Private synthetic marker",proc.stdout+proc.stderr)
        if expected:
            self.assertNotEqual(proc.returncode,0)
            self.assertIn(expected,proc.stderr)
        else:
            self.assertEqual(proc.returncode,0,proc.stderr)

    def test_real_migration(self):
        self.run_check(self.after)

    def test_changed_row(self):
        self.run_check(self.after.replace("Private synthetic marker","Other"),"changed rows")

    def test_trigger_replaced_under_same_name(self):
        self.run_check(self.after+"""
DROP TRIGGER cashier_scope_change_no_delete;
CREATE TRIGGER cashier_scope_change_no_delete BEFORE DELETE ON cashier_scope_changes
BEGIN SELECT 1; END;
""","schema definitions")

    def test_failure_does_not_echo_sql(self):
        self.run_check(self.after+'\nSELECT * FROM "Private synthetic marker";',"invalid or unreadable")

    def test_missing_migration(self):
        self.run_check(self.before,"missing migrations")


if __name__=="__main__":
    unittest.main()
