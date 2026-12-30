import {feeCalendar} from "./fee-calendar.js";
import {distributeCosts} from "./fee-allocation.js";
import {apiFetch} from "./diagnostic-log.js";
import {parseAmount} from "./journal.js";
import {feeDocument} from "./fee-document.js";
import {decimalAmount,save} from "./report-export.js";

const el=(tag,text="")=>Object.assign(document.createElement(tag),{textContent:text});
function button(title,onclick){
  return Object.assign(el("button",title),{type:"button",onclick});
}
function input(parent,title,key,value="",type="text"){
  const label=el("label",title),control=el(type==="select"?"select":"input");
  if(type!=="select")control.type=type;
  control.dataset.helpKey=control.name=key;
  if(type==="checkbox")control.checked=!!value;
  else control.value=value;
  if(type==="text")control.maxLength=200;
  label.append(control);parent.append(label);
  return control;
}
function fold(parent,title,open=false){
  const box=el("details");box.open=open;box.append(el("summary",title));parent.append(box);return box;
}
const dayAfter=day=>new Date(Date.parse(day)+86400000).toISOString().slice(0,10);
const sum=(list,fn)=>list.reduce((a,b)=>a+BigInt(fn(b)),0n);

// Template deductions affect the fee base. Only a disbursement creates a journal expense.
export function costList(parent,t,currency,initial=[],expenses=[],changed=()=>{},shared=false,template=[]){
  const list=el("div");parent.append(list);
  const rows=new Set();
  function add(cost={},initializing=false){
    const row=el("div");row.className="fee-cost";list.append(row);
    const label=input(row,t("Concepto del descuento","Deduction reason"),"deductionLabel",cost.label??"");
    label.maxLength=90;
    const value=input(row,t("Costo a descontar","Deduction amount"),"deductionAmount",cost.amount?decimalAmount(cost.amount,currency):"");
    value.inputMode="decimal";
    if(shared){label.dataset.helpKey="sharedLabel";value.dataset.helpKey="sharedAmount";}
    const record={label,value,source:cost.source};rows.add(record);
    if(cost.source)row.prepend(el("strong",t("Gasto vinculado","Linked expense")+" · "+cost.source.slice(-8)));
    row.append(button(t("Quitar costo","Remove cost"),()=>{rows.delete(record);row.remove();changed();}));
    row.oninput=changed;
    if(!initializing)changed();
  }
  for(const cost of initial)add(cost,true);
  parent.append(button(shared?t("Añadir costo común","Add shared cost"):t("Añadir costo","Add cost"),()=>add()));
  for(const entry of template){
    const use=button(t("Añadir de plantilla · ","Add from template · ")+entry.label+" · "+decimalAmount(entry.amount,currency),()=>{
      add(entry);use.remove();
    });
    parent.append(use);
  }
  if(expenses.length){
    const select=input(parent,t("Vincular gasto del proyecto","Link project expense"),"feeSource","","select");
    select.add(new Option(t("Elegir gasto existente","Choose existing expense"),""));
    const fill=()=>{
      if(select.options.length>1)return;
      expenses.forEach(e=>select.add(new Option([e.day,e.account,e.name,decimalAmount(e.available,currency),e.id.slice(-6)].join(" · "),e.id)));
    };
    select.onfocus=select.onpointerdown=fill;
    select.onchange=()=>{
      const source=expenses.find(e=>e.id===select.value);
      if(source)add({label:source.name.slice(0,90),amount:source.available,source:source.id});
      select.value="";
    };
  }
  return ()=>Array.from(rows,({label,value,source})=>({label:label.value.trim(),amount:parseAmount(value.value,currency),source}));
}

