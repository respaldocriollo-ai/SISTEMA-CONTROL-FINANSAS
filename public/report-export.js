import { supplierTotals } from "./expense-analysis.js";
import { currencyDigits } from "./currency-catalog.js";
const encoder = new TextEncoder();

export function decimalAmount(minor, currency) {
  if (!/^-?\d+$/.test(String(minor))) throw new Error("Invalid report amount");
  const digits = currencyDigits(currency);
  const value = BigInt(minor);
  const absolute = value < 0n ? -value : value;
  const scale = 10n ** BigInt(digits);
  const fraction = digits ? "." + (absolute % scale).toString().padStart(digits, "0") : "";
  return (value < 0n ? "-" : "") + (absolute / scale).toString() + fraction;
}

function xml(value) {
  let safe = "";
  for (const character of String(value ?? "")) {
    const point = character.codePointAt(0);
    safe += point >= 0x20 && point <= 0xD7FF || point >= 0xE000 && point <= 0xFFFD || point >= 0x10000 && point <= 0x10FFFF
      ? character : "\uFFFD";
  }
  return safe.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;").replaceAll("'", "&apos;");
}

function columnName(number) {
  let name = "";
  while (number > 0) {
    const remainder = (number - 1) % 26;
    name = String.fromCharCode(65 + remainder) + name;
    number = Math.floor((number - 1) / 26);
  }
  return name;
}

function crc32(bytes) {
  let crc = 0xFFFFFFFF;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = crc & 1 ? (crc >>> 1) ^ 0xEDB88320 : crc >>> 1;
  }
  return (crc ^ 0xFFFFFFFF) >>> 0;
}

function littleEndian(size, values) {
  const bytes = new Uint8Array(size);
  const view = new DataView(bytes.buffer);
  for (const [method, offset, value] of values) view[method](offset, value, true);
  return bytes;
}

