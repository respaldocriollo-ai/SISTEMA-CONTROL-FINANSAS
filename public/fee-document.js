import {buildTablePdf,buildWorkbook,decimalAmount} from "./report-export.js";

// Use the saved calculation and its current allocations. Only the public breakdown
// is printable. Internal notes, login names and patient data stay out of the export.
export function feeDocument(format,{account,currency,event,state,t,titles,methods}){
  const costLabel=c=>(c.shared?t("Común · ","Shared · "):c.material?t("Insumo · ","Supply · "):"")+c.label;
  const title=t("Liquidación de honorarios","Fee settlement");
  const approved=event.action==="approve";
  const active=new Set(event.active.map(row=>row.id));
  const sum=(rows,get)=>rows.reduce((acc,r)=>acc+BigInt(get(r)),0n);
  const value=n=>({decimal:decimalAmount(String(n),currency)});
  const amount=n=>value(n).decimal+" "+currency;
  const total=approved?sum(event.items.filter(i=>active.has(i.id)),i=>i.fee):BigInt(event.amount);
  const applied=sum(event.payments,p=>p.amount),due=total-applied;
  const status=!approved?titles[event.action]:!total?t("Sin saldo","No balance"):
    !due?t("Pagada","Paid"):applied?t("Parcialmente pagada","Partially paid"):t("Pendiente de pago","Due");
  const fee=t("Honorarios","Fees"),dates=t("Período","Period"),date=t("Fecha","Date"),ref=t("Referencia","Reference");
  const concept=t("Concepto","Description"),service=t("Servicio","Service"),cost=t("Costos","Costs");
  const net=t("Honorarios del corte","Settlement fees"),credited=t("Ya pagado","Paid so far"),pending=t("Falta por pagar","Still due");
  const received=t("Cobro","Receipt"),base=t("Base","Base"),reason=t("Desglose","Breakdown");
  const accumulated=t("Acumulado de la caja · todas las fechas","Account totals · all dates");
  const services=t("Servicios","Services"),payments=t("Pagos aplicados","Applied payments");
  const tender=t("Método","Method"),type=t("Tipo","Type"),amountLabel=t("Importe","Amount");
  const original=t("Total original","Original total"),estimate=t("Estimación","Estimate");
  const balance=BigInt(state.earned)-BigInt(state.paid);
  const totals=[[t("Aprobado","Approved"),value(state.earned)],[t("Pagos y anticipos","Payments and advances"),value(state.paid)],
    [balance<0n?t("Anticipo disponible","Advance available"):t("Saldo pendiente","Balance due"),value(balance<0n?-balance:balance)]];
  const period=event.from+"  —  "+event.to;
  const metadata=[[t("Caja","Account"),account.name],[dates,period],[t("Estado","Status"),status],[t("Moneda","Currency"),currency]];
  const entries=event.items.map((line,i)=>{
    const voided=approved&&!active.has(line.id);
    const id=String(i+1).padStart(2,"0")+" · "+line.id.slice(-6);
    const fields=[line.day,line.name,value(line.gross),value(sum(line.costs,c=>c.amount)),value(line.base),line.bps/100+"%",value(line.fee)];
    return {id,line,voided,fields,tag:voided?t("Excluida del total vigente","Excluded from current total"):titles[event.action]};
  });
  const transfers=event.payments.map(p=>[p.day,titles[p.action],
    p.method?.split(",").map(k=>methods[k]).filter(Boolean).join(" + ")||t("Sin especificar","Unspecified"),p.paymentId.slice(-8),value(p.amount)]);
  const columns=[date,service,received,cost,base,"%",fee],payColumns=[date,type,tender,ref,amountLabel];
  const notice=t("Documento de revisión. No registra un pago ni genera saldo exigible.",
    "For review only. This document does not record payment or create a balance due.");
  const noPayments=t("Sin pagos aplicados a esta liquidación.","No payments applied to this settlement.");
  const result=approved?[...(total===BigInt(event.amount)?[]:[[original,value(event.amount)]]),[net,value(total)],[credited,value(applied)],[pending,value(due)]]:
    [[estimate,value(total)],[notice]];
  if(format==="xlsx"){
    const summary=[[title],...metadata,[],[t("Esta liquidación","This settlement")],...result,[],[accumulated],...totals];
    const end=7+result.length;
    const sheets=[{name:t("Resumen","Summary"),rows:summary,widths:[42,44],summary:true,
      sections:[7,end+2],totals:[approved?end-2:8,end+5],emphasis:approved&&due?[end]:[],notes:approved?[]:[end]},
      {name:services,freeze:true,widths:[17,17,25,15,15,15,14,18,19,29],
        rows:[[ref,...columns,t("Estado","Status"),reason],...entries.map(({id,line,tag,fields})=>[id,...fields,tag,line.reason])]}];
    const costs=entries.flatMap(({id,line,tag})=>line.costs.map(c=>[id,line.day,line.name,costLabel(c),value(c.amount),tag]));
    if(costs.length)sheets.push({name:cost,freeze:true,widths:[18,17,28,40,20,26],rows:[[ref,date,service,concept,amountLabel,t("Estado","Status")],...costs]});
    if(approved)sheets.push({name:payments,widths:[18,23,30,21,18],freeze:!!transfers.length,
      rows:transfers.length?[payColumns,...transfers]:[[payments],[noPayments]]});
    return buildWorkbook(sheets);
  }

  const section=text=>({kind:"section",cells:[text]});
  const serviceRow=(cells,kind)=>({cells,kind,weights:[15,25,12,12,12,8,16],align:[2,3,4,5,6]});
  const payRow=(cells,kind)=>({cells,kind,weights:[17,23,25,18,17],align:[4]});
  const context={kind:"meta",cells:[account.name,period],weights:[58,42]};
  const intro=[context,...approved?[]:[{kind:"note",cells:[notice]}]];
  const groups=entries.map(({id,line,fields,voided,tag},i)=>[
    ...(i?[]:[section(services+" · "+currency),serviceRow(columns,"heading")]),
    serviceRow(fields,"plain"),
    {kind:"note",cells:[ref+"  "+id,voided?tag:line.reason],weights:[30,70]},
    ...voided&&line.reason?[[reason,line.reason]]:[],
    ...line.costs.map(c=>({kind:"note",cells:[cost,costLabel(c),value(c.amount)],weights:[15,69,16]}))
  ]);
  groups.push(result.slice(0,approved?result.length-2:1).map(([label,v])=>({kind:"total",cells:[label,v]})));
  if(approved)groups.push([section(payments+" · "+currency),...(transfers.length?
    [payRow(payColumns,"heading"),...transfers.map((r,i)=>payRow(r,i%2?"stripe":"plain"))]:[[noPayments]]),
    {kind:"total",cells:[credited,value(applied)]},{kind:due?"due":"total",cells:[pending,value(due)]}]);
  groups.push([section(accumulated+" · "+currency),...totals.map((cells,i)=>({kind:i===2?"total":"plain",cells}))]);
  const metrics=approved?[[net,amount(total)],[credited,amount(applied),"total"],[pending,amount(due),due?"due":"total"]]:
    [[estimate,amount(total)],[t("Estado","Status"),status]];
  return buildTablePdf(title,intro,{badge:approved?titles[event.action]+"  /  "+status:status,metrics,groups,repeat:[context]});
}
