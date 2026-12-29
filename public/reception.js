import {openingReasons,reasonsForDifference} from "./opening-reasons.js";
import {apiFetch} from "./diagnostic-log.js";
import {buildTablePdf,buildTableXlsx,decimalAmount,save} from "./report-export.js";
import {currencyDigits} from "./currency-catalog.js";

function node(tag,text,cls){
  const el=document.createElement(tag);
  if(text!=null) el.textContent=text;
  if(cls) el.className=cls;
  return el;
}
function button(text,fn,secondary=true){
  const el=node("button",text,secondary?"secondary":"");
  el.type="button";
  el.onclick=fn;
  return el;
}
function field(parent,text,key,type="text"){
  const label=node("label"),input=node(type==="select"?"select":"input");
  if(type!=="select") input.type=type;
  input.name=input.dataset.helpKey=key;
  label.append(node("span",text),input);
  parent.append(label);
  return input;
}
function group(title,open=false){
  const el=node("details");
  el.append(node("summary",title));
  el.open=open;
  return el;
}
function visit(id){
  const link=document.querySelector('#navigation [data-target="'+id+'"]');
  if(link) return link.click();
  const target=document.getElementById(id);
  if(target.tagName==="DETAILS")target.open=true;
  target.scrollIntoView({block:"start"});
}

