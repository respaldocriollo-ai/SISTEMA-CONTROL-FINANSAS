import assert from "node:assert/strict";
import {test} from "node:test";
import {invitationExpiry} from "../src/identity/business-days.ts";

test("all weekdays and weekends get exactly 192 hours from issue",()=>{
  for(let day=0;day<14;day++){
    const start=Date.UTC(2026,2,5+day,23,59,59,987);
    assert.equal(invitationExpiry(start)-start,691200000);
  }
});
