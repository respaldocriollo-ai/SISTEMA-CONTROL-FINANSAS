import runpy
import unittest
from pathlib import Path

mod=runpy.run_path(str(Path(__file__).resolve().parents[1]/"scripts/audit-pilot-samples.py"))
audit=mod["audit"]
version="12345678-1234-1234-1234-123456789012"


class Audit(unittest.TestCase):
    def setUp(self):
        self.row=dict(route="summary",expectedRequests=9,cpuUnit="microseconds",
            startUtc="2026-12-27T18:01:00Z",endUtc="2026-12-27T18:01:20Z",
            workerTotal=[dict(sum=dict(requests=9,errors=0),max=dict(cpuTime=9000),
                              quantiles=dict(cpuTimeP95=6500))],
            worker=[dict(dimensions=dict(scriptVersion=version,eventType="fetch"),sum=dict(requests=9))],
            d1=[dict(sum=dict(rowsRead=900,rowsWritten=0,readQueries=18,writeQueries=0))],
            readStatus="verified_read_sample",private="SENSITIVE")

    def test_counts(self):
        out=audit([self.row],version)
        self.assertNotIn("SENSITIVE",out)
        self.assertIn("verificada",out)
        self.assertIn("pendiente",audit([{**self.row,"readStatus":"pending"}],version))
        for n,label in [(8,"faltan"),(18,"sobran")]:
            self.row["workerTotal"][0]["sum"]["requests"]=n
            self.assertIn(label,audit([self.row],version))

    def test_untrusted(self):
        with self.assertRaises(ValueError):
            audit([self.row,self.row],version)
        with self.assertRaises(ValueError):
            audit([{**self.row,"route":"SENSITIVE"}],version)
        self.assertIn("sin confirmar",audit([self.row],version.replace("1","2")))
        self.row["d1"][0]["sum"]["rowsWritten"]=1
        self.assertIn("escrituras",audit([self.row],version))

    def test_limits(self):
        self.row["workerTotal"][0]["quantiles"]["cpuTimeP95"]=7000
        self.assertIn("p95",audit([self.row],version))
        self.row["workerTotal"][0]["max"]["cpuTime"]=10001
        self.assertIn("máximo",audit([self.row],version))


if __name__=="__main__":
    unittest.main()
