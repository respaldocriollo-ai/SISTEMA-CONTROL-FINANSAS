// The caller has verified the version, owner, project marker, currency and
// catalog. Identical replays must always return the one original receipt.
export async function runJournalRace({api,path,plans,accounts,check,uuid,local,delay}){
  const day="2025-02-15";
  const range="&from="+day+"&to="+day;
  const original=await api("comprobar diario",path("entries",range));
  check(!original.nextCursor && original.entries.length<=2 && original.entries.every(row=>
    row.amountMinor==="1000" && row.effectiveDate===day && row.currency==="USD"),"diario ajeno");
  const ids=[];
  for(const [name,kind] of plans){
    const account=accounts.accounts.find(a=>a.name===name)??(await api("crear cuenta",path("accounts"),{body:{name,kind}})).account;
    check(uuid(account.id) && account.kind===kind && account.name===name,"cuenta inválida");
    ids.push(account.id);
  }
  const [cashAccountId,categoryAccountId]=ids;
  const payload={kind:"income",effectiveDate:day,currency:"USD",amountMinor:"1000",cashAccountId,categoryAccountId,
    attendanceRecord:true,note:"QA pagos mixtos",lateReason:"Prueba de registro histórico",
    payments:[{accountId:cashAccountId,method:"cash",amountMinor:"600"},
      {accountId:cashAccountId,method:"transfer",amountMinor:"400"}]};
  async function wave(resource,body,key){
    const results=await Promise.allSettled(Array.from({length:3},()=>api(key,path(resource),{body,key})));
    check(results.every(r=>r.status==="fulfilled"),"error concurrente "+key);
    const id=results[0].value.entry.id;
    check(uuid(id) && results.every(r=>r.value.entry.id===id),"duplicado "+key);
    return id;
  }
  if(!local) await delay(12000);
  const start=new Date().toISOString();
  const id=await wave("entries",payload,"mixed-income-v1");
  const reversed=await wave("entries/"+id+"/reverse",{effectiveDate:day,reason:"Anulación de prueba sintética"},"mixed-reverse-v1");
  const end=new Date().toISOString();
  if(!local) await delay(12000);
  const {entries}=await api("comprobar reverso",path("entries",range));
  check(entries.length===2 && entries.find(row=>row.id===id)?.reversedByEntryId===reversed &&
    entries.find(row=>row.id===reversed)?.reversalOfEntryId===id,"referencias del reverso");
  const trial=await api("balance",path("trial-balance",range));
  check(trial.postingCount===6 && trial.totals.debitMinor==="2000" && trial.totals.creditMinor==="2000" &&
    trial.totals.closingDebitMinor==="0" && trial.totals.closingCreditMinor==="0","balance final");
  const summary=await api("resumen",path("summary",range));
  check(summary.netMinor==="0","importe neto distinto de cero");
  console.log(JSON.stringify({start,end,requests:6,width:3,entries:2,initial:original.entries.length}));
}
