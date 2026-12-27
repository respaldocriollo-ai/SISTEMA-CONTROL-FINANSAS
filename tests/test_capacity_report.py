import runpy
import unittest
from pathlib import Path

report = runpy.run_path(str(Path(__file__).resolve().parents[1]/"scripts/capacity-report.py"))["report"]
version = "12345678-1234-1234-1234-123456789012"


class ReportTest(unittest.TestCase):
    def setUp(self):
        self.row = dict(route="summary", startUtc="2026-01-01T00:00:00Z", endUtc="2026-01-01T00:00:15Z",
                        readStatus="verified_read_sample", cpuUnit="microseconds", expectedRequests=9,
                        worker=[dict(dimensions=dict(scriptVersion=version))],
                        workerTotal=[dict(quantiles=dict(cpuTimeP95=1234), max=dict(cpuTime=2400),
                                          sum=dict(requests=9, errors=0))],
                        d1=[dict(sum=dict(readQueries=18, rowsRead=300, rowsWritten=0, writeQueries=0))],
                        private="secret-marker")

    def test_combined_query_only_applies_to_new_reports(self):
        for name in ("report", "loan-report", "summary"):
            item = dict(self.row, route=name)
            counts = item["d1"][0]["sum"]
            counts["readQueries"] = 9
            with self.assertRaises(ValueError):
                report(version, [item])
            if name != "summary":
                self.assertIn(name, report(version, [item], single_report=True))
                counts["readQueries"] = 8
            with self.assertRaises(ValueError):
                report(version, [item], single_report=True)

    def test_redacted(self):
        result = report(version, [self.row])
        self.assertIn("1.234 | 2.400 | 18 | 300", result)
        self.assertNotIn("secret-marker", result)

    def test_reject_incomplete_or_duplicate(self):
        for group in ([], [self.row]*2, [dict(self.row, readStatus="pending")],
                      [dict(self.row, route="unknown")], [dict(self.row, expectedRequests=8)]):
            with self.assertRaises(ValueError):
                report(version, group)

    def test_reject_other_build_and_writes(self):
        with self.assertRaises(ValueError):
            report(version.replace("1", "a"), [self.row])
        self.row["d1"][0]["sum"]["rowsWritten"] = 1
        with self.assertRaises(ValueError):
            report(version, [self.row])


if __name__ == "__main__":
    unittest.main()
