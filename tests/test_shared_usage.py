import unittest
import runpy
from datetime import date, datetime, timezone
from pathlib import Path

usage=runpy.run_path(str(Path(__file__).resolve().parents[1]/"scripts/shared-usage.py"))


class SharedUsage(unittest.TestCase):
    def setUp(self):
        self.account={"worker":[{"sum":{"requests":500}}],
                      "durable":[{"sum":{"requests":10}}],
                      "d1":[{"sum":{"rowsRead":5_000_001,"rowsWritten":700}}]}
        self.data={"data":{"viewer":{"accounts":[self.account]}}}
        self.now=datetime(2026,12,27,18,15,tzinfo=timezone.utc)

    def test_margin_and_scope(self):
        totals=usage["totals"](self.data)
        self.assertEqual(totals["durableRequests"],10)
        result=usage["summary"](totals,*usage["interval"](date(2026,12,26),self.now))
        self.assertTrue(result["fullDay"])
        self.assertEqual(result["marginAgainstFreeReference"]["rowsRead"],-1)
        self.assertNotIn("dimensions",usage["QUERY"])

    def test_no_redirect_or_forwarded_secret(self):
        from unittest.mock import patch
        import io
        with patch("urllib.request.build_opener") as opener:
            opener.return_value.open.return_value=io.BytesIO(b'{"data":{}}')
            usage["telemetry"]["read"]("query",{},"synthetic")
            handler=opener.call_args.args[0]
            req=opener.return_value.open.call_args.args[0]
            self.assertNotIn("Authorization",req.headers)
            self.assertEqual(req.unredirected_hdrs["Authorization"],"Bearer synthetic")
            for code in (301,302,303,307,308):
                self.assertIsNone(handler.redirect_request(req,None,code,"",{},"https://example.invalid"))

    def test_other_account_rejected(self):
        name="sistema-control-finansas-piloto"
        db={"binding":"DB","database_name":name,"database_id":"01c75917-b1ef-4ea1-ab78-eca102a8a707"}
        with self.assertRaises(ValueError):
            usage["telemetry"]["validate_target"]({"name":name,"account_id":"66bc03834442"+"0"*20,
                                                   "d1_databases":[db]})

    def test_partial(self):
        start,end=usage["interval"](self.now.date(),self.now)
        self.assertEqual((start.hour,end.hour,end.minute),(0,18,0))
        with self.assertRaises(ValueError):
            usage["interval"](date(2026,12,28),self.now)

    def test_fail_closed(self):
        with self.assertRaises(ValueError):
            usage["totals"]({**self.data,"errors":[{"message":"partial"}]})
        self.account["worker"][0]["sum"]["requests"]=False
        with self.assertRaises(ValueError):
            usage["totals"](self.data)
        self.account["d1"]=[]
        with self.assertRaises(ValueError):
            usage["totals"](self.data)


if __name__=="__main__":
    unittest.main()
