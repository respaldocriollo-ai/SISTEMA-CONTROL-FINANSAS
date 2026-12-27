"""Only public aggregate counts for completed UTC days of the Finansas pilot."""
import argparse
from datetime import date, datetime, timedelta, timezone
import json
from pathlib import Path
import runpy
import subprocess
import sys

folder = Path(__file__).resolve().parent
limits = runpy.run_path(str(folder/"estimate-capacity.py"))["LIMITS"]


def number(n):
    if type(n) is not int or n < 0:
        raise ValueError("invalid count")
    return n


def parse_day(data, day):
    start = datetime.combine(day, datetime.min.time(), tzinfo=timezone.utc)
    end = start + timedelta(days=1)
    if (data["cpuUnit"] != "microseconds" or datetime.fromisoformat(data["startUtc"]) != start
            or datetime.fromisoformat(data["endUtc"]) != end):
        raise ValueError("unexpected interval")
    worker, = data["workerTotal"]
    database, = data["d1"]
    calls = number(worker["sum"]["requests"])
    errors = number(worker["sum"]["errors"])
    peak = number(worker["max"]["cpuTime"])
    p95 = number(worker["quantiles"]["cpuTimeP95"])
    if not calls or errors > calls or p95 > peak:
        raise ValueError("inconsistent summary")
    usage = {"requests": calls, "rowsRead": number(database["sum"]["rowsRead"]),
             "rowsWritten": number(database["sum"]["rowsWritten"])}
    return {"day": day.isoformat(), "pilotOnly": usage, "errors": errors,
            "cpuP95us": p95, "cpuMaxUs": peak,
            "review": errors > 0 or p95 >= 7000 or peak > 10000 or
                      any(usage[k] >= v for k,v in limits.items())}


def report(days):
    if not days:
        raise ValueError("missing days")
    rows = ["| Día UTC | Solicitudes | Errores | Filas leídas | Filas escritas | CPU p95 ms | Máxima ms | Revisar |",
            "|---|---:|---:|---:|---:|---:|---:|:---:|"]
    for item in days:
        usage = item["pilotOnly"]
        rows.append(f"| {item['day']} | {usage['requests']} | {item['errors']} | {usage['rowsRead']} | "
                    f"{usage['rowsWritten']} | {item['cpuP95us']/1000:.3f} | {item['cpuMaxUs']/1000:.3f} | "
                    f"{'Sí' if item['review'] else '—'} |")
    return "\n".join(rows)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--days",type=int,choices=range(1,8),default=1)
    parser.add_argument("--end",type=date.fromisoformat,help="Último día UTC completo, inclusivo")
    args = parser.parse_args()
    now = datetime.now(timezone.utc)
    last = args.end or (now-timedelta(minutes=15)).date()-timedelta(days=1)
    if last >= (now-timedelta(minutes=15)).date():
        parser.error("Esperar al menos 15 minutos tras el cierre UTC")
    results = []
    for i in reversed(range(args.days)):
        day = last-timedelta(days=i)
        command = [sys.executable,str(folder/"pilot-capacity.py"),"--from",day.isoformat()+"T00:00:00Z",
                   "--to",(day+timedelta(days=1)).isoformat()+"T00:00:00Z"]
        call = subprocess.run(command,capture_output=True,text=True)
        if call.returncode:
            parser.error(f"Falló la lectura del piloto para {day}. Verificar sesión, permisos y retención.")
        try:
            results.append(parse_day(json.loads(call.stdout),day))
        except (ValueError, TypeError, KeyError):
            parser.error(f"Telemetría incompleta para {day}. No se asignaron ceros.")
    print(report(results))


if __name__ == "__main__":
    main()
