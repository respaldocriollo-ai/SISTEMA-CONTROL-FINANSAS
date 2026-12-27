import unittest
import runpy
import json
from pathlib import Path

mod=runpy.run_path(str(Path(__file__).resolve().parents[1]/"scripts/estimate-capacity.py"))
estimate=mod["estimate"]


class ScenarioTest(unittest.TestCase):
    def setUp(self):
        self.data={"boxes":2,"perBox":{"summary":3},"shared":{"summary":1},
                   "otherUsage":{"requests":1,"rowsRead":5,"rowsWritten":15},"reservePercent":20}

    def test_count_once(self):
        result=estimate(self.data,{"summary":10})
        self.assertEqual(result["daily"]["requests"]["projected"],8)
        self.assertEqual(result["daily"]["rowsRead"]["projected"],75)
        self.assertEqual(result["daily"]["rowsWritten"]["remaining"],79985)
        self.assertTrue(result["withinScenario"])

    def test_margin(self):
        self.data["otherUsage"]["rowsWritten"]=80000
        self.assertTrue(estimate(self.data,{"summary":10})["withinScenario"])
        self.data["otherUsage"]["rowsWritten"]+=1
        self.assertFalse(estimate(self.data,{"summary":10})["withinScenario"])

    def test_incomplete(self):
        for field,value in [("perBox",{"unknown":1}),("boxes",False),("reservePercent",100),
                            ("otherUsage",{}),("shared",{"summary":-1})]:
            with self.assertRaises(ValueError):
                estimate({**self.data,field:value},{"summary":10})
        with self.assertRaises(ValueError):
            json.loads('{"boxes":1,"boxes":2}',object_pairs_hook=mod["unique"])

    def test_current_release(self):
        costs=mod["rates"](mod["LATEST"].read_text())
        self.assertEqual(len(costs),21)
        self.assertEqual(costs["workpaper"],31)
        self.assertEqual(costs["portfolio"],36)

    def test_evidence(self):
        costs=mod["rates"](mod["TABLE"].read_text())
        self.assertEqual(len(costs),19)
        self.assertEqual(costs["summary"],377)
        self.assertEqual(costs["alerts"],104)
        self.assertEqual(costs["statement"],4466)


if __name__=="__main__":
    unittest.main()
