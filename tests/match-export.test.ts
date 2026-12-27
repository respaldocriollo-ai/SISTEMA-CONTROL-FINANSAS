import assert from "node:assert/strict";
import {test} from "node:test";
const {matchFile}=await import("../public/match-export.js" as string);
const scope={date:"2024-02-29",currency:"USD",issuerTaxId:"0000000000001",bookName:"Tienda"};
const sample={
  eventId:"p000",date:scope.date,kind:"paid",number:"=9+2",amountMinor:"5000",state:"unmatched",entryId:null,
  lines:[{method:"transfer",amountMinor:"2000"},{method:"cash",amountMinor:"3000"}],
  note:"PRIVATE_NOTE",candidates:[{entryId:"PRIVATE_CANDIDATE",accounts:["PRIVATE_ACCOUNT"]}]
};
const page={...scope,holderId:"holder",events:[sample],nextOffset:null};
const group=(offset:number)=>Array.from({length:10},(_,i)=>({...sample,eventId:"p"+String(i+offset).padStart(3,"0")}));

test("daily matches use all pages, count each split once and exclude candidates and notes",async()=>{
  for(const lang of ["es","en"]){
    const offsets:number[]=[];
    const blob=await matchFile(scope,lang,async(offset:number)=>{
      offsets.push(offset);
      if(!offset)return {...page,events:group(0),nextOffset:10};
      return {...page,events:[
        {...sample,eventId:"q",state:"matched",entryId:"entry123"},
        {...sample,eventId:"r",state:"unlinked",kind:"refunded",amountMinor:"599",lines:[{method:"credit_card",amountMinor:"599"}]},
        {...sample,eventId:"s",state:"reversed",entryId:"entry456"}
      ]};
    });
    assert.deepEqual(offsets,[0,10]);
    const bytes=Buffer.from(await blob.arrayBuffer());
    for(const text of ["sheet2.xml","entry123","entry456","=9+2","<v>20.00</v>","<v>30.00</v>",
      "<v>600.00</v>","<v>5.99</v>","<v>594.01</v>",lang==="es"?"Tarjeta de crédito":"Credit card"])
      assert.ok(bytes.includes(text),text);
    for(const forbidden of ["PRIVATE_","<f>"]) assert.equal(bytes.includes(forbidden),false);
  }
});

test("line values preserve zero, three and four decimal currencies",async()=>{
  for(const [currency,text] of [["JPY","2000"],["KWD","2.000"],["CLF","0.2000"]]){
    const file=await matchFile({...scope,currency},"es",()=>({...page,currency}));
    assert.ok(Buffer.from(await file.arrayBuffer()).includes("<v>"+text+"</v>"));
  }
});

test("inconsistent pages, duplicate ids and malformed splits never produce a partial workbook",async()=>{
  for(const patch of [{currency:"JPY"},{date:"2024-02-28"},{holderId:"other"},{issuerTaxId:"other"},
    {events:[]},{events:[sample]},{nextOffset:20},{nextOffset:0},
    ...[{state:"matched"},{state:"unknown"},{entryId:"bad"},{kind:"other"},{date:"2024-01-01"},
      {amountMinor:"100"},{lines:[{method:"unknown",amountMinor:"5000"}]},
      {lines:[{method:"cash",amountMinor:"3000"},{method:"cash",amountMinor:"2000"}]}]
      .map(item=>({events:[{...sample,eventId:"z",...item}]})),
    {events:["x","y"].map(eventId=>({...sample,eventId,state:"matched",entryId:"dup"}))}]){
    await assert.rejects(matchFile(scope,"en",(offset:number)=>offset?
      {...page,events:[{...sample,eventId:"z"}],...patch}:{...page,events:group(0),nextOffset:10}),/INVALID_MATCHES/);
  }
  await assert.rejects(matchFile(scope,"es",()=>({...page,events:[]})),/MATCH_EMPTY/);
});

test("daily export allows exactly 500 events but stops before a 51st page",async()=>{
  const read=(offset:number)=>({...page,events:group(offset),nextOffset:offset+10});
  await matchFile(scope,"es",(offset:number)=>offset===490?{...read(offset),nextOffset:null}:read(offset));
  let calls=0;
  await assert.rejects(matchFile(scope,"en",(offset:number)=>{calls++;return read(offset);}),/MATCH_LIMIT/);
  assert.equal(calls,50);
});
