// Called only by smoke-connector-local.mjs. Neither credentials nor a configurable remote URL are accepted.
import assert from "node:assert/strict";

export async function checkProvider({page,issuer,one,hook,pending,inbox,web}){
  const site=new URL(page.url());
  assert.equal(site.protocol,"http:");
  assert.equal(site.hostname,"127.0.0.1");
  const common={...issuer,invoiceId:one.invoiceId};
  const split=[{method:"cash",amountMinor:"3000"},{method:"transfer",amountMinor:"4500"}];
  const paid={...common,eventId:"paid",kind:"paid",version:2,date:"2024-03-01",
    amountMinor:"7500",paymentId:"pay-1",lines:split};
  const credit={...common,eventId:"credit",kind:"credit",version:3,date:"2024-03-02",
    creditId:"adjust-1",baseMinor:"5000",taxMinor:"750",amountMinor:"5750"};
  const voided={...common,eventId:"void",kind:"voided",version:4,date:"2024-03-03"};
  const refunded={...common,eventId:"refund",kind:"refunded",version:5,date:"2024-03-04",
    refundId:"return-1",paymentId:paid.paymentId,amountMinor:"7500",lines:split};
  const http=async(path,body,status=200)=>{
    const result=await page.evaluate(async({path,body})=>{
      const res=await fetch("/api/v1/books/"+path,{method:body?"POST":"GET",cache:"no-store",redirect:"error",
        headers:body?{"Content-Type":"application/json","Idempotency-Key":crypto.randomUUID()}:undefined,
        body:body?JSON.stringify(body):undefined});
      return {status:res.status,data:await res.json()};
    },{path,body});
    assert.equal(result.status,status,result.data.code??"Unexpected local response");
    return result.data;
  };
  const summary=()=>web("summary?familyId=home&from="+one.date+"&to="+refunded.date);
  const balance=async(date,due,refund)=>{
    const data=await web("invoice-portfolio?familyId=home&asOf="+date+"&export=1");
    assert.deepEqual(data.totals,{invoiceCount:1,dueMinor:String(due),refundDueMinor:String(refund),
      overdueMinor:date>one.date?String(due):"0"});
  };
  const post=async(item,kind)=>http("one/entries?familyId=home",{
    kind,currency:item.currency,effectiveDate:item.date,amountMinor:item.amountMinor,cashAccountId:"cash",
    categoryAccountId:kind,lateReason:"Synthetic local reconciliation",
    payments:item.lines.map(line=>({...line,accountId:"cash"}))
  },201);
  const approve=async row=>{
    const base="one/invoice-inbox";
    const data={establishment:row.establishment,pointOfSale:row.pointOfSale,events:row.events};
    const preview=await http(base+"/preview?familyId=home",data);
    assert.equal(preview.accepted,row.events.length);
    assert.equal(preview.duplicates,0);
    const saved=await http(base+"?familyId=home",{...data,previewHash:preview.previewHash},201);
    assert.equal(saved.accepted,row.events.length);
  };
  const acknowledge=async row=>{
    const result=await http("one/invoice-deliveries?familyId=home",{id:row.id,action:"confirmed"},201);
    assert.equal(result.id,row.id);
  };

  // The provider cannot skip a predecessor, even when the predecessor is already queued.
  const final=[refunded,credit,one,voided];
  async function gap(){
    const failed=await hook("final",final,422);
    assert.equal(failed.code,"DELIVERY_SEQUENCE_PENDING");
  }
  await gap();
  assert.equal((await pending()).length,0);
  await Promise.all([hook("pay",[paid,one],202),hook("pay",[one,{...paid,lines:[...split].reverse()}],202,{age:2})]);
  await gap();
  const queue=await pending();
  assert.equal(queue.length,1);
  const payment=queue[0];
  assert.deepEqual(payment.events.map(e=>e.eventId),["paid"]);
  assert.equal((await inbox()).invoices[0].version,1);
  // Same issuer and book names in other scopes must not grant access to this receipt.
  assert.equal((await http("two/invoice-deliveries?familyId=home")).enabled,false);
  await http("two/invoice-deliveries?familyId=home",{id:payment.id,action:"discarded"},404);
  await http("one/invoice-deliveries?familyId=away",undefined,404);
  assert.deepEqual(await pending(),queue);

  await approve(payment);
  await hook("pay",[one,paid],202);
  await hook("pay",[paid],409);
  await balance(paid.date,4000,0);
  // The first provider receipt is still awaiting acknowledgement, but its events are immutable.
  await hook("final",final,202);
  await hook("final",[...final].reverse(),202,{age:3});
  await hook("alias",final,202);
  await hook("final",[credit,voided,refunded],409);
  await hook("wrong-methods",[one,{...paid,lines:[{method:"cash",amountMinor:"7500"}]}],409);
  const both=await pending();
  assert.equal(both.length,2);
  const tail=both.find(row=>row.id!==payment.id);
  assert.deepEqual(tail.events.map(e=>e.version),[3,4,5]);
  assert.equal((await http("one/invoice-deliveries?familyId=home",{id:tail.id,action:"confirmed"},409)).code,"DELIVERY_NOT_IMPORTED");
  await approve(tail);
  await acknowledge(tail);
  await acknowledge(payment);
  await hook("final",final,202);
  assert.equal((await pending()).length,0);
  const [document]=(await inbox()).invoices;
  assert.equal(document.version,5);
  assert.equal(document.documentStatus,"voided");
  assert.equal(document.settlementStatus,"settled");
  assert.equal(document.paidMinor,"7500");
  assert.equal(document.refundedMinor,"7500");
  assert.equal(document.netCollectedMinor,"0");
  await balance(one.date,11500,0);
  await balance(paid.date,4000,0);
  await balance(credit.date,0,1750);
  await balance(voided.date,0,7500);
  await balance(refunded.date,0,0);
  assert.deepEqual((await http("two/invoice-inbox?familyId=home")).invoices,[]);
  const empty=await summary();
  assert.equal(empty.incomeMinor,"0");
  assert.equal(empty.expenseMinor,"0");

  // Only the explicit, separate journal operations affect balances. A matching total with
  // different methods must not be suggested even when the date and direction are correct.
  const candidates=item=>web("invoice-matches?familyId=home&date="+item.date);
  await post({...paid,lines:[{method:"cash",amountMinor:"7500"}]},"income");
  assert.deepEqual((await candidates(paid)).events[0].candidates,[]);
  for(const [item,kind] of [[paid,"income"],[refunded,"expense"]]){
    const {entry}=await post(item,kind);
    const before=await summary();
    const [event]=(await candidates(item)).events;
    assert.equal(event.state,"unmatched");
    assert.deepEqual(event.lines,split);
    assert.deepEqual(event.candidates.map(c=>c.entryId),[entry.id]);
    const panel=page.locator("#invoice-matches");
    if(!await panel.evaluate(el=>el.open))await panel.locator(":scope > summary").click();
    await panel.locator('input[type="date"]').fill(item.date);
    const action=key=>panel.locator('[data-match="'+key+'"]');
    await action("search").click();
    await action("link").click();
    await action("confirm").click();
    await panel.locator('article[data-state="matched"]').waitFor();
    const [matched]=(await web("invoice-matches?familyId=home&date="+item.date+"&export=daily")).events;
    assert.equal(matched.state,"matched");
    assert.equal(matched.entryId,entry.id);
    assert.equal(matched.amountMinor,item.amountMinor);
    assert.deepEqual(matched.lines,split);
    assert.deepEqual(await summary(),before);
    assert.deepEqual((await http("two/invoice-matches?familyId=home&date="+item.date)).events,[]);
    await http("one/invoice-matches?familyId=away&date="+item.date,undefined,404);
  }
  const after=await summary();
  assert.equal(after.incomeMinor,"15000"); // One deliberately unmatched entry and one matching receipt.
  assert.equal(after.expenseMinor,"7500");
  await balance(refunded.date,0,0);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
}
