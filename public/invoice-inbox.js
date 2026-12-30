import {openScreen} from "./screens.js";
import {createDeliveries,continuesInvoice} from "./invoice-deliveries.js";
import {invoiceCsvTemplate,parseInvoiceCsv,invoiceCsvError,invoiceCsvIssues,invoiceCsvReport} from "./invoice-csv.js";
import {save as saveFile} from "./report-export.js";
import {createMatches} from "./invoice-matches.js";
import {createPortfolio} from "./invoice-portfolio.js";
import {apiFetch} from "./diagnostic-log.js";

const copy = {
  es:{
    issues:"Filas por corregir", exportIssues:"Descargar incidencias CSV", issueHelp:"Primer error por fila. Corrige el archivo y vuelve a revisarlo. No se envió ninguna fila.",
    title:"Bandeja de comprobantes",
    intro:"Importa documentos de venta para revisión. Esta bandeja no crea asientos ni vencimientos. Las entregas de un conector activo se revisan por separado. La bandeja no transmite ni valida documentos ante el SRI.",
    ready:"Emisor del proyecto", setup:"Selecciona un proyecto con un titular activo y una identificación tributaria. Puedes asignarlo en Administrar espacio.",
    manage:"Administrar espacio", instructions:"Usa la plantilla CSV o el formato JSON interno v1, con la historia de cada factura desde su emisión. El lote admite de 1 a 20 eventos y hasta 48 KiB con sus códigos. Los importes son enteros en unidades menores de la moneda. Excluye nombres de clientes, notas y credenciales.",
    privacy:"Al revisar, Finansas verifica los eventos del archivo en su servidor. Solo se guardan al confirmar.",
    establishment:"Establecimiento", pointOfSale:"Punto de emisión", file:"Archivo JSON o CSV", csv:"Plantilla CSV", sample:"Ejemplo JSON",
    sampleHelp:"Sustituye los datos de ejemplo por los del emisor asignado. Escribe los dos códigos por separado para comprobarlos contra el archivo.",
    deliveryContinuation:"La vista previa incluye el historial anterior. El recuento solo cubre los eventos presentados en esta revisión.",
    returnHelp:"Vuelve a las entregas y busca el lote señalado como revisado, incluso en páginas posteriores. Verifica sus datos antes de marcarlo como importado.",
    returnDelivery:"Volver a las entregas",preview:"Revisar archivo", save:"Guardar en bandeja", cancel:"Descartar vista previa", reload:"Actualizar bandeja",
    pending:"Pendientes de revisión", empty:"No hay comprobantes en la bandeja.", before:"Vista previa sin guardar",
    reviewed:"He revisado el emisor, el punto de emisión y los importes.", accepted:"Eventos nuevos", duplicates:"Repetidos",
    issued:"Emitida", adjusted:"Ajustada", credited:"Acreditada totalmente", voided:"Anulada",
    open:"Por cobrar", partial:"Cobro parcial", settled:"Saldada", refund_due:"Devolución pendiente",
    netMinor:"Neto documental", netCollectedMinor:"Cobro neto", dueMinor:"Por cobrar", refundDueMinor:"Por devolver",
    netBaseMinor:"Base neta", netTaxMinor:"Impuesto neto", issuedMinor:"Importe emitido", creditedMinor:"Notas de crédito",
    voidedMinor:"Anulado", paidMinor:"Cobros", refundedMinor:"Devoluciones", history:"Ver desglose", due:"Vencimiento",
    loading:"Consultando la bandeja…", checking:"Verificando comprobantes…", saving:"Guardando en la bandeja…",
    saved:"Guardado para revisión.", next:"Siguiente", previous:"Anterior", repeated:"Todos los eventos ya estaban registrados.",
    size:"Revisa el límite de 20 eventos y 48 KiB.", invalid:"Revisa la estructura JSON, las fechas y los importes.",
    unsupported:"Hay campos que no corresponden al formato v1. Revisa el ejemplo y elimina datos personales o ajenos al documento.",
    mismatch:"El emisor, la moneda o los códigos de la factura no coinciden con este proyecto y los datos introducidos.",
    conflict:"Hay datos en conflicto. Actualiza la bandeja y revisa las versiones y los identificadores.",
    rejected:"Finansas rechazó el lote. Revisa la secuencia de eventos y sus importes.",
    error:"No se pudo consultar la bandeja. Pulsa Actualizar bandeja.",
    retry:"No se pudo confirmar el guardado. Reintenta sin cambiar el archivo para conservar la misma solicitud.",
    stale:"El lote se guardó, pero la lista no se pudo actualizar. Pulsa Actualizar bandeja.",
  },
  en:{
    issues:"Rows to correct", exportIssues:"Download CSV issues", issueHelp:"First error per row. Correct the file and review again. No rows were sent.",
    title:"Invoice inbox",
    intro:"Import sales documents for review. This inbox does not create journal entries or obligations. Review deliveries from an active connector separately. The inbox does not submit or validate documents with the SRI.",
    ready:"Project issuer", setup:"Select a project with an active legal entity and a tax ID. You can assign one in Manage workspace.",
    manage:"Manage workspace", instructions:"Use the CSV template or internal v1 JSON format with each invoice’s complete history starting at issue. Include 1–20 events and up to 48 KiB including the codes. Amounts are integers in minor currency units. Exclude customer names, notes and credentials.",
    privacy:"When you review a file, Finansas checks the events on its server. Only confirmation saves them.",
    establishment:"Establishment", pointOfSale:"Point of sale", file:"JSON or CSV file", csv:"CSV template", sample:"JSON example",
    sampleHelp:"Replace the example data with the assigned issuer’s details. Enter both codes separately to check them against the file.",
    deliveryContinuation:"The preview includes earlier history. Counts cover only the events submitted for this review.",
    returnHelp:"Return to deliveries and look for the batch marked as reviewed, including on later pages. Check its details before marking it imported.",
    returnDelivery:"Return to deliveries",preview:"Review file", save:"Save to inbox", cancel:"Discard preview", reload:"Refresh inbox",
    pending:"Awaiting review", empty:"Your invoice inbox is empty.", before:"Unsaved preview",
    reviewed:"I have checked the issuer, point of sale and amounts.", accepted:"New events", duplicates:"Duplicates",
    issued:"Issued", adjusted:"Adjusted", credited:"Fully credited", voided:"Voided",
    open:"Outstanding", partial:"Partly paid", settled:"Settled", refund_due:"Refund due",
    netMinor:"Net document amount", netCollectedMinor:"Net collected", dueMinor:"Outstanding", refundDueMinor:"Refund due",
    netBaseMinor:"Net base", netTaxMinor:"Net tax", issuedMinor:"Issued amount", creditedMinor:"Credit notes",
    voidedMinor:"Voided", paidMinor:"Collected", refundedMinor:"Refunded", history:"View breakdown", due:"Due date",
    loading:"Loading inbox…", checking:"Checking documents…", saving:"Saving to inbox…",
    saved:"Saved for review.", next:"Next", previous:"Previous", repeated:"All events were already recorded.",
    size:"Check the 20-event and 48 KiB limits.", invalid:"Check the JSON structure, dates and amounts.",
    unsupported:"The file contains fields outside the v1 format. Check the example and remove personal or unrelated data.",
    mismatch:"The issuer, currency or invoice codes do not match this project and the supplied details.",
    conflict:"Conflicting data. Refresh the inbox and check versions and identifiers.",
    rejected:"Finansas rejected the batch. Check event order and amounts.",
    error:"Could not load the inbox. Select Refresh inbox.",
    retry:"Saving could not be confirmed. Retry without changing the file to reuse the same request.",
    stale:"Batch saved. Select Refresh inbox to update the list.",
  },
};

