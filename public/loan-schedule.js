import {loanSchedule} from "./loan-schedule-model.js";
import {currencyDigits} from "./currency-catalog.js";
import {buildTableXlsx,buildTablePdf,decimalAmount,save} from "./report-export.js";

const texts={
  es:{
    title:"Simular cuotas de préstamo",
    notice:"Estimación orientativa. No crea contratos, vencimientos ni movimientos. Al cambiar de espacio se borra la simulación.",
    basis:"Interés mensual sobre el saldo inicial de cada mes, con tasa nominal anual dividida entre 12. La comisión fija se suma en cada cuota. No incluye impuestos ni seguros.",
    timing:"Cada cuota corresponde a un mes completo. Si un mes es más corto, la fecha se ajusta al último día disponible. La última cuota puede variar por redondeo.",
    method:"Método de amortización",fixed_payment:"Cuota fija",fixed_principal:"Capital fijo",
    principal:"Capital inicial",annualRate:"Tasa nominal anual (%)",months:"Número de meses",firstDueDate:"Primer vencimiento",fee:"Comisión mensual opcional",
    calculate:"Calcular cuotas",reset:"Limpiar",range:"De 1 a 600 meses",rateHelp:"De 0 a 100 con hasta 4 decimales",
    titleResult:"Plan de cuotas estimado",totalPaymentMinor:"Total a pagar",totalInterestMinor:"Intereses totales",totalFeeMinor:"Comisiones totales",
    first:"Primera cuota",last:"Última cuota",estimated:"Estimación",summary:"Resumen",currency:"Moneda",
    columns:["N.º","Vencimiento","Cuota","Capital","Interés","Comisión","Saldo inicial","Saldo final"],
    downloads:"Las descargas incluyen todas las cuotas.",xlsx:"Descargar Excel",pdf:"Descargar PDF",
    previous:"Anteriores",next:"Siguientes",showing:"Cuotas",of:"de",exportError:"No se pudo crear el archivo. Vuelve a intentarlo.",
    INVALID_PRINCIPAL:"Usa un capital positivo con los decimales de la moneda.",INVALID_FEE:"Revisa la comisión y los decimales de la moneda.",
    INVALID_RATE:"Indica una tasa entre 0 y 100 con hasta cuatro decimales.",INVALID_MONTHS:"Escribe de 1 a 600 meses completos.",
    INVALID_FIRST_DUE_DATE:"Elige una fecha válida que permita completar el plazo antes del año 10000.",
    INSUFFICIENT_PRECISION:"Alguna cuota no alcanza a amortizar la unidad mínima de la moneda. Reduce el plazo o aumenta el capital.",
    INVALID_INPUT:"Revisa los datos del préstamo."
  },
  en:{
    title:"Estimate loan installments",
    notice:"Illustration only. No contracts, due dates or transactions are created. Switching workspaces clears this estimate.",
    basis:"Monthly interest uses the opening balance and the nominal annual rate divided by 12. A fixed fee applies to every installment. Taxes and insurance are excluded.",
    timing:"Each installment covers a full month. Short months use the last available day if needed. Rounding can change the last installment.",
    method:"Repayment method",fixed_payment:"Fixed payment",fixed_principal:"Fixed principal",
    principal:"Initial principal",annualRate:"Nominal annual rate (%)",months:"Number of months",firstDueDate:"First due date",fee:"Optional monthly fee",
    calculate:"Calculate installments",reset:"Clear",range:"1 to 600 months",rateHelp:"0 to 100 with up to 4 decimal places",
    titleResult:"Estimated payment schedule",totalPaymentMinor:"Total payments",totalInterestMinor:"Total interest",totalFeeMinor:"Total fees",
    first:"First payment",last:"Last payment",estimated:"Estimate",summary:"Summary",currency:"Currency",
    columns:["No.","Due date","Payment","Principal","Interest","Fee","Opening balance","Closing balance"],
    downloads:"Downloads include all installments.",xlsx:"Download Excel",pdf:"Download PDF",
    previous:"Previous",next:"Next",showing:"Installments",of:"of",exportError:"Unable to create the file. Try again.",
    INVALID_PRINCIPAL:"Use positive principal with the currency’s decimal places.",INVALID_FEE:"Check the fee and currency decimals.",
    INVALID_RATE:"Enter a rate between 0 and 100 with up to four decimal places.",INVALID_MONTHS:"Enter 1 to 600 whole months.",
    INVALID_FIRST_DUE_DATE:"Choose a valid date that allows the term to end before year 10000.",
    INSUFFICIENT_PRECISION:"Some installments cannot repay the smallest currency unit. Shorten the term or increase the principal.",
    INVALID_INPUT:"Check the loan details."
  }
};
const columns=["paymentMinor","principalMinor","interestMinor","feeMinor","openingMinor","balanceMinor"];
const totals=["totalPaymentMinor","totalInterestMinor","totalFeeMinor"];
const node=(tag,text="")=>Object.assign(document.createElement(tag),{textContent:text});
const pageSize=12;

