import {summarize,urgency} from "./card-cycle.js";
import {apiFetch} from "./diagnostic-log.js";

const el=(tag,text)=>Object.assign(document.createElement(tag),{textContent:text});
export function dueLabel(due,today,t){
  return ({
    overdue:t("Vencida","Overdue"),today:t("Vence hoy","Due today"),
    soon:t("Por vencer","Due soon"),future:t("Programada","Scheduled")
  })[urgency(due,today)];
}

export function cardReminders(locale,format,route){
  const panel=document.getElementById("card-dates");
  let book,today,facts,controller,failed=false;
  function render(){
    if(!panel)return;
    const expanded=panel.querySelector("details")?.open;
    panel.replaceChildren();
    panel.hidden=true;
    if(!book)return;
    const t=(es,en)=>locale()==="es"?es:en;
    if(failed){
      panel.hidden=false;
      const retry=el("button",t("Reintentar","Retry"));
      retry.type="button";retry.onclick=()=>refresh(today);
      panel.append(el("p",t("No se pudo calcular el pendiente de tus compromisos.","Commitment estimate unavailable.")),retry);
      return;
    }
    if(!facts?.length)return;
    const {month,prior,overdue,soon,items,totals,paidThisMonth,unscheduled}=summarize(facts,today);
    if(!items.length&&!unscheduled.length&&!paidThisMonth)return;
    const money=n=>format(String(n),locale(),book.currency);
    const title=new Intl.DateTimeFormat(locale(),{month:"long",year:"numeric",timeZone:"UTC"}).format(new Date(today));
    const details=el("details","");
    details.open=!!expanded;
    const top=el("summary",t("Compromisos · Pendiente de ","Commitments · Remaining for ")+title);
    top.append(el("strong",money(month)));
    details.append(top);
    const groups={loan:t("Préstamos","Loans"),card:t("Tarjetas","Cards"),bill:t("Otras cuentas por pagar","Other payables")};
    for(const [group,amount] of Object.entries(totals)){
      if(amount)details.append(el("p",groups[group]+" · "+money(amount)));
    }
    details.append(el("p",t("Pagado este mes, neto de reversos","Paid this month, net of reversals")+" · "+money(paidThisMonth)));
    for(const loan of unscheduled)details.append(el("p",loan.name+" · "+money(loan.amount)+" · "+t(
      "Capital sin calendario. Añade vencimientos en Por cobrar y pagar. No incluido en el total mensual.",
      "Unscheduled principal. Add dates under Receivables and payables. Excluded from monthly total.")));
    const status=el("p","");
    status.setAttribute("role","status");
    if(unscheduled.length)status.append(el("strong",t("Préstamos sin calendario","Unscheduled loans")+" · "+unscheduled.length));
    if(overdue)status.append(el("strong",t("Vencido","Overdue")+" · "+money(overdue)));
    if(soon)status.append(el("strong",t("Hoy y próximos 7 días","Today and next 7 days")+" · "+money(soon)));
    const lines=el("ul","");
    for(const item of items){
      const line=el("li","");
      line.dataset.urgency=item.state;
      const type=item.plan?item.plan+" · "+t("Cuota ","Installment ")+item.number:
        item.manual?t("Vencimiento","Due date"):t("Consumos y cargos","Purchases and charges");
      line.append(el("strong",item.card+" · "+money(item.amount)),el("span",groups[item.group??"card"]+" · "+type),
        el("span",dueLabel(item.due,today,t)+" · "+item.due));
      if(item.cut)line.append(el("span",t("Corte","Statement")+" · "+item.cut));
      if(item.part)line.append(el("span",t("Abono parcial","Partial payment")+" · "+money(item.part)));
      lines.append(line);
    }
    if(prior)details.append(el("p",t("Meses anteriores, fuera del total mensual","Earlier months, excluded from monthly total")+" · "+money(prior)));
    details.append(el("p",t("Estimación del espacio actual. Los avisos pueden incluir parte del mes o del siguiente. No sumes los avisos al total.",
      "Estimate for this workspace. Alerts may overlap this month or the next. Do not add them to the total.")),lines,
      el("p",t("Incluye cuotas estimadas, vencimientos y cortes de tarjeta. No registres dos veces una misma deuda. Verifica las fechas con tu banco. Para registrar un abono ve a Análisis → Contratos de financiación → Movimientos.",
      "Includes installments, bills and card statements. Do not duplicate a debt. Check dates with your bank. Record a payment under Analysis → Financing contracts → Transactions.")));
    panel.append(details,status);
    panel.hidden=false;
  }
  async function refresh(day){
    controller?.abort();controller=null;
    today=day||today;
    failed=false;
    facts=null;
    render();
    if(!panel||!today||!["owner","administrator","reader"].includes(book?.role))return;
    const active=controller=new AbortController();
    try {
      const res=await apiFetch(route("finance/contracts",{view:"commitments"}),{signal:active.signal});
      if(active!==controller||res.status===404)return;
      if(!res.ok)throw Error();
      const data=await res.json();
      if(active!==controller)return;
      if(data.currency!==book.currency||!Array.isArray(data.facts))throw Error();
      facts=data.facts;
      render();
    }catch{
      if(active!==controller)return;
      failed=true;
      render();
    }
  }
  return {render,refresh,open(next,day){book=next;panel?.replaceChildren();void refresh(day);}};
}
