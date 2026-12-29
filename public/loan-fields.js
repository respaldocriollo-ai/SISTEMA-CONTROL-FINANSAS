import {dueLabel} from "./card-reminders.js";

const el=(tag,text="")=>Object.assign(document.createElement(tag),{textContent:text});

export function loanFields({form,field,date,due,t,parseAmount,book,newLoan=false}){
  const origin=newLoan?date:field("loanDate",t("Fecha original del crédito (opcional)","Original loan date (optional)"),
    {type:"date",min:"1000-01-01",max:date.value,required:false});
  if(!newLoan)form.prepend(origin.parentElement);
  if(!newLoan)origin.parentElement.after(el("p",t(
    "El crédito puede ser anterior al alta. Si empiezas a llevarlo hoy, deja hoy en Fecha del saldo inicial. No repitas el desembolso.",
    "The loan can predate setup. If starting today, keep today as the opening date. Do not repeat the disbursement.")));
  const hint=el("p");
  hint.className="card-cycle-hint";
  const day=field("loanDueDay",t("Día de pago habitual (opcional)","Regular due day (optional)"),
    {type:"number",inputMode:"numeric",min:1,max:31,required:false});
  due.parentElement.after(hint,day.parentElement);
  function update(){
    if(!newLoan)origin.max=date.value;
    due.min=origin.value||"1000-01-01";
    if(newLoan){
      hint.textContent=t("Elige la fecha de la primera cuota del contrato.","Choose the first installment date on your agreement.");
      return;
    }
    hint.textContent=(due.value?dueLabel(due.value,date.max,t)+". ":"")+t(
      "Usa el vencimiento de la primera cuota sin pagar, aunque ya haya pasado. Las siguientes usarán ese día salvo que indiques otro.",
      "Enter the first unpaid due date, even if overdue. Later months use the same day unless specified below.");
  }
  for(const input of [origin,date,due])input.addEventListener("input",update);
  update();
  const options=el("details");
  options.append(el("summary",t("Interés, seguro y gastos mensuales (opcional)","Interest, insurance and monthly fees (optional)")),
    el("p",t("Para estimar la amortización de una cuota fija, escribe la tasa nominal anual. Usa 0 solo si no hay intereses. La cuota de referencia ya debe incluir el seguro y los gastos.",
      "Enter the nominal annual rate for a fixed payment estimate. Enter 0 only for interest-free loans. Include insurance and costs in the reference payment.")));
  const decimal={inputMode:"decimal",maxLength:20,required:false};
  for(const input of [
    field("loanRate",t("Tasa nominal anual (%)","Nominal annual rate (%)"),decimal),
    field("monthlyInsurance",t("Seguro mensual","Monthly insurance")+" · "+book.currency,decimal),
    field("monthlyAdmin",t("Gastos administrativos mensuales","Monthly administration fees")+" · "+book.currency,decimal)
  ])options.append(input.parentElement);
  form.append(options);
  return (values,plan,fail)=>{
    if(newLoan)plan.loanDate=date.value;
    else if(values.loanDate){
      if(values.loanDate>date.value||values.loanDate>plan.firstDue)
        return fail("La fecha original no puede superar el saldo inicial ni el primer vencimiento.","The loan date cannot follow the opening or first due date.");
      plan.loanDate=values.loanDate;
    }
    if(values.loanDueDay)plan.dueDay=Number(values.loanDueDay);
    if(values.loanRate){
      const rate=values.loanRate.replace(",",".");
      if(!/^\d{1,3}(\.\d{1,4})?$/.test(rate)||Number(rate)>100){
        options.open=true;
        return fail("Revisa la tasa anual, de 0 a 100 con hasta cuatro decimales.","Check the annual rate, 0 to 100 with up to four decimal places.");
      }
      plan.rateUnits=Math.round(Number(rate)*10000);
    }
    for(const [name,key] of [["monthlyInsurance","insuranceMinor"],["monthlyAdmin","adminMinor"]]){
      if(!values[name])continue;
      plan[key]=parseAmount(values[name],book.currency,true);
      if(plan[key]==null){
        options.open=true;
        return fail("Revisa el seguro y los gastos mensuales.","Check monthly insurance and costs.");
      }
    }
    const costs=BigInt(plan.adminMinor??0)+BigInt(plan.insuranceMinor??0);
    const interest=(BigInt(parseAmount(values.principalMinor,book.currency)??0)*BigInt(plan.rateUnits??0)+6000000n)/12000000n;
    if(costs+interest>=BigInt(plan.installmentMinor)){
      options.open=true;
      return fail("La cuota debe cubrir los gastos, intereses y una parte del capital.","The payment must cover fees, interest and part of the principal.");
    }
    return plan;
  };
}

// Attach terms to the original disbursement. The extra controls are disabled
// when collapsed so an ordinary draw keeps its exact previous payload.
export function newLoanFields({form,field,t,book,row,date,parseAmount}){
  const enabled=field("scheduleLoan",t("Programar cuotas mensuales","Schedule monthly installments"),{type:"checkbox",required:false});
  enabled.parentElement.classList.add("loan-toggle");
  const box=el("fieldset");
  box.append(el("legend",t("Calendario del crédito nuevo","New loan schedule")),
    el("p",t("Para un solo desembolso por el capital completo. Si ya tienes un calendario en Por cobrar y pagar, usa ese calendario.",
      "For a single full disbursement. If already scheduled in Receivables and payables, keep that schedule.")));
  const inside=(...args)=>{
    const input=field(...args);
    box.append(input.parentElement);
    return input;
  };
  inside("remaining",t("Número de cuotas","Installment count"),{type:"number",min:1,max:600,inputMode:"numeric"});
  inside("installmentMinor",t("Cuota mensual total","Total monthly installment")+" · "+book.currency,{inputMode:"decimal",maxLength:20});
  const due=inside("firstDue",t("Primer vencimiento","First due date"),{type:"date",max:"9999-12-31"});
  const read=loanFields({form:box,field:inside,date,due,t,parseAmount,book,newLoan:true});
  enabled.onchange=()=>{box.disabled=box.hidden=!enabled.checked;};
  enabled.onchange();
  form.append(box);
  return (values,fail)=>{
    const remaining=Number(values.remaining);
    const installmentMinor=parseAmount(values.installmentMinor,book.currency);
    if(!installmentMinor||parseAmount(values.principalMinor,book.currency)!==String(row.limitMinor))
      return fail("Indica una cuota positiva y el desembolso por todo el capital del contrato.","Enter a positive installment and the full contractual principal.");
    return read(values,{name:row.name,remaining,total:remaining,paid:0,installmentMinor,firstDue:values.firstDue},fail);
  };
}
