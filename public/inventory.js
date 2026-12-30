import { apiFetch as fetch } from "./diagnostic-log.js";
import { buildTablePdf, buildTableXlsx, printablePdfText, decimalAmount, save as saveFile } from "./report-export.js";

const copy = {
  es:{
    title:"Inventario", help:"Controla cantidades físicas con hasta tres decimales. Para compras ya pagadas y recibidas usa Egreso → Compra con entrada a inventario. Evita duplicar la entrada aquí.",
    create:"Crear producto", edit:"Editar producto", save:"Guardar producto", sku:"Código (SKU)", name:"Producto",
    unit:"Unidad", minimum:"Mínimo", stock:"Existencias", low:"Stock bajo", active:"Activos", archived:"Archivados",
    state:"Estado", search:"Nombre o código", apply:"Buscar", next:"Siguiente", previous:"Anterior",
    empty:"No hay productos con estos filtros.", loading:"Consultando…", saving:"Guardando…", saved:"Cambios guardados.",
    failure:"No se pudo completar la operación. Revisa los datos y vuelve a intentarlo.",
    conflict:"El producto cambió. Revisa las existencias actualizadas antes de continuar.",
    duplicate:"Ya existe un producto con ese código.", negative:"Las existencias no pueden quedar en negativo.",
    overflow:"El saldo superaría los mil millones de unidades.",
    locked:"La unidad queda fija tras el primer movimiento.", invalid:"Revisa la cantidad. Admite hasta tres decimales.",
    required:"Escribe un texto.", invalidSku:"Usa letras de A a Z, números, punto, guion, guion bajo o barra.",
    move:"Registrar movimiento", in:"Entrada", out:"Salida", adjustment:"Ajuste", kind:"Movimiento", quantity:"Cantidad",
    effectiveDate:"Fecha efectiva", reason:"Motivo", record:"Guardar movimiento", history:"Historial de movimientos",
    adjustHelp:"Indica cuánto cambia el stock. Usa − para restar y un número positivo para sumar.",
    counted:"Existencias resultantes", none:"Sin movimientos.", recorded:"Registro", actor:"Usuario", retry:"Reintentar",
    archive:"Archivar producto", restore:"Reactivar producto", confirm:"¿Archivar este producto sin existencias?",
    download:"Descargar", summary:"Resumen", date:"Fecha", limit:"El archivo admite hasta 1.000 productos. No se generó una descarga parcial.",
    preparing:"Preparando archivo…", ready:"Archivo generado con productos activos y archivados.", space:"Espacio",
    normal:"Sobre el mínimo", archivedItem:"Archivado", filterHelp:"La descarga incluye también productos ocultos por los filtros.",
  },
  en:{
    title:"Inventory", help:"Track physical quantities with up to three decimal places. For paid, received goods use Expense → Purchase and receive stock. Avoid entering the receipt again here.",
    create:"Create product", edit:"Edit product", save:"Save product", sku:"Code (SKU)", name:"Product",
    unit:"Unit", minimum:"Minimum", stock:"In stock", low:"Low stock", active:"Active", archived:"Archived",
    state:"Status", search:"Name or code", apply:"Search", next:"Next", previous:"Previous",
    empty:"No products match these filters.", loading:"Loading…", saving:"Saving…", saved:"Changes saved.",
    failure:"Could not complete the operation. Review the data and retry.",
    conflict:"Product changed. Check updated quantities before continuing.",
    duplicate:"That code is already in use.", negative:"Stock cannot go below zero.",
    overflow:"Stock would exceed one billion units.",
    locked:"The unit is fixed after the first movement.", invalid:"Check the quantity. Use up to three decimal places.",
    required:"Enter text.", invalidSku:"Use A to Z, digits, period, hyphen, underscore or slash.",
    move:"Record movement", in:"Stock in", out:"Stock out", adjustment:"Adjustment", kind:"Movement", quantity:"Quantity",
    effectiveDate:"Effective date", reason:"Reason", record:"Save movement", history:"Movement history",
    adjustHelp:"Enter the change in stock. Use − to decrease or a positive number to increase.",
    counted:"Resulting stock", none:"No movements.", recorded:"Recorded", actor:"User", retry:"Retry",
    archive:"Archive product", restore:"Restore product", confirm:"Archive this product with no stock?",
    download:"Download", summary:"Summary", date:"Date", limit:"Exports support up to 1,000 products. No partial file was generated.",
    preparing:"Preparing file…", ready:"File generated with active and archived products.", space:"Space",
    normal:"Above minimum", archivedItem:"Archived", filterHelp:"The download also includes products hidden by filters.",
  },
};