export function settlementPanel(view,book,account,today,t,signal){
  const {currency}=book, money=n=>decimalAmount(String(n),currency)+" "+currency;
  const titles={draft:t("Borrador","Draft"),review:t("Revisada","Reviewed"),approve:t("Aprobada","Approved"),
    pay:t("Pago","Payment"),advance:t("Anticipo","Advance"),link:t("Egreso vinculado","Linked expense")};
  const methods=Object.fromEntries([["","—"],["cash",t("Efectivo","Cash")],["transfer",t("Transferencia","Transfer")],
      ["deposit",t("Depósito","Deposit")],["debit_card",t("Tarjeta de débito","Debit card")],["credit_card",t("Tarjeta de crédito","Credit card")],["other",t("Otro","Other")]]);
  const root=fold(view,t("Liquidar por fechas · anticipos y pagos","Settle by date · advances and payments"));
  root.id="fee-settle";
  const range=el("form"),notice=el("p"),body=el("div");
  notice.setAttribute("role","status");
  const start=input(range,t("Desde","From"),"from",account.month+"-01","date");
  const monthEnd=new Date(Date.parse(start.value)+32*86400000);
  monthEnd.setUTCDate(0);
  const end=input(range,t("Hasta","To"),"to",monthEnd.toISOString().slice(0,10)<today?monthEnd.toISOString().slice(0,10):today,"date");
  start.max=end.max=today;start.required=end.required=true;
  range.append(el("button",t("Revisar período","Review period")));
  root.append(el("p",t("Elige una semana, quincena o período. Aparecen los cobros aún sin liquidar. También puedes registrar un anticipo.",
    "Choose a week, fortnight or custom period. Only unsettled receipts appear. You can also record an advance.")),range,notice,body);
  let pass=0,state,retry;
  function inform(message){notice.textContent=message;notice.scrollIntoView({block:"nearest"});}
  function path(extra={}){
    return "/api/v1/books/"+encodeURIComponent(book.id)+"/fees?"+new URLSearchParams({
      familyId:book.familyId,cashId:account.cash,month:account.month,mode:"settlements",from:start.value,to:end.value,...extra});
  }
  const messages={
    FEE_COST:t("El gasto ya se aplicó o supera lo disponible. Revisa las partes asignadas.","Expense already used or allocation exceeds available amount."),
    NO_AGREEMENT:t("Configura un acuerdo para la fecha del pago.","Configure an agreement for the payment date."),
    FEE_LIMIT:t("Elige menos atenciones por liquidación.","Select fewer services per settlement."),
    INVALID_INPUT:t("Comprueba fechas, conceptos e importes. Máximo 366 días.","Check dates, labels and amounts. Maximum 366 days."),
    FEE_CONFLICT:t("Revisa si la caja está cerrada, el saldo cambió o se liquidó en otro equipo. Vuelve a consultar.","Check for a closed drawer, changed balance or another settlement. Reload.")
  };
  const failure=t("Sin confirmación. Consulta el historial antes de repetir.","Could not confirm. Check history before retrying.");
  async function request(url,opts={}){
    const res=await apiFetch(url,{signal,cache:"no-store",...opts});
    const data=await res.json();
    if(!res.ok)throw Error(data.code);
    return data;
  }
  range.oninput=()=>{pass++;body.replaceChildren();notice.textContent="";};
  range.onsubmit=e=>{e.preventDefault();void load();};
  async function load(message="",draft){
    const token=++pass;
    body.replaceChildren();
    notice.textContent=t("Consultando…","Loading…");
    try{
      const data=await request(path());
      if(token!==pass||signal.aborted)return;
      state=data;
      render(draft);
      notice.textContent=message;
    }catch(e){if(token===pass&&!signal.aborted)inform(messages[e.message]||failure);}
  }
  async function commit(payload,confirmation){
    if(root.inert||signal.aborted||!confirm(confirmation))return;
    const data=JSON.stringify({...payload,seq:state.seq,revision:state.revision,currency});
    const url=path();
    if(retry?.data!==data||retry.url!==url)retry={data,url,key:crypto.randomUUID()};
    root.inert=true;
    try{
      await request(url,{method:"POST",headers:{"content-type":"application/json","idempotency-key":retry.key},body:data});
      if(signal.aborted)return;
      retry=null;
      const monthly=view.querySelector("#fee-settle + details");
      if(monthly)monthly.hidden=true;
      document.querySelector("#entry")?.dispatchEvent(new Event("visit-changed"));
      await load(t("Guardado","Saved")+" · "+titles[payload.action]+t(". Consulta el historial para descargar el detalle.",". See history to download details."));
      notice.scrollIntoView({block:"nearest"});
    }catch(e){if(!signal.aborted)inform(messages[e.message]||failure);}
    finally{root.inert=false;}
  }

  function render(draft){
    const due=BigInt(state.earned)-BigInt(state.paid);
    const overview=el("article");
    overview.append(el("strong",account.name+" · "+(due<0?t("Anticipo disponible","Advance available"):t("Pendiente de pago","Due"))+" "+money(due<0?-due:due)),
      el("p",t("Acumulado de esta caja · aprobado ","All dates for this account · approved ")+money(state.earned)+t(" · pagado "," · paid ")+money(state.paid)));
    if(state.through){
      overview.append(el("p",t("Último período aprobado hasta ","Latest approved through ")+state.through));
      if(state.through<today)overview.append(button(t("Continuar desde ","Continue from ")+dayAfter(state.through),()=>{
        start.value=dayAfter(state.through);end.value=today;void load();
      }));
    }
    body.append(overview);
    if(state.limited)body.append(el("strong",t("Se muestran hasta 500 cobros y 500 egresos. Acorta el período para ver el resto.","Up to 500 receipts and 500 expenses. Shorten the range to see the rest.")));
    const pending=state.services.filter(s=>s.bps!==null);
    const editor=fold(body,t("Atenciones por liquidar","Unsettled services")+" · "+pending.length,!!pending.length);
    editor.className="fee-editor";
    const missing=state.services.filter(s=>s.bps===null);
    if(missing.length)editor.append(el("p",t("Sin regla en la fecha del cobro","No rule on the service date")+" · "+[...new Set(missing.map(s=>s.name))].join(", ")));
    if(pending.length)editServices(editor,pending,draft,due);
    else editor.append(el("p",t("Sin cobros pendientes con acuerdo en este período.","No unsettled receipts with an agreement for these dates.")));
    payout(fold(body,t("Registrar pago o anticipo","Record payment or advance")),due);
    const history=fold(body,t("Historial y descargas","History and downloads"),true);
    const events=el("div");history.append(events);
    showEvents(events,state.events,state.more);
  }

  function editServices(parent,services,draft,due){
    const chosen=new Map(draft?.items.map(s=>[s.id,s]));
    const rows=[],preview=el("article"),list=el("div"),header=el("div"),days=new Map();
    let day="",getShared=()=>[],canSave=false;
    preview.className="fee-preview";
    header.className="fee-filter";
    parent.append(header);
    const all=input(header,t("Incluir todas las pendientes","Include all pending"),"feeSelect",!draft,"checkbox");
    const only=button(t("Liquidar solo este día","Select only this day"),()=>{
      for(const r of rows)r.include.checked=r.s.day===day;
      refresh();
    });
    header.append(only);
    const counter=el("p");
    parent.append(counter,list);
    const extras=fold(parent,t("Costos comunes del período","Shared period costs"),!!draft?.shared?.length);
    extras.append(el("p",t("Añade una sola vez el total de gel, guantes u otros costos comunes. Se reparte entre las atenciones marcadas según la base de cada una antes del porcentaje. No mueve dinero de caja.",
      "Enter the full cost of gel, gloves or other shared supplies once. Each selected service shares the cost in proportion to its remaining base before commission. Cash is unchanged.")));
    const grouped=el("details");
    const caption=el("summary",t("Ver insumos por modelo","Supplies by model"));
    const breakdown=el("div");
    grouped.className="fee-materials";
    grouped.append(caption,breakdown);
    const warning=el("p");warning.setAttribute("role","status");extras.append(warning);
    getShared=costList(extras,t,currency,draft?.shared??[],[],refresh,true);
    function refresh(){
      const selected=rows.filter(r=>r.include.checked),shared=getShared();
      const bases=selected.map(row=>BigInt(row.s.gross)-sum(row.costs(),c=>c.amount||0));
      const valid=shared.length<=10&&shared.every(c=>c.amount&&c.label.length>=2);
      const portions=valid?distributeCosts(bases,shared):null;
      canSave=!!portions;
      warning.textContent=!valid?t("Revisa el concepto y el importe de cada costo común. Máximo diez.","Check shared amounts and labels. Maximum ten."):
        !portions?t("Los costos comunes superan la base disponible.","Shared costs exceed the available base."):"";
      let total=0n,gross=0n,materials=0n,other=0n,common=0n,net=0n;
      const stock=new Map();
      for(const row of rows){
        row.text.hidden=row.detail.hidden=!row.include.checked;
        row.card.classList.toggle("fee-excluded",!row.include.checked);
      }
      selected.forEach((row,i)=>{
        const costs=row.costs(),direct=sum(costs,c=>c.amount||0);
        const used=sum(costs,c=>c.material?c.amount:0);
        for(const {cost,apply} of row.consumed){
          const key=cost.material+"/"+cost.price;
          const group=stock.get(key)??{cost,qty:0n,applied:0n,amount:0n};
          group.qty+=BigInt(cost.qty);
          if(apply.checked){group.applied+=BigInt(cost.qty);group.amount+=BigInt(cost.amount);}
          stock.set(key,group);
        }
        const allocation=sum(portions?.[i]??[],c=>c.amount);
        const base=bases[i]>allocation?bases[i]-allocation:0n;
        const bps=Math.round(Number(row.rate.value)*100);
        const fee=bps>=0&&bps<=10000?(base*BigInt(bps)+5000n)/10000n:0n;
        row.text.replaceChildren(el("span",t("Descuentos ","Deductions ")+money(direct+allocation)+
          (allocation?t(" · comunes "," · shared ")+money(allocation):"")),
          el("span",t("Base ","Base ")+money(base)+" × "+(row.rate.value||"0")+" %"),
          el("strong",t("Honorarios ","Fee ")+money(fee)));
        if(bases[i]<0n)row.text.append(el("span",t("Los costos superan el cobro. La base queda en cero.","Costs exceed collection. Base set to zero.")));
        gross+=BigInt(row.s.gross);total+=fee;materials+=used;other+=direct-used;common+=allocation;net+=base;
      });
      all.checked=selected.length===rows.length;
      all.indeterminate=!!selected.length&&!all.checked;
      const hidden=day?selected.filter(r=>r.s.day!==day).length:0;
      counter.textContent=t("Seleccionadas en el período","Selected for the period")+" · "+selected.length+
        (hidden?" · "+hidden+t(" de otros días"," on other dates"):"");
      preview.replaceChildren(el("h4",t("Resumen de la selección","Selection summary")+" · "+selected.length));
      for(const [name,value] of [[t("Cobros","Collected"),gross],[t("Insumos usados","Supplies used"),materials],
        [t("Otros descuentos","Other deductions"),other],[t("Costos comunes","Shared costs"),common],[t("Base","Base"),net],
        [t("Honorarios","Fees"),total],[t("Pendiente al aprobar","Due after approval"),total+due>0n?total+due:0n]]){
        const line=el("div");line.append(el("span",name),el("strong",money(value)));preview.append(line);
      }
      if(!canSave)preview.append(el("p",warning.textContent));
      grouped.hidden=!stock.size;
      breakdown.replaceChildren();
      const qty=n=>new Intl.NumberFormat(t("es-EC","en-US"),{maximumFractionDigits:3}).format(Number(n)/1000);
      for(const {cost,qty:used,applied,amount} of stock.values()){
        const row=el("div");
        row.append(el("strong",cost.name+" · "+cost.sku),
          el("p",t("Uso registrado · ","Used · ")+qty(used)+" "+cost.unit),
          el("p",t("Descuento · ","Deduction · ")+qty(applied)+" × "+money(cost.price)+" → "+money(amount)));
        breakdown.append(row);
      }
      return String(total);
    }
    const expenses=state.expenses.filter(e=>!e.reserved&&BigInt(e.available)>0n);
    for(const s of services){
      if(!days.has(s.day)){
        const group=el("section");
        const title=new Intl.DateTimeFormat(t("es-EC","en-US"),{timeZone:"UTC",weekday:"long",day:"numeric",month:"long",year:"numeric"}).format(new Date(s.day));
        group.append(el("h4",title));
        days.set(s.day,group);list.append(group);
      }
      const item=chosen.get(s.id)||s;
      const card=el("article"),text=el("div");
      card.className="fee-visit";text.className="fee-math";
      const include=input(card,s.name+" · "+money(s.gross),"feeSelect",!draft||chosen.has(s.id),"checkbox");
      card.append(el("span",new Intl.DateTimeFormat(t("es-EC","en-US"),{timeZone:book.timeZone,hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(s.recorded)+" · #"+s.id.slice(-6)));
      if(s.note)card.append(el("p",s.note));
      const detail=fold(card,t("Revisar y ajustar","Review and adjust"));
      const consumed=[];
      if(s.materials?.length){
        detail.append(el("h4",t("Insumos de la atención","Visit supplies")),
          el("p",t("Marca lo que corresponde descontar. Quitar un descuento no devuelve existencias ni cambia la caja.",
            "Check the costs to deduct. Unchecking does not return stock or change cash.")));
        for(const cost of s.materials){
          if(cost.amount==="0"){detail.append(el("p",cost.label+" · "+money(0)));continue;}
          const apply=input(detail,cost.label+" · "+money(cost.amount),"applyMaterial",item.costs.some(c=>c.material===cost.material),"checkbox");
          consumed.push({cost,apply});apply.onchange=refresh;
        }
      }
      const rate=input(detail,t("Porcentaje","Rate"),"feeRate",String(item.bps/100),"number");
      rate.min="0";rate.max="100";rate.step="0.01";rate.required=true;
      const reason=input(detail,t("Desglose o motivo del ajuste","Breakdown or adjustment reason"),"feeReason",item.reason??"");
      const options=expenses.filter(e=>s.categories.includes(e.category));
      if(options.length)detail.append(el("p",t("Gastos del rubro disponibles para vincular","Matching expenses available to link")+" · "+options.length));
      if(s.template?.length)detail.append(el("p",t("Se usaron insumos reales. Revisa si falta algo de la plantilla antes de añadirlo.",
        "Actual supplies recorded. Check whether any other template costs apply before adding them.")));
      const manual=costList(detail,t,currency,item.costs.filter(c=>!c.material&&!c.shared),
        [...options,...expenses.filter(e=>!s.categories.includes(e.category))],refresh,false,s.template);
      const costs=()=>[...consumed.filter(m=>m.apply.checked).map(({cost:{material,label,amount}})=>({material,label,amount})),...manual()];
      card.append(text);days.get(s.day).append(card);
      rows.push({s,include,text,detail,rate,reason,costs,card,consumed});
      include.onchange=rate.oninput=refresh;
    }
    const calendar=el("div");header.before(calendar);
    const show=feeCalendar(calendar,services,t,money,current=>{
      day=current;only.hidden=!day;
      for(const [key,section] of days)section.hidden=!!day&&day!==key;
      refresh();
    });
    all.onchange=()=>{for(const r of rows)r.include.checked=all.checked;refresh();};
    const notes=input(parent,t("Nota del período","Period note"),"feeReason",draft?.note||"");
    parent.append(preview,grouped);
    parent.append(el("p",t("Deducir un costo solo ajusta honorarios. Para una moto ya pagada, vincula el egreso de caja una vez.",
      "Deductions only adjust fees. For delivery already paid, link the expense once.")));
    for(const [action,label] of [["draft",t("Guardar borrador","Save draft")],["review",t("Guardar revisión","Save review")],["approve",t("Aprobar liquidación","Approve settlement")]]){
      parent.append(button(label,()=>{
        const expected=refresh(),items=[],shared=getShared();
        if(!canSave){extras.open=true;warning.scrollIntoView({block:"center"});return;}
        for(const r of rows.filter(r=>r.include.checked)){
          const bps=Math.round(Number(r.rate.value)*100),costs=r.costs();
          if(!r.rate.validity.valid||costs.length>30||costs.some(c=>!c.amount||c.label.length<2)||
              ((bps!==r.s.bps||r.consumed.some(m=>!m.apply.checked))&&r.reason.value.trim().length<3)){
            show(r.s.day);r.detail.open=true;r.detail.scrollIntoView({block:"center"});
            return alert(t("Comprueba los costos (máximo 30) y el porcentaje. Explica si cambiaste el porcentaje o excluiste un insumo.",
              "Check costs (up to 30) and rate. Explain any change of rate or excluded material."));
          }
          items.push({id:r.s.id,bps,reason:r.reason.value.trim(),costs});
        }
        if(!items.length)return inform(t("Selecciona al menos una atención.","Select at least one service."));
        const hidden=day?rows.filter(r=>r.include.checked&&r.s.day!==day).length:0;
        void commit({action,items,expected,note:notes.value.trim(),...(shared.length?{shared}:{})},[label,account.name,start.value+" — "+end.value,
          items.length+(items.length===1?t(" atención · "," service · "):t(" atenciones · "," services · "))+money(expected),hidden?hidden+t(" seleccionadas en otros días"," selected on other dates"):"",
          action==="approve"?t("Se cerrarán solo estas atenciones. El pago se registra aparte.","Only selected services will close. Record payment separately."):""].filter(Boolean).join("\n"));
      }));
    }
  }
  function payout(box,due){
    box.append(el("p",t("Si ya registraste el egreso, vincúlalo. Un pago o anticipo nuevo crea una salida por el importe entregado en esta caja. El anticipo se descuenta de próximas liquidaciones.",
      "Link expenses already recorded. A new payment or advance creates one expense for cash disbursed from this account. Advances reduce future balances.")));
    const form=el("form"),action=input(form,t("Operación","Operation"),"feePayment","","select");
    action.add(new Option(t("Elige una opción","Choose an option"),""));
    for(const key of ["pay","advance","link"])action.add(new Option(key==="link"?t("Vincular egreso existente","Link existing expense"):titles[key],key));
    action.required=true;
    const posted=input(form,t("Egreso del período","Period expense"),"feeExisting","","select");
    posted.add(new Option("—",""));
    for(const e of state.expenses.filter(v=>v.payout))posted.add(new Option([e.day,e.name,money(e.amount),e.id.slice(-8)].join(" · "),e.id));
    const day=input(form,t("Fecha de entrega","Date paid"),"date",today,"date");day.max=today;
    const amount=input(form,t("Importe entregado","Amount paid"),"money");amount.inputMode="decimal";
    const method=input(form,t("Método de pago","Payment method"),"method","","select");
    for(const [key,name] of Object.entries(methods))
      method.add(new Option(name,key));
    const memo=input(form,t("Referencia o motivo del pago","Reference or reason"),"feeMemo");
    memo.minLength=3;memo.required=true;
    const submit=el("button",t("Confirmar entrega","Confirm payment"));
    form.append(submit);box.append(form);
    action.onchange=()=>{
      const link=action.value==="link";
      for(const c of [day,amount,method,posted]){
        c.disabled=c.parentElement.hidden=!action.value||(c===posted?!link:link);
        c.required=!c.disabled;
      }
      amount.value=action.value==="pay"&&due>0n?decimalAmount(String(due),currency):"";
      submit.textContent=link?t("Vincular sin otro egreso","Link without new expense"):t("Confirmar entrega","Confirm payment");
      memo.disabled=submit.hidden=memo.parentElement.hidden=!action.value;
    };
    action.onchange();
    form.onsubmit=e=>{
      e.preventDefault();
      const link=action.value==="link",item=link&&state.expenses.find(v=>v.id===posted.value);
      const value=item?item.amount:parseAmount(amount.value,currency),when=item?item.day:day.value;
      if(!value||memo.value.trim().length<3)return inform(messages.INVALID_INPUT);
      if(action.value==="pay"&&BigInt(value)>due)return inform(t("El pago supera el pendiente. Comprueba tus adelantos.","Payment exceeds the balance. Check advances."));
      void commit({action:action.value,day:when,amount:value,note:memo.value.trim(),...(link?{entryId:posted.value}:{method:method.value})},
        [account.name,titles[action.value],when,money(value),link?posted.selectedOptions[0].textContent:method.selectedOptions[0].textContent,
        link?t("Se usará el egreso existente.","Use the existing expense."):t("¿Ya entregaste el dinero? Se registrará un egreso.","Already paid? This records one expense.")].join("\n"));
    };
  }
  function showEvents(host,events,more){
    const token=pass;
    for(const event of events){
      const item=fold(host,[titles[event.action],event.from===event.to?event.to:event.from+" — "+event.to,money(event.amount),
        event.reversed?t("Anulado","Reversed"):""].filter(Boolean).join(" · "));
      item.append(el("p",[event.actor,event.note,methods[event.method],event.paymentId?.slice(-8)].filter(Boolean).join(" · ")));
      if(!event.paymentId){
        const target=el("div");item.append(target);
        item.ontoggle=async()=>{
          if(!item.open||target.childElementCount)return;
          try{
            const snapshot=await request(path({event:event.id}));
            if(token===pass&&!signal.aborted)showDetail(target,snapshot);
          }catch{target.textContent=failure;}
        };
      }
    }
    if(more){
      const next=button(t("Ver anteriores","Show older"),async()=>{
        next.disabled=true;
        try{
          const page=await request(path({before:events.at(-1).seq}));
          if(token===pass&&!signal.aborted){next.remove();showEvents(host,page.events,page.more);}
        }catch{inform(failure);next.disabled=false;}
      });
      host.append(next);
    }
  }
  function showDetail(host,event){
    const active=new Set(event.active.map(x=>x.id));
    for(const line of event.items){
      const voided=event.action==="approve"&&!active.has(line.id);
      const name=line.name+" · "+line.id.slice(-6)+(voided?t(" · Anulada"," · Reversed"):"");
      host.append(el("strong",line.day+" · "+name+" · "+money(line.fee)));
      for(const c of line.costs){host.append(el("p",(c.shared?t("Común · ","Shared · "):c.material?t("Insumo · ","Supply · "):"")+c.label+" · "+money(c.amount)));}
      if(line.reason){host.append(el("p",line.reason));}
    }
    if(event.action==="approve"){
      const total=sum(event.items.filter(i=>active.has(i.id)),i=>i.fee);
      const applied=sum(event.payments,p=>p.amount);
      const paid=total===0n?t("Sin saldo","No balance"):total===applied?t("Pagada","Paid"):applied>0n?t("Parcialmente pagada","Partially paid"):t("Pendiente de pago","Due");
      host.prepend(el("h4",paid+" · "+t("Pendiente ","Due ")+money(total-applied)));
      host.append(el("p",t("Total vigente","Current total")+" · "+money(total)));
      for(const p of event.payments){
        const label=[titles[p.action],p.day,p.method?.split(",").map(k=>methods[k]).filter(Boolean).join(" + "),p.paymentId.slice(-8)].filter(Boolean).join(" · ");
        host.append(el("p",label+" · "+money(p.amount)));
      }
    }else host.append(button(t("Retomar selección","Resume selection"),()=>{
      start.value=event.from;end.value=event.to;
      void load(t("Solo se recuperan servicios aún pendientes. Revisa el acuerdo vigente.","Only pending items restored. Review current terms."),event);
    }));
    for(const ext of ["pdf","xlsx"])host.append(button(ext==="pdf"?t("Descargar PDF","Download PDF"):t("Descargar Excel","Download Excel"),()=>{
      const file=feeDocument(ext,{account,currency,event,state,t,titles,methods});
      save(file,"finansas-"+event.from+"-"+event.to+"-"+event.id.slice(-8)+"."+ext);
    }));
  }
}