const resource = "invoice-inbox";
const bytes = 48*1024;
const common = ["eventId","invoiceId","version","kind","date","currency","issuerTaxId","establishment","pointOfSale"];
const extra = {
  issued:["number","dueDate","baseMinor","taxMinor","amountMinor","fiscalKey"],
  credit:["creditId","baseMinor","taxMinor","amountMinor","fiscalKey"],
  paid:["paymentId","amountMinor","lines"], refunded:["refundId","paymentId","amountMinor","lines"], voided:[],
};
const methods = ["cash","transfer","deposit","card","credit_card","debit_card","other"];
const isObject = item => !!item && typeof item==="object" && !Array.isArray(item);
const external = /^[a-zA-Z0-9][a-zA-Z0-9_.:/-]{0,127}$/;
const money = /^(0|[1-9][0-9]{0,12})$/;
const date = /^[1-9][0-9]{3}-[0-9]{2}-[0-9]{2}$/;

// Keep unknown fields, nested payloads and identifiers outside the allowed shape on the device.
// The Worker still validates the scope, amounts, event history and duplicates independently.
function checkShape(event,scope) {
  if (!isObject(event) || typeof event.kind!=="string" || !Object.hasOwn(extra,event.kind)) return "invalid";
  const keys = [...common,...extra[event.kind]];
  if (Object.keys(event).some(key=>!keys.includes(key))) return "unsupported";
  for (const key of keys) {
    const value = event[key];
    if (key==="version") {
      if (!Number.isSafeInteger(value) || value<1) return "invalid";
    } else if (key==="lines") {
      if (!Array.isArray(value) || !value.length || value.length>10) return "invalid";
      for (const line of value) {
        if (!isObject(line) || Object.keys(line).some(k=>k!=="method" && k!=="amountMinor")) return "unsupported";
        if (!methods.includes(line.method) || typeof line.amountMinor!=="string" || !money.test(line.amountMinor)) return "invalid";
      }
    } else if (key!=="fiscalKey" || Object.hasOwn(event,key)) {
      const format = key.endsWith("Minor") ? money : ["date","dueDate"].includes(key) ? date : external;
      if (typeof value!=="string" || !format.test(value)) return "invalid";
    }
  }
  if (Object.keys(scope).some(key=>scope[key]!==event[key])) return "mismatch";
}

