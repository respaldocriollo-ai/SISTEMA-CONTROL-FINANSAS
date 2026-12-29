import {supplierDirectory} from "./supplier-directory.js";
import {renderTrend} from "./calendar-trend.js";
import {createCalendarExport} from "./calendar-export.js";
import { apiFetch as fetch } from "./diagnostic-log.js";
const labels = {
  es: {
    listView:"Lista de días con texto grande", notes:"Anotaciones", quiet:"Sin actividad",
    keys:"Usa las flechas para moverte por el mes y pulsa Intro para consultar un día.",
    pending: "Recordatorios y vencimientos pendientes", firstTen: "Primeros 10 por fecha",
    calendar: "Calendario financiero", month: "Mes", today: "Hoy", previous: "Mes anterior", next: "Mes siguiente",
    payable:"Por pagar", receivable:"Por cobrar", outstanding:"Vencimientos abiertos",
    legend:"El rombo marca vencimientos abiertos, el punto indica ingresos o gastos y la flecha doble señala movimientos de financiación. El lápiz cuenta anotaciones.",
    finance:"Financiación en caja y bancos", incoming:"Entradas", outgoing:"Salidas", change:"Variación de fondos",
    financeNote:"Estos importes incluyen capital y pueden incluir intereses y comisiones ya reflejados en el resultado. No sumes ambos totales.",
    methods:"Desglose por método", cash:"Efectivo", deposit:"Depósito", transfer:"Transferencia",
    income: "Ingresos", expense: "Gastos", net: "Neto", detail: "Ver ingresos y gastos del día", type: "Tipo",
    note: "Nota", reminder: "Recordatorio", due: "Vencimiento", description: "Descripción",
    noPost: "Guardar o completar una anotación no registra pagos ni modifica el saldo.",
    save: "Guardar anotación", complete: "Marcar como atendido", completed: "Atendido", overdue: "Vencido",
    empty: "Sin anotaciones este día.", suppliers: "Proveedores", name: "Nombre del proveedor", add: "Añadir proveedor",
    archiveHint: "Al archivar un proveedor dejará de aparecer en nuevos gastos. Los registros anteriores conservan el nombre original.",
    supplier: "Proveedor del gasto", none: "Sin proveedor", filter: "Buscar proveedor", rename: "Renombrar", saveName: "Guardar nombre", cancel: "Cancelar",
    archive: "Archivar", restore: "Reactivar", archived: "Archivado", noMatches: "Sin proveedores para mostrar.",
    error: "No se pudo completar la operación. Inténtalo de nuevo.", loading: "Consultando…",
    conflict: "Revisa si el nombre ya existe, si se alcanzó el límite de 500 proveedores o si otra persona modificó el registro.",
    limit: "No se pudo añadir la nota. Revisa los datos y el límite de 200 anotaciones por mes.",
    saved: "Guardado.", required: "Escribe un texto válido.", retry: "Reintentar", movements: "Movimientos de ingresos y gastos",
  },
  en: {
    listView:"Large-text day list", notes:"Notes", quiet:"No activity",
    keys:"Use the arrow keys to move within this month and press Enter to review a day.",
    pending: "Open reminders and due dates", firstTen: "First 10 by date",
    calendar: "Financial calendar", month: "Month", today: "Today", previous: "Previous month", next: "Next month",
    payable:"Payable", receivable:"Receivable", outstanding:"Open due dates",
    legend:"A diamond marks open due dates, a dot marks income or expenses and a double arrow marks financing flows. The pencil counts notes.",
    finance:"Financing in cash and bank accounts",incoming:"Inflows",outgoing:"Outflows",change:"Net cash change",
    financeNote:"These amounts include principal and may include interest and fees already reflected in net results. Do not add the totals together.",
    methods:"Breakdown by method",cash:"Cash",deposit:"Deposit",transfer:"Transfer",
    income: "Income", expense: "Expenses", net: "Net", detail: "View daily income and expenses", type: "Type",
    note: "Note", reminder: "Reminder", due: "Due date", description: "Description",
    noPost: "Saving or completing a note does not post a payment or change your balance.",
    save: "Save note", complete: "Mark as handled", completed: "Handled", overdue: "Overdue",
    empty: "No notes for this day.", suppliers: "Suppliers", name: "Supplier name", add: "Add supplier",
    archiveHint: "Archived suppliers cannot be selected for new expenses. Existing records retain the original name.",
    supplier: "Expense supplier", none: "No supplier", filter: "Find supplier", rename: "Rename", saveName: "Save name", cancel: "Cancel",
    archive: "Archive", restore: "Restore", archived: "Archived", noMatches: "No suppliers to show.",
    error: "Could not complete the operation. Please try again.", loading: "Loading…",
    conflict: "Check for a duplicate name, a concurrent change or the 500 supplier limit.",
    limit: "Could not add this note. Check the input and the limit of 200 notes per month.",
    saved: "Saved.", required: "Enter valid text.", retry: "Retry", movements: "Income and expense transactions",
  },
};

