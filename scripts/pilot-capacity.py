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
    ui = run.get("uiRanges") is True
    results = run["results"]
    if (type(count) is not int or type(run["repetitions"]) is not int
            or run.get("sessionRevoked") is not True or run.get("deniedAccountHidden") is False
            or any(row["status"] != 200 for row in results)):
        raise ValueError
    if ui or annual:
        days = run["requestedDays"]
        if (ui and annual or annual and days != [366] or run["repetitions"] != 1
                or not isinstance(days, list) or not days or len(days) != len(results)
                or any(type(n) is not int or n not in (1, 7, 14, 31, 93, 366) for n in days)
                or len(set(days)) != len(days)
                or not sum((n + 13) // 14 for n in days) <= count <= 2 * sum(days)):
            raise ValueError
        for n, row in zip(days, results):
            if (row.get("days") != n or row.get("dayRows") != n
                    or any(type(row.get(key)) is not int or row[key] <= 0
                           for key in ("pdfBytes", "xlsxBytes"))):
                raise ValueError
    elif not 2 <= count <= 10 or run["repetitions"] != count or len(results) != count:
        raise ValueError
    start, end = [dt.datetime.fromisoformat(run[key]) for key in ("reportStartedAtUtc", "reportFinishedAtUtc")]
    if start.utcoffset() is None or end.utcoffset() is None or start >= end:
        raise ValueError
    # Preserve the margins for archived runs without the isolation marker.
    isolation = run.get("isolationSeconds", 5)
    if type(isolation) is not int or isolation not in (5, 12):
        raise ValueError
    if isolation == 12:
        return (start.replace(microsecond=0) - dt.timedelta(seconds=8),
                end.replace(microsecond=0) + dt.timedelta(seconds=8), count)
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


def assess_read_only(metrics, expected, version, *, cash_cut=False):
    """Do not infer a passing read test from incomplete or mixed telemetry."""
    status = classify(metrics, expected)
    if status != "within_sample_budget":
        return status
    row = metrics["worker"][0]
    dimensions = row.get("dimensions") or {}
    if (dimensions.get("scriptVersion") != version or dimensions.get("eventType") != "fetch"
            or row.get("sum", {}).get("requests") != expected):
        return "inconclusive"
    quantiles = metrics["workerTotal"][0].get("quantiles") or {}
    p95 = quantiles.get("cpuTimeP95")
    if p95 is None:
        return "pending"
    if p95 >= 7000:
        return "above_target"
    database = metrics.get("d1") or []
    if not database or not database[0].get("sum", {}).get("rowsRead"):
        return "pending"
    stats = database[0]["sum"]
    if stats.get("rowsWritten") != 0 or stats.get("writeQueries") != 0:
        return "writes_observed"
    if cash_cut:
        # One authenticated session lookup and three report queries per request.
        queries = stats.get("readQueries")
        if type(queries) is not int or queries < 4 * expected:
            return "pending"
        if queries > 4 * expected:
            return "inconclusive"
    return "verified_read_sample"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--minutes", type=int, default=60, choices=range(5, 1441), metavar="5–1440")
    parser.add_argument("--from", dest="from_utc", metavar="ISO-8601")
    parser.add_argument("--to", dest="to_utc", metavar="ISO-8601")
    parser.add_argument("--config", type=Path, default=Path("wrangler.pilot.local.json"))
    parser.add_argument("--smoke", type=Path, help="Resultado JSON de una prueba repetida de cortes")
    parser.add_argument("--expected-requests", type=int, help="Cantidad conocida de lecturas aisladas en el intervalo")
    parser.add_argument("--verify-read-version", help="Exigir versión del Worker, p95 inferior a 7 ms y ausencia de escrituras D1")
    args = parser.parse_args()
    expected = args.expected_requests
    if expected is not None and (expected < 1 or args.smoke or not args.from_utc or not args.to_utc):
        parser.error("--expected-requests requiere un intervalo explícito sin --smoke.")
    if args.verify_read_version and not (expected or args.smoke):
        parser.error("La verificación requiere --smoke o --expected-requests.")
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
    if args.verify_read_version:
        assessment["readStatus"] = assess_read_only(accounts[0], expected, args.verify_read_version, cash_cut=bool(args.smoke))
        assessment["p95TargetMicroseconds"] = 7000
    print(json.dumps({
        **assessment,
        "startUtc": start.isoformat(), "endUtc": end.isoformat(), "cpuUnit": "microseconds",
        "workerMetricRowLimit": 20, **accounts[0],
    }, indent=2))
    if metrics.get("errors"):
        return 1
    if args.verify_read_version and assessment["readStatus"] != "verified_read_sample":
        return 2
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
