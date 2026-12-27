import {test} from "node:test";
import assert from "node:assert/strict";
const {simulateReserve}=await import("../public/outlook.js" as string);
test("additional reserves use exact minor units without treating uncollected amounts as cash",()=>{
  assert.deepEqual(simulateReserve(-100n,"12345",0,"7"),{collected:0n,margin:-107n});
  assert.deepEqual(simulateReserve(30n,"101",50,"80"),{collected:50n,margin:0n});
  assert.deepEqual(simulateReserve(10n,"9007199254740993",100,"10"),{collected:9007199254740993n,margin:9007199254740993n});
  for(const rate of [-1,0.5,101,NaN]) assert.throws(()=>simulateReserve(0n,"10",rate,"1"));
  assert.throws(()=>simulateReserve(0n,"0",0,"-1"));
});
