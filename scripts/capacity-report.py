"""Print a redacted Markdown table from verified, non-overlapping pilot windows."""
import argparse
from datetime import datetime, timedelta
import json
from pathlib import Path
import re
import runpy

minimum = runpy.run_path(str(Path(__file__).with_name("verify-pilot-probes.py")))["minimum"]


def report(version, samples, *, single_report=False):
    thresholds = minimum.copy()
    if single_report:
        thresholds.update({'report': 1, 'loan-report': 1})
    if not re.fullmatch(r"[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}", version):
        raise ValueError("Versión no válida")
    rows = []
    last = None
    for sample in sorted(samples, key=lambda s: s["startUtc"]):
        start, end = (datetime.fromisoformat(sample[k]) for k in ("startUtc", "endUtc"))
        if (start.utcoffset() != timedelta() or end.utcoffset() != timedelta()
                or end <= start or (last and start < last)):
            raise ValueError("Intervalos superpuestos o sin UTC")
        last = end
        name = sample["route"]
        if name not in minimum or sample["readStatus"] != "verified_read_sample":
            raise ValueError("Muestra incompleta o fuera del objetivo")
        worker, = sample["worker"]
        total, = sample["workerTotal"]
        database, = sample["d1"]
        counters = database["sum"]
        n = sample["expectedRequests"]
        p95 = total["quantiles"]["cpuTimeP95"]
        peak = total["max"]["cpuTime"]
        queries = counters["readQueries"]
        reads = counters["rowsRead"]
        if (worker["dimensions"]["scriptVersion"] != version or
                sample["cpuUnit"] != "microseconds" or
                any(type(v) is not int or v < 0 for v in (n, p95, peak, queries, reads)) or
                not 1 <= n <= 10 or total["sum"]["requests"] != n or total["sum"]["errors"] != 0 or
                queries < thresholds[name]*n or counters["writeQueries"] or counters["rowsWritten"] or
                p95 >= 7000 or peak > 10000 or peak < p95):
            raise ValueError("Revisar métricas de " + name)
        rows.append(f"| {start:%Y-%m-%d %H:%M:%S} | {name} | {n} | {p95/1000:.3f} | {peak/1000:.3f} | {queries} | {reads} |")
    if not rows:
        raise ValueError("Faltan mediciones")
    return "\n".join([f"Worker `{version}`", "",
        "| Inicio UTC | Ruta | Solicitudes | CPU p95 ms | Máxima ms | Consultas D1 | Filas leídas |",
        "|---|---|---:|---:|---:|---:|---:|", *rows])


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("version")
    parser.add_argument("files", nargs="+", type=Path)
    parser.add_argument("--single-report", action="store_true", help="Desde 86d6f84 con autorización integrada en la consulta")
    args = parser.parse_args()
    try:
        print(report(args.version, [json.loads(line) for path in args.files
                                     for line in path.read_text().splitlines()], single_report=args.single_report))
    except (KeyError, TypeError, ValueError, OSError):
        parser.error("No se generó la tabla. Verificar versión, intervalos y resultados completos.")
