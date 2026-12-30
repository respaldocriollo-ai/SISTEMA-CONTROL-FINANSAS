import {apiFetch} from "./diagnostic-log.js";
import {notebookTotals} from "./cash-notebook.js";

// Do not turn unavailable, restricted or unconfirmed drawer balances into zeros.
// The opening is already included in the backend's expected cash, along with
// other operators' cash, custody, change and transfers into or out of the drawer.
export function drawerSnapshot(drawer,day) {
  if(drawer?.restricted)return {status:"restricted"};
  if(drawer?.date!==day||!Array.isArray(drawer.events)||!Array.isArray(drawer.accounts))return {status:"unknown"};
  if(!drawer.accounts.length)return {status:"setup"};
  if(drawer.active&&drawer.active!==day)return {status:"prior"};
  const start=drawer.events.find(e=>e.action==="open"),end=drawer.events.find(e=>e.action==="close");
  if(!start)return {status:drawer.active||end?"unknown":"ready"};
  if(end)return {status:"closed",opening:start.amount,cash:end.amount,changed:!!drawer.changed};
  if(drawer.active!==day||!(/^-?\d+$/).test(drawer.expected))return {status:"unknown"};
  return {status:"open",opening:start.amount,cash:drawer.expected};
}

export function confirmedDay({rows,nextCursor}) {
  return {...notebookTotals(rows),partial:!!nextCursor};
}

// Four equal intervals. Retain integer monetary precision until scaling to CSS.
export function chartScale(income,expense) {
  if(income<0n||expense<0n)return null;
  const peak=income>expense?income:expense;
  if(!peak)return 0n;
  const step=(peak+3n)/4n;
  const unit=10n**BigInt(String(step).length-1);
  return [1n,2n,5n,10n].find(n=>n*unit>=step)*unit*4n;
}

function el(tag,text,cls){
  const node=document.createElement(tag);
  if(text!=null)node.textContent=text;
  if(cls)node.className=cls;
  return node;
}
function icon(path){
  const svg=document.createElementNS("http://www.w3.org/2000/svg","svg");
  svg.setAttribute("viewBox","0 0 24 24");
  svg.setAttribute("aria-hidden","true");
  const glyph=document.createElementNS(svg.namespaceURI,"path");
  glyph.setAttribute("d",path);svg.append(glyph);
  return svg;
}
function button(text,action,cls){
  const node=el("button",text,cls);
  node.type="button";
  node.onclick=action;
  return node;
}

