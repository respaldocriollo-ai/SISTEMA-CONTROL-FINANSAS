import {decimalAmount,buildTablePdf,buildTableXlsx,save} from "./report-export.js";
import {currencyDigits} from "./currency-catalog.js";

const node=(tag,text="")=>Object.assign(document.createElement(tag),{textContent:text});
const fields=["openingMinor","increasesMinor","decreasesMinor","closingMinor","cashMinor"];
const columns=["principalMinor","interestMinor","feeMinor","deltaMinor","balanceMinor","cashMinor"];
export function validateContractStatement(data,{from,to,currency}) {
  if(data.currency!==currency || data.from!==from || data.to!==to || !Array.isArray(data.lines) || data.lines.length>1000) throw Error();
  const amount=value=>{
    if(typeof value!=="string" || !/^-?\d{1,18}$/.test(value)) throw Error();
    return BigInt(value);
  };
  const seen=new Set();
  let balance=amount(data.openingMinor),cash=0n,up=0n,down=0n,lastDate=from,lastSequence=0;
  for(const line of data.lines){
    if(!line.id || seen.has(line.id) || line.effectiveDate<lastDate || line.effectiveDate>to ||
      !Number.isSafeInteger(line.sequence) || line.sequence<1 ||
      (line.effectiveDate===lastDate && line.sequence<=lastSequence)) throw Error();
    seen.add(line.id);
    lastDate=line.effectiveDate;
    lastSequence=line.sequence;
    const [principal,interest,fee,delta,next,movement]=columns.map(k=>amount(line[k]));
    const expected={opening:principal,charge:interest+fee,purchase:principal,refund:-principal,disbursement:principal,payment:-principal};
    if(expected[line.operation]!==delta || balance+delta!==next) throw Error();
    if(delta>0n) up+=delta;
    else down-=delta;
    cash+=movement;
    balance=next;
  }
  if(balance!==amount(data.closingMinor) || up!==amount(data.increasesMinor) ||
    down!==amount(data.decreasesMinor) || cash!==amount(data.cashMinor)) throw Error();
  return data;
}

