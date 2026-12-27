"""Read Cloudflare counters for the exact intervals from probe-pilot-reads.mjs."""
import argparse
import datetime as dt
import json
from pathlib import Path
import re
import subprocess
import sys


# Minimum D1 queries per successful route read. Do not accept telemetry while
# the counters are still incomplete, even if the CPU distribution is available.
minimum={"calendar":1,"statement":2,"trial":2,"alerts":3,"contracts":3,
         "consolidated":2,"summary":2,"report":3,"loan-calendar":1,
         "events":3,"loan-statement":3,"loan-report":3,"installments":2,
         "shifts":1,"deliveries":2,"fiscal-profile":2,"filings":1,
         "filing-history":1,"match-daily":3,"workpaper":1,"portfolio":1}

def windows(records, isolated=False):
    if not 2<=len(records)<=9 or records[-1]!={"closed":True}:
        raise ValueError("Missing logout or invalid sample size")
    previous=None
    seen=set()
    for sample in records[:-1]:
        name=sample["name"]
        if name not in minimum or name in seen:
            raise ValueError("Unexpected route label")
        seen.add(name)
        count=sample["count"]
        if type(count) is not int or not 1<=count<=10 or len(sample["latency"])!=count:
            raise ValueError("Unexpected request count")
        start,end=[dt.datetime.fromisoformat(sample[key]) for key in ("start","end")]
        if not all(x.utcoffset()==dt.timedelta(0) for x in (start,end)) or not start<end:
            raise ValueError("Expected UTC timestamps")
        if previous and (start-previous).total_seconds()<(11 if isolated else 5):
            raise ValueError("Overlapping measurements")
        previous=end
        # D1 and Workers can report the same request in different time buckets.
        # Keep older samples on the original margins.
        before,after=(5,5) if isolated else (2,3)
        yield name,count,start.replace(microsecond=0)-dt.timedelta(seconds=before),end.replace(microsecond=0)+dt.timedelta(seconds=after)


def require_complete_reads(name,count,result,legacy_summary=False,single_report=False):
    # A route may change between Worker versions. Use only a lower bound here.
    needed=3 if name=="summary" and legacy_summary else minimum[name]
    if single_report and name in ("report","loan-report"):
        needed=1
    queries=(result.get("d1") or [{}])[0].get("sum",{}).get("readQueries")
    if result.get("readStatus")=="verified_read_sample" and (
            type(queries) is not int or queries<count*needed):
        result["readStatus"]="pending"
    return result


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("samples",type=Path)
    parser.add_argument("version")
    parser.add_argument("--isolated",action="store_true",help="Use only with the 11-second isolation protocol")
    parser.add_argument("--legacy-summary",action="store_true",help="Before e669ec1, summaries required three D1 reads")
    parser.add_argument("--single-report",action="store_true",help="Use only for Workers with combined report and scope query")
    args=parser.parse_args()
    if not re.fullmatch(r"[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}",args.version):
        parser.error("Expected a Worker version UUID")
    data=[json.loads(line) for line in args.samples.read_text().splitlines()]
    checks=list(windows(data,args.isolated))
    passed=True
    for name,count,start,end in checks:
        command=[sys.executable,str(Path(__file__).with_name("pilot-capacity.py")),
                 "--from",start.isoformat(),"--to",end.isoformat(),
                 "--expected-requests",str(count),"--verify-read-version",args.version]
        call=subprocess.run(command,capture_output=True,text=True)
        if call.returncode not in (0,2):
            raise SystemExit("Telemetry unavailable for "+name)
        result=require_complete_reads(name,count,json.loads(call.stdout),args.legacy_summary,args.single_report)
        print(json.dumps({"route":name,**result}),flush=True)
        passed=passed and result["readStatus"]=="verified_read_sample"
    return 0 if passed else 2


if __name__=="__main__":
    raise SystemExit(main())
