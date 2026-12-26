"""Read aggregate Cloudflare metrics for the configured Finansas pilot."""
import argparse
import datetime as dt
import json
import os
from pathlib import Path
import tomllib
import urllib.error
import urllib.request

QUERY = """
query PilotCapacity($account: string, $worker: string, $database: string, $start: Time, $end: Time) {
  viewer {
    accounts(filter: {accountTag: $account}) {
      workerTotal: workersInvocationsAdaptive(limit: 1,
        filter: {scriptName: $worker, datetime_geq: $start, datetime_lt: $end}) {
        sum { requests errors subrequests }
        quantiles { cpuTimeP50 cpuTimeP95 cpuTimeP99 }
        max { cpuTime }
      }
      worker: workersInvocationsAdaptive(limit: 20,
        filter: {scriptName: $worker, datetime_geq: $start, datetime_lt: $end}) {
        dimensions { scriptVersion eventType usageModel }
        sum { requests errors subrequests }
        quantiles { cpuTimeP50 cpuTimeP95 cpuTimeP99 }
        max { cpuTime }
      }
      d1: d1AnalyticsAdaptiveGroups(limit: 1,
        filter: {databaseId: $database, datetime_geq: $start, datetime_lt: $end}) {
        sum { readQueries writeQueries rowsRead rowsWritten }
      }
    }
  }
}
"""


def smoke_window(run):
    count = run["reportRequestCount"]
    annual = run.get("annual") is True
    if (not isinstance(count, int) or count < 2 or count > (732 if annual else 10)
            or (annual and (run["requestedDays"] != [366] or count < 27))
            or run["repetitions"] != (1 if annual else count)
            or len(run["results"]) != run["repetitions"] or any(r["status"] != 200 for r in run["results"])
            or run.get("sessionRevoked") is not True or run.get("deniedAccountHidden") is False):
        raise ValueError
    start, end = [dt.datetime.fromisoformat(run[key]) for key in ("reportStartedAtUtc", "reportFinishedAtUtc")]
    if start.utcoffset() is None or end.utcoffset() is None or start >= end:
        raise ValueError
    # The repeated smoke reserves five seconds before and after its read-only requests.
    return (start.replace(microsecond=0) - dt.timedelta(seconds=1),
            end.replace(microsecond=0) + dt.timedelta(seconds=2), count)


def classify(metrics, expected):
    totals = metrics.get("workerTotal") or []
    if not totals:
        return "pending"
    total = totals[0]
    if total["sum"]["requests"] != expected or len(metrics.get("worker") or []) != 1:
        return "inconclusive"
    if total["sum"]["errors"]:
        return "errors"
    cpu = total.get("max", {}).get("cpuTime")
    if cpu is None:
        return "inconclusive"
    return "over_budget" if cpu > 10000 else "within_sample_budget"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--minutes", type=int, default=60, choices=range(5, 1441), metavar="5–1440")
    parser.add_argument("--from", dest="from_utc", metavar="ISO-8601")
    parser.add_argument("--to", dest="to_utc", metavar="ISO-8601")
    parser.add_argument("--config", type=Path, default=Path("wrangler.pilot.local.json"))
    parser.add_argument("--smoke", type=Path, help="Resultado JSON de una prueba repetida de cortes")
    args = parser.parse_args()
    expected = None
    if args.smoke:
        if args.from_utc or args.to_utc:
            parser.error("--smoke sustituye a --from y --to.")
        try:
            start, end, expected = smoke_window(json.loads(args.smoke.read_text()))
            args.from_utc, args.to_utc = start.isoformat(), end.isoformat()
        except (OSError, KeyError, TypeError, ValueError, OverflowError):
            parser.error("Se necesita una prueba anual o repetida válida con sesión cerrada.")
    config = json.loads(args.config.read_text())
    if config.get("name") != "sistema-control-finansas-piloto":
        raise SystemExit("La configuración debe corresponder al Worker piloto de Finansas.")
    database = next(binding for binding in config["d1_databases"] if binding["binding"] == "DB")
    if database.get("database_name") != config["name"]:
        raise SystemExit("La configuración no apunta a la base D1 del piloto.")
    profile = Path(os.environ.get("XDG_CONFIG_HOME", "/workspace/scratch/finansas-wrangler"))
    session = profile / ".wrangler" / "config" / "default.toml"
    token = tomllib.loads(session.read_text()).get("oauth_token") if session.is_file() else None
    if not token:
        raise SystemExit("Falta la sesión OAuth de Wrangler. Consulta la guía operativa.")

    now = dt.datetime.now(dt.timezone.utc)
    if bool(args.from_utc) != bool(args.to_utc):
        parser.error("--from y --to se usan juntos.")
    if args.from_utc:
        try:
            parsed_start = dt.datetime.fromisoformat(args.from_utc)
            parsed_end = dt.datetime.fromisoformat(args.to_utc)
            if (parsed_start.utcoffset() is None or parsed_end.utcoffset() is None or parsed_end > now
                    or not dt.timedelta(0) < parsed_end - parsed_start <= dt.timedelta(days=1)):
                raise ValueError
            start = parsed_start.astimezone(dt.timezone.utc)
            end = parsed_end.astimezone(dt.timezone.utc)
        except ValueError:
            parser.error("El intervalo debe incluir zona horaria, quedar en el pasado y durar hasta un día.")
    else:
        end = now
        start = end - dt.timedelta(minutes=args.minutes)
    variables = {
        "account": config["account_id"], "worker": config["name"], "database": database["database_id"],
        "start": start.isoformat(), "end": end.isoformat(),
    }
    request = urllib.request.Request(
        "https://api.cloudflare.com/client/v4/graphql", method="POST",
        data=json.dumps({"query": QUERY, "variables": variables}).encode(),
        headers={"Content-Type": "application/json", "Authorization": "Bearer " + token},
    )
    try:
        with urllib.request.urlopen(request, timeout=20) as response:
            metrics = json.load(response)
    except urllib.error.HTTPError as error:
        raise SystemExit(f"Cloudflare GraphQL devolvió HTTP {error.code}. Verifica la sesión o sus permisos.") from None
    except (TimeoutError, urllib.error.URLError):
        raise SystemExit("No se pudo consultar la telemetría en 20 segundos.") from None

    for error in metrics.get("errors") or []:
        print(error.get("message", "Error de Cloudflare GraphQL"))
    viewer = (metrics.get("data") or {}).get("viewer") or {}
    accounts = viewer.get("accounts") or []
    if not accounts:
        raise SystemExit("Cloudflare no devolvió datos para la cuenta del piloto.")
    assessment = {}
    if expected is not None:
        assessment = {"expectedRequests": expected, "sampleStatus": classify(accounts[0], expected),
                      "cpuBudgetMicroseconds": 10000}
    print(json.dumps({
        **assessment,
        "startUtc": start.isoformat(), "endUtc": end.isoformat(), "cpuUnit": "microseconds",
        "workerMetricRowLimit": 20, **accounts[0],
    }, indent=2))
    return 1 if metrics.get("errors") else 0


if __name__ == "__main__":
    raise SystemExit(main())