export function parseMilli(text,kind) {
  const match = /^([+-]?)(\d+)(?:[.,](\d{1,3}))?$/.exec(text.trim().replace(/^−/,"-"));
  if (!match || (match[1] && kind!=="adjustment")) return null;
  const value = BigInt(match[2]+(match[3]??"").padEnd(3,"0"));
  if (value>1000000000000n || (!value && kind!=="minimum")) return null;
  return String(match[1]==="-" ? -value : value);
}

function quantity(milli,locale) {
  const n = BigInt(milli);
  const raw = n<0n ? -n : n;
  const fraction = (raw%1000n).toString().padStart(3,"0").replace(/0+$/,"");
  return (n<0n ? "-" : "")+String(raw/1000n)+(fraction ? (locale==="es" ? "," : ".")+fraction : "");
}

function csvText(value) {
  const text = String(value).replace(/[\u0000-\u001f\u007f]/g," ");
  const guard = /^[\s\p{Cf}]*[=+@-]/u.test(text.normalize("NFKC")) ? "'" : "";
  return '"'+guard+text.replaceAll('"','""')+'"';
}

function checkedItems(items) {
  const seen = new Set();
  if (!Array.isArray(items) || items.length>1000) throw Error("INVALID_INVENTORY_EXPORT");
  for (const item of items) {
    if (!item.id || seen.has(item.id) || ![item.name,item.sku,item.unit].every(value=>typeof value==="string" && value.trim()) ||
        ![item.stockMilli,item.minimumMilli].every(v=>typeof v==="string" && /^\d{1,13}$/.test(v) && BigInt(v)<=1000000000000n) ||
        item.low!==(!item.archivedAt && BigInt(item.stockMilli)<=BigInt(item.minimumMilli))) {
      throw Error("INVALID_INVENTORY_EXPORT");
    }
    seen.add(item.id);
  }
  return items;
}

function stockLabel(item,w) {
  return item.archivedAt ? w.archivedItem : item.low ? w.low : w.normal;
}

export function inventoryCsv(items,space,locale) {
  const w = copy[locale];
  const delimiter = locale==="es" ? ";" : ",";
  const rows = [[w.space,w.sku,w.name,w.unit,w.stock,w.minimum,w.state].map(csvText).join(delimiter)];
  for (const item of checkedItems(items)) {
    rows.push([...[space,item.sku,item.name,item.unit].map(csvText),
      quantity(item.stockMilli,locale),quantity(item.minimumMilli,locale),csvText(stockLabel(item,w))].join(delimiter));
  }
  return "\ufeff"+rows.join("\r\n")+"\r\n";
}

