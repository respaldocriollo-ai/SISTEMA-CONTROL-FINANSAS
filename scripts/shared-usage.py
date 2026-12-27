"""Read only aggregated Workers, Durable Objects and D1 totals on the account of the pinned pilot."""
from datetime import datetime, timedelta, timezone, date
from pathlib import Path
import argparse
import json
import os
import runpy
import tomllib
import urllib.request
import runpy as _runpy
telemetry = _runpy.run_path(str(Path(__file__).with_name("telemetry_http.py")))
import urllib.error

LIMITS = runpy.run_path(str(Path(__file__).with_name("estimate-capacity.py")))["LIMITS"]
LIMITS = {**LIMITS,"durableRequests":100_000}
QUERY = """
query DailyAccount($account:string, $start:Time, $end:Time) {
 viewer { accounts(filter:{accountTag:$account}) {
  worker: workersInvocationsAdaptive(limit:1, filter:{datetime_geq:$start, datetime_lt:$end}) {sum {requests}}
  durable: durableObjectsInvocationsAdaptiveGroups(limit:1, filter:{datetime_geq:$start, datetime_lt:$end}) {sum {requests}}
  d1: d1AnalyticsAdaptiveGroups(limit:1, filter:{datetime_geq:$start, datetime_lt:$end}) {sum {rowsRead rowsWritten}}
 } }
}
"""


def totals(payload):
    if payload.get("errors"):
        raise ValueError("GraphQL")
    account, = payload["data"]["viewer"]["accounts"]
    workers, = account["worker"]
    durable, = account["durable"]
    db, = account["d1"]
    result = {"durableRequests": durable["sum"]["requests"], "requests": workers["sum"]["requests"],
              "rowsRead": db["sum"]["rowsRead"], "rowsWritten": db["sum"]["rowsWritten"]}
    if any(type(value) is not int or value < 0 for value in result.values()):
        raise ValueError("Invalid usage")
    return result


def interval(day, now):
    start = datetime.combine(day, datetime.min.time(), tzinfo=timezone.utc)
    end = min(now - timedelta(minutes=15), start + timedelta(days=1))
    if end <= start:
        raise ValueError("Incomplete day")
    return start,end


def summary(usage,start,end):
    return {"startUtc":start.isoformat(),"endUtc":end.isoformat(),
            "fullDay":end-start==timedelta(days=1),
            "accountTotals":usage,
            "marginAgainstFreeReference":{k:limit-usage[k] for k,limit in LIMITS.items()}}


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("day",type=date.fromisoformat)
    args=parser.parse_args()
    try:
        start,end=interval(args.day,datetime.now(timezone.utc))
        cfg=json.loads(Path("wrangler.pilot.local.json").read_text())
        telemetry["validate_target"](cfg)
        session=Path(os.environ["XDG_CONFIG_HOME"])/".wrangler/config/default.toml"
        token=tomllib.loads(session.read_text())["oauth_token"]
        variables={"account":cfg["account_id"],"start":start.isoformat(),"end":end.isoformat()}
        data=totals(telemetry["read"](QUERY,variables,token))
        print(json.dumps(summary(data,start,end)))
    except urllib.error.HTTPError as err:
        parser.error(f"Cloudflare HTTP {err.code}. Revisar sesión y permisos.")
    except (ValueError,KeyError,TypeError,OSError,AttributeError):
        parser.error("Medición incompleta. Revisar fecha UTC, configuración local, permisos y retención.")


if __name__=="__main__":
    main()
