import datetime as dt
from pathlib import Path
import runpy
import unittest

module = runpy.run_path(str(Path(__file__).resolve().parents[1] / "scripts/pilot-capacity.py"))
classify = module["classify"]
window = module["smoke_window"]


class CapacityTest(unittest.TestCase):
    def test_probe_rejects_partial_counters(self):
        check=runpy.run_path(str(Path(__file__).resolve().parents[1] / "scripts/verify-pilot-probes.py"))["require_complete_reads"]
        def sample(n,status="verified_read_sample"):
            return {"readStatus":status,"d1":[{"sum":{"readQueries":n}}]}
        self.assertEqual(check("statement",10,sample(12))["readStatus"],"pending")
        self.assertEqual(check("statement",10,sample(20))["readStatus"],"verified_read_sample")
        self.assertEqual(check("report",10,sample(20,"over_budget"))["readStatus"],"over_budget")
        for route in ("report","loan-report"):
            self.assertEqual(check(route,9,sample(9))["readStatus"],"pending")
            self.assertEqual(check(route,9,sample(8),single_report=True)["readStatus"],"pending")
            self.assertEqual(check(route,9,sample(9),single_report=True)["readStatus"],"verified_read_sample")
        self.assertEqual(check("calendar",10,sample(10))["readStatus"],"verified_read_sample")
        self.assertEqual(check("summary",9,sample(17))["readStatus"],"pending")
        self.assertEqual(check("summary",9,sample(18))["readStatus"],"verified_read_sample")
        self.assertEqual(check("summary",9,sample(18),True)["readStatus"],"pending")

    def test_shift_and_fiscal_probe_minimums(self):
        probe=runpy.run_path(str(Path(__file__).resolve().parents[1] / "scripts/verify-pilot-probes.py"))
        for key in ("alerts","shifts","deliveries","fiscal-profile","filings","filing-history","match-daily","portfolio","workpaper"):
            count=probe["minimum"][key]*10
            for n,expected in ((count-1,"pending"),(count,"verified_read_sample")):
                result={"readStatus":"verified_read_sample","d1":[{"sum":{"readQueries":n}}]}
                self.assertEqual(probe["require_complete_reads"](key,10,result)["readStatus"],expected)

    def test_probe_isolation(self):
        windows = runpy.run_path(str(Path(__file__).resolve().parents[1] / "scripts/verify-pilot-probes.py"))["windows"]
        sample = dict(name="trial", start="2026-12-27T06:13:31.694Z", end="2026-12-27T06:13:32.884Z", count=2, latency=[242,411])
        second = dict(sample,name="statement",start="2026-12-27T06:13:38.100Z",end="2026-12-27T06:13:41.150Z")
        closed = dict(closed=True)
        intervals=list(windows([sample,second,closed]))
        self.assertLess(intervals[0][3],intervals[1][2])
        with self.assertRaises(ValueError):
            list(windows([sample,second,closed],True))
        delayed=dict(second,start="2026-12-27T06:13:44.000Z",end="2026-12-27T06:13:46.010Z")
        wide=list(windows([sample,delayed,closed],True))
        self.assertLess(wide[0][3],wide[1][2])
        self.assertEqual(wide[0][3]-wide[0][2],dt.timedelta(seconds=11))
        for records in ([sample], [sample,dict(closed=False)], [dict(sample,count=5),closed],
                        [dict(sample,name="user/private"),closed], [sample,dict(second,name="trial"),closed],
                        [sample,dict(second,start="2026-12-27T06:13:33.000Z"),closed]):
            with self.assertRaises(ValueError):
                list(windows(records))

    def test_window(self):
        run = dict(reportStartedAtUtc="2026-12-26T21:12:21.623Z", reportFinishedAtUtc="2026-12-26T21:12:25.588Z",
                   reportRequestCount=10, repetitions=10, sessionRevoked=True, results=[{"status": 200}] * 10)
        start, end, count = window(run)
        self.assertEqual((start.second, end.second, count), (20, 27, 10))
        self.assertEqual(end - start, dt.timedelta(seconds=7))
        left,right,n=window(dict(run,isolationSeconds=12))
        self.assertEqual((right-left,n),(dt.timedelta(seconds=20),count))
        for invalid in [0, True, "12", 12.0]:
            with self.assertRaises(ValueError):
                window(dict(run,isolationSeconds=invalid))
        annual = {**run, "annual": True, "requestedDays":[366], "reportRequestCount":27,
                  "repetitions":1, "results":[dict(status=200,days=366,dayRows=366,pdfBytes=120,xlsxBytes=230)]}
        self.assertEqual(window(annual)[2],27)
        for invalid in [dict(dayRows=365), dict(pdfBytes=0), dict(xlsxBytes=None), dict(pdfBytes=True)]:
            with self.assertRaises(ValueError):
                window({**annual, "results":[{**annual["results"][0], **invalid}]})
        with self.assertRaises(ValueError):
            window({**annual, "reportRequestCount":26})
        for invalid in [dict(sessionRevoked=False), dict(reportRequestCount=1), dict(deniedAccountHidden=False),
                        dict(results=[{"status": 500}] * 10), dict(reportStartedAtUtc=run["reportFinishedAtUtc"])]:
            with self.assertRaises(ValueError):
                window({**run, **invalid})

    def test_ui_windows(self):
        run = dict(reportStartedAtUtc="2026-12-26T21:12:21Z", reportFinishedAtUtc="2026-12-26T21:12:25Z",
                   reportRequestCount=10, repetitions=1, sessionRevoked=True, uiRanges=True,
                   requestedDays=[31,93], results=[dict(days=n,dayRows=n,status=200,pdfBytes=240,xlsxBytes=310)
                                                  for n in [31,93]])
        self.assertEqual(window(run)[2],10)
        for invalid in [dict(reportRequestCount=9),dict(requestedDays=[31,31]),dict(annual=True),
                        dict(results=[run["results"][0]]),dict(requestedDays=[93,31])]:
            with self.assertRaises(ValueError):
                window({**run,**invalid})

    def test_strict_read(self):
        assess = module["assess_read_only"]
        total = {"sum":{"requests":10,"errors":0},"max":{"cpuTime":8100},"quantiles":{"cpuTimeP95":6900}}
        worker = {"dimensions":{"scriptVersion":"v1","eventType":"fetch"},"sum":{"requests":10}}
        metrics = {"workerTotal":[total],"worker":[worker]}
        self.assertEqual(assess(metrics,10,"v1"),"pending")
        self.assertEqual(assess(metrics,10,"v2"),"inconclusive")
        stats = {"rowsRead":1234,"rowsWritten":0,"writeQueries":0}
        metrics["d1"] = [{"sum":stats}]
        self.assertEqual(assess(metrics,10,"v1"),"verified_read_sample")
        for queries,status in [(None,"pending"), (20,"pending"), (40.0,"pending"),
                               (40,"verified_read_sample"), (41,"inconclusive")]:
            stats["readQueries"]=queries
            self.assertEqual(assess(metrics,10,"v1",cash_cut=True),status)
        stats["writeQueries"]=1
        self.assertEqual(assess(metrics,10,"v1"),"writes_observed")
        stats["writeQueries"]=0
        stats["rowsWritten"]=1
        self.assertEqual(assess(metrics,10,"v1"),"writes_observed")
        total["quantiles"]["cpuTimeP95"]=7000
        self.assertEqual(assess(metrics,10,"v1"),"above_target")
        total["max"]["cpuTime"]=11001
        self.assertEqual(assess(metrics,10,"v1"),"over_budget")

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