export function buildInventoryFile(items,space,date,locale,format) {
  if (format==="csv") return new Blob([inventoryCsv(items,space,locale)],{type:"text/csv;charset=utf-8"});
  checkedItems(items);
  const w = copy[locale];
  const active = items.filter(item=>!item.archivedAt).length;
  const low = items.filter(item=>item.low).length;
  const archived = items.length-active;
  if (format==="xlsx") {
    const decimal = milli=>({decimal:quantity(milli,"en")});
    const table = [[w.sku,w.name,w.unit,w.stock,w.minimum,w.state],...items.map(item=>[
      item.sku,item.name,item.unit,decimal(item.stockMilli),decimal(item.minimumMilli),stockLabel(item,w),
    ])];
    return buildTableXlsx(table,{name:w.title,columns:6,widths:[28,55,25,23,23,28],freeze:true,decimalPlaces:3,
      summary:{name:w.summary,rows:[[w.space,space],[w.date,date],[w.active,{decimal:String(active)}],
        [w.low,{decimal:String(low)}],[w.archived,{decimal:String(archived)}]]}});
  }
  if (format==="pdf") {
    const totals = [w.active+" "+active,w.low+" "+low,w.archived+" "+archived];
    const groups = items.map(item=>[
      [item.sku,stockLabel(item,w)],
      [printablePdfText(item.name)],
      [w.stock+" "+quantity(item.stockMilli,locale),w.minimum+" "+quantity(item.minimumMilli,locale),printablePdfText(item.unit)],
      [""],
    ]);
    return buildTablePdf(w.title+" · "+date,[[w.space,printablePdfText(space)],totals,[""]],{
      repeat:[totals,[""]],groups,lineWidth:52,
    });
  }
  throw Error("INVALID_INVENTORY_FORMAT");
}

function node(tag,text="") {
  const el = document.createElement(tag);
  el.textContent = text;
  return el;
}
function action(text,handler) {
  const button = node("button",text);
  button.type = "button";
  button.addEventListener("click",handler);
  return button;
}
function section(title,...children) {
  const panel = node("details");
  panel.append(node("summary",title),...children);
  return panel;
}
function field(form,label,name,type="text") {
  const holder = node("label");
  const input = node(type==="textarea" || type==="select" ? type : "input");
  holder.append(node("span",label),input);
  form.append(holder);
  input.name = name;
  input.required = name!=="search";
  if (type==="date") input.type = "date";
  if (type==="decimal") input.inputMode = "decimal";
  if (type!=="select") input.maxLength = {name:100,unit:24,sku:48,reason:500,search:100}[name] ?? 20;
  input.addEventListener("input",()=>input.setCustomValidity(""));
  return input;
}
function invalid(input,message) {
  input.setCustomValidity(message);
  input.reportValidity();
}

