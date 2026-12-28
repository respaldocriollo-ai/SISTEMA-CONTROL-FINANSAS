import {apiFetch} from "./diagnostic-log.js";
import {buildTablePdf,buildTableXlsx,decimalAmount,save} from "./report-export.js";

const node=(tag,text="")=>Object.assign(document.createElement(tag),{textContent:text});
function field(label,input){
  const el=node("label",label);
  el.append(input);
  return el;
}
function select(rows,value){
  const el=node("select");
  el.required=true;
  el.append(new Option("—",""),...rows.map(r=>new Option(r.name,r.id)));
  el.value=value||"";
  return el;
}
function button(label,run){
  return Object.assign(node("button",label),{type:"button",onclick:run});
}
export function createFees(locale){
  const panel=document.getElementById("fees");
  if(!panel)return {open(){},render(){}};
  const content=panel.querySelector("div");
  let book,cash,date,language,task;
  function reset(){
    task?.abort();
    task=null;
    content.replaceChildren();
  }
  function render(){
    if(!book||panel.hidden||language===locale())return;
    reset();
    language=locale();
    const t=(es,en)=>language==="es"?es:en;
    const title=t("Honorarios por profesional","Professional fees");
    panel.querySelector("summary").textContent=title;
    const account=select(cash,cash.length===1?cash[0].id:"");
    const month=Object.assign(node("input"),{type:"month",value:date.slice(0,7),required:true,pattern:"[0-9]{4}-[0-9]{2}"});
    const form=node("form"),status=node("p"),view=node("div");
    status.setAttribute("role","status");
    form.append(field(t("Caja o profesional","Cash account or professional"),account),field(t("Mes","Month"),month),
      node("button",t("Consultar","View")));
    content.append(form,status,view);
    form.oninput=()=>{task?.abort();view.replaceChildren();status.textContent="";};
    form.onsubmit=e=>{e.preventDefault();void load();};
    async function load(body){
      task?.abort();
      const current=task=new AbortController();
      const query=new URLSearchParams({familyId:book.familyId,cashId:account.value,month:month.value});
      const url="/api/v1/books/"+encodeURIComponent(book.id)+"/fees?"+query;
      status.textContent=t("Procesando…","Working…");
      view.replaceChildren();
      try{
        if(body){
          const saved=await apiFetch(url,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(body),signal:current.signal});
          if(!saved.ok)throw Error(String(saved.status));
        }
        const response=await apiFetch(url,{signal:current.signal,cache:"no-store"});
        if(!response.ok)throw Error();
        const data=await response.json();
        if(current.signal.aborted)return;
        status.textContent=body?t("Acuerdo guardado.","Agreement saved."):"";
        show(data);
      }catch(error){
        if(!current.signal.aborted)status.textContent=error.message==="409"?
          t("El acuerdo o el catálogo cambió. Vuelve a consultar.","Agreement or catalog changed. Reload."):
          t("No se pudo confirmar el resultado. Vuelve a consultar.","Could not verify the result. Reload.");
      }
    }
    function show(data){
      const {totals,terms,currency}=data;
      const expenses=totals.filter(r=>r.kind==="expense"),incomes=totals.filter(r=>r.kind==="income");
      const find=id=>totals.find(r=>r.id===id);
      const amount=value=>decimalAmount(value,currency);
      const money=value=>({decimal:amount(value)});
      const heading=[t("Rubro","Category"),t("Cobrado","Collected"),t("Costos","Costs"),t("Base","Base"),"%",t("Honorarios","Fees")];
      const caption=[book.name,data.name,data.month,currency];
      const rows=[caption,heading];
      const paid=t("Pagado","Paid"),balance=BigInt(data.difference)<0n?t("Pagado de más","Overpaid"):t("Pendiente del mes","Due this month");
      const diff=BigInt(data.difference)<0n?String(-BigInt(data.difference)):data.difference;
      const note=t("Solo este mes y esta caja. Se excluyen los registros anulados. Sin arrastre de saldos.","Only this month and account. Reversed entries excluded. No carry-forward.");
      if(data.since){
        view.append(node("h3",caption.join(" · ")),node("p",note));
        for(const line of data.lines){
          const card=node("article");
          const name=find(line.income).name;
          const rate=line.bps/100+"%";
          card.append(node("strong",name+" · "+rate+" → "+amount(line.fee)+" "+currency),
            node("p",heading[1]+" "+amount(line.gross)+" − "+heading[2]+" "+amount(line.deductions)+" · "+heading[3]+" "+amount(line.base)));
          rows.push([name,money(line.gross),money(line.deductions),money(line.base),rate,money(line.fee)]);
          for(const id of line.costs){
            const item=find(id);
            card.append(node("p",item.name+" · "+amount(item.amount)));
            rows.push(["↳ "+item.name,"",money(item.amount)]);
          }
          view.append(card);
        }
        for(const [label,value] of [[heading[5],data.earned],[paid+" · "+find(terms.payment).name,data.paid],[balance,diff]]){
          rows.push([label,money(value)]);
          view.append(node("h4",label+" · "+amount(value)+" "+currency));
        }
        rows.push([note]);
        if(data.unassigned.length){
          const warning=t("Fuera del acuerdo","Outside agreement");
          view.append(node("p",warning+" · "+data.unassigned.map(r=>r.name+" "+amount(r.amount)).join(", ")));
          for(const row of data.unassigned)rows.push([warning,row.name,money(row.amount)]);
        }
        const downloads=node("div");
        downloads.className="report-actions";
        for(const ext of ["pdf","xlsx"])downloads.append(button(ext==="pdf"?"PDF":"Excel",()=>{
          const file=ext==="pdf"?buildTablePdf(title,rows):buildTableXlsx(rows,{columns:6,widths:[42,22,22,22,16,22]});
          save(file,"finansas-"+data.month+"-"+account.value+"."+ext);
        }));
        view.append(downloads);
      }
      const edit=node("details"),settings=node("form");
      edit.open=!data.since;
      edit.append(node("summary",t("Configurar acuerdo","Configure agreement")+(data.since?" · "+data.since:"")));
      view.append(edit);
      if(!expenses.length||!incomes.length){
        edit.append(node("p",t("Crea rubros de ingreso y gasto en el catálogo del proyecto.","Create income and expense categories in the project catalog.")));
        return;
      }
      const payment=select(expenses,terms.payment),list=node("div"),error=node("p");
      const guidance=t("Registra los cobros, costos y pagos como movimientos de esta caja. Reserva un rubro de gasto solo para los pagos de honorarios. Este cálculo no crea egresos.",
        "Record receipts, costs and payouts in this account. Reserve an expense category for fee payments. This calculation does not create expenses.");
      edit.append(node("p",guidance),node("p",t("Sin costos se usa el cobro total. Cada gasto se descuenta de un solo rubro. Si los costos superan al cobro, la base es cero.",
        "Without costs the full amount is used. Each cost applies to one category only. The minimum base is zero.")),settings);
      function add(rule){
        const card=node("fieldset"),income=select(incomes,rule?.income);
        const rate=Object.assign(node("input"),{type:"number",required:true,min:"0",max:"100",step:"0.01",value:rule?String(rule.bps/100):""});
        const costs=node("details");
        costs.append(node("summary",t("Costos a descontar","Deduct costs")));
        for(const item of expenses){
          const check=Object.assign(node("input"),{type:"checkbox",value:item.id,checked:!!rule?.costs.includes(item.id)});
          costs.append(field(item.name,check));
        }
        card.append(field(heading[0],income),field("%",rate),costs,button(t("Quitar rubro","Remove category"),()=>card.remove()));
        list.append(card);
      }
      terms.rules.forEach(add);
      if(!terms.rules.length)add();
      const until=data.next?t(" hasta antes de "," until before ")+data.next:"";
      settings.append(field(t("Gasto de pago de honorarios","Fee payment expense"),payment),list,
        button(t("Añadir rubro","Add category"),()=>add()),error,node("button",t("Guardar desde ","Save from ")+data.month+until));
      settings.onsubmit=e=>{
        e.preventDefault();
        const rules=Array.from(list.children,card=>({income:card.querySelector("select").value,
          bps:Math.round(card.querySelector("input[type=number]").valueAsNumber*100),
          costs:Array.from(card.querySelectorAll("input:checked"),input=>input.value)}));
        const ids=[payment.value,...rules.flatMap(r=>[r.income,...r.costs])];
        if(new Set(ids).size!==ids.length){
          error.textContent=t("No repitas rubros ni uses el pago como costo.","Do not repeat categories or deduct the payout.");
          return;
        }
        if(confirm(t("Se recalcularán los honorarios desde ","Recalculate fees from ")+data.month+until+" · "+data.name+"?"))
          void load({payment:payment.value,rules,currency,revision:data.revision});
      };
    }
  }
  return {render,open(next,accounts=[],today){
    reset();
    book=next;cash=accounts;date=today;language=null;
    panel.open=false;
    panel.hidden=!date||!cash.length||book?.kind!=="project"||!["owner","administrator"].includes(book.role);
    render();
  }};
}
