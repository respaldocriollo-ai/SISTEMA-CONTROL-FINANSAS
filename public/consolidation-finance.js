import { apiFetch } from "./diagnostic-log.js";
import { decimalAmount, save, buildTableXlsx } from "./report-export.js";

const labels={
  es:{
    title:"Financiación al cierre",scope:"Saldos acumulados hasta el día indicado. Las cuotas y otras obligaciones pendientes con vencimiento hasta esa fecha se muestran aparte. No se suman a los saldos de los contratos.",
    date:"Corte",currency:"Moneda",assetMinor:"Préstamos otorgados · activo",liabilityMinor:"Préstamos recibidos y tarjetas · pasivo",
    installmentsInMinor:"Cuotas por cobrar",installmentsOutMinor:"Cuotas por pagar",receivableMinor:"Otras obligaciones por cobrar",payableMinor:"Otras obligaciones por pagar",
    columns:["Espacio","Contrato","Tipo","Saldo","Cuotas pendientes al corte"],
    borrowed:"Préstamo recibido",lent:"Préstamo otorgado",card:"Tarjeta",
    empty:"Sin contratos para esta moneda.",loading:"Calculando saldos…",error:"No se pudieron consultar los saldos. Cierra y vuelve a abrir esta sección.",
    capacity:"Se superó el límite del informe. Revisa los contratos por espacio.",
    csv:"Descargar financiación CSV",xlsx:"Descargar financiación Excel",fileError:"No se pudo generar el archivo.",
  },
  en:{
    title:"Financing at closing",scope:"Cumulative balances through the selected day. Unpaid installments and other obligations due by that date are shown separately and excluded from contract balances.",
    date:"As of",currency:"Currency",assetMinor:"Loans granted · assets",liabilityMinor:"Loans received and cards · liabilities",
    installmentsInMinor:"Installments receivable",installmentsOutMinor:"Installments payable",receivableMinor:"Other receivables",payableMinor:"Other payables",
    columns:["Space","Contract","Type","Balance","Unpaid installments due"],
    borrowed:"Loan received",lent:"Loan granted",card:"Credit card",
    empty:"No contracts in this currency.",loading:"Calculating balances…",error:"Could not load balances. Close and reopen this section.",
    capacity:"Report limit exceeded. Check individual project contracts.",
    csv:"Download financing CSV",xlsx:"Download financing Excel",fileError:"Could not create the file.",
  }
};
const keys=["assetMinor","liabilityMinor","installmentsInMinor","installmentsOutMinor","receivableMinor","payableMinor"];
const amount=value=>typeof value==="string" && /^(0|[1-9]\d{0,17})$/.test(value);
export function validateFinancing(data,asOf,currencies){
  const seen=new Set(currencies);
  const invalid=()=>{throw Error("INVALID_FINANCING");};
  if(data?.asOf!==asOf || !Array.isArray(data.groups) || !data.groups.length) invalid();
  for(const group of data.groups){
    if(!seen.delete(group.currency) || !keys.every(key=>amount(group[key])) || !Array.isArray(group.contracts)) invalid();
    const ids=new Set();
    const values=[0n,0n,0n,0n];
    for(const c of group.contracts){
      const id=JSON.stringify([c.book,c.id]);
      if(ids.has(id) || !["borrowed","lent","card"].includes(c.kind) || ![c.name,c.bookName,c.id,c.book].every(v=>typeof v==="string" && v.length)
        || !amount(c.balanceMinor) || !amount(c.dueMinor)) invalid();
      ids.add(id);
      const offset=c.kind==="lent"?0:1;
      values[offset]+=BigInt(c.balanceMinor);
      values[offset+2]+=BigInt(c.dueMinor);
    }
    if(values.some((value,i)=>String(value)!==group[keys[i]])) invalid();
  }
  if(seen.size) invalid();
  return data;
}

