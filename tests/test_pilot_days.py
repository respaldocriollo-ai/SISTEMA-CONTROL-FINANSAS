from datetime import date
from pathlib import Path
import runpy
import unittest

tools=runpy.run_path(str(Path(__file__).resolve().parents[1]/"scripts/pilot-days.py"))
day=date(2026,12,26)


class PilotDays(unittest.TestCase):
    def setUp(self):
        self.worker={"sum":{"requests":100,"errors":0},"max":{"cpuTime":9000},"quantiles":{"cpuTimeP95":3000}}
        self.data={"startUtc":"2026-12-26T00:00:00Z","endUtc":"2026-12-27T00:00:00Z",
                   "cpuUnit":"microseconds","workerTotal":[self.worker],
                   "d1":[{"sum":{"rowsRead":200,"rowsWritten":50}}],"token":"private-marker"}

    def test_bounds(self):
        row=tools["parse_day"](self.data,day)
        self.assertFalse(row["review"])
        self.assertNotIn("private-marker",tools["report"]([row]))
        self.worker["quantiles"]["cpuTimeP95"]=7000
        self.assertTrue(tools["parse_day"](self.data,day)["review"])
        self.worker["quantiles"]["cpuTimeP95"]=6999
        self.worker["max"]["cpuTime"]=10001
        self.assertTrue(tools["parse_day"](self.data,day)["review"])

    def test_incomplete(self):
        for key,value in [("workerTotal",[]),("d1",[]),("endUtc","2026-12-27T00:01:00Z"),
                          ("cpuUnit","ms"),("d1",[{"sum":{"rowsRead":True,"rowsWritten":10}}])]:
            with self.assertRaises(ValueError):
                tools["parse_day"]({**self.data,key:value},day)


if __name__=="__main__":
    unittest.main()
