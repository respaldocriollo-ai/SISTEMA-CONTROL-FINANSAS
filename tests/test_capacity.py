import datetime as dt
from pathlib import Path
import runpy
import unittest

module = runpy.run_path(str(Path(__file__).resolve().parents[1] / "scripts/pilot-capacity.py"))
classify = module["classify"]
window = module["smoke_window"]


class CapacityTest(unittest.TestCase):
    def test_window(self):
        run = dict(reportStartedAtUtc="2026-12-26T21:12:21.623Z", reportFinishedAtUtc="2026-12-26T21:12:25.588Z",
                   reportRequestCount=10, repetitions=10, sessionRevoked=True, results=[{"status": 200}] * 10)
        start, end, count = window(run)
        self.assertEqual((start.second, end.second, count), (20, 27, 10))
        self.assertEqual(end - start, dt.timedelta(seconds=7))
        annual = {**run, "annual": True, "requestedDays":[366], "reportRequestCount":27,
                  "repetitions":1, "results":[{"status":200}]}
        self.assertEqual(window(annual)[2],27)
        with self.assertRaises(ValueError):
            window({**annual, "reportRequestCount":26})
        for invalid in [dict(sessionRevoked=False), dict(reportRequestCount=1), dict(deniedAccountHidden=False),
                        dict(results=[{"status": 500}] * 10), dict(reportStartedAtUtc=run["reportFinishedAtUtc"])]:
            with self.assertRaises(ValueError):
                window({**run, **invalid})

    def test_sample(self):
        total = {"sum": {"requests": 10, "errors": 0}, "max": {"cpuTime": 10000}}
        data = {"workerTotal": [total], "worker": [{}]}
        self.assertEqual(classify({}, 10), "pending")
        self.assertEqual(classify(data, 9), "inconclusive")
        self.assertEqual(classify({**data, "worker": [{}, {}]}, 10), "inconclusive")
        self.assertEqual(classify(data, 10), "within_sample_budget")
        total["max"]["cpuTime"] += 1
        self.assertEqual(classify(data, 10), "over_budget")
        total["sum"]["errors"] = 1
        self.assertEqual(classify(data, 10), "errors")


if __name__ == "__main__":
    unittest.main()