function rows(group,words,format){
  return group.contracts.map(c=>[c.bookName,c.name,words[c.kind],format(c.balanceMinor,group.currency),format(c.dueMinor,group.currency)]);
}
export function financingRows(data,locale){
  const words=labels[locale];
  const format=(minor,currency)=>({decimal:decimalAmount(minor,currency)});
  return [[words.title],[words.date,data.asOf],[words.scope],...data.groups.flatMap(group=>[
    [words.currency,group.currency],...keys.map(key=>[words[key],format(group[key],group.currency)]),
    words.columns,...rows(group,words,format)
  ])];
}
export function financingCsv(data,locale){
  const quote=value=>{
    if(typeof value==="object") return locale==="es"?value.decimal.replace(".",","):value.decimal;
    const text=/^[\s\u0000-\u001f]*[=+@-]/.test(value)?"'"+value:value;
    return '"'+text.replaceAll('"','""')+'"';
  };
  return "\uFEFF"+financingRows(data,locale).map(row=>row.map(quote).join(locale==="es"?";":",")).join("\r\n");
}

const node=(tag,text)=>{
  const el=document.createElement(tag);
  if(text!==undefined) el.textContent=text;
  return el;
};
export function createFinancingPanel(after,locale,money){
  const section=node("details"),title=node("summary"),body=node("div"),status=node("p");
  section.id="consolidation-finance";
  status.setAttribute("role","status");
  section.append(title,status,body);
  after.after(section);
  let report,family,data,message,request;
  function render(){
    const words=labels[locale()];
    title.textContent=words.title;
    section.hidden=!report;
    status.textContent=words[message]??"";
    body.replaceChildren();
    if(!data) return;
    body.append(node("p",words.date+" · "+data.asOf),node("p",words.scope));
    for(const group of data.groups){
      const box=node("section");
      box.append(node("h3",group.currency));
      const list=node("ul");
      for(const key of keys) list.append(node("li",words[key]+" · "+money(group[key],group.currency)));
      box.append(list);
      if(group.contracts.length){
        const scroller=node("div"),table=node("table"),head=node("tr");
        scroller.className="table-scroll";
        table.createCaption().textContent=words.title+" · "+group.currency;
        table.createTHead().append(head);
        for(const name of words.columns){
          const cell=node("th",name);
          cell.scope="col";
          head.append(cell);
        }
        const tbody=table.createTBody();
        for(const values of rows(group,words,money)){
          const line=tbody.insertRow();
          for(const value of values) line.insertCell().textContent=value;
        }
        scroller.append(table);
        box.append(scroller);
      }else box.append(node("p",words.empty));
      body.append(box);
    }
    for(const type of ["csv","xlsx"]){
      const button=node("button",words[type]);
      button.type="button";
      button.addEventListener("click",()=>{
        try{
          const file=type==="csv"?new Blob([financingCsv(data,locale())],{type:"text/csv;charset=utf-8"}):
            buildTableXlsx(financingRows(data,locale()),{widths:[45,25,25,22,28]});
          save(file,"finansas-financing-"+data.asOf+"."+type);
        }catch{status.textContent=words.fileError;}
      });
      body.append(button);
    }
  }
  section.addEventListener("toggle",async()=>{
    if(!section.open || !report || data || request) return;
    const controller=new AbortController();
    request=controller;
    message="loading";
    render();
    const query=new URLSearchParams({familyId:family,from:report.from,to:report.to,financing:"1"});
    try{
      const response=await apiFetch("/api/v1/reports/summary?"+query,{signal:controller.signal});
      const result=await response.json();
      if(request!==controller) return;
      if(!response.ok){
        message=result.code==="CONSOLIDATION_CAPACITY"?"capacity":"error";
        return;
      }
      data=validateFinancing(result,report.to,report.totals.map(row=>row.currency));
      message=undefined;
    }catch{
      if(request===controller) message="error";
    }finally{
      if(request===controller){request=undefined;render();}
    }
  });
  return (summary,familyId)=>{
    if(report!==summary || family!==familyId){
      request?.abort();
      request=data=message=undefined;
      section.open=false;
      report=summary;
      family=familyId;
    }
    render();
  };
}