function scheduleFile(plan,language,type) {
  const w=texts[language];
  const decimal=value=>({decimal:decimalAmount(value,plan.currency)});
  const summary=[
    [w.estimated,plan.currency],[w.method,w[plan.method]],[w.principal,decimal(plan.principalMinor)],
    [w.annualRate,plan.annualRate.replace(".",language==="es"?",":".")+"%"],[w.months,String(plan.months)],[w.firstDueDate,plan.firstDueDate],
    [w.fee,decimal(plan.feeMinor)],...totals.map(key=>[w[key],decimal(plan[key])]),
    [w.basis],[w.timing]
  ];
  if(type==="xlsx") {
    const rows=plan.rows.map(row=>[String(row.number),row.dueDate,...columns.map(key=>decimal(row[key]))]);
    return buildTableXlsx([w.columns,...rows],{
      columns:w.columns.length,widths:[10,19,23,23,23,23,23,23],name:w.titleResult,freeze:true,
      decimalPlaces:currencyDigits(plan.currency),summary:{name:w.summary,rows:summary}
    });
  }
  // Group each installment so a page break cannot separate its amounts from its date.
  const amount=value=>decimalAmount(value,plan.currency).replace(".",language==="es"?",":".");
  const groups=plan.rows.map(row=>[
    ["#"+row.number,row.dueDate,w.columns[2]+" "+amount(row.paymentMinor)],
    [3,4,5].map(i=>w.columns[i]+" "+amount(row[columns[i-2]])),
    [6,7].map(i=>w.columns[i]+" "+amount(row[columns[i-2]]))
  ]);
  const metadata=summary.map(row=>row.map(value=>typeof value==="object"?value.decimal.replace(".",language==="es"?",":"."):value));
  return buildTablePdf(w.titleResult,metadata,{repeat:metadata.slice(0,2),groups,lineWidth:75});
}

