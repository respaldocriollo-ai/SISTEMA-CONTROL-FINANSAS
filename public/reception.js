import {showSaved,clearFeedback} from "./save-feedback.js";
import {drawerCloseSteps} from "./help-journeys.js";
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
  const alertBox=document.getElementById("drawer-alert");
  let latestReview,closeOnOpen;
  function actionTitle(a){
    return ({open:t("Apertura","Opening"),close:t("Cierre","Close"),
      deliver:t("Entrega","Handover"),fund:t("Fondo adicional","Extra float")})[a];
  }
  function split(count,reserve){
    return t("Quedan ","Left ")+money(reserve)+t(" · Entrega "," · Hand over ")+money(count-reserve);
  }
  function inbox(p){
    latestReview=p;
    alertBox.hidden=!p||panel.hidden||book.role==="cashier";
    alertBox.replaceChildren();
    if(alertBox.hidden)return;
    alertBox.append(node("b",t("Caja por revisar","Drawer review")+" · "+p.date+" · "+p.actor),
      node("span",actionTitle(p.action)+" · "+money(p.amount)+(p.action==="close"?" · "+split(p.amount,p.reserve):"")),
      button(t("Revisar en Recepción","Review in Reception"),()=>{
        const reload=panel.open;
        visit("reception");
        const current=state?.pending?.findIndex(item=>item.seq===p.seq)??-1;
        if(reload&&current>=0){
          const container=body.querySelector(".drawer-inbox");
          if(!container){if(mayDiscard())void load();return;}
          container.open=true;
          container.querySelectorAll("details")[current].open=true;
        }else if(reload){
          if(!mayDiscard())return;
          void load();
        }
      }));
  }
  function reviewLabel(e){
    if(e.decision==="adjusted")return t("Importe distinto","Different amount");
    if(e.decision==="disputed")return t("No conforme","Disputed");
    if(e.decision==="accepted")return t("Confirmado","Confirmed");
    return t("Pendiente de revisión","Awaiting review");
  }
  function review(p,expanded){
    const close=p.action==="close",due=p.due,payout=due!=null;
    const date=locale()==="es"?p.date.split("-").reverse().join("/"):p.date;
    const title=actionTitle(p.action)+" · "+money(p.amount)+" · "+date;
    const card=group(actionTitle(p.action)+" · "+money(p.amount),expanded),box=node("form",null,"drawer-review");
    card.querySelector("summary").append(node("span",date));
    card.append(box);
    box.append(node("b",p.actor+" · "+new Date(p.at).toLocaleString(locale(),{timeZone:book.timeZone})));
    if(p.expected!=null)box.append(node("p",t("Esperado ","Expected ")+money(p.expected)+
      t(" · Diferencia "," · Difference ")+money(p.amount-p.expected)+(p.openingReason?" · "+reasonLabel(p.openingReason):"")));
    if(p.note)box.append(node("p",p.note));
    if(close)box.append(node("strong",split(p.amount,p.reserve)));
    if(p.action==="open"&&payout)box.append(node("strong",t("Retiro declarado ","Declared withdrawal ")+money(due)));
    if(!payout)box.append(node("p",t("Revisas el efectivo declarado en el cajón. Esto no registra una entrega a ti.",
      "Check the cash reported in the drawer. This does not record a payment to you.")));
    const choice=field(box,t("Tu revisión","Your review"),"drawerDecision","select");
    choice.add(new Option(payout&&due?t("Recibí ","I received ")+money(due):t("El valor coincide","Amount matches"),"accepted"));
    if(payout&&(close?p.amount>0:due>1))choice.add(new Option(close?t("Dejé otro fondo","I left another float"):t("Recibí solo una parte","I received part"),"adjusted"));
    choice.add(new Option(payout&&due?t("No recibí el dinero","I did not receive the cash"):t("No estoy de acuerdo","I disagree"),"disputed"));
    const value=field(box,close?t("Cuánto dejaste en caja","Cash you left"):t("Cuánto recibiste","Amount you received"),"drawerActual");
    value.inputMode="decimal";value.maxLength=19;
    const info=node("strong");info.setAttribute("role","status");box.append(info);
    const note=field(box,"","drawerReviewNote");
    note.maxLength=300;
    const submit=node("button");box.append(submit);
    function update(){
      const adjusted=choice.value==="adjusted",disputed=choice.value==="disputed";
      value.disabled=value.parentElement.hidden=!adjusted;
      value.required=adjusted;
      const v=parseAmount(value.value,book.currency,true);
      const actual=close?p.amount-Number(v):Number(v);
      const valid=v!==null&&(close?actual>=0&&actual<=p.amount:actual>0&&actual<due)&&actual!==due;
      value.setCustomValidity(adjusted&&!valid?t("Indica un valor distinto dentro del conteo.","Enter a different amount within the count."):"");
      info.textContent=disputed?t("Quedará registrado el desacuerdo. Verifica el efectivo con quien lo contó.","The dispute will be recorded. Check with the person who counted."):
        adjusted&&valid?(close?split(p.amount,Number(v)):t("Sin justificar ","Unaccounted ")+money(due-actual)):"";
      info.hidden=!info.textContent;
      note.required=adjusted||disputed;
      note.previousElementSibling.textContent=note.required?t("Explica qué pasó","Explain what happened"):t("Nota opcional","Optional note");
      note.setCustomValidity(note.required&&!note.value.trim()?t("Escribe el motivo.","Enter a reason."):"");
      submit.textContent=disputed?t("Registrar desacuerdo","Record dispute"):adjusted?t("Guardar diferencia","Save difference"):
        payout&&due?names().confirm:t("Confirmar revisión","Confirm review");
      return actual;
    }
    choice.onchange=value.oninput=note.oninput=update;
    box.onsubmit=e=>{
      e.preventDefault();
      const actual=update();
      const text=choice.value==="adjusted"?info.textContent:choice.selectedOptions[0].textContent;
      if(box.reportValidity()&&confirm(title+"\n"+text+"\n"+t("¿Guardar la revisión definitiva?","Save final review?")))
        void post({action:"confirm",delivery:p.seq,decision:choice.value,note:note.value.trim(),
          ...(choice.value==="adjusted"?{received:String(actual)}:{})});
    };
    update();
    return card;
  }
  body.addEventListener("input",e=>e.target.closest("form")?.setAttribute("data-edited",""));
  function translate(){
    if(language===locale())return;
    language=locale();
    inbox(latestReview);
    panel.querySelector("summary").textContent=t("Recepción · abrir y cerrar caja","Reception · open and close");
    shortcut.textContent=t("Recepción · abrir, entregar o cerrar","Reception · open, hand over or close");
    if(state)render();
  }
  function open(current,list,day,rights){
    clearFeedback();
    ++turn;
    book=current;cash=list;types=rights;state=selectedDate=closeOnOpen=undefined;saving=false;
    inbox(null);
    body.inert=false;body.replaceChildren();status.textContent="";
    panel.hidden=!current || current.kind!=="project" || !["cashier","administrator","owner"].includes(current.role);
    shortcut.hidden=panel.hidden || current.role!=="cashier";
    if(panel.hidden) panel.open=false;
    translate();
    if(panel.open)void load();
  }
  shortcut.onclick=()=>{if(panel.open)void load();visit("reception");};
  panel.addEventListener("toggle",()=>{
    const intent=closeOnOpen;
    closeOnOpen=undefined;
    if(panel.open&&!panel.hidden)void load(intent?.date??selectedDate,"",intent);
  });
  form.addEventListener("ledger-changed",()=>{if(panel.open && !saving)void load(selectedDate);});
  async function load(date,notice="",intent){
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
      inbox(data.pending?.[0]);
      status.textContent=notice;
      // Never carry a count to another day, workspace, or already closed shift.
      if(intent && panel.open && data.date===intent.date && canClose(data)){
        renderClosing(intent.expected);
      }else render();
    }catch{
      if(turn!==request)return;
      status.textContent=t("No se pudo verificar la caja. Revisa la conexión y consulta antes de repetir una operación.","Unable to verify the drawer. Check your connection and reload before retrying.");
      body.replaceChildren(button(t("Volver a consultar","Reload"),()=>load(date)));
    }
  }
  async function post(payload){
    if(!state||saving)return;
    clearFeedback();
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
        if(res.status===201&&Number.isSafeInteger(result.seq)&&panel.open&&!panel.hidden){
          if(payload.action==="open")
            showSaved(t("¡Caja abierta!","Drawer opened!"),t("Fondo inicial · ","Opening cash · ")+money(payload.amount));
          if(payload.action==="close"){
            if(book.role==="cashier")showSaved(t("¡Gracias por tu trabajo!","Thank you for your work!"),
              t("Has hecho un excelente trabajo el día de hoy. ¡Continúa así!","You did an excellent job today. Keep it up!"),true);
            else showSaved(t("¡Caja cerrada!","Drawer closed!"),t("Efectivo contado · ","Cash counted · ")+money(payload.amount));
          }
        }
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
    const preset=state.previous!==null&&state.previousDecision!=="disputed";
    if(state.previous!==null){
      if(state.previousDecision==="disputed")box.append(warn(t("Cierre con desacuerdo. Cuenta el efectivo y escribe el total real.","Disputed close. Count cash and enter the actual total.")));
      else if(!state.previousDecision)box.append(warn(t("Fondo propuesto, aún sin revisar. Comprueba el efectivo antes de abrir.","Proposed float, awaiting review. Count cash before opening.")));
      if(preset)box.append(node("b",t("Cuenta el efectivo. Si coincide, confirma abajo.","Count the cash. If it matches, confirm below.")),
        button(t("El efectivo es diferente","Cash is different"),event=>{
          event.currentTarget.hidden=true;
          amount.parentElement.hidden=instructions.hidden=false;amount.value="";update();amount.focus();
        }));
    }
    const amount=field(box,t("¿Cuánto efectivo hay en el cajón?","How much cash is in the drawer?"),"drawerCount");
    amount.inputMode="decimal";
    amount.maxLength=19;
    amount.required=true;
    amount.placeholder=t("Total contado en ","Full count in ")+book.currency;
    amount.dataset.helpKey="drawerOpening";
    if(preset){amount.value=decimalAmount(state.previous,book.currency);amount.parentElement.hidden=true;}
    const instructions=node("p",t("Incluye el suelto de ayer. Si está vacío, escribe 0. Abrir no genera ingresos.",
      "Include yesterday’s change. Enter 0 if empty. Opening cash is not income."));
    instructions.hidden=preset;box.append(instructions);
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
      difference.textContent=delta===null?"":delta===0?t("Coincide con el fondo previsto","Matches planned float"):
        t("Diferencia con el fondo ","Difference from float ")+(delta>0?"+":"")+money(delta);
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
  function canClose(snapshot){
    return !panel.hidden && !snapshot.restricted && snapshot.accounts?.length &&
      snapshot.active===snapshot.date && /^-?\d+$/.test(snapshot.expected) &&
      snapshot.events.some(e=>e.action==="open") && !snapshot.events.some(e=>e.action==="close");
  }

  function mayDiscard(){
    return !body.querySelector("form[data-edited]") ||
      confirm(t("¿Descartar el borrador de recepción sin guardarlo?","Discard the unsaved drawer draft?"));
  }

  // Both shortcuts recheck permissions, the requested day and the balance once.
  // Only the existing editor can submit a close, after a separate confirmation.
  function startClose(snapshot){
    if(saving||!canClose(snapshot))return;
    const intent={date:snapshot.date,expected:snapshot.expected};
    if(panel.open){
      if(mayDiscard())void load(intent.date,"",intent);
      return;
    }
    closeOnOpen=intent;
    visit("reception");
    if(!panel.open)closeOnOpen=undefined;
  }

  function closeActions(snapshot){
    const row=node("div",null,"drawer-close-actions");
    const close=button(names().close,()=>startClose(snapshot));
    close.dataset.closeDrawer="";
    const help=node("div",null,"drawer-close-help");
    help.id=snapshot===state?"drawer-close-tips":"daily-close-tips";
    help.hidden=true;
    const toggle=button("?",()=>{
      help.hidden=!help.hidden;
      toggle.setAttribute("aria-expanded",String(!help.hidden));
      if(!help.hidden)row.scrollIntoView({block:"nearest"});
    });
    toggle.setAttribute("aria-controls",help.id);
    toggle.setAttribute("aria-expanded","false");
    toggle.setAttribute("aria-label",t("Cómo cerrar la caja","How to close the drawer"));
    const steps=node("ol");
    for(const text of drawerCloseSteps(locale()==="es"))steps.append(node("li",text));
    help.append(node("b",t("Un solo cierre para todo el cajón","One close for the entire drawer")),steps);
    row.append(close,toggle,help);
    return row;
  }

  function renderClosing(previous){
    const section=node("section",null,"drawer-closing");
    const title=node("h3",names().close);
    title.tabIndex=-1;
    const day=locale()==="es"?state.date.split("-").reverse().join("/"):state.date;
    const header=node("div",null,"drawer-close-header");
    header.append(title,node("span",t("Cajón compartido · ","Shared drawer · ")+day),
      node("div",t("Efectivo esperado","Expected cash")),node("strong",money(state.expected)));
    section.append(header);
    if(state.expected!==previous)section.append(warn(t("El saldo cambió. Comprueba el nuevo importe antes de cerrar.",
      "The balance changed. Check the new amount before closing.")));
    if(state.date<state.today)section.append(warn(t("Este turno es de un día anterior. Indica por qué cierras tarde.",
      "This shift is from a previous day. Explain the late close.")));
    const back=button(t("Volver a Recepción","Back to Reception"),()=>{
      if(!mayDiscard())return;
      render();
      body.querySelector("[data-close-drawer]")?.focus();
    });
    if(!navigator.onLine || hasPending()){
      section.append(warn(t("Conéctate y sincroniza los pendientes antes de continuar.","Connect and sync pending entries first.")));
    }else section.append(editor(["close"]));
    section.append(back);
    body.replaceChildren(section);
    title.focus({preventScroll:true});
    title.scrollIntoView({block:"start",behavior:"instant"});
  }

  function editor(actions){
    const box=node("form");
    const choice=field(box,t("Operación","Action"),"drawerAction","select");
    if(actions.length===1)choice.parentElement.hidden=true;
    for(const action of actions)choice.add(new Option(names()[action],action));
    const help=node("p");
    box.append(help);
    const amount=field(box,"","drawerCount");
    amount.inputMode="decimal";amount.required=true;amount.maxLength=19;
    const difference=node("strong");
    difference.setAttribute("role","status");
    box.append(difference);
    const plan=field(box,t("Al terminar el día","At the end of the day"),"drawerPlan","select");
    for(const [key,label] of [["keep",t("Dejar todo en caja","Leave all cash")],["split",t("Dejar un fondo","Leave a float")],["all",t("Entregar todo","Hand over all cash")]])
      plan.add(new Option(label,key));
    const reserve=field(box,t("Fondo para la próxima apertura","Float for next opening"),"drawerReserve");
    reserve.maxLength=19;reserve.inputMode="decimal";
    const preview=node("strong");preview.setAttribute("role","status");box.append(preview);
    const note=field(box,t("Motivo o referencia","Reason or reference"),"drawerNote");
    note.maxLength=300;
    const submit=node("button"),error=warn("");
    submit.type="submit";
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
      const close=a==="close",partial=close&&plan.value==="split";
      plan.disabled=plan.parentElement.hidden=!close;
      reserve.disabled=reserve.parentElement.hidden=!partial;
      reserve.required=partial;
      const left=partial?parseAmount(reserve.value,book.currency,true):plan.value==="keep"?value:"0";
      const invalid=partial&&(left===null||Number(left)>Number(value));
      reserve.setCustomValidity(invalid?t("El fondo no puede superar lo contado.","Float cannot exceed the count."):"");
      preview.hidden=!close||value===null||invalid;
      preview.textContent=preview.hidden?"":split(Number(value),Number(left));
      note.required=movement||a==="handover"||state.date<state.today||(diff!==null&&diff!==0n);
      note.previousElementSibling.textContent=(note.required?t("Motivo obligatorio","Reason required"):t("Nota opcional","Optional note"))+
        (state.date<state.today?t(" · explica el retraso"," · explain delay"):"");
      submit.textContent=t("Confirmar · ","Confirm · ")+names()[a];
      error.textContent=invalid&&reserve.value?t("Revisa el fondo. Debe estar entre cero y el total contado.","Check the float. It must be between zero and the total count."):a==="deliver"&&value!==null&&BigInt(value)>BigInt(expected)?
        t("El importe supera el efectivo esperado. Comprueba el fondo y los movimientos.","Amount exceeds expected cash. Check the float and entries."):
        a==="close"&&state.summary.missing?t("Faltan métodos de pago. Solicita una revisión antes de cerrar.","Missing payment methods. Ask for a review before closing."):"";
      error.hidden=!error.textContent;submit.disabled=!error.hidden;
      return value;
    }
    amount.oninput=reserve.oninput=plan.onchange=update;
    choice.onchange=()=>{amount.value=note.value=reserve.value="";plan.value="keep";update();};
    box.onsubmit=e=>{
      e.preventDefault();
      const value=update();
      if(value===null||note.required&&!note.value.trim()){
        error.hidden=false;
        error.textContent=t("Revisa el importe y completa el motivo si se solicita.","Check the amount and enter a reason if requested.");
        return;
      }
      const close=choice.value==="close";
      const left=plan.value==="split"?parseAmount(reserve.value,book.currency,true):plan.value==="keep"?value:"0";
      if(!submit.disabled&&box.reportValidity()&&confirm(names()[choice.value]+" · "+state.date+" · "+money(value)+(close?"\n"+preview.textContent:"")+"?"))
        void post({action:choice.value,amount:value,note:note.value.trim(),...(close?{reserve:left}:{})});
    };
    update();
    return box;
  }
  function goToEntry(general,snapshot=state){
    const f=form.elements;
    if(f.amount.value||f.note.value||f.secondAmount.value||f.reason.value||f.supplier.value||
      f.tender?.value||f.changeRef?.value||f.purchaseItemId?.value||f.mixed.checked){
      status.textContent=t("Hay un movimiento en preparación. Termínalo o limpia el formulario antes de cambiar.","Finish or clear the current draft first.");
      visit("entry");
      document.querySelector("#entry-status").textContent=status.textContent;
      return;
    }
    f.kind.value=general?"expense":"income";
    f.kind.dispatchEvent(new Event("change",{bubbles:true}));
    f.attendanceRecord.checked=!general;
    f.attendanceRecord.dispatchEvent(new Event("change",{bubbles:true}));
    f.mixed.checked=false;
    f.mixed.dispatchEvent(new Event("change",{bubbles:true}));
    f.date.value=snapshot.date;
    f.method.value="cash";
    f.cash.value=general?snapshot.accounts[0]:snapshot.accounts.length===2?snapshot.accounts[1]:"";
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
      const pending=group(t("Por revisar","Pending review")+" · "+state.pending.length+(state.pending.length===20?"+":""),true);
      pending.classList.add("drawer-inbox");
      state.pending.forEach((p,i)=>pending.append(review(p,i===0)));
      body.append(pending);
    }
    if(!accounts.length){
      if(manager&&date===today)body.append(configure());
      else body.append(node("p",t("El titular debe configurar la recepción antes de la primera apertura. Mientras tanto usa Corte individual para cada cuenta.","A manager must configure reception first. Use Individual close for separate accounts in the meantime.")));
      return;
    }
    const hero=node("section",null,"drawer-total");
    hero.append(node("h3",last?t("Caja cerrada","Drawer closed"):first?t("Caja abierta","Drawer open"):t("Antes de abrir","Before opening")));
    if(last)hero.querySelector("h3").dataset.closed="";
    if(first||previous!==null){
      hero.append(node("span",first?t("Efectivo esperado","Expected cash"):t("Fondo previsto · ","Planned float · ")+state.last),
        node("strong",money(first?expected:previous)));
    }
    if(!first&&previous!==null)hero.append(node("span",t("Conteo anterior ","Last count ")+money(state.lastCount)));
    if(last){
      hero.append(node("b",t("Reparto propuesto · ","Proposed split · ")+split(last.amount,last.reserve)));
      if(last.decision==="disputed")hero.append(warn(t("Entrega en desacuerdo. Revisa la nota y cuenta el dinero.","Disputed handover. Check the note and count cash.")));
      else if(last.decision==="adjusted")hero.append(node("b",t("Reparto revisado · ","Reviewed split · ")+split(last.amount,last.amount-last.received)));
      else hero.append(node("span",reviewLabel(last)));
    }
    if(first&&!last)hero.append(node("b",t("Apertura contada ","Opening count ")+money(first.amount)));
    if(last)hero.append(node("b",t("Contado ","Counted ")+money(last.amount)));
    for(const e of events){
      if(e.action!=="close"&&["disputed","adjusted"].includes(e.decision))
        hero.append(warn(actionTitle(e.action)+" · "+reviewLabel(e)+t(". Consulta Registro del día.",". See Daily record.")));
      if(e.expected!==null&&e.amount!==e.expected)hero.append(warn(names()[e.action]+t(" · Diferencia "," · Difference ")+money(BigInt(e.amount)-BigInt(e.expected))+(e.openingReason?" · "+reasonLabel(e.openingReason):"")));
    }
    if(state.changed)hero.append(warn(t("El balance cambió después del cierre. El recibo original se conserva. Revisa el diario.","The balance changed after closing. The original receipt is preserved. Review the journal.")));
    const scope=group(t("Un solo cajón · ","One drawer · ")+accounts.length+t(" cuentas"," accounts"));
    scope.append(node("p",t("Abre y cierra una sola vez. Aquí solo se suma o resta el efectivo. Las tarjetas y transferencias aparecen en los cortes.",
      "Open and close just once. Only cash changes this balance. Card payments and transfers appear in the reports.")));
    scope.append(node("p",t("Gastos generales · ","General expenses · ")+name(accounts[0])));
    for(const account of accounts.slice(1))scope.append(node("p",name(account)));
    hero.append(scope);
    if(canClose(state))hero.append(closeActions(state));
    body.append(hero);
    const pending=body.querySelector(".drawer-inbox");
    if(active===date&&pending)body.append(pending);
    if(active&&active!==date){
      body.append(button(t("Ir al turno abierto · ","Go to open shift · ")+active,()=>load(active)));
    }
    body.append(button(t("Ver movimientos de caja","View cash movements"),()=>
      document.dispatchEvent(new CustomEvent("open-cash-notebook",{detail:{date}}))));
    if(active===date){
      const actions=node("div",null,"drawer-actions");
      if(types.has("income")&&accounts.length>1)actions.append(button(t("Cobrar atención","Record visit"),()=>goToEntry(false),false));
      if(types.has("expense"))actions.append(button(t("Gasto general","General expense"),()=>goToEntry(true)));
      if(types.has("income"))actions.append(button(t("Revisar cobros","Review payments"),()=>{
        visit("cash-activity");
        document.dispatchEvent(new CustomEvent("open-visit-adjustments",{detail:{accountId:accounts.length===2?accounts[1]:""}}));
      }));
      if(types.has("income"))actions.append(button(t("Códigos de consulta","Visit codes"),()=>{
        visit("cash-activity");
        document.dispatchEvent(new CustomEvent("open-visit-tickets"));
      }));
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
        if(e.action==="open"&&e.expected!==null)line.append(node("p",t("Fondo previsto ","Planned float ")+money(e.expected)+(e.openingReason?" · "+reasonLabel(e.openingReason):"")));
        if(e.note)line.append(node("p",e.note));
        if(e.action==="close")line.append(node("p",t("Propuesta · ","Proposed · ")+split(e.amount,e.reserve)));
        if(actionTitle(e.action)){
          line.append(node("b",reviewLabel(e)+(e.reviewer?" · "+e.reviewer+" · "+new Date(e.reviewedAt).toLocaleString(locale(),{timeZone:book.timeZone}):"")));
          if(e.received!=null)line.append(node("p",t("Recibido ","Received ")+money(e.received)));
          if(e.action==="close"&&e.decision==="adjusted")line.append(node("p",t("Fondo revisado ","Reviewed float ")+money(e.amount-e.received)));
          if(e.reviewNote)line.append(node("p",e.reviewNote));
        }
        history.append(line);
      }
      body.append(history);
      if(last){
        const files=node("div",null,"drawer-actions");
        const download=format=>{
          const title=t("Cierre de recepción","Reception close");
          const rows=[[title,date],[t("Moneda","Currency"),book.currency],
            ...(first.expected===null?[]:[
              [t("Fondo previsto","Planned float"),{decimal:decimalAmount(String(first.expected),book.currency)}],
              [t("Diferencia de apertura","Opening difference"),{decimal:decimalAmount(String(first.amount-first.expected),book.currency)}]]),
            ...(first.openingReason?[[t("Motivo de apertura","Opening reason"),reasonLabel(first.openingReason)]]:[]),
            [t("Movimientos de caja","Register activity")],
            ...parts.map(([k,v])=>[k,{decimal:decimalAmount(String(v),book.currency)}]),
            [t("Fondo previsto al cierre","Planned carryover"),{decimal:decimalAmount(last.reserve,book.currency)}],
            [t("Entrega prevista al cierre","Planned handover"),{decimal:decimalAmount(last.amount-last.reserve,book.currency)}],
          ];
          const history=events.map(e=>[
              [names()[e.action]+" · "+new Date(e.at).toISOString(),{decimal:decimalAmount(e.amount,book.currency)}],
              [t("Registró","Recorded by"),e.actor],
              ...(e.note?[[t("Nota","Note"),e.note]]:[]),
              ...(actionTitle(e.action)?[[t("Revisión","Review"),reviewLabel(e)]]:[]),
              ...(e.reviewer?[[e.reviewer,new Date(e.reviewedAt).toISOString()]]:[]),
              ...(e.received!=null?[[t("Recibido","Received"),{decimal:decimalAmount(e.received,book.currency)}]]:[]),
              ...(e.action==="close"&&e.decision==="adjusted"?[[t("Fondo revisado","Reviewed float"),{decimal:decimalAmount(e.amount-e.received,book.currency)}]]:[]),
              ...(e.reviewNote?[[t("Nota de revisión","Review note"),e.reviewNote]]:[])
            ]);
          const heading=[t("Historial de entregas y revisiones","Handovers and reviews")];
          const output=[...rows,heading,...history.flat()];
          const file=format==="pdf"?buildTablePdf(title,[
            ...rows.slice(1).map((cells,i)=>({cells,kind:cells.length===1?"section":i>=rows.length-3?"total":i%2?"stripe":"plain"})),
            {cells:heading,kind:"section"}
          ],{badge:date,groups:history}):
            buildTableXlsx(output,{name:title,columns:2,widths:[48,50],headers:[1],totals:[rows.length-1,rows.length],decimalPlaces:currencyDigits(book.currency)});
          save(file,"finansas-recepcion-"+date+"."+format);
        };
        for(const format of ["pdf","xlsx"])files.append(button(format==="pdf"?"PDF":"Excel",()=>download(format)));
        body.append(files);
      }
    }
    if(manager&&!active&&date===today)body.append(configure());
  }
  function today(){
    selectedDate=closeOnOpen=undefined;
    if(panel.open)void load();
    visit("reception");
  }
  return {open,translate,inbox,goToEntry,today,closeActions};
}
