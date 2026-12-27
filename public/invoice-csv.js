import {currencyCatalog} from "./currency-catalog.js";

const common=["eventId","invoiceId","version","kind","date","currency","issuerTaxId","establishment","pointOfSale"];
const methods=["cash","transfer","deposit","credit_card","debit_card","card","other"];
const fields=[...common,"number","dueDate","baseMinor","taxMinor","amountMinor","fiscalKey",
  "paymentId","creditId","refundId",...methods];
const commercial=["baseMinor","taxMinor","amountMinor","fiscalKey"];
const payment=["paymentId","amountMinor",...methods];
const extras={
  issued:["number","dueDate",...commercial],credit:["creditId",...commercial],
  paid:payment,refunded:["refundId",...payment],voided:[]
};
const messages={
  size:["Usa entre 1 y 20 filas y hasta 48 KiB.","Use 1–20 rows and at most 48 KiB."],
  header:["Usa el encabezado de la plantilla sin cambios.","Use the template header without changes."],
  shape:["Comprueba las columnas, el separador y las comillas.","Check the columns, delimiter and quotes."],
  value:["Revisa los códigos, la moneda y los campos del tipo de operación.","Check the codes, currency and fields for this event type."],
  date:["Usa fechas válidas AAAA-MM-DD. Comprueba emisión y vencimiento.","Use valid YYYY-MM-DD dates. Check issue date and due date."],
  version:["La emisión usa versión 1. Las demás operaciones requieren una versión posterior.","Use version 1 for issue and a later version for other events."],
  duplicate:["Identificador o versión de factura repetidos.","Duplicate identifier or invoice version."],
  amount:["Usa enteros en unidades mínimas y verifica la suma de los importes.","Use integers in minor units and check that the amounts add up."],
  scope:["Usa un solo emisor, establecimiento, punto y moneda.","Use one issuer, establishment, point of sale and currency."]
};
class CsvError extends Error {
  constructor(reason,row,field){
    super(reason);
    this.row=row;
    this.field=field;
  }
}
export function invoiceCsvError(error,locale){
  if(!(error instanceof CsvError)) return "";
  const en=locale==="en";
  const prefix=error.row ? (en?"Row ":"Fila ")+error.row+". " : "";
  return prefix+(error.field?error.field+" · ":"")+messages[error.message][en?1:0];
}

// Only trusted labels and physical row numbers can leave this validator.
// In particular, never reflect the offending cell, an unknown header or the file name.
export function invoiceCsvIssues(error){
  if(!(error instanceof CsvError)) return [];
  const issues=error.issues??[error];
  return issues.filter(item=>Number.isInteger(item?.row) && item.row>=1 && item.row<=21 &&
    typeof item.message==="string" && Object.hasOwn(messages,item.message))
    .map(item=>new CsvError(item.message,item.row,fields.includes(item.field)?item.field:undefined));
}

export function invoiceCsvReport(error,locale){
  const en=locale==="en", issues=invoiceCsvIssues(error);
  if(!issues.length) throw new TypeError("No CSV rows to report");
  const rows=[en?["Row","Column","Code","Correction"]:["Fila","Columna","Código","Corrección"]];
  for(const issue of issues) rows.push([issue.row,issue.field??"",issue.message,messages[issue.message][en?1:0]]);
  return "\uFEFF"+rows.map(row=>row.map(value=>'"'+String(value).replaceAll('"','""')+'"').join(",")).join("\r\n")+"\r\n";
}
function validDate(value){
  return typeof value==="string" && /^[1-9]\d{3}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0,10)===value;
}
const currency=value=>currencyCatalog.some(item=>item.code===value);
const code=/^[A-Za-z0-9][A-Za-z0-9_.:/-]{0,127}$/;
const terminal=/^[A-Za-z0-9][A-Za-z0-9_-]{0,31}$/;

// v1 values never contain delimiters, embedded quotes or newlines. Reject rather
// than repair malformed quoting, whitespace, formulas or spreadsheet conversions.
function cells(line,separator,row){
  const parts=line.split(separator);
  if(parts.length!==fields.length) throw new CsvError("shape",row);
  return parts.map(part=>{
    if(!part.includes('"')) return part;
    if(!/^"[^"]*"$/.test(part)) throw new CsvError("shape",row);
    return part.slice(1,-1);
  });
}

