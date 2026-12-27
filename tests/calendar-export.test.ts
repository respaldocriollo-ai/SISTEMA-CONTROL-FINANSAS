import {test} from "node:test";
import assert from "node:assert/strict";
import {fixture} from "./planning-fixture.ts";
const {calendarFile}=await import("../public/calendar-export.js" as string);
const month="2024-02",day=month+"-29";
const book={name:"PRIVATE SPACE",currency:"USD",id:"PRIVATE_ID",role:"reader"};
const row={date:day,id:"secret",body:"PRIVATE\r\nATTENDEE:external",kind:"due",completedAt:null};
const data={month,currency:"USD",hasMore:true,pending:[{...row,date:"2023-01-01"}],
  notes:[row,{...row,id:"remind",kind:"reminder"},{...row,id:"memo",kind:"note"},
    {...row,id:"completed",date:"2024-02-03",completedAt:1234}],
  dues:[{date:day,count:2,payableMinor:"48755783",receivableMinor:"0"}],days:[],financeCash:[]};
const options={due:true,reminder:true,obligation:true,note:true};
function file(patch={},who=book,settings:Record<string,boolean>=options,lang="es"){
  return calendarFile({...data,...patch},who,month,lang,settings) as Blob;
}
test("monthly iCalendar uses civil dates, private all-day events and folded UTF-8 without raw fields",async()=>{
  for(const lang of ["es","en"]){
    const blob=file({},book,options,lang);
    assert.ok(blob.type.startsWith("text/calendar"));
    const raw=await blob.text();
    assert.match(raw,/^BEGIN:VCALENDAR\r\nVERSION:2.0/);
    assert.ok(raw.endsWith("END:VCALENDAR\r\n"));
    assert.ok(raw.includes("\r\n "));
    for(const line of raw.split("\r\n")) assert.ok(Buffer.byteLength(line)<=75);
    const text=raw.replaceAll("\r\n ","");
    assert.equal(text.split("BEGIN:VEVENT").length,2);
    for(const value of ["CLASS:PRIVATE","TRANSP:TRANSPARENT","DTSTART;VALUE=DATE:20240229",
      lang==="es"?"Obligaciones abiertas: 2":"Open obligations: 2",lang==="es"?"Fechas de notas: 1":"Dates with notes: 1"]){
      assert.ok(text.includes(value),value);
    }
    assert.match(text,/DTSTAMP:\d{8}T\d{6}Z/);
    assert.doesNotMatch(text,/PRIVATE SPACE|PRIVATE_ID|secret|ATTENDEE|48755783|USD|20240203|20230101|VALARM/);
  }
});
test("opt-in alarms and date filters omit handled items and reject partial or mismatched snapshots",async()=>{
  const alarm=await file({},book,{...options,alarm:true}).text();
  assert.match(alarm,/BEGIN:VALARM\r\nACTION:DISPLAY\r\nTRIGGER:-PT15H/);
  assert.throws(()=>file({},book,{...options,note:false,obligation:false,due:false,reminder:false}));
  for(const kind of ["cashier","other"]) assert.throws(()=>file({},{...book,role:kind}));
  for(const patch of [{currency:"JPY"},{month:"2024-03"},{truncated:true},{nextCursor:"later"},{dues:null},
    {dues:[data.dues[0],data.dues[0]]},{dues:[{date:day,count:0}]},{notes:[row,row]},
    {notes:[{...row,date:"2024-02-30"}]},{notes:[{...row,date:"2024-03-01"}]},
    {notes:[{...row,completedAt:undefined}]},{notes:Array(201).fill(row)}]) assert.throws(()=>file(patch));
  for(const date of ["2000-02-29","2100-02-28","2025-12-31","9999-12-31"]){
    const period=date.slice(0,7);
    const raw=await calendarFile({...data,month:period,dues:[],notes:[{...row,date}]},book,period,"en",options).text();
    assert.ok(raw.includes("DTSTART;VALUE=DATE:"+date.replaceAll("-","")));
  }
  for(const date of ["1900-02-29","2100-02-29"]){
    const period=date.slice(0,7);
    assert.throws(()=>calendarFile({...data,month:period,dues:[],notes:[{...row,date}]},book,period,"es",options));
  }
});
test("D1 reader calendar exports all monthly reminders despite the separate ten-item preview",async()=>{
  const {sql,call}=await fixture();
  try{
    for(let i=1;i<=12;i++){
      const note={date:month+"-"+String(i).padStart(2,"0"),kind:"reminder",body:"PRIVATE CONTENT"};
      assert.equal((await call("notes","POST",note,"a","r"+i)).status,201);
    }
    const result=await call("calendar?month="+month,"GET",undefined,"b");
    assert.equal(result.body.hasMore,true);
    assert.equal(result.body.pending.length,10);
    const text=await file(result.body).text();
    assert.equal(text.match(/BEGIN:VEVENT/g)?.length,12);
    assert.equal(new Set(text.match(/UID:[^\r]+/g)).size,12);
    assert.doesNotMatch(text,/PRIVATE CONTENT/);
  }finally{sql.close();}
});
