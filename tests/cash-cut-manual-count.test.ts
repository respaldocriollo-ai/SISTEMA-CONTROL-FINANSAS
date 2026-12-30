import {test} from "node:test";
import assert from "node:assert/strict";

test("manual attendance totals distinguish no count, explicit zero and partial selections",async()=>{
  const {buildCashCutFile,buildCashCutShareFile}=await import("../public/cash-cut.js" as string);
  const first="2024-02-01", second="2024-02-02";
  const report={project:"Shop",account:"Cash",from:first,to:second,today:second,timeZone:"UTC",
    generatedAt:"2024-02-02T15:00:00Z",attendances:[],financeMovements:[],
    days:[{date:first,attentions:null,itemizedAttentions:1},{date:second,attentions:0,itemizedAttentions:0}]};
  for(const [lang,label,missing,partial] of [["es","Atenciones registradas","Sin registro","Conteo manual parcial"],
      ["en","Recorded visits","Unrecorded","Partial manual count"]]){
    for(const [dates,expected] of [[new Set([first]),label+" | "+missing],[new Set([second]),label+" | 0"],
        [undefined,partial+" | 0"]] as const){
      for(const file of [buildCashCutFile(report,lang,"pdf",dates),buildCashCutShareFile(report,lang,dates)]){
        const fields=[...(await file.text()).matchAll(/<([0-9a-f]+)> Tj/g)].map(m=>Buffer.from(m[1],"hex").toString("latin1"));
        assert.ok(fields.join(" | ").includes(expected),expected);
      }
      const workbook=await buildCashCutFile(report,lang,"xlsx",dates).text();
      assert.ok(workbook.includes(expected.split(" | ")[0]));
    }
  }
});
