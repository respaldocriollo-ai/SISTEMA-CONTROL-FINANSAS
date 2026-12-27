"""Paired local regression benchmark. Only the current benchmark harness is executed."""
import json
import os
from pathlib import Path
import shutil
import statistics
import subprocess
import tempfile

root=Path(__file__).resolve().parents[1]
target=Path("src/cash-cut-report.ts")
# The prior SQL is taken only from the reviewed baseline in this repository.
baseline=subprocess.check_output(["git","show","2084d6b:"+str(target)],cwd=root)
current=(root/target).read_bytes()
samples=[]
with tempfile.TemporaryDirectory() as folder:
    out=Path(folder)
    for name in ["migrations","src","shared"]:
        shutil.copytree(root/name,out/name)
    for file in ["scripts/bench-cash-local.mjs","tests/planning-fixture.ts","package.json"]:
        (out/file).parent.mkdir(exist_ok=True)
        shutil.copy2(root/file,out/file)
    shutil.copytree(root/"public",out/"public",ignore=shutil.ignore_patterns("vendor"))
    (out/"node_modules").symlink_to(root/"node_modules",target_is_directory=True)
    for boxes,daily in [(1,6),(2,12),(4,24),(8,24),(8,48)]:
        cases=[]
        for version in ["baseline","candidate","candidate","baseline"]:
            (out/target).write_bytes(current if version=="candidate" else baseline)
            env={"PATH":os.environ["PATH"],"FINANSAS_BENCH_BOXES":str(boxes),
                 "FINANSAS_BENCH_DAILY":str(daily),"FINANSAS_BENCH_ROUNDS":"6"}
            result=json.loads(subprocess.check_output(["node","scripts/bench-cash-local.mjs"],cwd=out,env=env))
            if result["entries"]!=366*boxes*daily or result["subsequentWallMs"]["count"]!=6*boxes*27-1:
                raise SystemExit("Incomplete sample")
            row={"version":version,"boxes":boxes,"daily":daily,"entries":result["entries"],
                 "wall":result["subsequentWallMs"],"cpu":result["subsequentProcessUs"]}
            cases.append(row)
            print(json.dumps(row),flush=True)
        def median(tag,measure):
            return statistics.median(c[measure]["p95"] for c in cases if c["version"]==tag)
        comparison={"boxes":boxes,"daily":daily}
        for metric in ("wall","cpu"):
            for version in ("baseline","candidate"):
                comparison[metric+"_"+version]=round(median(version,metric),3)
        samples.append(comparison)
print(json.dumps({"pairedP95":samples}))
