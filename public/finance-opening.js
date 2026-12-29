import {loanFields} from "./loan-fields.js";
import {loanDates} from "./loan-cycle.js";
import {cardDates,cutoff,suggestedDue} from "./card-cycle.js";
import {dueLabel} from "./card-reminders.js";
// The API supplies current balances and counters. Future dates are estimates,
// anchored to the first due day, not to the last short month.
const el=(name,text="")=>Object.assign(document.createElement(name),{textContent:text});

function dueDate(firstDue,offset){
  const [year,month,day]=firstDue.split("-").map(Number);
  const date=new Date(Date.UTC(year,month+offset,0));
  date.setUTCDate(Math.min(day,date.getUTCDate()));
  return date.toISOString().split("T")[0];
}

export function openingFields({form,field,t,book,row,date,parseAmount}){
  const card=row.kind==="card";
  const currency=" · "+book.currency;
  form.append(el("p",t(
    "Usa el extracto anterior al primer pago que vas a registrar. Incluye solo deuda que no figure ya en Finansas. Esta apertura no mueve dinero ni registra gastos anteriores.",
    "Use the statement before the first payment you will record. Include only balances missing from Finansas. Opening a balance does not move cash or record previous expenses.")));
  field("planName",t("Nombre del plan","Plan name"),{maxLength:80,value:card?"":row.name,placeholder:card?t("Ej. Refrigeradora","e.g. Refrigerator"):""});
  const purchase=card?field("purchaseDate",t("Fecha de la compra original (opcional)","Original purchase date (optional)"),
    {type:"date",min:"1000-01-01",max:date.value,required:false}):null;
  if(purchase){
    // The purchase predates the ledger in many existing card plans.
    form.prepend(purchase.parentElement);
    purchase.parentElement.after(el("p",t(
      "Puedes elegir una fecha anterior al alta de la tarjeta. La fecha del saldo inicial indica desde cuándo llevas esta deuda en Finansas.",
      "You can choose a date before the card was added. The opening balance date is when you start tracking this debt here.")));
  }
  const amount={inputMode:"decimal",maxLength:20};
  field("principalMinor",t(card?"Saldo de este diferido":"Capital pendiente",card?"Balance of this plan":"Outstanding principal")+currency,amount);
  const count={type:"number",min:1,max:600,step:1,inputMode:"numeric"};
  field("remaining",t("Cuotas pendientes","Installments left"),count);
  field("installmentMinor",t("Cuota mensual de referencia","Estimated monthly installment")+currency,amount);
  const due=field("firstDue",t("Primera cuota sin pagar · vencimiento","First unpaid installment · due date"),
    {type:"date",min:"1000-01-01",max:"9999-12-31"});
  form.append(el("p",t(
    "Historial opcional. Si ya pagaste 25 de 48 cuotas, quedan 23. El total pagado puede incluir intereses y gastos. Copia el capital pendiente del extracto.",
    "Optional history. If you paid 25 of 48 installments, 23 remain. Total paid may include interest and fees. Copy the outstanding principal from your statement.")));
  field("paid",t("Cuotas ya pagadas","Installments already paid"),{...count,min:0,max:599,required:false});
  field("total",t("Plazo original en cuotas","Original installment count"),{...count,required:false});
  field("paidMinor",t("Total pagado antes de empezar","Total previously paid")+currency,{...amount,required:false});
  if(card)field("originalMinor",t("Importe de la compra original","Original purchase amount")+currency,{...amount,required:false});
  if(purchase){
    const hint=el("p",""),reset=el("button",t("Usar fecha sugerida","Use suggested date"));
    reset.type="button";
    hint.className="card-cycle-hint";
    due.parentElement.after(hint,reset);
    let manual=false;
    function suggest(){
      purchase.max=date.value;
      due.min=purchase.value||"1000-01-01";
      const {total,remaining,paid}=form.elements;
      const previous=paid.value!==""?Number(paid.value):
        total.value && remaining.value ? Number(total.value)-Number(remaining.value) : 0;
      if(!manual && date.value && Number.isInteger(previous) && previous>=0 && previous<=600)
        due.value=suggestedDue(date.value,purchase.value,previous,row);
      reset.hidden=!manual;
      hint.textContent=(due.value?t("Corte estimado","Estimated statement date")+" · "+cutoff(due.value,row)+
        " · "+dueLabel(due.value,date.max,t)+". ":"")+t(
        "Ajusta el vencimiento según tu extracto, incluso si ya pasó. Indica las cuotas pagadas para calcular la primera pendiente. Guardar la deuda no descuenta dinero.",
        "Adjust the due date to match your statement, even if overdue. Enter paid installments to estimate the first unpaid one. Saving debt does not withdraw cash.");
    }
    for(const control of [date,purchase,form.elements.remaining,form.elements.paid,form.elements.total])
      control.addEventListener("input",suggest);
    due.addEventListener("input",()=>{manual=true;suggest();});
    reset.onclick=()=>{manual=false;suggest();};
    suggest();
  }
  const readLoan=card?null:loanFields({form,field,date,due,t,parseAmount,book});
  return (values,fail)=>{
    const plan={name:values.planName.trim(),firstDue:values.firstDue,remaining:Number(values.remaining),
      installmentMinor:parseAmount(values.installmentMinor,book.currency)};
    if(card && values.purchaseDate){
      if(values.purchaseDate>date.value||values.purchaseDate>values.firstDue)
        return fail("La compra debe ser anterior o igual al saldo inicial y al primer vencimiento.","Purchase must be on or before opening and first due date.");
      plan.purchaseDate=values.purchaseDate;
    }
    if(!plan.name || /[\p{Cc}\p{Cf}]|(?:\p{Nd}[ ./-]*){12}/u.test(plan.name.normalize("NFKC")))
      return fail("Revisa el nombre. Omite números de tarjeta.","Check the name. Omit card numbers.");
    if(values.total || values.paid){
      plan.total=values.total?Number(values.total):Number(values.paid)+plan.remaining;
      plan.paid=values.paid?Number(values.paid):plan.total-plan.remaining;
      if(plan.paid<0 || plan.total>600 || plan.total!==plan.remaining+plan.paid)
        return fail("Pagadas más pendientes debe coincidir con el plazo original (máximo 600).","Paid plus remaining must equal the original count (maximum 600).");
    }
    for(const key of ["paidMinor","originalMinor"]){
      if(!values[key])continue;
      plan[key]=parseAmount(values[key],book.currency,key==="paidMinor");
      if(plan[key]==null)return fail("Revisa los importes del historial.","Check previous amounts.");
    }
    if(!plan.installmentMinor)return fail("Indica una cuota mensual positiva.","Enter a positive monthly installment.");
    if(plan.firstDue.length!==10 || dueDate(plan.firstDue,plan.remaining-1).length!==10)
      return fail("Revisa la fecha del próximo vencimiento.","Check the next due date.");
    return card?plan:readLoan(values,plan,fail);
  };
}

