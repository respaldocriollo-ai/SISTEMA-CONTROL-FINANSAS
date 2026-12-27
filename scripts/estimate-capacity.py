"""Offline quota scenario. Reads only the published, redacted pilot measurements."""
from pathlib import Path
import argparse
import json
import re

TABLE = Path(__file__).resolve().parents[1] / "docs/capacidad-e669ec1.md"
PREVIOUS = TABLE.with_name("capacidad-1a737a5.md")
DECEMBER_BASE = TABLE.with_name("medicion-00d7758.md")
LATEST = TABLE.with_name("medicion-fbc7904.md")
LIMITS = {"requests": 100_000, "rowsRead": 5_000_000, "rowsWritten": 100_000}


def integer(value):
    if type(value) is not int or not 0 <= value <= 10**9:
        raise ValueError("Se esperan cantidades enteras entre 0 y 1 000 000 000")
    return value


def rates(text):
    costs = {}
    for line in text.splitlines():
        if not re.match(r"^\| \d{4}-", line):
            continue
        _, _, key, count, p95, peak, queries, rows, _ = map(str.strip, line.split("|"))
        n, rows = integer(int(count)), integer(int(rows))
        if not n or not re.fullmatch("[a-z-]+", key) or int(queries) < n or not 0 <= float(p95) < 7 or not float(p95) <= float(peak) <= 10:
            raise ValueError("Medición fuera del objetivo")
        costs[key] = max(costs.get(key, 0), (rows + n - 1)//n)
    if not costs:
        raise ValueError("Falta la tabla de mediciones")
    return costs


# Local D1 metadata from scripts/bench-d1-journal.mjs, schema 0053.
# A sensitivity model only. Actual reads depend on history and activity density.
JOURNAL = {"mixedIncome": (23,16), "retryIncome": (5,0), "reverse": (20,16),
           "retryReverse": (7,0), "close": (53,4), "retryClose": (59,0)}


DENSE_JOURNAL = {**JOURNAL, "mixedIncome": (24,16), "close": (2165,4), "retryClose": (2267,0)}


def journal_cost(counts, dense=False):
    if not isinstance(counts,dict) or set(counts)-set(JOURNAL):
        raise ValueError("Revisar operaciones por caja")
    prices = DENSE_JOURNAL if dense else JOURNAL
    result=dict.fromkeys(LIMITS,0)
    for key,count in counts.items():
        reads,writes=prices[key]
        result["requests"]+=integer(count)
        result["rowsRead"]+=reads*count
        result["rowsWritten"]+=writes*count
    return result


def estimate(scenario, costs, dense=False):
    required = {"boxes", "perBox", "shared", "otherUsage", "reservePercent"}
    if not isinstance(scenario, dict) or set(scenario) - {"additionalPerBox","journalPerBox"} != required:
        raise ValueError("Revisar campos del escenario")
    boxes = integer(scenario["boxes"])
    reserve = integer(scenario["reservePercent"])
    usage = scenario["otherUsage"]
    if not boxes or reserve >= 100 or not isinstance(usage, dict) or set(usage) != set(LIMITS):
        raise ValueError("Revisar número de cajas, margen y uso adicional")
    totals = {k: integer(usage[k]) for k in LIMITS}
    detail = {}
    extra = scenario.get("additionalPerBox", dict.fromkeys(LIMITS, 0))
    if not isinstance(extra, dict) or set(extra) != set(LIMITS):
        raise ValueError("Indicar los tres consumos adicionales por caja")
    per_box = {key: integer(extra[key]) for key in LIMITS}
    local = journal_cost(scenario.get("journalPerBox",{}), dense)
    if dense and not local["requests"]:
        raise ValueError("El modelo denso requiere operaciones del diario")
    for key in per_box:
        per_box[key] += local[key]
    for key, amount in per_box.items():
        totals[key] += boxes * amount
    for key, factor in (("perBox", boxes), ("shared", 1)):
        part = scenario[key]
        if not isinstance(part, dict) or set(part) - set(costs):
            raise ValueError("Ruta desconocida o cantidades inválidas")
        for route, calls in part.items():
            n = factor * integer(calls)
            if key == "perBox":
                per_box["requests"] += calls
                per_box["rowsRead"] += calls * costs[route]
            detail[route] = detail.get(route, 0) + n
            totals["requests"] += n
            totals["rowsRead"] += n * costs[route]
    if not sum(detail.values()) and not per_box["requests"]:
        raise ValueError("Faltan solicitudes por modelar")
    budgets = {}
    for key, limit in LIMITS.items():
        allowed = limit * (100-reserve)//100
        budgets[key] = {"projected": totals[key], "limit": limit, "afterReserve": allowed,
                        "remaining": allowed - totals[key]}
    # Marginal load including declared per-box operations. Other account activity stays fixed in this projection.
    ceilings = {}
    for key, unit in per_box.items():
        remaining = budgets[key]["remaining"]
        if unit:
            ceilings[key] = max(0, boxes + remaining // unit)
        elif remaining < 0:
            ceilings[key] = 0
    ceiling = min(ceilings.values(), default=None)
    field = "modeledBoxCeiling" if "additionalPerBox" in scenario or local["requests"] else "readOnlyBoxCeilingAtFixedOtherUsage"
    return {"boxes": boxes, field: ceiling,
            "localJournalModelPerBox":local,
            "limitingResources": sorted(k for k, v in ceilings.items() if v == ceiling),
            "perBoxIncrement": per_box, "routes": {k: {"calls": n, "rowsRead": n * costs[k]} for k,n in sorted(detail.items())},
            "daily": budgets, "withinScenario": all(b["remaining"] >= 0 for b in budgets.values())}


def unique(pairs):
    data = dict(pairs)
    if len(data) != len(pairs):
        raise ValueError("Hay campos duplicados")
    return data


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("scenario", type=Path)
    group = parser.add_mutually_exclusive_group()
    group.add_argument("--previous", action="store_true", help="Reproducir 1a737a5")
    group.add_argument("--base-00d7758", action="store_true", help="Reproducir 00d7758")
    group.add_argument("--latest", action="store_true",
                        help="Usar la muestra de 21 rutas del Worker fbc7904")
    parser.add_argument("--dense", action="store_true", help="Usar los máximos del ensayo local con 96 ingresos y dos reversos")
    args = parser.parse_args()
    try:
        data = json.loads(args.scenario.read_text(), object_pairs_hook=unique)
        table = LATEST if args.latest else DECEMBER_BASE if args.base_00d7758 else PREVIOUS if args.previous else TABLE
        result = estimate(data, rates(table.read_text()), args.dense)
        result["journalBenchmark"] = "dense-96" if args.dense else "single"
        result["evidence"] = table.name
    except (OSError, TypeError, ValueError):
        parser.error("Revisar escenario y tabla de capacidad. Ver docs/escenarios-capacidad.md")
    print(json.dumps(result, indent=2))
    raise SystemExit(0 if result["withinScenario"] else 2)