export function createDailyHome({locale,route,dayInZone,formatAmount,methodName,hasPending,session,drawer,reconcile}){
  const root=document.getElementById("daily-home");
  const t=(es,en)=>locale()==="es"?es:en;
  const money=value=>{
    const formatted=formatAmount(value,locale(),book.currency);
    return book.currency==="USD"?"$"+formatted.replace(/USD|[-−]/g,"").trim():formatted;
  };
  const signed=value=>(BigInt(value)<0n?"−":"")+money(BigInt(value)<0n?-BigInt(value):value);
  const active=()=>root&&book&&document.body.dataset.screen==="workspace-title";
  const visit=id=>document.querySelector('#navigation [data-target="'+id+'"]')?.click();
  const manager=()=>["owner","administrator"].includes(book.role);
  const cashier=()=>book.role==="cashier";
  const shared=()=>book.kind==="project"&&(manager()||cashier());
  let book,accounts,day,request,result,language,dirty=false,lastRead=0,receiptVersion;
  let records=[],count=7,listPartial=false;
  // Note visibility is ephemeral. Never carry it into another space, day or session.
  let conceal;
  const heading=el("div",null,"dh-heading"),title=el("h2"),stamp=el("time");
  const refresh=button("",()=>load(true),"dh-refresh");
  refresh.append(icon("M20 4v6h-6m6 0a8.5 8.5 0 1 0-.9 6"));
  title.id="dh-title";
  heading.append(title,refresh,stamp);
  const body=el("div",null,"dh-body");
  if(root){
    root.setAttribute("aria-labelledby",title.id);
    root.append(heading,body);
    document.addEventListener("visibilitychange",()=>{if(document.hidden)conceal?.();});
    window.addEventListener("pagehide",()=>conceal?.());
    document.addEventListener("screen-changed",({detail})=>{
      if(!book)return;
      if(detail.id!=="workspace-title"){
        conceal?.();
        if(["entry","cash-activity","reception","finance-contracts","fees","obligations","history-import-panel","transfer-panel"].includes(detail.id))dirty=true;
        return;
      }
      if(dirty||day!==dayInZone(book.timeZone)||(!request&&Date.now()-lastRead>60000))void load(true);
      else render();
    });
  }
  function open(current,list=[],entries=[],more=false){
    if(!root)return;
    request?.abort();
    request=result=day=receiptVersion=undefined;
    conceal=undefined;
    book=current;
    accounts=list;
    records=entries;
    listPartial=more;
    count=7;
    dirty=!!book;
    root.hidden=!book||!["cashier","owner","administrator","reader"].includes(book.role);
    body.replaceChildren();
    if(!root.hidden&&active())void load();
  }
  function update(rows,changed=true,more=false){
    if(!book||root.hidden)return;
    if(rows){records=rows;listPartial=more;}
    if(changed){
      dirty=true;
      if(active())void load();
    }else if(active()&&result)render();
  }
  function sync(receipts,force){
    if(!book||root.hidden)return;
    const version=receipts.map(r=>r.id+"-"+Number(r.reversed)).join(".");
    // selectBook already starts the first sync alongside the initial day request.
    const changed=receiptVersion!==undefined&&receiptVersion!==version;
    if(force||day!==dayInZone(book.timeZone)||changed)update();
    receiptVersion=version;
    return changed;
  }
  function translate(){
    if(language!==locale()&&active())render();
  }
  async function load(refreshList=false){
    if(!active()||root.hidden)return;
    request?.abort();
    const controller=request=new AbortController();
    const date=day=dayInZone(book.timeZone);
    dirty=false;
    result=undefined;
    count=7;
    render();
    const view=session?.();
    const get=async(name,params)=>{
      const res=await apiFetch(route(name,params),{cache:"no-store",
        signal:AbortSignal.any([controller.signal,AbortSignal.timeout(15000)]),
        headers:view?{"x-finansas-session-view":view}:{}});
      if(!res.ok)throw Error();
      return res.json();
    };
    // Cashier permissions never imply access to family metrics or the project ledger.
    // Only query this screen on entry, explicit refresh or an existing sync signal.
    const [summary,reception,journal]=await Promise.allSettled([
      cashier()?get("cash-notebook",{date}):get("summary",{from:date,to:date}),
      shared()?get("reception",{date}):null,
      refreshList&&!cashier()?get("entries",{from:date,to:date}):null
    ]);
    if(controller!==request)return;
    if(date!==dayInZone(book.timeZone))return load(true);
    let stale=false;
    if(refreshList&&!cashier()){
      records=Array.isArray(journal.value?.entries)?journal.value.entries:null;
      listPartial=!!journal.value?.nextCursor;
      // A colleague may have posted since the journal was loaded. Only refresh the
      // period if the newly confirmed rows differ, without another daily request.
      if(records && reconcile){
        try{stale=await reconcile(date,records)===false;}catch{stale=true;}
        if(controller!==request)return;
      }
    }
    request=null;
    lastRead=Date.now();
    const data=summary.status==="fulfilled"?summary.value:null;
    const cash=reception.status==="fulfilled"?reception.value:null;
    const confirmed=cashier()?Array.isArray(data?.rows):
      data?.from===date&&data.to===date&&data.currency===book.currency&&
        [data.incomeMinor,data.expenseMinor].every(value=>/^-?\d+$/.test(value));
    result={data:confirmed?data:null,cash,stale};
    render();
  }
  function comparison(income,expense){
    const chart=el("div",null,"dh-chart");
    const max=chartScale(income,expense);
    const legend=el("div",null,"dh-legend");
    const plot=el("div",null,"dh-plot");
    plot.setAttribute("aria-hidden","true");
    const axes=el("div",null,"dh-axis");
    const columns=el("div",null,"dh-columns");
    if(max){
      for(let n=4n;n>=0n;n--)axes.append(el("span",money(max*n/4n).replace(/[^0-9.,]/g,"")));
      plot.append(axes,columns);
      chart.append(plot);
      if(money(max).length>11)plot.classList.add("dh-compact");
    }else chart.append(el("span",max===null?t("Hay ajustes negativos","Negative adjustments"):
      t("Sin importes hoy","No amounts today"),"dh-empty"));
    for(const [value,label,cls] of [[income,t("Ingresos","Income"),"dh-in"],[expense,t("Gastos","Expenses"),"dh-out"]]){
      const item=el("div",null,cls);
      item.append(el("span",label),el("strong",signed(value)));
      legend.append(item);
      if(!max)continue;
      const column=el("div",null,cls),bar=el("div",null,"dh-bar");
      bar.style.height=Number(value*10000n/max)/100+"%";
      if(money(value).length<8)bar.append(el("b",money(value)));
      column.append(bar,el("span",label));
      columns.append(column);
    }
    chart.append(legend);
    return chart;
  }
  function render(){
    if(!root||root.hidden||!book||!day)return;
    language=locale();
    title.textContent=cashier()?t("Mi jornada","My shift"):t("Resumen de hoy","Today’s overview");
    const label=t("Actualizar el día","Refresh today");
    refresh.title=label;
    refresh.setAttribute("aria-label",label);
    refresh.disabled=!!request;
    stamp.dateTime=day;
    stamp.textContent=new Intl.DateTimeFormat(locale(),{day:"numeric",month:"short",year:"numeric",timeZone:"UTC"}).format(new Date(day));
    conceal=undefined;
    body.replaceChildren();
    if(!result){
      const waiting=el("p",t("Consultando el día…","Loading today…"));
      waiting.setAttribute("role","status");
      body.append(waiting);
      return;
    }
    const {data,cash}=result;
    const card=el("section",null,"dh-card");
    body.append(card);
    const info=shared()?drawerSnapshot(cash,day):null;
    const stats=data&&(cashier()?confirmedDay(data):{income:BigInt(data.incomeMinor),expense:BigInt(data.expenseMinor)});
    if(cashier())drawerDetails(card,info,stats);
    else if(stats){
      const total=el("div",null,"dh-balance");
      total.append(el("span",t("Resultado del día","Net today")),el("strong",signed(stats.income-stats.expense)));
      if(manager()&&book.kind==="project"&&/^-?\d+$/.test(data.fees?.adjusted))
        total.append(el("span",t("Con honorarios aprobados · ","With approved fees · ")+signed(data.fees.adjusted)));
      card.append(total);
    }
    if(hasPending())card.append(el("p",t("Aún hay registros por sincronizar.","Some entries are awaiting sync."),"dh-warning"));
    if(stats){
      if(stats.partial)card.append(el("p",t("Resultados parciales. Solo se muestran los 100 registros más recientes. Consulta la libreta completa.",
        "Partial results. Only the latest 100 entries are shown. Open the full notebook."),"dh-warning"));
      if(cashier())card.append(el("span",t("Mis registros de hoy","My entries today"),"dh-scope"));
      card.append(comparison(stats.income,stats.expense));
    }else card.append(el("p",t("No se pudo verificar el día. Revisa la conexión y pulsa Actualizar.",
      "Unable to verify today’s entries. Check your connection and refresh."),"dh-warning"));
    if(!cashier()&&info)drawerDetails(card,info);
    actions(card,info,cash);
    if(data)body.append(activity(data));
  }
  function drawerDetails(card,info,stats){
    const labels={
      open:t("Caja abierta","Drawer open"),closed:t("Caja cerrada","Drawer closed"),
      ready:t("Sin apertura","Not opened yet"),prior:t("Turno anterior abierto","Earlier shift open"),
      setup:t("Caja sin configurar","Drawer not set up"),restricted:t("Acceso limitado a caja","Drawer access limited"),
      unknown:t("Caja sin verificar","Drawer not verified")
    };
    const bar=el("div",null,"dh-drawer");
    const link=button("",()=>drawer.today(),"dh-link");
    link.append(icon("M3 20h18l-2-11H5L3 20Zm3-6h12M8 17h2m4 0h2M9 9V5m-3 0h12V2H6v3Z"),
      el("span",labels[info.status]),el("span","›"));
    bar.append(link);
    if(stats){
      const plural=stats.visits===1?t("atención","visit"):t("atenciones","visits");
      bar.append(el("span",stats.visits+(stats.partial?"+ ":" ")+plural,"dh-count"));
    }
    card.append(bar);
    if(info.cash!==undefined){
      const values=el("div",null,"dh-values");
      for(const [label,value] of [[info.status==="closed"?t("Contado al cierre","Counted at close"):t("Efectivo esperado","Expected cash"),info.cash],
        [t("Apertura","Opening"),info.opening]]){
        const cell=el("div");
        cell.append(el("span",label),el("strong",signed(value)));
        values.append(cell);
      }
      card.append(values);
      if(info.changed)card.append(el("p",t("Hay cambios posteriores al cierre. Revisa Recepción.","Entries changed after closing. Review Reception."),"dh-warning"));
    }
  }
  function actions(card,info,cash){
    const row=el("div",null,"dh-actions");
    const can=key=>accounts.some(account=>account.kind===key);
    if(cashier()){
      if(info.status==="open"){
        if(can("income")&&cash.accounts.length>1)row.append(button(t("+ Cobrar atención","+ Record visit"),()=>drawer.goToEntry(false,cash)));
        if(can("expense"))row.append(button(t("− Gasto general","− General expense"),()=>drawer.goToEntry(true,cash),"dh-expense"));
      }else if(info.status==="ready"){
        row.append(button(t("Abrir caja","Open drawer"),()=>drawer.today()));
      }
      if(!row.childElementCount)row.append(button(t("Ir a Recepción","Go to Reception"),()=>drawer.today()));
    }else{
      if(manager()){
        if(can("cash")&&(can("income")||can("expense")))row.append(button(t("+ Registrar","+ Record"),()=>visit("entry")));
        else row.append(button(t("Crear cuentas y rubros","Set up accounts"),()=>visit("catalog-panel")));
      }
      row.append(button(t("Ver período","View period"),()=>visit("overview"),"dh-alternate"));
    }
    card.append(row);
    if(info?.status==="open")card.append(drawer.closeActions(cash));
  }
  function movementDetail(row,note,name,paymentName){
    const panel=el("div",null,"dh-detail");
    const memo=el("div",null,"dh-memo");
    memo.append(el("strong",t("Nota","Note")),el("p",note||t("Sin nota registrada","No note recorded")));
    const fields=el("dl");
    function field(label,value){
      if(value)fields.append(el("dt",label),el("dd",value));
    }
    const date=new Intl.DateTimeFormat(locale(),{dateStyle:"medium",timeZone:"UTC"});
    const when=new Intl.DateTimeFormat(locale(),{dateStyle:"medium",timeStyle:"short",timeZone:book.timeZone});
    field(t("Fecha del movimiento","Transaction date"),date.format(new Date(row.effectiveDate??day)));
    field(t("Registro","Recorded"),when.format(row.at??row.createdAt));
    field(t("Registrado por","Recorded by"),cashier()?t("Tú","You"):manager()?row.recordedBy:null);
    field(t("Proveedor","Supplier"),row.supplierName);
    for(const line of row.payments??[]){
      const account=line.accountId&&line.accountId!==row.cashAccountId?name(line.accountId):null;
      field([paymentName(line),account].filter(Boolean).join(" · "),money(line.amountMinor));
    }
    field(t("Motivo del reverso","Reason for reversal"),row.reversalReason);
    field(t("Registro tardío","Late entry"),row.lateReason);
    panel.append(memo,fields);
    return panel;
  }
  function activity(data,previews=false){
    const block=el("section",null,"dh-journal"),head=el("div",null,"dh-section");
    head.append(el("h3",t("Movimientos de hoy","Today’s entries")));
    const notebook=cashier()&&document.getElementById("cash-notebook")?.hidden===false;
    if(notebook||(!cashier()&&records?.length&&!result.stale))head.append(button(t("Ver todos ›","View all ›"),()=>visit(notebook?"cash-notebook":"entries"),"dh-link"));
    block.append(head);
    if(result.stale)block.append(el("p",t("El diario del período aún no se ha actualizado. Termina cualquier edición y pulsa Actualizar.",
      "The period journal is not up to date. Finish any edits and refresh."),"dh-warning"));
    if(!cashier()&&!records){
      block.append(el("p",t("No se pudo actualizar la lista.","Could not refresh the list."),"dh-warning"));
      return block;
    }
    const list=el("ol");
    const clock=new Intl.DateTimeFormat(locale(),{hour:"2-digit",minute:"2-digit",hourCycle:"h23",timeZone:book.timeZone});
    const rows=cashier()?data.rows:records.filter(row=>row.effectiveDate===day).sort((a,b)=>b.createdAt-a.createdAt);
    if(!rows.length){
      block.append(el("p",t("Sin movimientos de diario para hoy.","No journal entries today."),"dh-empty"));
      return block;
    }
    if(!cashier()&&!result.stale&&listPartial&&rows.length===records.length)block.append(el("p",t("Hay más movimientos en el diario. Pulsa Ver todos para consultarlos.",
      "More entries are available in the journal. Tap View all to see them."),"dh-warning"));
    const name=id=>accounts.find(a=>a.id===id)?.name;
    const paymentName=line=>line.method==="credit_applied"?t("Saldo aplicado","Applied credit"):methodName(line.method);
    const cards=[];
    const toggle=button("",()=>setPreviews(!previews),"dh-toggle");
    let expanded;
    function updateHint({control,hint,note}){
      const open=expanded?.control===control;
      hint.classList.toggle("dh-preview",!!note&&previews&&!open);
      hint.textContent=open?t("Cerrar detalle","Close details"):
        !note?t("Ver detalle","View details"):previews?note:t("Ver nota","View note");
    }
    function closeDetail(){
      if(!expanded)return;
      expanded.control.setAttribute("aria-expanded","false");
      expanded.panel.remove();
      const previous=expanded;
      expanded=undefined;
      updateHint(previous);
    }
    function setPreviews(show){
      previews=show;
      if(!show)closeDetail();
      toggle.replaceChildren(icon(show?"M3 3l18 18M9 5.5q1.5-.5 3-.5 6 0 10 7l-2 3M5 6.5 2 12q4 7 10 7 3 0 5-1.5M9 9a4 4 0 0 0 6 6":
        "M2 12Q6 5 12 5t10 7q-4 7-10 7T2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0"),document.createTextNode(
        show?t("Ocultar notas","Hide notes"):t("Mostrar notas","Show notes")));
      for(const card of cards)updateHint(card);
    }
    conceal=()=>setPreviews(false);
    for(const row of rows.slice(0,count)){
      const item=el("li");
      const note=row.note?.trim()||"";
      const control=button("",()=>{
        const wasOpen=expanded?.control===control;
        closeDetail();
        if(wasOpen)return;
        const panel=movementDetail(row,note,name,paymentName);
        item.append(panel);
        control.setAttribute("aria-expanded","true");
        expanded={control,panel,hint,note};
        updateHint(expanded);
        // Reveal the note even when the tapped card was just above the mobile menu.
        const tall=item.offsetHeight>window.innerHeight-120;
        item.scrollIntoView({block:tall?"start":"nearest",behavior:"instant"});
      },"dh-movement");
      control.setAttribute("aria-expanded","false");
      const time=el("time",clock.format(row.at??row.createdAt));
      const category=row.category??name(row.categoryAccountId)??t("Movimiento","Transaction");
      const method=(row.payments??[]).map(paymentName).filter(Boolean).join(" + ");
      const kind=row.isReversal||row.reversalOfEntryId?t("Reverso","Reversal"):
        row.reversedByEntryId?t("Reversado","Reversed"):
        row.kind==="free"?t("Sin cobro","Free visit"):row.kind==="prepaid"?t("Pagada antes","Prepaid"):
        row.kind==="expense"?t("Gasto","Expense"):row.attendance||row.attendanceRecord?t("Atención","Visit"):t("Ingreso","Income");
      const status=({reversed:t("Anulado","Reversed"),refunded:t("Devuelto","Refunded"),deferred:t("Reprogramada","Rescheduled"),
        used:t("Código usado","Redeemed"),discarded:t("Descartado","Dismissed"),corrected:t("Sustituido","Replaced"),
        cancelled:t("Cancelada","Cancelled")})[row.status];
      const meta=[row.accountName??name(row.cashAccountId),status||kind,method].filter(Boolean).join(" · ");
      const debit=row.kind==="expense";
      const sign=row.countsMoney===false?"":debit?"−":"+";
      const amount=el("b",sign+money(row.amountMinor),debit?"dh-out":"dh-in");
      const hint=el("span",t("Ver detalle","View details"),"dh-hint");
      cards.push({control,hint,note});
      control.append(time,el("strong",category),amount,el("span",meta,"dh-meta"),hint,icon("M6 9l6 6 6-6"));
      item.append(control);
      list.append(item);
    }
    if(cards.some(card=>card.note)){
      block.append(toggle);
      setPreviews(previews);
    }
    list.addEventListener("keydown",event=>{
      if(event.key==="Escape"&&expanded){
        event.stopPropagation();
        expanded.control.focus();
        closeDetail();
      }
    });
    block.append(list);
    if(rows.length>count)block.append(button(t("Mostrar más","Show more"),()=>{
      const index=count;
      count+=10;
      const next=activity(data,previews);
      block.replaceWith(next);
      const first=next.querySelectorAll("li")[index];
      first.querySelector("button").focus();
    },"dh-link"));
    return block;
  }
  return {open,update,sync,translate};
}