function node(tag,text="") {
  const el = document.createElement(tag);
  el.textContent = text;
  return el;
}

function example(currency,today) {
  const common = {invoiceId:"DEMO",date:today,currency,issuerTaxId:"TEST-001",establishment:"001",pointOfSale:"002"};
  const events = [
    {...common,eventId:"e1",version:1,kind:"issued",number:"001-002-0001",dueDate:today,baseMinor:"10000",taxMinor:"1500",amountMinor:"11500"},
    {...common,eventId:"e2",version:2,kind:"paid",paymentId:"p1",amountMinor:"6000",lines:[{method:"transfer",amountMinor:"5000"},{method:"cash",amountMinor:"1000"}]},
    {...common,eventId:"e3",version:3,kind:"credit",creditId:"c1",baseMinor:"5000",taxMinor:"750",amountMinor:"5750"},
  ];
  const link = node("a");
  link.download = "finansas-demo-v1.json";
  link.href = URL.createObjectURL(new Blob([JSON.stringify(events,null,2)],{type:"application/json"}));
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),1000);
}

export function createInvoiceInbox(locale,formatAmount,route) {
  const panel = document.getElementById("invoice-inbox");
  const find = selector=>panel.querySelector(selector);
  const button = key=>find('[data-inbox="'+key+'"]');
  const form = find("form"), fields = form.elements;
  const status = find("[role=status]"), preview = find(".invoice-preview");
  const errors=node("section"),issueTitle=node("h3"),tips=node("p"),list=node("ul"),download=node("button");
  errors.className="invoice-issues";
  issueTitle.id="invoice-issue-title";
  errors.setAttribute("aria-labelledby",issueTitle.id);
  download.type="button";
  download.addEventListener("click",()=>{
    if(current || !panel.open || panel.hidden || !data?.ready || !invoiceCsvIssues(message).length) return;
    const csv=invoiceCsvReport(message,locale());
    saveFile(new Blob([csv],{type:"text/csv;charset=utf-8"}),"finansas-csv-issues.csv");
  });
  errors.append(issueTitle,tips,download,list);
  status.after(errors);
  const reviewed = find("[name=reviewed]");
  const portfolio=createPortfolio(panel,locale,route,formatAmount);
  const matches=createMatches(panel,locale,route,formatAmount);
  let book,today,data,offset,pending,message,language,current,reviewedId;
  const goBack=node("button"),provenance=node("p");
  goBack.type="button";
  goBack.id="reviewed-delivery";
  status.after(goBack);
  find(".invoice-count").after(provenance);
  goBack.onclick=()=>{
    const box=find("#invoice-deliveries");
    if(!reviewedId||box.hidden||current)return;
    box.open=true;
    box.querySelector("summary").focus();
  };
  const deliveries=createDeliveries(panel,locale,route,formatAmount,async row=>{
    if(current || !data?.ready || panel.hidden || !panel.open) return;
    form.reset();
    fields.establishment.value=row.establishment;
    fields.pointOfSale.value=row.pointOfSale;
    await submit(false,row);
  },id=>{
    if(reviewedId===id){
      reviewedId=undefined;
      if(pending?.deliveryId===id)discard();
      else {
        goBack.hidden=true;
        status.textContent=copy[locale()][message]??"";
      }
    }
  });

  function invoiceCard(invoice) {
    const w = copy[locale()];
    const el = node("article");
    const dates = new Intl.DateTimeFormat(locale(),{dateStyle:"medium",timeZone:"UTC"});
    el.append(node("h4",invoice.number+" · "+w[invoice.documentStatus]),
      node("p",dates.format(new Date(invoice.date))+" · "+w.due+" "+dates.format(new Date(invoice.dueDate))),
      node("strong",w[invoice.settlementStatus==="pending"?"open":invoice.settlementStatus]));
    const values = keys=>{
      const dl = node("dl");
      for (const key of keys) {
        const line = node("div");
        if (key==="refundDueMinor" && invoice[key]!=="0") line.dataset.refund = "true";
        line.append(node("dt",w[key]),node("dd",formatAmount(invoice[key],locale(),book.currency)));
        dl.append(line);
      }
      return dl;
    };
    const details = node("details");
    const location = invoice.establishment ? invoice : pending.payload;
    details.append(node("summary",w.history),node("p",w.establishment+" "+location.establishment+
      " · "+w.pointOfSale+" "+location.pointOfSale),
      values(["issuedMinor","creditedMinor","voidedMinor","netBaseMinor","netTaxMinor","paidMinor","refundedMinor"]));
    el.append(values(["netMinor","netCollectedMinor","dueMinor","refundDueMinor"]),details);
    return el;
  }

  function controls() {
    // Nested panels have their own disabled states and asynchronous requests.
    for (const control of panel.querySelectorAll("button[data-inbox],form input,[name=reviewed],#reviewed-delivery,#invoice-deliveries button"))
      if(!control.closest("#invoice-portfolio,#invoice-matches"))control.disabled=!!current;
    button("save").disabled = !!current || !reviewed.checked || !pending?.result.accepted;
    button("previous").hidden = !data || !offset;
    button("next").hidden = data?.nextOffset==null;
  }
  function render() {
    language = locale();
    portfolio(book,data,today);
    matches(book,data,today);
    deliveries(book,data,reviewedId);
    const w = copy[language];
    for (const el of panel.querySelectorAll("[data-inbox]")) el.textContent = w[el.dataset.inbox];
    status.textContent = typeof message==="object"?invoiceCsvError(message,language):w[message] ?? "";
    goBack.hidden=!reviewedId||!data?.ready;
    goBack.textContent=w.returnDelivery;
    if(!goBack.hidden)status.textContent+=" "+w.returnHelp;
    provenance.hidden=!pending?.continuation;
    provenance.textContent=provenance.hidden?"":w.deliveryContinuation;
    reviewed.closest("label").hidden=Boolean(pending&&!pending.result.accepted);
    const issues=invoiceCsvIssues(message);
    errors.hidden=!issues.length;
    list.replaceChildren(...issues.map(issue=>node("li",invoiceCsvError(issue,language))));
    if(issues.length){
      status.textContent=w.issues+" · "+issues.length+". "+w.issueHelp;
      issueTitle.textContent=w.issues;
      tips.textContent=language==="es"?"La descarga omite los valores del archivo.":"The download omits all file values.";
      download.textContent=w.exportIssues;
    }
    form.hidden = !data?.ready;
    button("manage").hidden = !data || data.ready;
    find(".invoice-scope").textContent = !data ? "" : !data.ready ? w.setup :
      [w.ready,data.holderName,data.issuerTaxId,book.name,book.currency].join(" · ");
    const history = find(".invoice-history");
    history.replaceChildren(...(data?.invoices.map(invoiceCard) ?? []));
    if (data?.ready && !data.invoices.length) history.append(node("p",w.empty));
    preview.hidden = !pending;
    find(".invoice-count").textContent = pending ? w.accepted+" "+pending.result.accepted+" · "+
      w.duplicates+" "+pending.result.duplicates : "";
    find(".invoice-preview .invoice-documents").replaceChildren(...(pending?.result.invoices.map(invoiceCard) ?? []));
    controls();
  }

  function clear() {
    current?.abort();
    current = data = pending = message = reviewedId = undefined;
    form.reset();
    reviewed.checked = false;
    offset = 0;
  }

  function discard() {
    pending = message = reviewedId = undefined;
    reviewed.checked = false;
    render();
  }

  async function load(start,saved=false,receipt) {
    if (current || panel.hidden || !panel.open) return;
    clear();
    const request = current = new AbortController();
    message = "loading";
    render();
    try {
      const response = await apiFetch(route(resource,{offset:start}),{signal:request.signal,cache:"no-store"});
      if (!response.ok) throw Error();
      const result = await response.json();
      if (request!==current) return;
      if (result.currency!==book.currency || result.reviewRequired!==true || typeof result.ready!=="boolean" ||
          !Array.isArray(result.invoices) || result.ready && !result.issuerTaxId) throw Error();
      data = result;
      offset = start;
      message = saved ? "saved" : undefined;
      if(saved&&result.ready)reviewedId=receipt;
    } catch {
      if (request===current) message = saved ? "stale" : "error";
    } finally {
      if (request===current) {
        current = undefined;
        render();
        if (saved) status.focus();
      }
    }
  }

  async function submit(save,delivery) {
    if (current || !data?.ready || !panel.open || panel.hidden) return;
    if (save && (!pending?.result.accepted || !reviewed.checked)) return;
    if (!save) discard();
    const request = current = new AbortController();
    message = save ? "saving" : "checking";
    render();
    let reading = !save;
    try {
      let payload;
      if (save) payload = {...pending.payload,previewHash:pending.result.previewHash};
      else {
        const establishment = fields.establishment.value, pointOfSale = fields.pointOfSale.value;
        const scope = {establishment,pointOfSale,issuerTaxId:data.issuerTaxId,currency:book.currency};
        let events=delivery?.events;
        if(!events){
          const file = fields.file.files[0];
          if (!file || file.size>bytes) { message="size"; return; }
          const source = await file.text();
          if (request!==current) return;
          events = /\.csv$/i.test(file.name)?parseInvoiceCsv(source,today,scope):JSON.parse(source);
        }
        if (!Array.isArray(events) || !events.length || events.length>20) { message="size"; return; }
        for (const event of events) {
          const error = checkShape(event,scope);
          if (error) { message=error; return; }
        }
        payload = {establishment,pointOfSale,events};
        const size = new TextEncoder().encode(JSON.stringify({...payload,previewHash:"0".repeat(64)})).length;
        if (size>bytes) { message="size"; return; }
      }
      reading = false;
      const headers = {"Content-Type":"application/json"};
      if (save) headers["Idempotency-Key"] = pending.key;
      const response = await apiFetch(route(save?resource:resource+"/preview"),{
        method:"POST",headers,body:JSON.stringify(payload),signal:request.signal,redirect:"error",
      });
      if (request!==current) return;
      if (!response.ok) {
        if (save && response.status>=500) { message="retry"; return; }
        pending = undefined;
        message = ({409:"conflict",413:"size",422:"rejected"})[response.status] ?? "error";
        return;
      }
      const result = await response.json();
      if (request!==current) return;
      if (result.reviewRequired!==true || !Array.isArray(result.invoices) ||
          !Number.isSafeInteger(result.accepted) || result.accepted<0 ||
          !Number.isSafeInteger(result.duplicates) || result.duplicates<0) throw Error();
      if (save) {
        current = undefined;
        await load(0,true,pending.deliveryId);
      } else {
        if (typeof result.previewHash!=="string" || !/^[a-f0-9]{64}$/.test(result.previewHash)) throw Error();
        pending = {payload,result,key:crypto.randomUUID(),deliveryId:delivery?.id,
          continuation:!!delivery&&continuesInvoice(payload.events)};
        if(!result.accepted)reviewedId=delivery?.id;
        message = result.accepted ? undefined : "repeated";
      }
    } catch (error) {
      if (request===current) message = reading ? (invoiceCsvError(error,locale())?error:"invalid") : save ? "retry" : "error";
    } finally {
      if (request===current) {
        current = undefined;
        render();
        if (message) status.focus();
        else {
          const heading = find(".invoice-preview h3");
          heading.tabIndex = -1;
          heading.focus();
        }
      }
    }
  }

  panel.addEventListener("toggle",()=>{
    if (panel.open) void load(0);
    else { clear(); render(); }
  });
  form.addEventListener("input",()=>{ if (!current && (pending || message)) discard(); });
  form.addEventListener("submit",event=>{ event.preventDefault(); void submit(false); });
  reviewed.addEventListener("change",controls);
  button("save").addEventListener("click",()=>submit(true));
  button("csv").addEventListener("click",()=>{
    const csv=invoiceCsvTemplate(book.currency,today);
    saveFile(new Blob([csv],{type:"text/csv;charset=utf-8"}),"finansas-demo-v1.csv");
  });
  button("sample").addEventListener("click",()=>example(book.currency,today));
  button("cancel").addEventListener("click",()=>{ form.reset(); discard(); fields.establishment.focus(); });
  button("next").addEventListener("click",()=>load(data.nextOffset));
  button("previous").addEventListener("click",()=>load(Math.max(0,offset-25)));
  button("reload").addEventListener("click",()=>load(0));
  button("manage").addEventListener("click",()=>{
    const manage = document.getElementById("manage-panel");
    if (manage.hidden || !openScreen(manage)) return;
    manage.open = true;
    manage.querySelector("summary").focus();
  });
  return {
    open(next,day) {
      clear();
      book = next;
      today = day;
      panel.open = false;
      panel.hidden = !["owner","administrator"].includes(book?.role);
      render();
    },
    render() { if (language!==locale()) render(); },
  };
}