export function parseInvoiceCsv(source,today,expected){
  const max=48*1024;
  if(typeof source!=="string" || source.length>max || new TextEncoder().encode(source).length>max)
    throw new CsvError("size");
  const rows=source.replace(/^\uFEFF/,"").replace(/\r?\n$/,"").split(/\r?\n/);
  const header=rows.shift();
  const separator=header.includes(";")?";":",";
  if(cells(header,separator,1).some((value,i)=>value!==fields[i])) throw new CsvError("header",1);
  if(!rows.length || rows.length>20) throw new CsvError("size");
  if(!validDate(today)) throw new CsvError("date");
  let scope;
  const seen=new Set();
  const issues=[],events=[];
  function parseRow(line,i){
    const row=i+2;
    let field="kind";
    const check=(condition,key="value")=>{if(!condition) throw new CsvError(key,row,field);};
    const values=cells(line,separator,row);
    const data=Object.fromEntries(fields.map((field,index)=>[field,values[index]]));
    const {kind,date,invoiceId}=data;
    check(Object.hasOwn(extras,kind));
    const allowed=[...common,...extras[kind]];
    for(field of fields) check(!data[field] || allowed.includes(field));
    const event={};
    for(const key of allowed){
      field=key;
      if(methods.includes(key) || (key==="fiscalKey" && !data[key])) continue;
      const value=data[key];
      if(key==="version"){
        check(/^[1-9]\d{0,15}$/.test(value) && Number.isSafeInteger(Number(value)) &&
          (kind==="issued")===(value==="1"),"version");
        event.version=Number(value);
        continue;
      }
      if(key==="date" || key==="dueDate") check(validDate(value) && (key==="date"?value<=today:value>=date),"date");
      else if(key==="currency") check(currency(value));
      else if(key==="establishment" || key==="pointOfSale") check(terminal.test(value));
      else if(key.endsWith("Minor")) check(validAmount(value,key!=="amountMinor"),"amount");
      else check(code.test(value));
      event[key]=value;
    }
    for(field of ["issuerTaxId","establishment","pointOfSale","currency"]){
      if(expected) check(event[field]===expected[field],"scope");
      if(scope) check(event[field]===scope[field],"scope");
    }
    const keys=[];
    for(field of ["version","eventId","number","creditId","refundId","fiscalKey",...(kind==="paid"?["paymentId"]:[])]){
      if(!event[field]) continue;
      const id=field==="version"?invoiceId+"|"+event.version:event[field];
      check(!seen.has(field+"|"+id),"duplicate");
      keys.push(field+"|"+id);
    }
    field="amountMinor";
    if(kind==="issued" || kind==="credit"){
      check(BigInt(event.baseMinor)+BigInt(event.taxMinor)===BigInt(event.amountMinor),"amount");
    }else if(kind==="paid" || kind==="refunded"){
      let sum=0n;
      event.lines=[];
      for(const method of methods){
        const amountMinor=data[method];
        if(!amountMinor) continue;
        field=method;
        check(validAmount(amountMinor,false),"amount");
        sum+=BigInt(amountMinor);
        event.lines.push({method,amountMinor});
      }
      field="amountMinor";
      check(sum===BigInt(event.amountMinor),"amount");
    }
    // An invalid row must not claim an ID or define the batch scope.
    scope??=event;
    for(const key of keys) seen.add(key);
    return event;
  }
  rows.forEach((line,i)=>{
    try { events.push(parseRow(line,i)); }
    catch(error){
      if(!(error instanceof CsvError)) throw error;
      issues.push(error);
    }
  });
  if(issues.length){
    const {message,row,field}=issues[0];
    throw Object.assign(new CsvError(message,row,field),{issues});
  }
  return events;
}
function validAmount(value,zero){
  return (zero && value==="0") || (/^[1-9]\d{0,12}$/.test(value) && BigInt(value)<=1_000_000_000_000n);
}

export function invoiceCsvTemplate(currencyCode,today){
  if(!currency(currencyCode)) throw new CsvError("value");
  if(!validDate(today)) throw new CsvError("date");
  const demo={invoiceId:"DEMO",date:today,currency:currencyCode,issuerTaxId:"TEST-001",establishment:"001",pointOfSale:"002"};
  const sample=[
    {kind:"issued",number:"001-002-0001",dueDate:today,baseMinor:"10000",taxMinor:"1500",amountMinor:"11500"},
    {kind:"paid",paymentId:"p1",amountMinor:"6000",cash:"1000",transfer:"5000"},
    {kind:"credit",creditId:"c1",baseMinor:"5000",taxMinor:"750",amountMinor:"5750"},
    {kind:"refunded",paymentId:"p1",refundId:"r1",amountMinor:"250",cash:"250"},
    {kind:"voided"}
  ];
  const rows=sample.map((item,i)=>{
    const values={...demo,eventId:"e"+(i+1),version:i+1,...item};
    return fields.map(key=>values[key]??"").join(",");
  });
  return "\uFEFF"+[fields.join(","),...rows].join("\r\n")+"\r\n";
}
