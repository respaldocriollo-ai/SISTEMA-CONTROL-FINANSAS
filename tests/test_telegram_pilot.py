from pathlib import Path
import runpy
import unittest

module = runpy.run_path(str(Path(__file__).resolve().parents[1]/"scripts/telegram-pilot.py"))


class Registration(unittest.TestCase):
    def test_registration(self):
        for scenario in ("other", "wrong", "inactive", "bad_secret", "ok"):
            calls = []
            def mock(host, path, data, headers=None):
                if host == module["HOST"]:
                    if scenario == "inactive":
                        return 503, {}
                    if not headers or scenario == "bad_secret":
                        return 403, {}
                    return 200, {"ok": True}
                self.assertEqual(host, "api.telegram.org")
                method = path.split("/")[-1]
                if method == "getMe":
                    result = {"username": "otherbot" if scenario == "wrong" else "demoBot"}
                elif method == "getWebhookInfo":
                    result = {"url": module["URL"] if calls else "https://example.org" if scenario == "other" else ""}
                else:
                    self.assertEqual(method, "setWebhook")
                    self.assertFalse(data["drop_pending_updates"])
                    self.assertEqual(data["url"], module["URL"])
                    calls.append(method)
                    result = True
                return 200, {"ok": True, "result": result}

            args = ("demoBot", "123:"+"x"*35, "y"*40, mock)
            if scenario == "ok":
                module["register"](*args)
                self.assertEqual(calls, ["setWebhook"])
            else:
                with self.assertRaises(ValueError):
                    module["register"](*args)
                self.assertEqual(calls, [])


if __name__ == "__main__":
    unittest.main()
