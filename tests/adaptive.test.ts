import {test} from "node:test";
import assert from "node:assert/strict";
import {usageLevel} from "../src/usage.ts";
// @ts-expect-error Native browser module, same policy as installed devices.
import {pollMinutes} from "../public/offline-package.js";

test("account pressure applies the highest ratio and only slows background checks",()=>{
  const base={requests:0,rowsWritten:0,rowsRead:0,durableRequests:0};
  assert.equal(pollMinutes(true,false),2);
  assert.equal(pollMinutes(false,false),5);
  assert.equal(pollMinutes(true,true),15);
  for(const [n,level,minutes] of [[59999,0,2],[60000,1,5],[75000,2,10],[85000,3,15],[95000,4,60]]){
    assert.equal(usageLevel({...base,requests:n}),level);
    assert.equal(pollMinutes(true,false,level),minutes);
  }
  assert.equal(usageLevel({...base,rowsRead:4800000}),4);
  assert.throws(()=>usageLevel({...base,rowsWritten:NaN}));
});
