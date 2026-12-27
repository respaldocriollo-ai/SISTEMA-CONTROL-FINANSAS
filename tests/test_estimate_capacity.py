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

    def test_only_additional_requests(self):
        self.data.update(perBox={},shared={},additionalPerBox={"requests":3,"rowsRead":10,"rowsWritten":1})
        result=estimate(self.data,{})
        self.assertEqual(result["daily"]["requests"]["projected"],7)
        self.assertEqual(result["daily"]["rowsRead"]["projected"],25)
        self.assertEqual(result["daily"]["rowsWritten"]["projected"],17)
        self.data["additionalPerBox"]["requests"]=0
        with self.assertRaises(ValueError):
            estimate(self.data,{})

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
        costs=mod["rates"](mod["PREVIOUS"].read_text())
        self.assertEqual(len(costs),21)
        self.assertEqual(costs["workpaper"],31)
        self.assertEqual(costs["portfolio"],36)

    def test_incremental_writes(self):
        self.data["additionalPerBox"]={"requests":100,"rowsRead":200,"rowsWritten":30000}
        result=estimate(self.data,{"summary":10})
        self.assertEqual(result["modeledBoxCeiling"],2)
        self.assertEqual(result["limitingResources"],["rowsWritten"])
        self.assertEqual(result["perBoxIncrement"],{"requests":103,"rowsRead":230,"rowsWritten":30000})
        self.assertEqual(result["daily"]["rowsWritten"]["projected"],60015)
        self.assertTrue(result["withinScenario"])
        self.data["boxes"]=3
        self.assertFalse(estimate(self.data,{"summary":10})["withinScenario"])
        for value in (None,{},{"requests":1,"rowsRead":0,"rowsWritten":True}):
            with self.assertRaises(ValueError):
                estimate({**self.data,"additionalPerBox":value},{"summary":10})

    def test_journal_metadata(self):
        self.data.update(perBox={},shared={},journalPerBox=dict.fromkeys(mod["JOURNAL"],1))
        result=estimate(self.data,{})
        self.assertEqual(result["localJournalModelPerBox"],{"requests":6,"rowsRead":167,"rowsWritten":36})
        self.assertEqual(result["daily"]["rowsWritten"]["projected"],87)
        self.assertEqual(result["daily"]["rowsRead"]["projected"],339)
        self.assertEqual(result["daily"]["requests"]["projected"],13)
        for item in [{"cash":1},{"mixedIncome":-1},{"close":True},None]:
            with self.assertRaises(ValueError):
                estimate({**self.data,"journalPerBox":item},{})

    def test_dense(self):
        with self.assertRaises(ValueError):
            estimate(self.data,{"summary":10},dense=True)
        self.data.update(perBox={},shared={},journalPerBox=dict.fromkeys(mod["JOURNAL"],1))
        result=estimate(self.data,{},dense=True)
        self.assertEqual(result["localJournalModelPerBox"],{"requests":6,"rowsRead":4488,"rowsWritten":36})

    def test_latest_dense(self):
        costs=mod["rates"](mod["LATEST"].read_text())
        self.assertEqual(len(costs),21)
        self.assertEqual(costs["workpaper"],43)
        scenario=json.loads((mod["TABLE"].parents[1]/"scripts/fixtures/volume-shared-example.json").read_text())
        result=estimate(scenario,costs,dense=True)
        self.assertEqual(result["daily"]["rowsRead"]["projected"],3409721)
        self.assertEqual(result["daily"]["rowsWritten"]["projected"],22190)
        self.assertEqual(result["daily"]["requests"]["projected"],6943)

    def test_base_december(self):
        costs=mod["rates"](mod["DECEMBER_BASE"].read_text())
        self.assertEqual(len(costs),21)
        self.assertEqual([costs[k] for k in ("report","loan-report","portfolio","workpaper")],[2062,100,30,36])

    def test_read_ceiling(self):
        def ceiling(cost=10):
            return estimate(self.data,{"summary":cost})["readOnlyBoxCeilingAtFixedOtherUsage"]
        self.assertEqual(ceiling(),(80000-2)//3)
        self.assertEqual(ceiling(1000),(4000000-1005)//3000)
        self.data["perBox"]={}
        self.assertIsNone(ceiling())
        self.data["otherUsage"]["rowsWritten"]=80001
        self.assertEqual(ceiling(),0)

    def test_evidence(self):
        costs=mod["rates"](mod["TABLE"].read_text())
        self.assertEqual(len(costs),19)
        self.assertEqual(costs["summary"],377)
        self.assertEqual(costs["alerts"],104)
        self.assertEqual(costs["statement"],4466)


if __name__=="__main__":
    unittest.main()