function zip(files) {
  const localParts = [];
  const directoryParts = [];
  let offset = 0;
  for (const [name, contents] of files) {
    const fileName = encoder.encode(name);
    const data = encoder.encode(contents);
    const checksum = crc32(data);
    const localHeader = littleEndian(30, [
      ["setUint32", 0, 0x04034B50], ["setUint16", 4, 20], ["setUint16", 6, 0x0800],
      ["setUint16", 8, 0], ["setUint16", 10, 0], ["setUint16", 12, 0x0021],
      ["setUint32", 14, checksum], ["setUint32", 18, data.length], ["setUint32", 22, data.length],
      ["setUint16", 26, fileName.length], ["setUint16", 28, 0],
    ]);
    localParts.push(localHeader, fileName, data);
    const directoryHeader = littleEndian(46, [
      ["setUint32", 0, 0x02014B50], ["setUint16", 4, 20], ["setUint16", 6, 20],
      ["setUint16", 8, 0x0800], ["setUint16", 10, 0], ["setUint16", 12, 0],
      ["setUint16", 14, 0x0021], ["setUint32", 16, checksum], ["setUint32", 20, data.length],
      ["setUint32", 24, data.length], ["setUint16", 28, fileName.length], ["setUint16", 30, 0],
      ["setUint16", 32, 0], ["setUint16", 34, 0], ["setUint32", 36, 0], ["setUint32", 42, offset],
    ]);
    directoryParts.push(directoryHeader, fileName);
    offset += localHeader.length + fileName.length + data.length;
  }
  const directorySize = directoryParts.reduce((total, part) => total + part.length, 0);
  const end = littleEndian(22, [
    ["setUint32", 0, 0x06054B50], ["setUint16", 4, 0], ["setUint16", 6, 0],
    ["setUint16", 8, files.length], ["setUint16", 10, files.length],
    ["setUint32", 12, directorySize], ["setUint32", 16, offset], ["setUint16", 20, 0],
  ]);
  return new Blob([...localParts, ...directoryParts, end], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
}

function transactionType(transaction, words) {
  if(transaction.financeOperation==="refund") return (transaction.isReversal ? words.reportReversal+" " : "")+words.reportRefund;
  const type = transaction.isReversal ? words.reportReversal + " " + (words[transaction.kind] ?? transaction.kind) :
    words[transaction.kind] ?? transaction.kind;
  return transaction.attendanceRecord ? type + " · " + words.reportAttendance : type;
}

function transactionPayments(transaction, report, words) {
  return (transaction.payments ?? []).map(payment =>
    (words[payment.method] ?? words.reportUnspecified ?? payment.method) + ": " +
    decimalAmount(payment.signedMinor ?? payment.amountMinor, report.currency) + " " + report.currency).join("; ");
}

function transactionNotes(transaction, words) {
  return [transaction.supplierName && words.supplierLabel + ": " + transaction.supplierName, transaction.note, transaction.lateReason && words.lateRecord + ": " + transaction.lateReason,
    transaction.reversalReason && words.reportReversal + ": " + transaction.reversalReason,
    transaction.importBatchId && words.reportImported + " " + transaction.importBatchId + " · " + words.reportImportRow + " " + transaction.importRowNumber,
    transaction.isReversed && words.reversed].filter(Boolean).join(" · ");
}

const palette = {
  navy:"13334A", ink:"183448", teal:"09685F", light:"E2F3EE", pale:"F1F6F9",
  muted:"435D70", rule:"D7E3E9", paper:"FFFFFF", amber:"FFEFCE", brown:"804609", red:"A22D3E"
};
const cashCell=(minor,currency)=>({decimal:decimalAmount(minor,currency)});
const intCell=value=>{
  if(!Number.isSafeInteger(Number(value))||Number(value)<0)throw Error("Invalid report count");
  return {decimal:String(value)};
};

function spreadsheet(report, w) {
  const money=value=>cashCell(value,report.currency);
  const rows=[
    [w.reportTitle],[w.reportBook,report.bookName??""],[w.reportPeriod,report.from+" — "+report.to],
    [w.reportCurrency,report.currency],[w.reportTotalIncome,money(report.incomeMinor)],
    [w.reportTotalExpense,money(report.expenseMinor)],[w.reportTotalNet,money(report.netMinor)],[],
    [w.reportCategory,w.reportType,w.reportIncome,w.reportExpense,w.reportNet,w.reportCount,w.reportCurrency],
    ...report.categories.map(c=>[c.name,c.kind==="income"?w.reportKindIncome:w.reportKindExpense,
      money(c.incomeMinor),money(c.expenseMinor),money(c.netMinor),intCell(c.entryCount),report.currency]),
    [],[w.reportDetail],[w.reportDate,w.reportMovementType,w.reportCategory,w.reportAmount,w.reportPayment,w.reportNotes,w.reportRecorded],
    ...(report.transactions??[]).map(tx=>[tx.effectiveDate,transactionType(tx,w),tx.categoryName,money(tx.signedMinor),
      transactionPayments(tx,report,w),transactionNotes(tx,w),tx.createdAt])
  ];
  const detail=11+report.categories.length;
  const sheets=[{name:"Finanzas",rows,widths:[30,32,28,19,30,42,27],headers:[1,9,detail,detail+1],
    bands:[1,detail],pairs:[2,3,4,5,6,7],totals:[7]}];
  const suppliers=supplierTotals(report.transactions??[],w.missingSupplier);
  if(suppliers.length)sheets.push({name:w.supplierTitle,freeze:true,widths:[38,20,20,24,16],
    rows:[[w.supplierLabel,w.purchases,w.refunds,w.reportNet,w.reportCurrency],
      ...suppliers.map(s=>[s.name,intCell(s.purchases),intCell(s.reversals),money(s.netMinor),report.currency])]});
  return buildWorkbook(sheets,currencyDigits(report.currency));
}

// One style registry per document. Integer counts and each currency keep their own precision.
function excelStyles(digits) {
  const fonts=[],fills=["none","gray125"],formats=[],styles=[];
  function register(list,value){
    const i=list.indexOf(value);
    return i<0?list.push(value)-1:i;
  }
  const themes={
    plain:["ink","paper"],stripe:["ink","pale"],label:["teal","light",true],
    title:["paper","navy",true,17],heading:["paper","teal",true,12],
    section:["paper","teal",true,12],total:["teal","light",true,12],
    due:["brown","amber",true,13],sub:["muted","pale",false,11]
  };
  function style(kind,precision=null,negative=false){
    const [color,bg,bold,size=12]=themes[kind];
    const font=register(fonts,`<font>${bold?"<b/>":""}<sz val="${size}"/><color rgb="FF${palette[negative&&color!=="paper"?"red":color]}"/><name val="Calibri"/><family val="2"/></font>`);
    const fill=register(fills,bg);
    const numeric=precision!==null;
    const fmt=numeric?164+register(formats,"#,##0"+(precision?"."+"0".repeat(precision):"")):0;
    return register(styles,`<xf numFmtId="${fmt}" fontId="${font}" fillId="${fill}" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyNumberFormat="1" applyAlignment="1"><alignment vertical="center" horizontal="${numeric?"right":"left"}" indent="1" ${numeric?'shrinkToFit="1"':'wrapText="1"'}/></xf>`);
  }
  style("plain");style("heading");style("plain",digits);style("label");
  function xmlStyles(){
    const part=(name,values)=>`<${name} count="${values.length}">${values.join("")}</${name}>`;
    return '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'+
      part("numFmts",formats.map((fmt,i)=>`<numFmt numFmtId="${164+i}" formatCode="${fmt}"/>`))+
      part("fonts",fonts)+part("fills",fills.map((v,i)=>i<2?`<fill><patternFill patternType="${v}"/></fill>`:
        `<fill><patternFill patternType="solid"><fgColor rgb="FF${palette[v]}"/><bgColor indexed="64"/></patternFill></fill>`))+
      `<borders count="2"><border/><border><left/><right/><top/><bottom style="thin"><color rgb="FF${palette.rule}"/></bottom><diagonal/></border></borders>`+
      '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'+
      part("cellXfs",styles)+'<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
  }
  return {style,xmlStyles};
}

function excelSheet(spec,registry){
  const {rows,freeze=false,headers=[],pairs=[],bands=[],totals=[],sections=[],emphasis=[],notes=[]}=spec;
  const count=rows.reduce((n,r)=>Math.max(n,r.length),spec.columns||1);
  const widths=Array.from({length:count},(_,i)=>Math.max(14,spec.widths?.[i]??24));
  const merges=[];
  const lines=rows.map((cells,i)=>{
    const row=i+1,head=headers.includes(row)||freeze&&row===1;
    const band=bands.includes(row)||row===1&&cells.length===1;
    const pair=pairs.includes(row)||spec.summary&&cells.length===2;
    const total=totals.includes(row),due=emphasis.includes(row);
    const section=sections.includes(row)||!band&&cells.length===1;
    const base=due?"due":total?"total":band?"title":head?"heading":notes.includes(row)?"sub":section?"section":row%2?"stripe":"plain";
    let height=band?39:head?34:due?36:total||section?31:26;
    if(!cells.length)return `<row r="${row}" ht="10" customHeight="1"/>`;
    const content=cells.map((value,j)=>{
      const start=columnName(j+1)+row;
      const end=(pair&&j===1||cells.length===1)?count:j+1;
      if(end>j+1)merges.push(start+":"+columnName(end)+row);
      const val=value?.decimal;
      const numeric=typeof val==="string"&&/^-?\d+(?:\.\d+)?$/.test(val)&&
        val.replace(/[^0-9]/g,"").replace(/^0+/,"").replace(/0+$/,"").length<=15;
      const kind=pair&&!total&&!due&&!section?(j===0?"label":"plain"):base;
      const precision=numeric?(spec.decimalPlaces??(val.split(".")[1]?.length||0)):null;
      const id=registry.style(kind,precision,numeric&&Number(val)<0);
      if(numeric)return `<c r="${start}" s="${id}"><v>${val}</v></c>`;
      const text=String(val??value??"");
      const width=widths.slice(j,end).reduce((a,b)=>a+b,0);
      const capacity=Math.max(3,Math.floor((width-(head&&freeze?6:3))*(band ? .52 : head ? .73 : .85)));
      const n=wrap(text,capacity).length;
      height=Math.min(408,Math.max(height,n*(band?24:head?19:18)+10));
      return `<c r="${start}" s="${id}" t="inlineStr"><is><t xml:space="preserve">${xml(text)}</t></is></c>`;
    }).join("");
    return `<row r="${row}" ht="${height}" customHeight="1">${content}</row>`;
  }).join("");
  const columns=widths.map((n,i)=>`<col min="${i+1}" max="${i+1}" width="${n}" customWidth="1"/>`).join("");
  const filter=freeze&&rows.length>1?`<autoFilter ref="A1:${columnName(count)}${rows.length}"/>`:"";
  const merged=merges.length?`<mergeCells count="${merges.length}">${merges.map(ref=>`<mergeCell ref="${ref}"/>`).join("")}</mergeCells>`:"";
  const pane=freeze?'<pane xSplit="1" ySplit="1" topLeftCell="B2" activePane="bottomRight" state="frozen"/>':"";
  const wide=widths.reduce((a,b)=>a+b,0)>115;
  return `<sheetPr><tabColor rgb="FF${freeze?palette.teal:palette.navy}"/><pageSetUpPr fitToPage="1"/></sheetPr>`+
    `<sheetViews><sheetView showGridLines="0" workbookViewId="0">${pane}</sheetView></sheetViews><cols>${columns}</cols><sheetData>${lines}</sheetData>${filter}${merged}`+
    `<printOptions horizontalCentered="1"/><pageMargins left="0.35" right="0.35" top="0.6" bottom="0.55" header="0.25" footer="0.25"/>`+
    `<pageSetup paperSize="9" orientation="${wide?"landscape":"portrait"}" fitToWidth="${Math.max(1,Math.ceil(widths.reduce((a,b)=>a+b,0)/245))}" fitToHeight="0"/>`+
    '<headerFooter><oddHeader>&amp;L&amp;BFINANSAS&amp;R&amp;A</oddHeader><oddFooter>&amp;R&amp;P / &amp;N</oddFooter></headerFooter>';
}

export function buildWorkbook(sheets,digits=2){
  const registry=excelStyles(digits);
  const xmlHeader='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const spreadsheetNs="http://schemas.openxmlformats.org/spreadsheetml/2006/main";
  const packageNs="http://schemas.openxmlformats.org/package/2006/relationships";
  const relationsNs="http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const paths=sheets.map((_,i)=>"worksheets/sheet"+(i+1)+".xml");
  const files=sheets.map((s,i)=>["xl/"+paths[i],xmlHeader+`<worksheet xmlns="${spreadsheetNs}">${excelSheet(s,registry)}</worksheet>`]);
  const printTitles=sheets.map((s,i)=>{
    if(!s.freeze)return "";
    const sheet="'"+xml(s.name.replaceAll("'","''"))+"'!";
    // Preserve the date or reference even when the printed table spans several pages horizontally.
    return `<definedName name="_xlnm.Print_Titles" localSheetId="${i}">${sheet}$1:$1,${sheet}$A:$A</definedName>`;
  }).join("");
  const sheetList = sheets.map((sheet, index) =>
    `<sheet name="${xml(sheet.name)}" sheetId="${index + 1}" r:id="rId${index + 1}"/>`).join("");
  const workbook = `${xmlHeader}<workbook xmlns="${spreadsheetNs}" xmlns:r="${relationsNs}"><sheets>${sheetList}</sheets><definedNames>${printTitles}</definedNames></workbook>`;
  const sheetTypes = paths.map(path =>
    `<Override PartName="/xl/${path}" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("");
  const contentTypes = `${xmlHeader}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${sheetTypes}<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`;
  const rootRels = `${xmlHeader}<Relationships xmlns="${packageNs}"><Relationship Id="rId1" Type="${relationsNs}/officeDocument" Target="xl/workbook.xml"/></Relationships>`;
  const sheetRels = paths.map((path, index) =>
    `<Relationship Id="rId${index + 1}" Type="${relationsNs}/worksheet" Target="${path}"/>`).join("");
  const workbookRels = `${xmlHeader}<Relationships xmlns="${packageNs}">${sheetRels}<Relationship Id="rId${paths.length + 1}" Type="${relationsNs}/styles" Target="styles.xml"/></Relationships>`;
  const styles=xmlHeader+registry.xmlStyles();
  return zip([
    ["[Content_Types].xml", contentTypes], ["_rels/.rels", rootRels], ["xl/workbook.xml", workbook],
    ["xl/_rels/workbook.xml.rels", workbookRels], ...files, ["xl/styles.xml", styles],
  ]);
}

export function save(blob, filename) {
  const link = document.createElement("a");
  const url = URL.createObjectURL(blob);
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

function filenamePart(value) {
  return String(value ?? "").normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "proyecto";
}

export function reportFilename(report, words, extension) {
  return words.reportFile + "-" + filenamePart(report.bookName) + "-" + report.from + "-" + report.to + "." + extension;
}

export function buildXlsx(report, words) {
  return spreadsheet(report, words);
}

export function downloadXlsx(report, words) {
  save(buildXlsx(report, words), reportFilename(report, words, "xlsx"));
}

const winAnsiExtras = new Map([
  [0x20AC, 0x80], [0x201A, 0x82], [0x0192, 0x83], [0x201E, 0x84], [0x2026, 0x85], [0x2020, 0x86],
  [0x2021, 0x87], [0x02C6, 0x88], [0x2030, 0x89], [0x0160, 0x8A], [0x2039, 0x8B], [0x0152, 0x8C],
  [0x017D, 0x8E], [0x2018, 0x91], [0x2019, 0x92], [0x201C, 0x93], [0x201D, 0x94], [0x2022, 0x95],
  [0x2013, 0x96], [0x2014, 0x97], [0x02DC, 0x98], [0x2122, 0x99], [0x0161, 0x9A], [0x203A, 0x9B],
  [0x0153, 0x9C], [0x017E, 0x9E], [0x0178, 0x9F],
]);

// Preserve the identity of characters outside the built-in PDF font.
export function printablePdfText(value) {
  return Array.from(String(value).normalize("NFC"), character => {
    const point = character.codePointAt(0);
    return point >= 0x20 && point <= 0x7E || point >= 0xA0 && point <= 0xFF || winAnsiExtras.has(point)
      ? character : "[U+" + point.toString(16).toUpperCase().padStart(4, "0") + "]";
  }).join("");
}

function pdfString(text) {
  let hex = "";
  for (const character of String(text)) {
    const point = character.codePointAt(0);
    const byte = point <= 0x7F || point >= 0xA0 && point <= 0xFF ? point : winAnsiExtras.get(point) ?? 0x3F;
    hex += byte.toString(16).padStart(2, "0");
  }
  return "<" + hex + ">";
}

function wrap(text, width = 82) {
  const words = String(text).split(/\s+/);
  const lines = [];
  let line = "";
  for (let word of words) {
    if (line && line.length + word.length + 1 > width) {
      lines.push(line);
      line = "";
    }
    while (word.length > width) {
      if (line) { lines.push(line); line = ""; }
      lines.push(word.slice(0, width));
      word = word.slice(width);
    }
    line = line ? line + " " + word : word;
  }
  if (line) lines.push(line);
  return lines.length ? lines : [""];
}

export function buildTableXlsx(table,options={}) {
  const {summary,details,decimalPlaces,...first}=options;
  if(decimalPlaces!==undefined&&(!Number.isInteger(decimalPlaces)||decimalPlaces<0||decimalPlaces>12))throw new RangeError("Invalid decimal places");
  const sheets=[{name:"Finanzas",...first,decimalPlaces,rows:table}];
  if(summary)sheets.push({summary:true,widths:[42,32,26,26],...summary});
  if(details)sheets.push({...details,freeze:true});
  return buildWorkbook(sheets,decimalPlaces??2);
}


// Widths in thousandths of an em for the built-in PDF Helvetica faces, WinAnsi.
const regularWidths=[278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584,761,556,761,222,556,333,1000,556,556,333,1000,667,333,1000,761,611,761,761,222,222,333,333,350,556,1000,333,1000,500,333,944,761,500,667,278,333,556,556,556,556,260,556,333,737,370,556,584,333,737,333,400,584,333,333,333,556,537,278,333,333,365,556,834,834,834,611,667,667,667,667,667,667,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,500,556,556,556,556,278,278,278,278,556,556,556,556,556,556,556,584,611,556,556,556,556,500,556,500];
const boldWidths=[278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584,761,556,761,278,556,500,1000,556,556,333,1000,667,333,1000,761,611,761,761,278,278,500,500,350,556,1000,333,1000,556,333,944,761,500,667,278,333,556,556,556,556,280,556,333,737,370,556,584,333,737,333,400,584,333,333,333,611,556,278,333,333,365,556,834,834,834,611,722,722,722,722,722,722,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,556,556,556,556,556,278,278,278,278,611,611,611,611,611,611,611,584,611,611,611,611,611,556,611,556];
function textWidth(text,size,bold){
  const widths=bold?boldWidths:regularWidths;
  let total=0;
  for(const c of text)total+=widths[(winAnsiExtras.get(c.codePointAt(0))??c.charCodeAt(0))-32]??600;
  return total*size/1000;
}
function fit(text,width,size,bold){
  const lines=[];
  let current="";
  for(const word of text.split(/\s+/)){
    const next=current?current+" "+word:word;
    if(textWidth(next,size,bold)<=width){current=next;continue;}
    if(current)lines.push(current);
    current="";
    for(const c of word){
      if(current&&textWidth(current+c,size,bold)>width){lines.push(current);current="";}
      current+=c;
    }
  }
  if(current||!lines.length)lines.push(current);
  return lines;
}
const rgb=Object.fromEntries(Object.entries(palette).map(([key,value])=>[key,
  value.match(/../g).map(hex=>(parseInt(hex,16)/255).toFixed(3)).join(" ")+" rg"]));
const n=value=>Math.round(value*100)/100;
const valueText=v=>printablePdfText(v?.decimal??v??"");
const isAmount=value=>/^-?[\d.,]+(?:\s[A-Z]{3}|%)?$/.test(value);
const pdfRow=(cells,kind,weights)=>({cells,kind,weights});

// Measure physical cells before pagination so a note or a long reference can never overwrite the next row.
export function buildTablePdf(title,table,{repeat=[],groups=[],lineWidth=82,landscape=false,metrics=[],badge=""}={}){
  if(!Number.isInteger(lineWidth)||lineWidth<1)throw new RangeError("Invalid line width");
  const width=landscape?842:595,height=landscape?595:842;
  const left=32,span=width-left*2,bottom=height-53;
  const streams=[];
  let ops,y,activeHeading;
  function rect(x,top,w,h,color){
    ops.push(`${rgb[color]} ${n(x)} ${n(height-top-h)} ${n(w)} ${n(h)} re f`);
  }
  function text(x,baseline,str,size,bold=false,color="ink"){
    if(str)ops.push(`${rgb[color]} BT /F${bold?2:1} ${n(size)} Tf ${n(x)} ${n(height-baseline)} Td ${pdfString(str)} Tj ET`);
  }
  const heading=fit(valueText(title),span,21,true);
  const top=68+heading.length*24;
  const headerRows=repeat.map(row=>measure(row,"meta"));
  const headerSpace=headerRows.reduce((a,row)=>a+row.h,0);
  const repeatRows=headerSpace<(bottom-top)*.48?headerRows:[];
  const fresh=bottom-top-(repeatRows.length?headerSpace+9:0);
  if(fresh<80)throw new RangeError("PDF title too tall");

  function page(){
    ops=[];streams.push(ops);
    rect(0,0,width,top-15,"navy");
    rect(0,top-15,width,3,"teal");
    [6,11,16].forEach((v,i)=>rect(left+i*6,31-v,4,v,i===2?"amber":"light"));
    text(left+25,30,"F I N A N S A S",10,true,"paper");
    const tag=valueText(badge);
    if(tag&&textWidth(tag,10,true)<span-140)text(width-left-textWidth(tag,10,true),30,tag,10,true,"light");
    heading.forEach((line,i)=>text(left,57+24*i,line,21,true,"paper"));
    y=top;
    if(streams.length>1&&repeatRows.length){
      for(const row of repeatRows)draw(row);
      y+=9;
    }
    if(activeHeading)draw(activeHeading);
  }

  function measure(raw,fallback){
    const cells=(raw.cells??raw).map(valueText);
    if(!cells.some(Boolean))return {kind:"space",h:8};
    const kind=raw.kind??fallback;
    const compact=kind==="note"||kind==="meta";
    const bold=["section","heading","total","due","group"].includes(kind);
    const bg=({section:"navy",heading:"teal",total:"light",due:"amber",group:"light",note:"pale",stripe:"pale",meta:"pale"})[kind]??"paper";
    const fg=({section:"paper",heading:"paper",total:"teal",due:"brown",group:"teal",note:"muted"})[kind]??"ink";
    const gap=kind==="section"?10:kind==="group"?6:0;
    const padding=compact?5:kind==="section"?8:6;
    const size=kind==="section"||kind==="due"?12:compact||cells.length>=6?10:10.6;
    const step=size+3.6;
    const weights=raw.weights??(cells.length===3&&cells[2].length>27?[28,21,51]:
      cells.length===3&&cells[0].length>24?[50,25,25]:
      cells.length===4&&cells[3]===""&&cells[0].match(/^\d{4}-/)?[18,24,55,3]:
      cells.length===4&&cells[2].length>20&&isAmount(cells[3])?[26,13,43,18]:
      cells.length===2?(cells[0].includes(":")?[50,50]:isAmount(cells[1])?[65,35]:[36,64]):
      cells.length===4&&cells[0].match(/^\d{4}-/)?[19,24,35,22]:Array(cells.length).fill(1));
    const total=weights.reduce((a,b)=>a+b,0);
    let x=left;
    const cols=cells.map((value,i)=>{
      const w=span*weights[i]/total;
      const strong=bold||i===0&&cells.length===2&&kind!=="note"&&!value.includes(":");
      const right=raw.align?.includes(i)??(i>0&&isAmount(value));
      const tint=right&&value.startsWith("-")&&fg!=="paper"?"red":fg;
      const fontSize=right&&!bold&&textWidth(value,size,strong)>w-15?Math.max(8.6,(w-15)/textWidth(value,1,strong)):size;
      const lines=fit(value,w-14,fontSize,strong);
      const col={x,w,lines,strong,right,color:tint,size:fontSize};x+=w;
      return col;
    });
    const count=Math.max(...cols.map(c=>c.lines.length));
    return {cols,kind,bg,padding,step,gap,count,h:gap+padding*2+step*count};
  }
  function draw(row,from=0,count=row.count){
    if(row.kind==="space"){y+=row.h;return;}
    if(row.kind==="heading"&&row.h<fresh/3)activeHeading=row;
    if(row.kind==="section"||row.kind==="total")activeHeading=undefined;
    y+=row.gap;
    const h=row.padding*2+row.step*count;
    rect(left,y,span,h,row.bg);
    if(row.kind==="group"||row.kind==="total")rect(left,y,3,h,"teal");
    for(const c of row.cols){
      const lines=c.lines.slice(from,from+count);
      lines.forEach((line,i)=>{
        const x=c.right?c.x+c.w-7-textWidth(line,c.size,c.strong):c.x+7;
        text(x,y+row.padding+c.size+row.step*i,line,c.size,c.strong,c.color);
      });
    }
    y+=h;
    if(row.bg==="paper"||row.bg==="pale")rect(left,y-.5,span,.5,"rule");
  }
  function block(rows){
    if(["heading","section","total"].includes(rows[0]?.kind))activeHeading=undefined;
    const sum=rows.reduce((s,r)=>s+r.h,0);
    if(sum<=fresh-(activeHeading?.h||0)&&sum>bottom-y)page();
    for(const [i,row] of rows.entries()){
      if(["heading","section","total"].includes(row.kind))activeHeading=undefined;
      let keep=0;
      if(["heading","section","group"].includes(row.kind)){
        for(let k=i+1;k<rows.length;k++){
          keep+=Math.min(rows[k].h,65);
          if(!["heading","section"].includes(rows[k].kind))break;
        }
      }
      if(row.kind==="space"&&y+row.h>bottom)continue;
      if(y+row.h+keep>bottom&&row.h<=fresh-(activeHeading?.h||0))page();
      if(row.h<=bottom-y){draw(row);continue;}
      let from=0;
      while(from<row.count){
        const capacity=Math.floor((bottom-y-2*row.padding-row.gap)/row.step);
        if(capacity<=0){page();continue;}
        const take=Math.min(row.count-from,capacity);
        draw(row,from,take);from+=take;
      }
    }
  }
  page();
  if(metrics.length){
    const cell=(span+8)/metrics.length;
    const boxes=metrics.map(([label,val,kind])=>{
      const v=valueText(val),size=Math.min(18,(cell-28)/Math.max(1,textWidth(v,1,true)));
      return {label:fit(valueText(label),cell-27,10,true),v,size,kind};
    });
    const h=46+Math.max(...boxes.map(b=>b.label.length))*13;
    boxes.forEach(({label,v,size,kind},i)=>{
      const x=left+i*cell;
      rect(x,y,cell-8,h,kind==="due"?"amber":kind==="total"?"light":"pale");
      label.forEach((str,j)=>text(x+10,y+16+13*j,str,10,true,kind==="due"?"brown":"muted"));
      text(x+10,y+h-11,v,size,true,kind==="due"?"brown":kind==="total"?"teal":"ink");
    });
    y+=9+h;
  }
  const initial=table.map((row,i)=>measure(row,i%2?"stripe":"plain"));
  block(initial);
  for(const group of groups){
    let first=true;
    const rows=group.map((row,i)=>{
      const measured=measure(row,first?"group":i%2?"plain":"stripe");
      if(measured.kind!=="space")first=false;
      return measured;
    });
    block(rows);
  }
  streams.forEach((stream,index)=>{
    ops=stream;
    rect(left,height-37,span,1,"rule");
    text(left,height-19,"FINANSAS",9,true,"teal");
    const number=(index+1)+"  /  "+streams.length;
    text(width-left-textWidth(number,10,true),height-19,number,10,true,"muted");
  });
  return pdfFile(streams.map(stream=>stream.join("\n")),width,height);
}

function reportPdf(report,w){
  const money=minor=>report.currency+" "+decimalAmount(minor,report.currency);
  const info=[[w.reportBook,report.bookName??""],[w.reportPeriod,report.from+" — "+report.to],[w.reportCurrency,report.currency]];
  const metrics=[[w.reportTotalIncome,money(report.incomeMinor)],[w.reportTotalExpense,money(report.expenseMinor)],[w.reportTotalNet,money(report.netMinor),"total"]];
  const fields=[32,17,17,17,17];
  const head=pdfRow([w.reportCategory,w.reportIncome,w.reportExpense,w.reportNet,w.reportCount],"heading",fields);
  const table=[...info,[],head,...report.categories.map((c,i)=>pdfRow([c.name,...[c.incomeMinor,c.expenseMinor,c.netMinor].map(v=>decimalAmount(v,report.currency)),String(c.entryCount)],i%2?"stripe":"plain",fields))];
  const transactions=report.transactions??[],suppliers=supplierTotals(transactions,w.missingSupplier);
  const groups=[];
  if(suppliers.length)groups.push([pdfRow([w.supplierTitle],"section"),pdfRow([w.supplierLabel,w.purchases,w.refunds,w.reportNet],"heading",[43,18,19,20]),
    ...suppliers.map(item=>pdfRow([item.name,String(item.purchases),String(item.reversals),money(item.netMinor)],"plain",[43,18,19,20]))]);

  for(const [index,tx] of transactions.entries())groups.push([
    ...(index?[]:[pdfRow([w.reportDetail],"section")]),
    pdfRow([tx.effectiveDate,transactionType(tx,w),tx.categoryName],"group",[22,30,48]),
    [w.reportAmount,money(tx.signedMinor)],[w.reportPayment,transactionPayments(tx,report,w)||w.reportUnspecified],
    [w.reportNotes,transactionNotes(tx,w)||"—"],[w.reportRecorded,tx.createdAt]
  ]);
  return buildTablePdf(w.reportTitle,table,{metrics,groups,repeat:info});
}

function pdfFile(streams,width,height){
  const objects = [];
  const fontId = 3 + streams.length * 2;
  objects[1] = "<< /Type /Catalog /Pages 2 0 R >>";
  objects[2] = `<< /Type /Pages /Kids [${streams.map((_, index) => (3 + index * 2) + " 0 R").join(" ")}] /Count ${streams.length} >>`;
  streams.forEach((stream, index) => {
    const pageId = 3 + index * 2;
    const streamId = pageId + 1;
    objects[pageId] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] /Resources << /Font << /F1 ${fontId} 0 R /F2 ${fontId+1} 0 R >> >> /Contents ${streamId} 0 R >>`;
    objects[streamId] = `<< /Length ${encoder.encode(stream).length} >>\nstream\n${stream}\nendstream`;
  });
  objects[fontId] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>";
  objects[fontId+1] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>";
  const header = "%PDF-1.4\n";
  const chunks = [header];
  const offsets = ["0000000000 65535 f \n"];
  let bytePosition = encoder.encode(header).length;
  for (let id = 1; id < objects.length; id++) {
    offsets.push(String(bytePosition).padStart(10, "0") + " 00000 n \n");
    const chunk = id + " 0 obj\n" + objects[id] + "\nendobj\n";
    chunks.push(chunk);
    bytePosition += encoder.encode(chunk).length;
  }
  chunks.push(`xref\n0 ${objects.length}\n`, ...offsets,
    `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${bytePosition}\n%%EOF\n`);
  return new Blob(chunks, { type: "application/pdf" });
}

export function buildPdf(report, words) {
  return reportPdf(report, words);
}

export function downloadPdf(report, words) {
  save(buildPdf(report, words), reportFilename(report, words, "pdf"));
}