export function contractStatementPanel({row,today,book,labels,request,path,route,active,parseAmount,money,t}) {
  const panel=node("details");
  panel.className="contract-statement";
  const title=t("Comparar con el extracto","Compare with statement");
  const form=node("form"),output=node("div"),status=node("p");
  status.setAttribute("role","status");
  panel.append(node("summary",title),node("p",t(
    "Compara el saldo pendiente al cierre. En préstamos usa solo el capital. La comparación no cambia el diario. El saldo informado se usa en este dispositivo.",
    "Compare the outstanding closing balance. For loans use principal only. This comparison does not change the journal. The statement balance stays on this device.")),form,status,output);
  const input=(name,label,date)=>{
    const field=node("input"),wrap=node("label",label);
    field.name=name;
    if(date){
      field.type="date";
      field.value=date;
      field.max=today;
      field.required=true;
    }else{
      field.inputMode="decimal";
      field.maxLength=20;
    }
    wrap.append(field);
    form.append(wrap);
    return field;
  };
  const from=input("from",t("Desde","From"),today.slice(0,8)+"01");
  const to=input("to",t("Hasta","Through"),today);
  const actualLabel=t("Saldo del extracto","Statement balance");
  const actual=input("reported",actualLabel+" · "+book.currency+" "+t("(opcional)","(optional)"));
  const submit=node("button",t("Revisar período","Review period"));
  submit.type="submit";
  form.append(submit);
  const names=[t("Saldo inicial","Opening balance"),t("Aumentos","Increases"),t("Disminuciones","Decreases"),
    t("Saldo pendiente al cierre","Closing balance"),t("Variación de caja","Cash change")];
  const header=[t("Fecha","Date"),t("Movimiento","Transaction"),t("Método","Method"),
    t("Capital o importe","Principal or amount"),t("Interés","Interest"),t("Comisión","Fee"),
    t("Cambio de saldo","Balance change"),t("Saldo","Balance"),t("Caja","Cash")];
  let epoch=0;
  function clear(){
    epoch++;
    output.replaceChildren();
    status.textContent="";
    submit.disabled=false;
  }
  form.addEventListener("input",clear);
  panel.addEventListener("toggle",()=>{if(!panel.open){clear();actual.value="";}});
  form.onsubmit=async event=>{
    event.preventDefault();
    clear();
    const task=epoch;
    const reported=actual.value.trim()?parseAmount(actual.value,book.currency,true):undefined;
    const params={from:from.value,to:to.value};
    const days=(Date.parse(params.to)-Date.parse(params.from))/86400000;
    if(days<0 || days>365 || reported===null) {
      status.textContent=t("Revisa el importe y elige entre 1 y 366 días.","Check the amount and choose 1 to 366 days.");
      return;
    }
    submit.disabled=true;
    status.textContent=t("Consultando…","Loading…");
    try{
      const response=await request(route(path,params));
      const raw=await response.json();
      if(!active() || task!==epoch) return;
      if(!response.ok) throw Error(raw.code);
      const data=validateContractStatement(raw,{...params,currency:book.currency});
      const metrics=fields.map((k,i)=>[names[i],data[k]]);
      if(reported!==undefined){
        const variance=BigInt(reported)-BigInt(data.closingMinor);
        metrics.push([actualLabel,reported],[t("Diferencia del extracto menos el registro","Statement minus ledger"),String(variance)]);
        status.textContent=variance===0n?t("Los saldos coinciden.","Balances match."):t("Los saldos difieren. Revisa fechas y movimientos.","Balances differ. Review dates and transactions.");
      }else status.textContent="";
      const totals=node("dl");
      for(const [name,value] of metrics) totals.append(node("dt",name),node("dd",money(value)));
      const lines=data.lines.map(line=>[line.effectiveDate,(line.reversalOf?labels.reverse+" · ":"")+labels[line.operation],
        labels[line.method]||"—",...columns.map(k=>line[k])]);
      const tools=node("div");
      tools.className="contract-tools";
      const render=(line,display)=>line.map((value,i)=>i<3?value:display(value));
      for(const ext of ["xlsx","pdf"]){
        const button=node("button",ext==="xlsx"?"Excel":"PDF");
        button.type="button";
        tools.append(button);
        button.onclick=()=>{
          if(!active() || task!==epoch) return;
          const decimal=value=>({decimal:decimalAmount(value,book.currency)});
          const summary=[[title,row.name],[book.currency,params.from,params.to],...metrics.map(([label,value])=>[label,decimal(value)])];
          const rows=lines.map(line=>render(line,decimal));
          try{
            const file=ext==="xlsx"?buildTableXlsx([header,...rows],{name:t("Detalle","Detail"),columns:9,
              widths:[16,32,22,22,22,22,22,22,22],freeze:true,decimalPlaces:currencyDigits(book.currency),
              summary:{name:t("Resumen","Summary"),rows:summary}}):
              buildTablePdf(title,summary,{repeat:summary.slice(0,2),groups:rows.map(line=>[
                line.slice(0,3),...[[3,4],[5,6],[7,8]].map(pair=>pair.flatMap(i=>[header[i],line[i]]))
              ])});
            save(file,"Finansas-"+book.currency+"-"+params.from+"-"+params.to+"."+ext);
          }catch{status.textContent=t("No se pudo guardar el archivo.","Could not save the file.");}
        };
      }
      output.append(totals,tools);
      if(!lines.length){output.append(node("p",t("Sin movimientos.","No transactions.")));return;}
      const scroll=node("div"),table=node("table");
      scroll.className="table-scroll";
      scroll.tabIndex=0;
      scroll.setAttribute("role","region");
      scroll.setAttribute("aria-label",title);
      const head=table.createTHead().insertRow();
      for(const name of header) head.append(node("th",name));
      const body=table.createTBody();
      for(const line of lines){
        const tr=body.insertRow();
        for(const value of render(line,money)) tr.insertCell().textContent=value;
      }
      scroll.append(table);
      output.append(scroll);
    }catch(error){
      if(task===epoch && active()) status.textContent=error.message==="STATEMENT_CAPACITY"?
        t("Superaste 1.000 movimientos en el período o 20.000 históricos. No se muestra un total parcial.","Over 1,000 period transactions or 20,000 historical entries. Partial totals are hidden."):
        t("No se pudo comprobar el extracto. Vuelve a consultar.","Could not verify the statement. Try again.");
    }finally{if(task===epoch)submit.disabled=false;}
  };
  return panel;
}
