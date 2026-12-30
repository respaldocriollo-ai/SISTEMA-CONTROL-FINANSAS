import {apiFetch} from "./diagnostic-log.js";

function element(tag, text, cls) {
  const node=document.createElement(tag);
  if (text!=null) node.textContent=text;
  if (cls) node.className=cls;
  return node;
}
function button(text, action, cls="nb-secondary") {
  const node=element("button",text,cls);
  node.type="button";
  node.onclick=action;
  return node;
}
function field(container,text,key,type,options) {
  const label=element("label"), input=element(options?"select":"input");
  if(options) for(const [value,name] of options) input.add(new Option(name,value));
  else input.type=type;
  input.dataset.helpKey=key;
  input.autocomplete="off";
  label.append(element("span",text),input);
  container.append(label);
  return input;
}
function navigate(id) {
  const link=document.querySelector('#navigation [data-target="'+id+'"]');
  if(link) return link.click();
  const target=document.getElementById(id);
  if(target.tagName==="DETAILS") target.open=true;
  target.scrollIntoView({block:"start"});
}
const normalize=text=>text.toLowerCase().normalize("NFD").replace(/\p{M}/gu,"");

export function notebookTotals(rows) {
  let visits=0,income=0n,expense=0n;
  for(const row of rows) {
    if(row.countsVisit) visits++;
    if(!row.countsMoney) continue;
    if(row.kind==="income") income+=BigInt(row.amountMinor);
    if(row.kind==="expense") expense+=BigInt(row.amountMinor);
  }
  return {visits,income,expense};
}