export function planPanel(plan,{t,money,row,today}){
  const panel=el("article");
  panel.className="finance-plan";
  const card=row.kind==="card";
  const dates=card?cardDates(plan,row):loanDates(plan);
  const done=plan.remaining-plan.remainingNow;
  const index=(plan.paid??0)+done;
  const progress=el("progress");
  progress.max=plan.total??plan.remaining;
  progress.value=index;
  progress.setAttribute("aria-label",t("Cuotas cubiertas","Installments covered"));
  panel.append(el("h5",plan.name),el("strong",t("Saldo del plan","Plan balance")+" · "+money(plan.balanceMinor)),progress,
    el("p",(plan.paid==null?t("Cubiertas desde la apertura","Covered since opening"):t("Pagadas","Paid"))+" · "+index+" / "+progress.max+
      " · "+t("Pendientes","Remaining")+" · "+(card?plan.remainingNow:dates.length)));
  if(plan.loanDate)panel.append(el("p",t("Fecha original del crédito","Original loan date")+" · "+plan.loanDate));
  const next=dates?.[0];
  if(plan.purchaseDate)panel.append(el("p",t("Compra original","Original purchase")+" · "+plan.purchaseDate));
  if(next){
    panel.append(el("p",dueLabel(next.due,today,t)+(card?" · "+t("Corte estimado","Estimated statement")+" "+next.cut:"")));
    if(next.part)panel.append(el("p",t("Abono parcial","Partial payment")+" · "+money(next.part)));
  }
  if(plan.remainingNow)panel.append(el("b",(plan.paid==null?t("Próxima cuota","Next installment"):t("Cuota","Installment")+" "+(index+1))+" · "+plan.nextDue+" · "+money(next?.amount??plan.installmentMinor)));
  const details=el("details");
  details.append(el("summary",t("Historial y fechas estimadas","History and estimated dates")));
  for(const [key,label] of [
    ["originalMinor",t("Monto original","Original amount")],["paidMinor",t("Pagado antes","Previously paid")],
    ["principalMinor",t("Saldo al empezar","Opening balance")],["paidSinceMinor",t("Pagado desde entonces","Paid since then")],
    ["installmentMinor",t("Cuota de referencia","Reference installment")]]){
    if(plan[key]!=null)details.append(el("p",label+" · "+money(plan[key])));
  }
  if(!card){
    if(plan.rateUnits!=null)details.append(el("p",t("Tasa nominal anual","Nominal annual rate")+" · "+plan.rateUnits/10000+" %"));
    else details.append(el("p",t("Sin tasa informada. Las cuotas se estiman con el valor de referencia. Confirma el plazo y la última cuota con el banco.","Rate unknown. Estimates use the reference amount. Check the term and final payment with the bank.")));
    if(plan.insuranceMinor||plan.adminMinor)details.append(el("p",t("Seguro mensual","Monthly insurance")+" · "+money(plan.insuranceMinor??0)+" · "+t("Gastos mensuales","Monthly costs")+" · "+money(plan.adminMinor??0)));
    if(plan.progress?.unit && plan.progress.unit!==plan.installmentMinor)details.append(el("p",t("Nueva cuota","Revised payment")+" · "+money(plan.progress.unit)));
  }
  if(plan.remainingNow){
    details.append(el("p",t(
      "Las fechas son mensuales. Las cuotas cubiertas se estiman según el importe abonado y la cuota de referencia. Verifica los abonos parciales y anticipos con el banco. No se crean pagos automáticos.",
      "Dates recur monthly. Covered installments are estimated from payments and the reference amount. Verify partial and advance payments with the bank. No payments are made automatically.")));
    const list=el("ol");
    list.start=index+1;
    list.className="finance-dates";
    list.tabIndex=0;
    details.append(list);
    details.addEventListener("toggle",()=>{
      if(!details.open || list.childElementCount)return;
      for(const item of dates){
        const line=el("li");
        line.append(el("b",dueLabel(item.due,today,t)+" · "+money(item.amount)),el("div",t("Vence","Due")+" · "+item.due));
        if(item.cut)line.append(el("div",t("Corte","Statement")+" · "+item.cut));
        if(item.principal!=null)line.append(
          el("div",t("Capital","Principal")+" · "+money(item.principal)),
          el("div",t("Intereses","Interest")+" · "+money(item.interest)),
          el("div",t("Seguro y gastos","Insurance and fees")+" · "+money(item.fees)),
          el("div",t("Saldo estimado","Estimated balance")+" · "+money(item.balance)));
        list.append(line);
      }
    });
  }
  panel.append(details);
  return panel;
}