export function createLoanSchedule(locale,parseAmount,formatAmount) {
  const panel=document.querySelector("#loan-schedule");
  const intro=node("p"),basis=node("p"),form=node("form"),status=node("p"),results=node("div");
  status.setAttribute("role","status");
  status.id="loan-schedule-status";
  form.setAttribute("aria-describedby",status.id);
  panel.append(intro,basis,form,status,results);
  let book,today,plan,offset=0,message,language;
  const controls={};
  function field(name,attrs={},options) {
    const label=node("label");
    const input=Object.assign(node(options?"select":"input"),{name,required:true,autocomplete:"off"},attrs);
    if(options) for(const option of options) input.add(new Option("",option));
    label.append(node("span"),input);
    controls[name]=input;
    form.append(label);
    return input;
  }
  const money={inputMode:"decimal",maxLength:20};
  const principal=field("principal",money);
  const rate=field("annualRate",{inputMode:"decimal",maxLength:12});
  const months=field("months",{type:"number",step:"1",min:"1",max:"600"});
  const first=field("firstDueDate",{type:"date",min:"1000-01-01",max:"9999-12-31"});
  const method=field("method",{},["fixed_payment","fixed_principal"]);
  const fee=field("fee",{...money,required:false});
  const calculate=node("button"),reset=node("button");
  calculate.type="submit";
  reset.type="button";
  form.append(calculate,reset);

  function clear() {
    plan=message=null;
    offset=0;
    results.replaceChildren();
    status.textContent="";
    for(const input of Object.values(controls)) input.removeAttribute("aria-invalid");
  }
  function restart() {
    form.reset();
    clear();
    first.value=today||"";
    months.value="12";
  }
  reset.onclick=()=>{restart();principal.focus();};
  form.addEventListener("input",clear);
  form.addEventListener("change",clear);
  form.onsubmit=event=>{
    event.preventDefault();
    if(!book || panel.hidden) return;
    clear();
    const currency=book.currency;
    try {
      const principalMinor=parseAmount(principal.value,currency);
      const feeMinor=parseAmount(fee.value.trim()||"0",currency,true);
      if(!principalMinor) throw Error("INVALID_PRINCIPAL");
      if(feeMinor==null) throw Error("INVALID_FEE");
      plan=loanSchedule({currency,principalMinor,feeMinor,annualRate:rate.value.trim().replace(",","."),
        months:months.valueAsNumber,firstDueDate:first.value,method:method.value});
      draw(true);
    } catch(error) {
      clear();
      const w=texts[locale()];
      message=Object.hasOwn(w,error.message)?error.message:"INVALID_INPUT";
      status.textContent=w[message];
      const control={INVALID_PRINCIPAL:principal,INVALID_RATE:rate,INVALID_MONTHS:months,INVALID_FIRST_DUE_DATE:first,
        INVALID_FEE:fee,INSUFFICIENT_PRECISION:months}[message];
      if(control) {control.setAttribute("aria-invalid","true");control.focus();}
    }
  };

  function draw(focus=false) {
    if(!plan) return;
    const w=texts[locale()],format=value=>formatAmount(value,locale(),plan.currency);
    const title=node("h4",w.titleResult);
    title.tabIndex=-1;
    const cards=node("div");
    cards.className="loan-totals";
    for(const key of [...totals,"first","last"]) {
      const value=key==="first"?plan.rows[0].paymentMinor:key==="last"?plan.rows.at(-1).paymentMinor:plan[key];
      const box=node("p",w[key]);
      box.dataset.loanTotal=key;
      box.append(node("strong",format(value)));
      cards.append(box);
    }
    const tools=node("div");
    tools.className="loan-tools";
    for(const type of ["xlsx","pdf"]) {
      const button=node("button",w[type]);
      button.type="button";
      button.onclick=()=>{
        if(!plan) return;
        try {
          save(scheduleFile(plan,locale(),type),"Finansas-"+plan.currency+"-"+plan.firstDueDate+"."+type);
          message=null;
          status.textContent="";
        } catch {message="exportError";status.textContent=w.exportError;}
      };
      tools.append(button);
    }
    const container=node("div"),navigation=node("div");
    container.tabIndex=0;
    container.setAttribute("role","region");
    container.setAttribute("aria-label",w.titleResult);
    container.className="table-scroll";
    navigation.className="loan-tools";
    results.replaceChildren(title,cards,node("p",w.downloads),tools,navigation,container);
    function showPage() {
      const table=node("table"),head=table.createTHead().insertRow(),body=table.createTBody();
      table.createCaption().textContent=w.showing+" "+(offset+1)+"–"+Math.min(offset+pageSize,plan.months)+" "+w.of+" "+plan.months+" · "+plan.currency;
      for(const column of w.columns) head.append(Object.assign(node("th",column),{scope:"col"}));
      for(const row of plan.rows.slice(offset,offset+pageSize)) {
        const tr=body.insertRow();
        tr.append(Object.assign(node("th",String(row.number)),{scope:"row"}),node("td",row.dueDate));
        for(const key of columns) tr.append(node("td",format(row[key])));
      }
      container.replaceChildren(table);
      navigation.replaceChildren();
      for(const step of [-pageSize,pageSize]) {
        if(offset+step<0 || offset+step>=plan.months) continue;
        const next=node("button",step<0?w.previous:w.next);
        next.type="button";
        next.onclick=()=>{offset+=step;showPage();container.focus();};
        navigation.append(next);
      }
    }
    showPage();
    if(focus) title.focus();
  }
  function render() {
    if(language===locale()) return;
    language=locale();
    const w=texts[language];
    panel.querySelector("summary").textContent=w.title;
    intro.textContent=w.notice;
    basis.textContent=w.basis+" "+w.timing;
    for(const [name,input] of Object.entries(controls)) {
      input.previousElementSibling.textContent=w[name]+((input===principal || input===fee) && book?" · "+book.currency:"");
    }
    for(const option of method.options) option.textContent=w[option.value];
    months.placeholder=w.range;
    rate.placeholder=w.rateHelp;
    calculate.textContent=w.calculate;
    reset.textContent=w.reset;
    status.textContent=message?w[message]:"";
    draw();
  }
  return {
    open(next,day) {
      language=undefined;
      book=next;
      today=day;
      panel.open=false;
      panel.hidden=!["owner","administrator","reader"].includes(book?.role);
      restart();
      render();
    },render
  };
}