export function createInventory(locale,route,parseAmount) {
  const panel = document.getElementById("inventory");
  const help = node("p"), toolbar = node("form"), status = node("p"), content = node("div");
  toolbar.className = "inventory-search";
  const state = field(toolbar,"","state","select");
  for (const key of ["active","low","archived"]) state.add(new Option("",key));
  const search = field(toolbar,"","search");
  const submit = node("button");
  toolbar.append(submit);
  status.setAttribute("role","status");
  const downloads = node("div");
  downloads.className = "inventory-pages";
  for (const format of ["csv","xlsx","pdf"]) {
    const button = action("",()=>download(button));
    button.dataset.export = format;
    downloads.append(button);
  }
  const exportHelp = node("p");
  const banner=document.getElementById("stock-alert");
  const lowButton=action("",()=>lowList(false));
  lowButton.className="restock-link";
  panel.append(help,lowButton,toolbar,status,content,downloads,exportHelp);
  let book, today, language, data, message, pending, filters, selected;
  let revision = 0, writing = false, exporting = false;
  const allowed = () => book && book.role!=="cashier";
  const manager = () => ["owner","administrator"].includes(book.role);
  const url = row => "inventory/"+encodeURIComponent(row.id);
  const amount = milli => quantity(milli,language);
  const t=(es,en)=>locale()==="es"?es:en;
  let warning;
  function lowList(navigate){
    if(!allowed()||!manager()||writing||exporting)return;
    if(navigate)document.querySelector('#navigation [data-target="inventory"]')?.click();
    state.value="low";search.value="";
    filters={state:"low",search:"",offset:0};
    void load();
  }
  function alerts(current){
    if(!banner)return;
    warning=current;
    banner.replaceChildren();
    banner.hidden=true;
    if(book?.kind!=="project"||!manager()||!current?.items?.length)return;
    const title=node("strong",t("Stock bajo","Low stock")+" · "+book.name);
    const list=node("ul");
    for(const item of current.items){
      const li=node("li");
      li.append(node("span",item.name+" · "+item.sku),node("b",item.stockMilli==="0"?t("Agotado","Out of stock"):
        amount(item.stockMilli)+" "+item.unit));
      list.append(li);
    }
    banner.append(title,list,action(t("Ver lista de reposición","View restock list")+(current.more?" …":""),()=>lowList(true)));
    banner.hidden=false;
  }
  function forecast(row){
    if(row.stockMilli==="0")return t("Agotado · reponer ahora","Out of stock · restock now");
    const end=data.forecasts?.[row.id];
    if(!end)return t("Sin fecha fiable de agotamiento","No reliable stockout date");
    return t("Agotamiento estimado · ","Estimated stockout · ")+new Intl.DateTimeFormat(language,
      {day:"numeric",month:"short",year:"numeric",timeZone:"UTC"}).format(new Date(end));
  }
  function restockList(){
    const list=node("section");list.className="restock-list";
    list.append(node("h3",t("Lista de reposición","Restock list")+" · "+book.name));
    if(!data.items.length)return list;
    const lines=node("ul");
    for(const row of data.items){
      const li=node("li");
      li.append(node("strong",row.name+" · "+row.sku),node("span",t("Quedan ","Remaining ")+amount(row.stockMilli)+" "+row.unit+
        t(" · mínimo "," · minimum ")+amount(row.minimumMilli)),node("span",forecast(row)));
      lines.append(li);
    }
    list.append(lines,node("p",t("Estimación según las salidas de los últimos 30 días. Se requieren siete días de historial y salidas en dos días distintos. No se proyecta más de un año.",
      "Based on up to 30 days of use. Requires seven days of history and use on two different days. Limited to one year ahead.")));
    if(data.nextOffset!==null||filters.offset) pager(list,filters.offset,data.nextOffset,offset=>{
      filters.offset=offset;void load();
    });
    return list;
  }

  function productEditor(row) {
    const w = copy[language], form = node("form");
    form.className = row ? "inventory-edit" : "inventory-create";
    const name = field(form,w.name,"name");
    const sku = field(form,w.sku,"sku");
    const unit = field(form,w.unit,"unit");
    const minimum = field(form,w.minimum,"minimum","decimal");
    name.value = row?.name ?? "";
    sku.value = row?.sku ?? "";
    unit.value = row?.unit ?? "";
    minimum.value = amount(row?.minimumMilli ?? (book.kind==="project"?"3000":"0"));
    if(book.kind==="project")minimum.parentElement.append(node("small",t("Recibe el aviso en Inicio cuando quede esta cantidad o menos. Con 0 solo se avisa al agotarse.",
      "Home alerts you at or below this amount. With 0, only empty stock triggers an alert.")));
    if (row?.unitLocked) {
      unit.readOnly = true;
      unit.parentElement.append(node("span",w.locked));
    }
    form.append(node("button",w.save));
    form.addEventListener("submit",event=>{
      event.preventDefault();
      if (!form.isConnected) return;
      for (const el of [name,unit]) if (!el.value.trim()) return invalid(el,w.required);
      if (!/^[A-Za-z0-9._/-]+$/.test(sku.value.trim())) return invalid(sku,w.invalidSku);
      const minimumMilli = parseMilli(minimum.value,"minimum");
      if (minimumMilli===null) return invalid(minimum,w.invalid);
      void save(row,{name:name.value.trim(),sku:sku.value.trim().toUpperCase(),unit:unit.value.trim(),minimumMilli});
    });
    return section(row ? w.edit : w.create,form);
  }

  function movement(row) {
    const w = copy[language], form = node("form");
    form.className = "inventory-move";
    const kind = field(form,w.kind,"kind","select");
    for (const key of ["in","out","adjustment"]) kind.add(new Option(w[key],key));
    const help = node("p",w.adjustHelp);
    form.append(help);
    const qty = field(form,w.quantity+" · "+row.unit,"quantity","decimal");
    const preview = node("output");
    form.append(preview);
    const date = field(form,w.effectiveDate,"effectiveDate","date");
    date.value = date.max = today;
    date.min = "1000-01-01";
    const reason = field(form,w.reason,"reason","textarea");
    form.append(node("button",w.record));
    function update() {
      help.hidden = kind.value!=="adjustment";
      qty.inputMode = kind.value==="adjustment" ? "text" : "decimal";
      qty.setCustomValidity("");
      const value = parseMilli(qty.value,kind.value);
      if (value===null) {
        preview.textContent = "";
        return;
      }
      const next = BigInt(row.stockMilli)+BigInt(value)*(kind.value==="out" ? -1n : 1n);
      const error = next<0n ? w.negative : next>1000000000000n ? w.overflow : "";
      preview.textContent = error || w.counted+" · "+amount(next)+" "+row.unit;
      qty.setCustomValidity(error);
    }
    kind.addEventListener("change",update);
    qty.addEventListener("input",update);
    update();
    form.addEventListener("submit",event=>{
      event.preventDefault();
      if (!form.isConnected) return;
      if (!reason.value.trim()) return invalid(reason,w.required);
      const quantityMilli = parseMilli(qty.value,kind.value);
      if (quantityMilli===null) return invalid(qty,w.invalid);
      void save(row,{kind:kind.value,quantityMilli,effectiveDate:date.value,reason:reason.value.trim()},true);
    });
    return section(w.move,form);
  }

  function pager(parent,offset,next,go) {
    const w = copy[language], controls = node("div");
    controls.className = "inventory-pages";
    if (offset) controls.append(action(w.previous,()=>go(Math.max(0,offset-50))));
    if (next!=null) controls.append(action(w.next,()=>go(next)));
    if (controls.childElementCount) parent.append(controls);
  }

  function history(row) {
    const w = copy[language];
    const list = node("div");
    list.setAttribute("aria-live","polite");
    const root = section(w.history,list);
    let page = 0;
    async function loadPage(offset) {
      const id = ++page;
      const current = () => id===page && root.open && root.isConnected;
      list.textContent = w.loading;
      try {
        const response = await fetch(route(url(row)+"/movements",{offset}));
        const result = await response.json();
        if (!current()) return;
        if (!response.ok || !Array.isArray(result.movements)) throw Error("INVALID_HISTORY");
        const records = node("ol");
        const formatter = new Intl.DateTimeFormat(language,{timeZone:book.timeZone,dateStyle:"medium",timeStyle:"short"});
        for (const event of result.movements) {
          const quantity = event.kind==="out" ? "-"+event.quantityMilli : event.quantityMilli;
          const record = node("li");
          record.append(node("strong",[event.effectiveDate,w[event.kind],amount(quantity),row.unit].join(" · ")),
            node("p",event.reason),node("p",w.actor+" · "+event.actor),
            node("p",w.recorded+" · "+formatter.format(new Date(event.recordedAt))));
          records.append(record);
        }
        list.replaceChildren(records);
        if (!records.childElementCount) list.append(node("p",w.none));
        pager(list,offset,result.nextOffset,next=>{
          root.querySelector("summary").focus();
          void loadPage(next);
        });
      } catch {
        if (current()) list.replaceChildren(node("p",w.failure),action(w.retry,()=>loadPage(offset)));
      }
    }
    root.addEventListener("toggle",()=>{
      if (root.open && root.isConnected) void loadPage(0);
      else {
        ++page;
        list.replaceChildren();
      }
    });
    return root;
  }

  function serviceCost(row) {
    const t=(es,en)=>language==="es"?es:en;
    const box=node("details"),form=node("form");
    box.className="service-cost";
    const value=row.servicePrice?decimalAmount(row.servicePrice,book.currency):"";
    box.append(node("summary",t("Uso en atenciones","Use in visits")+(value?" · "+value+" "+book.currency+"/"+row.unit:"")),
      node("p",value?t("Disponible en caja desde ","Available at reception since ")+row.priceSince:
        t("Indica el costo para que el personal pueda elegir este insumo al registrar una atención.","Set a cost to let staff select this supply during a visit.")));
    const cost=field(form,t("Costo por ","Cost per ")+row.unit+" · "+book.currency,"servicePrice","decimal");
    cost.dataset.helpKey="servicePrice";
    cost.value=value;
    form.append(node("p",t("Solo afecta a usos nuevos. El personal elige el modelo y la cantidad sin ver el costo.",
      "Only new uses are affected. Staff choose the model and quantity without seeing the cost.")),
      node("button",value?t("Actualizar costo","Update cost"):t("Habilitar en caja","Enable for visits")));
    form.onsubmit=e=>{
      e.preventDefault();
      const servicePrice=parseAmount(cost.value,book.currency);
      if(!servicePrice)return invalid(cost,t("Escribe un costo mayor que cero en la moneda del proyecto.","Enter a positive cost in the project currency."));
      void save(row,{servicePrice});
    };
    if(value)form.append(action(t("Retirar de atenciones","Remove from visits"),()=>{
      if(confirm(t("¿Dejar de ofrecer este modelo en caja? Se conserva su historial.","Hide this model at reception? History will be kept.")))void save(row,{servicePrice:null});
    }));
    box.append(form);
    return box;
  }

  function product(row) {
    const w = copy[language], card = node("article");
    card.dataset.stock = row.archivedAt ? "archived" : row.low ? "low" : "normal";
    const heading = node("h4",row.name);
    heading.tabIndex = -1;
    card.append(heading,node("p",row.sku+" · "+(row.archivedAt ? w.archivedItem : row.low ? w.low : w.normal)),
      node("strong",w.stock+" · "+amount(row.stockMilli)+" "+row.unit),
      node("p",w.minimum+" · "+amount(row.minimumMilli)+" "+row.unit));
    if (manager() && !row.archivedAt) {
      if(book.kind==="project"&&(row.low||data.forecasts?.[row.id]))card.append(node("p",forecast(row)));
      if (book.kind==="project"&&parseAmount) card.append(serviceCost(row));
      card.append(movement(row),productEditor(row));
    }
    card.append(history(row));
    if (manager() && row.stockMilli==="0") {
      card.append(action(row.archivedAt ? w.restore : w.archive,()=>{
        if (row.archivedAt || confirm(w.confirm)) void save(row,{archived:!row.archivedAt});
      }));
    }
    return card;
  }

  function sync() {
    const w = copy[language];
    status.textContent = w[message] ?? "";
    const busy = writing || exporting;
    for (const input of panel.querySelectorAll("button,input,select,textarea")) input.disabled = busy;
    for (const button of downloads.children) button.disabled = busy || !data;
  }

  function render(focus=false) {
    language = locale();
    const w = copy[language];
    panel.querySelector("summary").textContent = w.title;
    help.textContent = w.help;
    lowButton.hidden=book?.kind!=="project"||!manager();
    lowButton.textContent=t("Lista de reposición","Restock list")+(data?" · "+data.lowCount:"");
    state.previousElementSibling.textContent = w.state;
    for (const option of state.options) option.textContent = w[option.value];
    search.previousElementSibling.textContent = w.search;
    submit.textContent = w.apply;
    for (const button of downloads.children) button.textContent = w.download+" "+button.dataset.export.toUpperCase();
    exportHelp.textContent = w.filterHelp;
    content.replaceChildren();
    let target;
    if (data) {
      const totals = node("p",[w.active,data.activeCount,w.low,data.lowCount].join(" · "));
      if(filters.state==="low"&&manager()&&book.kind==="project")content.append(restockList());
      content.append(totals);
      if (manager()) content.append(productEditor());
      const cards = node("div");
      cards.className = "inventory-cards";
      if (!data.items.length) cards.append(node("p",w.empty));
      for (const row of data.items) {
        const item = product(row);
        if (selected===row.sku) target = item.querySelector("h4");
        cards.append(item);
      }
      content.append(cards);
      pager(content,filters.offset,data.nextOffset,offset=>{
        if (writing || exporting) return;
        filters.offset = offset;
        submit.focus();
        void load();
      });
    }
    sync();
    if (focus && panel.open) (target ?? submit).focus();
  }

  async function load(after,focus=false) {
    if (!allowed() || writing || exporting) return;
    const id = ++revision;
    data = undefined;
    message = "loading";
    render();
    try {
      const response = await fetch(route("inventory",filters));
      const result = await response.json();
      if (id!==revision) return;
      if (!response.ok || !Array.isArray(result.items)) throw Error("INVALID_INVENTORY");
      data = result;
      alerts(data.stockAlert);
      message = after;
    } catch {
      if (id!==revision) return;
      message = "failure";
    }
    render(focus);
  }

  async function save(row,values,isMovement=false) {
    if (!allowed() || !manager() || writing || exporting || !data || (row && !data.items.includes(row))) return;
    const id = ++revision;
    const path = row ? url(row)+(isMovement ? "/movements" : "") : "inventory";
    const body = JSON.stringify(row ? {...values,revision:row.revision} : values);
    const method = row && !isMovement ? "PATCH" : "POST";
    const headers = {"content-type":"application/json"};
    if (method==="POST") {
      if (pending?.body!==body || pending.path!==path) pending = {body,path,key:crypto.randomUUID()};
      headers["idempotency-key"] = pending.key;
    }
    message = "saving";
    writing = true;
    sync();
    try {
      const response = await fetch(route(path),{method,body,headers});
      const result = await response.json();
      if (id!==revision) return;
      writing = false;
      if (response.ok) {
        pending = undefined;
        selected = values.sku ?? row.sku;
        if (!row || "archived" in values || values.sku && values.sku!==row.sku) {
          state.value = values.archived ? "archived" : "active";
          search.value = selected;
          filters = {state:state.value,search:search.value,offset:0};
        }
        await load("saved",true);
      } else if (result.code==="INVENTORY_CONFLICT" || result.code==="INVENTORY_NOT_EMPTY") {
        await load("conflict",true);
      } else {
        message = ({SKU_CONFLICT:"duplicate",INVENTORY_UNIT_LOCKED:"locked",INVENTORY_NEGATIVE:"negative",
          INVENTORY_OVERFLOW:"overflow"})[result.code] ?? "failure";
        sync();
        status.focus();
      }
    } catch {
      if (id!==revision) return;
      writing = false;
      message = "failure";
      sync();
      status.focus();
    }
  }

  async function download(exportButton) {
    if (!allowed() || writing || exporting || !data) return;
    const id = ++revision;
    exporting = true;
    message = "preparing";
    sync();
    try {
      const response = await fetch(route("inventory",{export:1}));
      const result = await response.json();
      if (id!==revision) return;
      if (!response.ok || result.nextOffset!==null || !Array.isArray(result.items) || result.items.length>1000) {
        message = response.status===422 ? "limit" : "failure";
      } else {
        const format = exportButton.dataset.export;
        const date = new Intl.DateTimeFormat("sv-SE",{timeZone:book.timeZone}).format(new Date());
        const blob = buildInventoryFile(result.items,book.name,date,language,format);
        saveFile(blob,(language==="es" ? "inventario-" : "inventory-")+date+"."+format);
        message = "ready";
      }
    } catch {
      if (id!==revision) return;
      message = "failure";
    }
    exporting = false;
    sync();
    if (panel.open) exportButton.focus();
  }

  status.tabIndex = -1;
  toolbar.addEventListener("submit",event=>{
    event.preventDefault();
    if (writing || exporting) return;
    filters = {state:state.value,search:search.value.trim(),offset:0};
    void load();
  });
  panel.addEventListener("toggle",()=>{
    if (panel.open && !data && message!=="loading") void load();
  });
  return {
    open(next,localDate) {
      ++revision;
      book = next;
      alerts(null);
      today = localDate;
      writing = exporting = false;
      message = pending = selected = data = undefined;
      state.value = "active";
      search.value = "";
      filters = {state:"active",search:"",offset:0};
      panel.hidden = !allowed();
      panel.open = false;
      render();
    },
    alerts,
    render() { if (language!==locale()){render();alerts(warning);} },
  };
}
