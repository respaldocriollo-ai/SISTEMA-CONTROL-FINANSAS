"""Audit all telemetry samples including inconclusive batches. No network."""
from collections import Counter
import argparse
import json
from pathlib import Path
import re
import runpy

routes=runpy.run_path(str(Path(__file__).with_name("verify-pilot-probes.py")))["minimum"]


def classify(sample,version):
    if sample["route"] not in routes:
        raise ValueError("Unexpected route")
    if sample.get("cpuUnit")!="microseconds":
        raise ValueError("Unexpected CPU unit")
    count=sample["expectedRequests"]
    if type(count) is not int or count not in range(1,11):
        raise ValueError("Invalid expected count")
    total=sample.get("workerTotal") or []
    if len(total)!=1:
        return "sin contadores"
    actual=total[0]["sum"]["requests"]
    if type(actual) is not int or actual<0:
        raise ValueError("Invalid counts")
    if actual!=count:
        return "faltan solicitudes" if actual<count else "sobran solicitudes"
    worker=sample.get("worker") or []
    if len(worker)!=1 or worker[0]["dimensions"]["scriptVersion"]!=version:
        return "versión sin confirmar"
    if worker[0]["sum"]["requests"]!=count or worker[0]["dimensions"]["eventType"]!="fetch":
        return "atribución incompleta"
    if total[0]["sum"]["errors"]:
        return "errores"
    database=sample.get("d1") or []
    if len(database)!=1:
        return "sin contadores D1"
    stats=database[0]["sum"]
    if stats["writeQueries"] or stats["rowsWritten"]:
        return "escrituras presentes"
    if any(type(stats.get(key)) is not int or stats[key]<0 for key in ["readQueries","rowsRead"]):
        return "lecturas incompletas"
    if stats["readQueries"]<count*(1 if sample["route"] in ("report","loan-report") else routes[sample["route"]]):
        return "lecturas incompletas"
    peak=total[0]["max"]["cpuTime"]
    p95=total[0]["quantiles"]["cpuTimeP95"]
    if type(peak) is not int or type(p95) is not int or peak<p95 or p95<0:
        return "CPU incompleta"
    if peak>10000:
        return "máximo sobre 10 ms"
    if p95>=7000:
        return "p95 desde 7 ms"
    if sample.get("readStatus")!="verified_read_sample":
        return "pendiente de validación"
    return "verificada"


def audit(samples,version):
    if not re.fullmatch(r"[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}",version):
        raise ValueError("Invalid version")
    from datetime import datetime,timedelta
    counts=Counter()
    last=None
    for row in sorted(samples,key=lambda item:item["startUtc"]):
        a,b=(datetime.fromisoformat(row[k]) for k in ("startUtc","endUtc"))
        if a.utcoffset()!=timedelta() or b.utcoffset()!=timedelta() or b<=a or last and a<last:
            raise ValueError("Invalid interval")
        last=b
        counts[(row["route"],classify(row,version))]+=1
    if not counts:
        raise ValueError("No measurements")
    return "\n".join(["| Ruta | Estado | Lotes |","|---|---|---:|"]+
        [f"| {name} | {label} | {n} |" for (name,label),n in sorted(counts.items())])


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("version")
    parser.add_argument("files",type=Path,nargs="+")
    args=parser.parse_args()
    try:
        records=[]
        for path in args.files:
            rows=[json.loads(line) for line in path.read_text().splitlines()]
            if not rows:
                raise ValueError("Empty batch")
            records.extend(rows)
        print(audit(records,args.version))
    except (ValueError,KeyError,TypeError,OSError):
        parser.error("Se necesitan muestras completas con intervalos válidos sin solapamiento.")