export function createReception({locale,route,parseAmount,formatAmount,hasPending,form}){
  const panel=document.getElementById("reception"), body=document.getElementById("drawer-body"),
    status=document.getElementById("drawer-status"), shortcut=document.getElementById("drawer-shortcut");
  const t=(es,en)=>locale()==="es"?es:en;
  const money=n=>formatAmount(String(n),locale(),book.currency);
  const name=id=>cash.find(a=>a.id===id)?.name??t("Cuenta anterior","Former account");
  let book,cash,types,state,language,turn=0,saving=false,selectedDate;
  const warn=text=>node("p",text,"drawer-warn");
  const names=()=>({
    open:t("Abrir caja","Open drawer"),fund:t("Recibir fondo","Receive float"),
    deliver:t("Entregar dinero","Hand over cash"),handover:t("Recibir turno","Take over shift"),
    close:t("Cerrar caja","Close drawer"),confirm:t("Confirmar recepción","Confirm receipt"),
    configure:t("Guardar configuración","Save settings")
  });
  function translate(){
    if(language===locale())return;
    language=locale();
    panel.querySelector("summary").textContent=t("Recepción · abrir y cerrar caja","Reception · open and close");
    shortcut.textContent=t("Recepción · abrir, entregar o cerrar","Reception · open, hand over or close");
    if(state)render();
  }
  function open(current,list,day,rights){
    ++turn;
    book=current;cash=list;types=rights;state=selectedDate=undefined;saving=false;
    body.inert=false;body.replaceChildren();status.textContent="";
    panel.hidden=!current || current.kind!=="project" || !["cashier","administrator","owner"].includes(current.role);
    shortcut.hidden=panel.hidden || current.role!=="cashier";
    if(panel.hidden) panel.open=false;
    translate();
    if(panel.open)void load();
  }
  shortcut.onclick=()=>{if(panel.open)void load();visit("reception");};
  panel.addEventListener("toggle",()=>{if(panel.open&&!panel.hidden)void load(selectedDate);});
  form.addEventListener("entry-saved",()=>{if(panel.open && !saving)void load(selectedDate);});
  async function load(date,notice=""){
    if(!book||saving)return;
    const request=++turn;
    state=undefined;
    body.replaceChildren();
    status.textContent=t("Consultando caja…","Checking drawer…");
    try{
      const res=await apiFetch(route("reception",date?{date}:{}));
      const data=await res.json();
      if(turn!==request)return;
      if(!res.ok || (!data.restricted && !Array.isArray(data.events)))throw Error();
      selectedDate=date;state=data;
      status.textContent=notice;
      render();
    }catch{
      if(turn!==request)return;
      status.textContent=t("No se pudo verificar la caja. Revisa la conexión y consulta antes de repetir una operación.","Unable to verify the drawer. Check your connection and reload before retrying.");
      body.replaceChildren(button(t("Volver a consultar","Reload"),()=>load(date)));
    }
  }
  async function post(payload){
    if(!state||saving)return;
    if(!navigator.onLine || hasPending()){
      status.textContent=t("Conéctate y sincroniza los pendientes antes de continuar.","Connect and sync pending entries first.");
      status.scrollIntoView({block:"nearest"});return;
    }
    const request=++turn;
    saving=true;
    body.inert=true;
    const {date,expected,version}=state;
    status.textContent=t("Guardando…","Saving…");
    try{
      const res=await apiFetch(route("reception",{date}),{method:"POST",headers:{"content-type":"application/json"},
        body:JSON.stringify({...payload,expected,version})});
      const result=await res.json();
      if(turn!==request)return;
      if(res.ok || res.status===409 && result.code==="RECEPTION_CHANGED"){
        saving=false;body.inert=false;
        await load(payload.action==="configure"?undefined:date,res.ok?
          t("Guardado. Revisa el registro del día.","Saved. Check the daily record."):
          t("El saldo, el acceso o el turno cambió. Revisa los datos antes de volver a intentar.","The balance, access or shift changed. Check before retrying."));
        if(turn===request+1)panel.scrollIntoView({block:"start"});
        return;
      }
      status.textContent=result.code==="INVALID_ACCOUNTS"?
        t("Usa una cuenta general activa sin acuerdos de honorarios y revisa las cajas seleccionadas.","Use an active general account without fee agreements. Check the selected accounts."):
        t("No se guardó. Verifica importe, fecha, motivo y permisos.","Not saved. Check amount, date, reason and permissions.");
    }catch{
      if(turn===request)status.textContent=t("Resultado sin confirmar. Vuelve a consultar antes de repetir.","Result unknown. Reload before you retry.");
    }finally{
      if(turn===request){saving=false;body.inert=false;status.scrollIntoView({block:"nearest"});}
    }
  }

  function configure(){
    const section=group(t("Configurar recepción","Set up reception"),!state.accounts.length);
    section.append(node("p",t("Crea primero una cuenta de dinero exclusiva para gastos generales. En Accesos de caja, asigna esa cuenta, las de los profesionales y los rubros autorizados. Guarda los cambios de permisos entre turnos.",
      "First create a money account dedicated to general expenses. In Cashier access grant that account, all professionals and the permitted categories. Update permissions between shifts.")));
    if(!cash.length){
      section.append(button(t("Ir a cuentas y rubros","Go to accounts"),()=>visit("catalog-panel")));
      return section;
    }
    const setup=node("form");
    const general=field(setup,t("Cuenta para gastos generales","General expense account"),"drawerGeneral","select");
    general.required=true;
    general.add(new Option(t("Selecciona una cuenta exclusiva","Choose a dedicated account"),""));
    for(const a of cash)general.add(new Option(a.name,a.id));
    general.value=state.accounts[0]??"";
    setup.append(node("b",t("¿Qué cajas comparten el efectivo?","Which accounts share the drawer?")));
    const items=cash.map(a=>{
      const item=field(setup,a.name,"drawerAccount","checkbox");
      item.value=a.id;item.checked=state.accounts.slice(1).includes(a.id);
      return item;
    });
    function filter(){
      for(const item of items){
        item.parentElement.hidden=item.value===general.value;
        if(item.parentElement.hidden)item.checked=false;
      }
    }
    general.onchange=filter;
    filter();
    setup.append(node("button",names().configure));
    setup.onsubmit=e=>{
      e.preventDefault();
      const accounts=[general.value,...items.filter(i=>i.checked).map(i=>i.value)];
      if(accounts.length>20)return alert(t("Elige hasta 20 cuentas.","Select up to 20 accounts."));
      if(confirm(t("El personal con acceso a todas estas cuentas podrá gestionar el efectivo compartido. ¿Guardar?","Staff with access to all selected accounts can manage the shared drawer. Save?")))
        void post({action:"configure",accounts});
    };
    section.append(setup);
    return section;
  }
  function reasonLabel(id){
    const option=openingReasons.find(r=>r.id===id);
    return option?t(option.es,option.en):"";
  }
  function opening(){
    const box=node("form");
    const amount=field(box,t("¿Cuánto efectivo hay en el cajón?","How much cash is in the drawer?"),"drawerCount");
    amount.inputMode="decimal";
    amount.maxLength=19;
    amount.required=true;
    amount.placeholder=t("Total contado en ","Full count in ")+book.currency;
    amount.dataset.helpKey="drawerOpening";
    box.append(node("p",t("Incluye el suelto de ayer. Si está vacío, escribe 0. Abrir no genera ingresos.",
      "Include yesterday’s change. Enter 0 if empty. Opening cash is not income.")));
    const difference=node("strong");
    difference.setAttribute("role","status");
    box.append(difference);
    const reason=field(box,t("Motivo de la diferencia","Reason for the difference"),"drawerReason","select");
    const note=field(box,"","drawerNote");
    note.maxLength=300;
    const submit=node("button");
    box.append(submit);
    const late=state.date<state.today;
    let previousSign;
    function update(){
      const value=parseAmount(amount.value,book.currency,true);
      const delta=value===null||state.previous===null?null:Number(value)-state.previous;
      const sign=Math.sign(delta??0);
      difference.hidden=delta===null;
      difference.textContent=delta===null?"":delta===0?t("Coincide con el último cierre","Matches the last close"):
        t("Diferencia con el cierre anterior ","Difference from last close ")+(delta>0?"+":"")+money(delta);
      if(sign!==previousSign){
        previousSign=sign;
        reason.replaceChildren(new Option(t("Elige un motivo","Choose a reason"),""));
        for(const option of reasonsForDifference(delta))reason.add(new Option(t(option.es,option.en),option.id));
      }
      reason.disabled=reason.parentElement.hidden=!sign;
      reason.required=!!sign;
      note.required=late||reason.value==="other";
      note.previousElementSibling.textContent=late&&reason.value==="other"?
        t("Explica la diferencia y el retraso","Explain the difference and delay"):late?
        t("Explica el retraso","Explain the delay"):reason.value==="other"?
        t("Explica la diferencia","Explain the difference"):t("Nota opcional","Optional note");
      submit.textContent=value===null?t("Confirmar apertura","Confirm opening"):
        t("Confirmar apertura con ","Confirm opening with ")+money(value);
      amount.setCustomValidity(value===null&&amount.value?t("Escribe el total en la moneda del proyecto.","Enter the full count in the project currency."):"");
      note.setCustomValidity(note.required&&!note.value.trim()?t("Escribe una explicación breve.","Enter a brief explanation."):"");
      return value;
    }
    amount.oninput=note.oninput=reason.onchange=update;
    box.onsubmit=e=>{
      e.preventDefault();
      const value=update();
      if(!box.reportValidity()||value===null)return;
      if(confirm(t("¿Confirmas que contaste ","Did you count ")+money(value)+t(" en total?"," in total?")))
        void post({action:"open",amount:value,openingReason:reason.value||null,note:note.value.trim()});
    };
    update();
    return box;
  }
  function editor(actions){
    const box=node("form");
    const choice=field(box,t("Operación","Action"),"drawerAction","select");
    for(const action of actions)choice.add(new Option(names()[action],action));
    const help=node("p");
    box.append(help);
    const amount=field(box,"","drawerCount");
    amount.inputMode="decimal";amount.required=true;amount.maxLength=19;
    const difference=node("strong");
    difference.setAttribute("role","status");
    box.append(difference);
    const note=field(box,t("Motivo o referencia","Reason or reference"),"drawerNote");
    note.maxLength=300;
    const submit=node("button"),error=warn("");
    error.setAttribute("role","alert");
    box.append(error,submit);
    function update(){
      const a=choice.value,movement=["fund","deliver"].includes(a);
      const expected=state.expected;
      const value=parseAmount(amount.value,book.currency,!movement);
      const diff=expected==null||value==null||movement?null:BigInt(value)-BigInt(expected);
      help.textContent=({
        close:t("Sincroniza todos los equipos. Cuenta billetes y monedas, incluido el cambio pendiente. Guarda el cierre una sola vez.","Sync every device. Count notes and coins, including change owed. Save the close once."),
        fund:t("Solo dinero adicional para cambio. Indica de quién lo recibiste. No repitas el fondo de apertura.","Extra float only. Specify the source. Do not repeat your opening cash."),
        deliver:t("Indica a quién entregas el efectivo. Se restará ahora. El titular confirmará la recepción. Evita registrar otro egreso.","Specify the recipient. Cash is deducted now. The manager confirms receipt. Do not add an expense."),
        handover:t("Si recibes un turno abierto, cuenta el dinero e indica quién te entrega. El recuento no modifica el fondo.","When taking over an open shift, count cash and name the previous operator. This count does not change the float.")
      })[a];
      amount.previousElementSibling.textContent=(movement?t("Importe","Amount"):t("Efectivo contado","Cash counted"))+" · "+book.currency;
      difference.textContent=diff===null?"":t("Diferencia ","Difference ")+money(diff);
      note.required=movement||a==="handover"||state.date<state.today||(diff!==null&&diff!==0n);
      note.previousElementSibling.textContent=(note.required?t("Motivo obligatorio","Reason required"):t("Nota opcional","Optional note"))+
        (state.date<state.today?t(" · explica el retraso"," · explain delay"):"");
      submit.textContent=t("Confirmar · ","Confirm · ")+names()[a];
      error.textContent=a==="deliver"&&value!==null&&BigInt(value)>BigInt(expected)?
        t("El importe supera el efectivo esperado. Comprueba el fondo y los movimientos.","Amount exceeds expected cash. Check the float and entries."):
        a==="close"&&state.summary.missing?t("Faltan métodos de pago. Solicita una revisión antes de cerrar.","Missing payment methods. Ask for a review before closing."):"";
      error.hidden=!error.textContent;submit.disabled=!error.hidden;
      return value;
    }
    amount.oninput=update;
    choice.onchange=()=>{amount.value=note.value="";update();};
    box.onsubmit=e=>{
      e.preventDefault();
      const value=update();
      if(value===null||note.required&&!note.value.trim()){
        error.hidden=false;
        error.textContent=t("Revisa el importe y completa el motivo si se solicita.","Check the amount and enter a reason if requested.");
        return;
      }
      if(!submit.disabled&&confirm(names()[choice.value]+" · "+state.date+" · "+money(value)+"?"))
        void post({action:choice.value,amount:value,note:note.value.trim()});
    };
    update();
    return box;
  }
  function goToEntry(general){
    const f=form.elements;
    if(f.amount.value||f.note.value||f.secondAmount.value||f.reason.value||f.supplier.value){
      status.textContent=t("Hay un movimiento en preparación. Termínalo o limpia el formulario antes de cambiar.","Finish or clear the current draft first.");
      visit("entry");return;
    }
    f.kind.value=general?"expense":"income";
    f.kind.dispatchEvent(new Event("change",{bubbles:true}));
    f.attendanceRecord.checked=!general;
    f.attendanceRecord.dispatchEvent(new Event("change",{bubbles:true}));
    f.mixed.checked=false;
    f.mixed.dispatchEvent(new Event("change",{bubbles:true}));
    f.date.value=state.date;
    f.method.value="cash";
    f.cash.value=general?state.accounts[0]:state.accounts.length===2?state.accounts[1]:"";
    f.cash.dispatchEvent(new Event("change",{bubbles:true}));
    visit("entry");
    (f.cash.value?f.category:f.cash).focus({preventScroll:true});
  }
  function render(){
    body.replaceChildren();
    if(state.restricted){
      body.append(warn(t("Esta recepción reúne cajas fuera de tu permiso. Pide al titular que revise tus accesos. Puedes seguir usando tus cajas individuales.",
        "This drawer includes accounts outside your access. Ask a manager to check permissions. You can still use your assigned accounts.")));
      return;
    }
    const {date,today,active,accounts,events,manager,expected,summary,previous}=state;
    const first=events.find(e=>e.action==="open"),last=events.find(e=>e.action==="close");
    const calendar=node("div",null,"drawer-actions");
    const day=field(calendar,t("Día de caja","Business day"),"drawerDate","date");
    day.value=date;day.max=today;
    day.onchange=()=>{if(day.value&&day.checkValidity())void load(day.value);};
    calendar.append(button(t("Actualizar saldo","Refresh balance"),()=>load(date)));
    body.append(calendar);
    if(date!==today)body.append(button(t("Volver a hoy","Back to today"),()=>load(today)));
    if(manager&&state.pending.length){
      const pending=group(t("Entregas por confirmar","Pending deliveries")+" · "+state.pending.length,true);
      for(const p of state.pending){
        pending.append(node("p",p.date+" · "+p.actor+" · "+money(p.amount)+" · "+p.note),
          p.canConfirm?button(names().confirm,()=>{
            if(confirm(t("¿Recibiste este dinero? No se volverá a descontar.","Did you receive this cash? It will not be deducted again.")+" "+money(p.amount)))
              void post({action:"confirm",delivery:p.seq});
          }):node("p",t("Otro titular debe confirmar la recepción.","Another manager must confirm receipt.")));
      }
      body.append(pending);
    }
    if(!accounts.length){
      if(manager&&date===today)body.append(configure());
      else body.append(node("p",t("El titular debe configurar la recepción antes de la primera apertura. Mientras tanto usa Cierre de caja para tus cortes individuales.","A manager must configure reception first. Use Cash close for individual accounts in the meantime.")));
      return;
    }
    const hero=node("section",null,"drawer-total");
    hero.append(node("h3",last?t("Caja cerrada","Drawer closed"):first?t("Caja abierta","Drawer open"):t("Antes de abrir","Before opening")));
    if(first||previous!==null){
      hero.append(node("span",first?t("Efectivo esperado","Expected cash"):t("Último cierre · ","Last close · ")+state.last),
        node("strong",money(first?expected:previous)));
    }
    if(first&&!last)hero.append(node("b",t("Apertura contada ","Opening count ")+money(first.amount)));
    if(last)hero.append(node("b",t("Contado ","Counted ")+money(last.amount)));
    for(const e of events){
      if(e.expected!==null&&e.amount!==e.expected)hero.append(warn(names()[e.action]+t(" · Diferencia "," · Difference ")+money(BigInt(e.amount)-BigInt(e.expected))+(e.openingReason?" · "+reasonLabel(e.openingReason):"")));
    }
    if(state.changed)hero.append(warn(t("El balance cambió después del cierre. El recibo original se conserva. Revisa el diario.","The balance changed after closing. The original receipt is preserved. Review the journal.")));
    const scope=group(t("Cuentas incluidas","Included accounts")+" · "+accounts.length);
    for(const account of accounts)scope.append(node("p",name(account)));
    hero.append(scope);
    body.append(hero);
    if(active&&active!==date){
      body.append(button(t("Ir al turno abierto · ","Go to open shift · ")+active,()=>load(active)));
    }
    if(active===date){
      const actions=node("div",null,"drawer-actions");
      if(types.has("income")&&accounts.length>1)actions.append(button(t("Cobrar atención","Record visit"),()=>goToEntry(false),false));
      if(types.has("expense"))actions.append(button(t("Gasto general","General expense"),()=>goToEntry(true)));
      body.append(actions);
      if(types.has("expense"))body.append(node("p",t("Para limpieza, agua o suministros compartidos, usa Gasto general. Revisa el rubro y el método antes de guardar.","For cleaning, water or shared supplies choose General expense. Check category and payment method before saving.")));
      const controls=group(t("Mover efectivo, cambiar turno o cerrar","Move cash, change shift or close"));
      controls.append(editor(["deliver","fund","handover","close"]));
      body.append(controls);
    }else if(!active&&!last&&(!state.last||date>state.last)){
      body.append(opening());
    }else if(!first){
      body.append(node("p",t("Sin apertura en esta fecha. Completa los días en orden, sin modificar jornadas cerradas.","No opening on this date. Complete days in order without rewriting closed days.")));
    }
    if(first){
      const totals=group(t("Cómo se calcula el efectivo","How cash is calculated"));
      const parts=[[t("Apertura contada","Opening count"),String(first.amount)],
        [t("Fondos y entregas del turno","Shift deposits and handovers"),String(BigInt(summary.custody)-BigInt(first.amount))],
        [t("Cobros menos gastos en efectivo","Cash receipts less expenses"),summary.sales],
        [t("Cambio y vales","Change and credits"),summary.credits],
        [t("Financiación en efectivo","Cash financing"),summary.finance],
        [t("Traslados netos","Net transfers"),summary.transfers],
        [t("Efectivo esperado","Expected cash"),expected]];
      if(last)parts.push([t("Conteo final","Final count"),last.amount],[t("Diferencia","Difference"),String(BigInt(last.amount)-BigInt(expected))]);
      for(const [key,value] of parts){
        const row=node("div",null,"drawer-row");
        row.append(node("span",key),node("b",money(value)));
        totals.append(row);
      }
      totals.append(node("p",t("Solo billetes y monedas. Los depósitos, transferencias bancarias y tarjetas se consultan por profesional. Evita sumar dos veces los cortes.","Notes and coins only. View deposits, bank transfers and cards per professional. Never add the same cut twice.")));
      body.append(totals);
      const history=group(t("Registro del día","Daily record")+" · "+events.length,!!last);
      for(const e of events){
        const text=new Date(e.at).toLocaleString(locale(),{timeZone:book.timeZone})+" · "+e.actor;
        const line=node("div",null,"drawer-event");
        line.append(node("b",names()[e.action]+" · "+money(e.amount)),node("p",text));
        if(e.action==="open"&&e.expected!==null)line.append(node("p",t("Último cierre ","Last close ")+money(e.expected)+(e.openingReason?" · "+reasonLabel(e.openingReason):"")));
        if(e.note)line.append(node("p",e.note));
        if(e.action==="deliver")line.append(node("b",e.confirmed?t("Recepción confirmada","Receipt confirmed"):t("Pendiente de confirmar","Awaiting confirmation")));
        history.append(line);
      }
      body.append(history);
      if(last){
        const files=node("div",null,"drawer-actions");
        const download=format=>{
          const title=t("Cierre de recepción","Reception close");
          const rows=[[title,date],[t("Moneda","Currency"),book.currency],
            ...(first.expected===null?[]:[
              [t("Cierre anterior","Previous count"),{decimal:decimalAmount(String(first.expected),book.currency)}],
              [t("Diferencia de apertura","Opening difference"),{decimal:decimalAmount(String(first.amount-first.expected),book.currency)}]]),
            ...(first.openingReason?[[t("Motivo de apertura","Opening reason"),reasonLabel(first.openingReason)]]:[]),
            ...parts.map(([k,v])=>[k,{decimal:decimalAmount(String(v),book.currency)}]),
            ...events.map(e=>[names()[e.action]+" · "+new Date(e.at).toISOString(),{decimal:decimalAmount(String(e.amount),book.currency)}])];
          const file=format==="pdf"?buildTablePdf(title,rows,{lineWidth:78}):
            buildTableXlsx(rows,{name:title,columns:2,widths:[58,36],freeze:true,decimalPlaces:currencyDigits(book.currency)});
          save(file,"finansas-recepcion-"+date+"."+format);
        };
        for(const format of ["pdf","xlsx"])files.append(button(format==="pdf"?"PDF":"Excel",()=>download(format)));
        body.append(files);
      }
    }
    if(manager&&!active&&date===today)body.append(configure());
  }
  return {open,translate};
}