export function createCashNotebook({form,locale,route,formatAmount,dayInZone,hasPending,methodName}) {
  const panel=document.querySelector("#cash-notebook"), body=document.querySelector("#notebook-body");
  const receipt=document.querySelector("#saved-receipt");
  const another=form.querySelector('[data-cash-action="another"]');
  form.append(receipt);
  const t=(es,en)=>locale()==="es"?es:en;
  const money=n=>formatAmount(n,locale(),book.currency);
  const f=form.elements;
  let book,accounts=[],language,request,date,account,kind,search,status,summary,list,pager,actions;
  let rows=[],cursor,generalId,limit=25;
  const accountName=id=>accounts.find(a=>a.id===id)?.name;
  const method=key=>key==="credit_applied"?t("Saldo aplicado","Applied credit"):methodName(key)||t("Otro","Other");
  const paymentLabel=items=>items.map(p=>method(p.method)+(items.length>1?" "+money(p.amountMinor):"")).join(" + ");
  function clearReceipt() {
    if(receipt.contains(another)) {
      another.hidden=true;
      receipt.before(another);
    }
    receipt.hidden=true;
    receipt.replaceChildren();
  }
  function reset() {
    request?.abort();
    request=null;
    rows=[]; cursor=null; generalId=null; limit=25;
    body.replaceChildren();
    date=account=search=kind=status=summary=list=pager=actions=null;
  }
  function open(current,items=[]) {
    reset();
    pendingView=undefined;
    clearReceipt();
    book=current; accounts=items;
    panel.open=false;
    panel.hidden=book?.kind!=="project" || !["owner","administrator","cashier"].includes(book.role) ||
      !accounts.some(a=>a.kind==="cash");
    translate();
  }
  function translate() {
    if(language===locale())return;
    language=locale();
    panel.querySelector("summary").textContent=t("Movimientos de caja","Cash movements");
    clearReceipt();
    if(panel.open&&!panel.hidden) build({date:date?.value,accountId:account?.value});
  }
  function show(detail={}) {
    if(panel.hidden)return;
    const wasOpen=panel.open;
    navigate("cash-notebook");
    if(wasOpen) build(detail);
    else pendingView=detail;
  }
  let pendingView;
  document.addEventListener("open-cash-notebook",event=>show(event.detail));
  panel.addEventListener("toggle",()=>{
    if(panel.open&&!panel.hidden)build(pendingView);
    else reset();
    pendingView=undefined;
  });
  form.addEventListener("input",clearReceipt);
  form.addEventListener("change",clearReceipt);
  form.addEventListener("submit",clearReceipt);
  form.addEventListener("ledger-changed",()=>{
    clearReceipt();
    if(panel.open&&!panel.hidden)void load();
  });

  function saved(data) {
    if(panel.hidden)return;
    const heading=data.attendanceRecord?t("Atención registrada","Visit recorded"):
      data.kind==="expense"?t("Egreso registrado","Expense recorded"):t("Ingreso registrado","Income recorded");
    const title=element("strong","✓ "+heading);
    const details=element("span",[accountName(data.cashAccountId),accountName(data.categoryAccountId)].join(" · "));
    const total=element("b",money(data.amountMinor)+" · "+paymentLabel(data.payments));
    const view=button(t("Ver en la libreta","View in notebook"),()=>show({date:data.effectiveDate,accountId:data.cashAccountId}),"nb-primary");
    receipt.replaceChildren(title,details,total,view);
    if(data.attendanceRecord){
      if(book.role==="cashier")receipt.append(another);
      else receipt.append(button(t("Nueva atención","New visit"),()=>start("visit",data.cashAccountId)));
    }
    receipt.append(button(t("Volver a recepción","Back to reception"),()=>{
      clearReceipt();navigate("reception");
    }));
    receipt.hidden=false;
    receipt.setAttribute("aria-label",heading);
    receipt.focus({preventScroll:true});
    receipt.scrollIntoView({block:"center",behavior:"instant"});
  }

  function start(type,id) {
    // Never repurpose a draft when a shortcut is tapped.
    if(f.amount.value||f.note.value||f.reason.value||f.secondAmount.value||f.supplier.value||
      f.tender?.value||f.changeRef?.value||f.purchaseItemId?.value||f.mixed.checked) {
      navigate("entry");
      document.querySelector("#entry-status").textContent=t("Termina el movimiento en preparación antes de cambiar.","Finish the current draft before switching.");
      return;
    }
    const attending=type==="visit";
    f.kind.value=type==="expense"?"expense":"income";
    f.kind.dispatchEvent(new Event("change",{bubbles:true}));
    f.attendanceRecord.checked=attending;
    f.attendanceRecord.dispatchEvent(new Event("change",{bubbles:true}));
    f.method.value="cash";
    f.date.value=dayInZone(book.timeZone);
    const valid=[...f.cash.options].some(o=>o.value===id&&id);
    f.cash.value=valid?id:f.cash.options.length===1?f.cash.options[0].value:"";
    f.cash.dispatchEvent(new Event("change",{bubbles:true}));
    navigate("entry");
    (f.cash.value?f.category:f.cash).focus({preventScroll:true});
  }

  function build(detail={}) {
    reset();
    const today=dayInZone(book.timeZone);
    const controls=element("div",null,"nb-controls");
    date=field(controls,t("Día","Day"),"notebookDate","date");
    date.max=today;date.value=detail.date||today;
    account=field(controls,t("Caja o profesional","Account or professional"),"notebookAccount",null,[
      ["",t("Todas las autorizadas","All authorized accounts")],
      ...accounts.filter(a=>a.kind==="cash").map(a=>[a.id,a.name])]);
    if(detail.accountId && [...account.options].some(o=>o.value===detail.accountId))account.value=detail.accountId;
    const tools=element("details",null,"nb-filters");
    tools.append(element("summary",t("Buscar y filtrar","Search and filter")));
    kind=field(tools,t("Mostrar","Show"),"notebookKind",null,[
      ["",t("Todo","All")],["visit",t("Atenciones","Visits")],["income",t("Ingresos","Income")],
      ["expense",t("Egresos","Expenses")],["free",t("Sin costo","Free visits")],["prepaid",t("Pagadas antes","Prepaid")],
      ["adjusted",t("Con cambios","Adjusted")]]);
    search=field(tools,t("Buscar","Search"),"notebookSearch","search");
    search.placeholder=t("Nota, rubro o importe","Note, category or amount");
    search.maxLength=100;
    search.spellcheck=false;
    const refresh=button(t("Actualizar","Refresh"),()=>load());
    controls.append(refresh);
    status=element("div",null,"nb-status");
    status.setAttribute("role","status");
    summary=element("div",null,"nb-summary");
    actions=element("div",null,"nb-actions");
    list=element("div",null,"nb-list");
    pager=element("div",null,"nb-tools");
    body.append(controls,status,summary,tools,actions,list,pager);
    date.onchange=()=>load();
    kind.onchange=search.oninput=account.onchange=()=>{limit=25;render();};
    void load();
  }

  async function load(more=false) {
    request?.abort();
    const controller=request=new AbortController();
    if(!more) {rows=[];cursor=null;limit=25;generalId=null;}
    summary.replaceChildren();list.replaceChildren();actions.replaceChildren();pager.replaceChildren();
    if(!date.value||!date.validity.valid) {
      status.textContent=t("Elige un día hasta hoy.","Choose a date up to today.");
      return;
    }
    status.textContent=t("Consultando movimientos…","Loading movements…");
    try {
      const res=await apiFetch(route("cash-notebook",{date:date.value,...(more?{cursor}:{})}),
        {cache:"no-store",signal:AbortSignal.any([controller.signal,AbortSignal.timeout(15000)])});
      if(!res.ok)throw Error();
      const result=await res.json();
      if(request!==controller)return;
      if(!Array.isArray(result.rows))throw Error();
      if(!more)generalId=result.generalAccountId;
      rows.push(...result.rows);
      cursor=result.nextCursor;
      if(more)limit+=25;
      request=null;
      render();
    }catch{
      if(controller.signal.aborted)return;
      rows=[];cursor=null;generalId=null;
      summary.replaceChildren();list.replaceChildren();pager.replaceChildren();actions.replaceChildren();
      status.textContent=t("No se pudo verificar la libreta. Revisa la conexión y los permisos antes de repetir un cobro.",
        "Could not verify the notebook. Check your connection and permissions before trying another charge.");
    }
  }

  function render(){
    if(request||!list)return;
    const q=normalize(search.value.trim());
    const numeric=/^\d+[.,]\d+$/.test(q)?q.replace(",","."):"";
    const filtered=rows.filter(r=>{
      if(account.value && account.value!==r.accountId)return false;
      if(kind.value==="visit"?!r.attendance:kind.value==="adjusted"?r.status==="active":
        kind.value&&r.kind!==kind.value)return false;
      return !q||(numeric && money(r.amountMinor).replace(",",".").includes(numeric))||normalize([r.accountName,r.category,r.note,money(r.amountMinor),paymentLabel(r.payments)].join(" ")).includes(q);
    });
    const {visits,income,expense}=notebookTotals(filtered);
    const scope=book.role==="cashier"?t("Mis registros confirmados","My confirmed entries"):t("Registros del proyecto","Project entries");
    const filtering=!!q||!!kind.value;
    const toggle=body.querySelector(".nb-filters summary");
    toggle.textContent=t("Buscar y filtrar","Search and filter")+(filtering?t(" · Filtro activo"," · Filter applied"):"");
    status.textContent=[scope,cursor?t("Resultados parciales · carga más al final","Partial results · load more below"):"",
      hasPending()?t("Faltan movimientos por sincronizar","Pending entries not included"):""].filter(Boolean).join(" · ");
    summary.replaceChildren();
    for(const [label,value] of [[t("Atenciones","Visits"),visits],[t("Ingresos","Income"),money(income)],[t("Egresos","Expenses"),money(expense)]]) {
      const metric=element("div");
      metric.append(element("span",label),element("strong",value));
      summary.append(metric);
    }
    const general=generalId&&accountName(generalId)?generalId:null;
    const picks=accounts.filter(a=>a.kind==="cash"&&a.id!==general);
    actions.replaceChildren();
    if(date.value===dayInZone(book.timeZone)){
      if(accounts.some(a=>a.kind==="income")){
        if(picks.length)actions.append(button(t("Nueva atención","New visit"),()=>{
          const id=account.value!==general&&account.value?account.value:picks.length===1?picks[0].id:"";
          start("visit",id);
        },"nb-primary"));
        actions.append(button(t("Otro ingreso","Other income"),()=>start("income",account.value)));
      }
      if(accounts.some(a=>a.kind==="expense")){
        if(general)actions.append(button(t("Gasto general","General expense"),()=>start("expense",general)));
        actions.append(button(t("Nuevo egreso","New expense"),()=>start("expense",account.value)));
      }
    }
    list.replaceChildren();pager.replaceChildren();
    if(!filtered.length)list.append(element("p",t("Sin coincidencias en los registros consultados.","No matching entries in these results.")));
    const groups=new Map(),counts=new Map();
    for(const row of filtered)if(row.countsVisit)counts.set(row.accountId,1+(counts.get(row.accountId)||0));
    for(const r of filtered.slice(0,limit)){
      if(!groups.has(r.accountId))groups.set(r.accountId,[]);
      groups.get(r.accountId).push(r);
    }
    const clock=new Intl.DateTimeFormat(locale(),{hour:"2-digit",minute:"2-digit",timeZone:book.timeZone});
    for(const [id,items] of groups){
      const section=element("details",null,"nb-group");
      section.open=true;
      const count=counts.get(id)||0;
      const heading=element("summary",items[0].accountName);
      heading.append(element("span",id===general&&!count?t("Cuenta general del proyecto","General project account"):
        t("Atenciones","Visits")+" · "+count));
      section.append(heading);
      for(const row of items)section.append(rowCard(row,clock));
      list.append(section);
    }
    if(filtered.length>limit)pager.append(button(t("Ver más registros","Show more entries"),()=>{limit+=25;render();}));
    else if(cursor)pager.append(button(t("Cargar más del día","Load more for this day"),()=>load(true)));
    if(rows.length)pager.append(element("span",t("Solo movimientos confirmados. El efectivo del cajón se revisa en Recepción.",
      "Confirmed entries only. Check drawer cash in Reception.")));
  }

  function rowCard(r,clock){
    const item=element("article",null,"nb-row");
    const label=r.kind==="free"?t("Sin costo","Free visit"):r.kind==="prepaid"?t("Pagada antes","Prepaid"):
      r.isReversal?t("Reverso","Reversal"):r.attendance?t("Atención","Visit"):
      r.kind==="expense"?t("Egreso","Expense"):t("Otro ingreso","Other income");
    const changes={
      reversed:t("Anulado","Reversed"),refunded:t("Devuelto","Refunded"),deferred:t("Reprogramada","Rescheduled"),
      used:t("Código utilizado","Redeemed"),discarded:t("Código descartado","Dismissed"),
      corrected:t("Pago sustituido","Payment replaced"),cancelled:t("Cancelada","Cancelled")
    };
    const line=element("div",null,"nb-line");
    const sign=r.countsMoney?(r.kind==="expense"?"−":"+"):"";
    line.append(element("b",r.category),element("strong",sign+money(r.amountMinor),r.kind==="expense"?"nb-out":""));
    item.append(element("span",clock.format(r.at)+" · "+label,"nb-time"),line);
    if(changes[r.status])item.append(element("b",changes[r.status],"nb-out"));
    if(r.payments.length)item.append(element("span",paymentLabel(r.payments)));
    if(r.note?.trim())item.append(element("p",r.note,"nb-note"));
    if(r.attendance&&r.kind==="income"&&!r.isReversal){
      item.append(button(t("Revisar cobro","Review payment"),()=>{
        const detail={accountId:r.accountId,date:date.value,entryId:r.id};
        navigate("cash-activity");
        document.dispatchEvent(new CustomEvent("open-visit-adjustments",{detail}));
      },"nb-review"));
    }
    return item;
  }
  return {open,translate,saved};
}