const iso = date => date.toISOString().slice(0,10);
const dayMs = 86400000;
export function calendarDates(month) {
  if (!/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(month)) throw Error("INVALID_MONTH");
  const first = new Date(month+"-01T00:00:00Z");
  const last = new Date(first);
  last.setUTCMonth(last.getUTCMonth()+1,0);
  return {offset:(first.getUTCDay()+6)%7, dates:Array.from({length:last.getUTCDate()},
    (_,index)=>iso(new Date(+first+index*dayMs)))};
}

function element(tag,text) {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}

export function createAgenda(locale, formatAmount, route, openReport) {
  const get = id => document.getElementById(id);
  const calendar = get("money-calendar"), month = get("calendar-month"), form = get("calendar-add");
  const finance=element("section","");
  finance.id="calendar-finance";
  finance.hidden=true;
  finance.setAttribute("aria-labelledby","calendar-finance-title");
  get("calendar-totals").after(finance);
  const supplierPanel = get("suppliers-panel"), addSupplier = get("supplier-add");
  const picker = get("entry").elements.supplier;
  const filter = get("supplier-filter");
  let book, today, selected, data, suppliers = [], pendingNote;
  let dateVersion = 0, supplierVersion = 0, language;
  let noteStatus, supplierStatus;
  let noteBusy = false, supplierBusy = false;
  const directory=supplierDirectory({entry:get("entry"),panel:supplierPanel,call,route,locale,formatAmount,
    reload:loadSuppliers,current:()=>book});
  const exportMonth=createCalendarExport(calendar,month,locale,()=>({book,data,busy:noteBusy}));
  const words = () => labels[locale()];
  const allowed = () => book && book.role !== "cashier";
  const canEdit = () => ["administrator","owner"].includes(book?.role);
  const displayDate = date => new Intl.DateTimeFormat(locale(),{dateStyle:"long", timeZone:"UTC"}).format(new Date(date));

  function button(label,action) {
    const result = element("button",label);
    result.type = "button";
    result.addEventListener("click",action);
    return result;
  }

  const grid = get("calendar-grid");
  const large = button("",()=>{
    const list = grid.classList.toggle("day-list");
    large.setAttribute("aria-pressed",String(list));
    calendar.querySelector('[data-agenda="legend"]').hidden = list;
  });
  large.id = "calendar-list-mode";
  large.setAttribute("aria-controls",grid.id);
  large.setAttribute("aria-pressed","false");
  const keys = element("p","");
  keys.id = "calendar-keys";
  grid.setAttribute("role","group");
  grid.setAttribute("aria-describedby",keys.id);
  const trend = element("section","");
  trend.id = "calendar-trend";
  trend.hidden = true;
  grid.before(trend,large,keys);
  // One tab stop for the month. Browsing dates must not change the report or a draft note.
  grid.addEventListener("keydown",event=>{
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const cells = [...grid.querySelectorAll("button")];
    const index = cells.indexOf(event.target);
    if(index<0) return;
    const step = grid.classList.contains("day-list") ? 1 : 7;
    const jumps = new Map([["ArrowLeft",-1],["ArrowRight",1],["ArrowUp",-step],["ArrowDown",step],
      ["Home",-index],["End",cells.length-1-index]]);
    if(!jumps.has(event.key)) return;
    event.preventDefault();
    const next = cells[index+jumps.get(event.key)];
    if (!next) return;
    cells[index].tabIndex = -1;
    next.tabIndex = 0;
    next.focus();
  });

  async function call(path, extra, method="GET", body, key) {
    const response = await fetch(route(path,extra), {method,headers:body ? {
      "content-type":"application/json", ...(key ? {"idempotency-key":key} : {}),
    } : {},body:body ? JSON.stringify(body) : undefined});
    if (!response.ok) throw Object.assign(Error("AGENDA_REQUEST"),{status:response.status});
    return response.json();
  }

  function showFinance(rows) {
    finance.replaceChildren();
    finance.hidden=!rows?.length;
    if(finance.hidden) return;
    const w=words(),amount=value=>formatAmount(String(value),locale(),book.currency);
    const heading=element("h4",w.finance);
    heading.id="calendar-finance-title";
    const totals=element("div","");
    totals.className="totals";
    const methods=element("details","");
    const list=element("ul","");
    let incoming=0n,outgoing=0n;
    for(const row of rows) {
      incoming+=BigInt(row.incomingMinor);
      outgoing+=BigInt(row.outgoingMinor);
      list.append(element("li",[w[row.method],w.incoming+" "+amount(row.incomingMinor),
        w.outgoing+" "+amount(row.outgoingMinor)].join(" · ")));
    }
    for(const [key,value] of [["incoming",incoming],["outgoing",outgoing],["change",incoming-outgoing]]) {
      const item=element("p",w[key]);
      item.dataset.flow=key;
      item.append(element("strong",amount(value)));
      totals.append(item);
    }
    methods.append(element("summary",w.methods),list);
    finance.append(heading,totals,element("p",w.financeNote),methods);
  }

  function renderDay() {
    const w = words();
    const status = get("calendar-status");
    status.textContent = w[noteStatus] ?? "";
    if (noteStatus === "error") status.append(button(w.retry,()=>loadMonth()));
    get("calendar-content").hidden = !data;
    if (!data) {
      trend.hidden = true;
      trend.replaceChildren();
      exportMonth();
      showFinance([]);
      for (const control of [month,get("previous-month"),get("next-month"),get("calendar-today")]) control.disabled = false;
      return;
    }
    const agenda = get("calendar-pending");
    agenda.hidden = !data.pending.length;
    const overdueCount = data.pending.filter(item=>item.date<today).length;
    agenda.querySelector("summary").textContent = w.pending+" · "+(data.hasMore ? w.firstTen : data.pending.length)+
      (overdueCount ? " · "+w.overdue+" ("+overdueCount+(data.hasMore && overdueCount===10 ? "+" : "")+")" : "");
    agenda.querySelector("ul").replaceChildren(...data.pending.map(item=>{
      const li = document.createElement("li");
      li.append(button(displayDate(item.date),()=>{
        agenda.open = false;
        choose(item.date);
      }),element("span",w[item.kind]+" · "+item.body));
      return li;
    }));
    grid.setAttribute("aria-label",new Intl.DateTimeFormat(locale(),{month:"long",year:"numeric",timeZone:"UTC"})
      .format(new Date(data.month+"-01T00:00:00Z")));
    large.textContent = w.listView;
    keys.textContent = w.keys;
    grid.replaceChildren();
    const week = new Intl.DateTimeFormat(locale(),{weekday:"short",timeZone:"UTC"});
    for (let i=0;i<7;i++) grid.append(element("span",week.format(new Date(Date.UTC(2024,0,1+i)))));
    const {dates,offset} = calendarDates(data.month);
    renderTrend(trend,data,book,dates,today,locale(),formatAmount);
    const byDay = new Map(data.days.map(row=>[row.date,row]));
    const byDue = new Map((data.dues ?? []).map(row=>[row.date,row]));
    const byCash=new Map();
    for(const row of data.financeCash??[]) {
      if(!byCash.has(row.date)) byCash.set(row.date,[]);
      byCash.get(row.date).push(row);
    }
    const notes = new Map();
    for (const note of data.notes) {
      if (!notes.has(note.date)) notes.set(note.date,[]);
      notes.get(note.date).push(note);
    }
    const full = new Intl.DateTimeFormat(locale(),{dateStyle:"full",timeZone:"UTC"});
    for (const [index,date] of dates.entries()) {
      const row = byDay.get(date);
      const count = notes.get(date)?.length ?? 0;
      const cell = button(String(index+1),()=>{
        if (noteBusy) return;
        selected = date;
        noteStatus = undefined;
        renderDay();
        get("calendar-date").focus();
      });
      cell.tabIndex = date===selected ? 0 : -1;
      if (!index) cell.style.gridColumnStart = String(offset+1);
      cell.setAttribute("aria-pressed",String(date===selected));
      if (date===today) cell.setAttribute("aria-current","date");
      const dueCount = byDue.get(date)?.count ?? 0;
      const cashCount=byCash.get(date)?.reduce((n,item)=>n+item.movements,0)??0;
      const dayLabel = full.format(new Date(date));
      const activity = [dueCount && w.outstanding+": "+dueCount,row?.movements && w.movements+": "+row.movements,
        cashCount && w.finance+": "+cashCount,count && w.notes+": "+count].filter(Boolean).join(" · ") || w.quiet;
      const label = (date===today ? w.today+" · " : "") + dayLabel;
      cell.setAttribute("aria-label",label+", "+activity);
      const text = element("span",label);
      text.append(element("span",activity));
      cell.replaceChildren(element("b",String(index+1)),text);
      const marks=element("small","");
      for(const mark of [dueCount?"◆":"",row?"●":"",cashCount?"↕":"",count?"✎"+count:""]) {
        if(mark) marks.append(document.createElement("wbr"),mark);
      }
      cell.append(marks);
      grid.append(cell);
    }
    get("calendar-date").textContent = displayDate(selected);
    get("calendar-date").tabIndex = -1;
    const day = byDay.get(selected);
    const income = day?.incomeMinor ?? "0", expense = day?.expenseMinor ?? "0";
    get("calendar-totals").replaceChildren(...[[w.income,income],[w.expense,expense],[w.net,String(BigInt(income)-BigInt(expense))]]
      .map(([label,amount])=>{
        const block = element("p",label);
        block.append(element("strong",formatAmount(amount,locale(),book.currency)));
        return block;
      }));
    const due = byDue.get(selected);
    if (due) {
      for (const [label,amount] of [[w.payable,due.payableMinor],[w.receivable,due.receivableMinor]]) {
        if (amount==="0") continue;
        const block=element("p",label);
        block.append(element("strong",formatAmount(amount,locale(),book.currency)));
        get("calendar-totals").append(block);
      }
    }
    showFinance(byCash.get(selected));
    get("calendar-report").hidden = !day;
    const list = get("calendar-notes");
    list.replaceChildren();
    for (const item of notes.get(selected) ?? []) {
      const li = document.createElement("li");
      const pending = item.kind!=="note" && !item.completedAt;
      const state = item.completedAt ? w.completed : pending && selected<today ? w.overdue : "";
      li.append(element("strong",[w[item.kind],state].filter(Boolean).join(" · ")),element("p",item.body));
      if (pending && canEdit()) li.append(button(w.complete,()=>saveNote(item.id)));
      list.append(li);
    }
    if (!list.children.length) list.append(element("li",w.empty));
    form.hidden = !canEdit();
    for (const control of calendar.querySelectorAll("button,input,select,textarea")) control.disabled = noteBusy;
    exportMonth();
    get("previous-month").disabled = noteBusy || month.value==="1000-01";
    get("next-month").disabled = noteBusy || month.value==="9999-12";
  }

  async function loadMonth(after) {
    if (!allowed()) return;
    const version = ++dateVersion;
    const period = month.value;
    noteStatus = "loading";
    data = undefined;
    renderDay();
    try {
      calendarDates(period);
      const result = await call("calendar",{month:period});
      if (dateVersion!==version) return;
      if (result.month!==period || result.currency!==book.currency) throw Error("INVALID_CALENDAR");
      data = result;
      noteStatus = after;
    } catch {
      if (dateVersion===version) noteStatus = "error";
    }
    if (dateVersion===version) renderDay();
  }

  async function saveNote(id) {
    if (noteBusy || !canEdit() || !data) return;
    const opened = book;
    const payload = {date:selected,kind:form.elements.kind.value,body:form.elements.body.value.trim()};
    if (!id && !payload.body) {
      noteStatus = "required";
      renderDay();
      return;
    }
    if (!id && pendingNote?.payload!==JSON.stringify(payload)) {
      pendingNote = {payload:JSON.stringify(payload),key:crypto.randomUUID()};
    }
    noteBusy = true;
    renderDay();
    try {
      if (id) await call("notes/"+encodeURIComponent(id),{},"PATCH",{completed:true});
      else await call("notes",{},"POST",payload,pendingNote.key);
      if (opened!==book) return;
      if (!id) {
        pendingNote = undefined;
        form.reset();
      }
      noteBusy = false;
      await loadMonth("saved");
    } catch (error) {
      if (opened!==book) return;
      noteBusy = false;
      noteStatus = error.status===409 ? "limit" : "error";
      renderDay();
    }
  }

  function renderSuppliers() {
    const w = words();
    const previous = picker.value;
    const active = suppliers.filter(item=>!item.archivedAt);
    picker.replaceChildren(new Option(w.none,""),...active.map(item=>new Option(item.name,item.id)));
    if (active.some(item=>item.id===previous)) picker.value = previous;
    const status = get("supplier-status");
    status.textContent = w[supplierStatus] ?? "";
    if (supplierStatus==="error") status.append(button(w.retry,()=>loadSuppliers()));
    const list = get("supplier-list");
    list.replaceChildren();
    const search = filter.value.trim().toLowerCase();
    for (const supplier of suppliers.filter(item=>item.name.toLowerCase().includes(search))) {
      const item = document.createElement("li");
      item.append(element("strong",supplier.name + (supplier.archivedAt ? " · "+w.archived : "")));
      if (canEdit()) {
        const actions = document.createElement("div");
        actions.className = "supplier-actions";
        actions.append(button(w.rename,()=>{
          directory.dismiss();
          const input = document.createElement("input");
          input.value = supplier.name;
          input.maxLength = 120;
          input.setAttribute("aria-label",w.name);
          actions.replaceChildren(input,button(w.saveName,()=>saveSupplier(supplier,{name:input.value.trim()})),
            button(w.cancel,renderSuppliers));
          input.focus();
        }),button(supplier.archivedAt ? w.restore : w.archive,
          ()=>saveSupplier(supplier,{archived:!supplier.archivedAt})));
        if(!supplier.archivedAt)directory.profile(supplier,actions);
        item.append(actions);
      }
      list.append(item);
    }
    if (!list.children.length && !supplierStatus) list.append(element("li",w.noMatches));
    addSupplier.hidden = !canEdit();
    for (const node of supplierPanel.querySelectorAll("button,input")) node.disabled = supplierBusy;
  }
  async function loadSuppliers(after) {
    if (!allowed()) return;
    const version = ++supplierVersion;
    try {
      const result = await call("suppliers",{});
      if (version!==supplierVersion) return;
      suppliers = result.suppliers;
      supplierStatus = after;
    } catch {
      if (version!==supplierVersion) return;
      supplierStatus = "error";
    }
    renderSuppliers();
  }
  async function saveSupplier(item,patch) {
    if (!canEdit() || supplierBusy) return;
    if ("name" in patch && !patch.name) {
      supplierStatus = "required";
      renderSuppliers();
      return;
    }
    const opened = book;
    directory.dismiss();
    supplierBusy = true;
    renderSuppliers();
    try {
      if (item) await call("suppliers/"+encodeURIComponent(item.id),{},"PATCH",{revision:item.revision,...patch});
      else await call("suppliers",{},"POST",patch);
      if (opened!==book) return;
      if (!item) addSupplier.reset();
      filter.value = "";
      supplierBusy = false;
      await loadSuppliers("saved");
    } catch (error) {
      if (opened!==book) return;
      supplierBusy = false;
      if (error.status===409) await loadSuppliers("conflict");
      else {
        supplierStatus = "error";
        renderSuppliers();
      }
    }
  }

  function choose(date) {
    selected = date;
    month.value = date.slice(0,7);
    void loadMonth();
  }
  function shift(amount) {
    const day = new Date((month.value || today.slice(0,7))+"-01T00:00:00Z");
    if (!Number.isFinite(+day)) return choose(today);
    day.setUTCMonth(day.getUTCMonth()+amount);
    if (day.getUTCFullYear()>=1000 && day.getUTCFullYear()<=9999) choose(iso(day));
  }
  calendar.addEventListener("toggle",()=>{
    if (calendar.open && allowed() && !data) void loadMonth();
  });
  get("previous-month").addEventListener("click",()=>shift(-1));
  get("next-month").addEventListener("click",()=>shift(1));
  get("calendar-today").addEventListener("click",()=>choose(today));
  get("calendar-report").addEventListener("click",()=>openReport(selected));
  month.addEventListener("input",exportMonth);
  month.addEventListener("change",()=>choose(month.value ? month.value+"-01" : today));
  form.addEventListener("submit",event=>{event.preventDefault();void saveNote();});
  filter.addEventListener("input",renderSuppliers);
  addSupplier.addEventListener("submit",event=>{
    event.preventDefault();
    void saveSupplier(null,{name:addSupplier.elements.supplierName.value.trim()});
  });

  function render() {
    get("supplier-picker").hidden = !canEdit() || get("entry").elements.kind.value!=="expense";
    directory.render(canEdit(),!get("supplier-picker").hidden,language!==locale());
    if (language===locale()) return;
    language = locale();
    const w = words();
    for (const node of document.querySelectorAll("[data-agenda]")) node.textContent = w[node.dataset.agenda];
    get("previous-month").setAttribute("aria-label",w.previous);
    get("next-month").setAttribute("aria-label",w.next);
    renderDay();
    renderSuppliers();
  }
  return {
    render,
    open(next,localDate) {
      ++dateVersion;
      ++supplierVersion;
      book = next;
      today = selected = localDate;
      data = pendingNote = supplierStatus = noteStatus = language = undefined;
      noteBusy = supplierBusy = false;
      suppliers = [];
      filter.value = "";
      month.value = today?.slice(0,7) ?? "";
      form.reset();
      addSupplier.reset();
      calendar.open = supplierPanel.open = get("calendar-pending").open = false;
      get("calendar-pending").querySelector("ul").replaceChildren();
      get("calendar-pending").querySelector("summary").textContent = "";
      calendar.hidden = supplierPanel.hidden = !allowed();
      for (const id of ["calendar-grid","calendar-totals","calendar-notes","calendar-date"]) get(id).replaceChildren();
      render();
      if (allowed()) void loadSuppliers();
    },
    refresh() {
      if (!allowed()) return;
      if (calendar.open) void loadMonth();
      else { ++dateVersion; data = noteStatus = undefined; renderDay(); }
    },
  };
}
