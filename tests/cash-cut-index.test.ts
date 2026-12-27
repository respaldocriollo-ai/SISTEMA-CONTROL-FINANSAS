import {test} from "node:test";
import assert from "node:assert/strict";
import {fixture,adapter} from "./planning-fixture.ts";
import {cashCutReportRoute} from "../src/cash-cut-report.ts";

test("cash-cut calendar looks up the permitted scope and period before visiting transactional indexes",async()=>{
  const {sql}=await fixture();
  try {
    const db=adapter(sql);
    const prepare=db.prepare.bind(db);
    let plan="";
    db.prepare=query=>{
      if(query.includes("WITH permitted AS MATERIALIZED")){
        plan=sql.prepare("EXPLAIN QUERY PLAN "+query).all(...Array(query.split("?").length-1).fill(null))
          .map(row=>row.detail).join("\n");
      }
      return prepare(query);
    };
    const url="https://app.test/api/v1/books/one/cash-cut-report?familyId=home&accountId=cash&from=2024-02-01&to=2024-02-29";
    const response=await cashCutReportRoute(new Request(url,{headers:{cookie:"__Host-finansas_session="+"a".repeat(64)}}),db,new Headers());
    assert.equal(response?.status,200);
    for(const index of ["journal_attendance_by_account_date","journal_reversals_by_date","finance_by_cash"]){
      const access=plan.split("\n").find(row=>row.includes("INDEX "+index+" "));
      assert.ok(access && access.startsWith("SEARCH ") && access.includes("family_id=? AND book_id=?") &&
        access.includes("effective_date>? AND effective_date<?"),index);
    }
  } finally {sql.close();}
});
