import { currencyInfo } from "../currency.ts";
import { paymentMethods } from "../domain/payment-splits.ts";

/** Resolved by the trusted connector. Never read these permissions or internal IDs from a provider. */
export interface InvoiceScope {
  readonly enabled: true;
  readonly connectionId: string;
  readonly familyId: string;
  readonly legalEntityId: string;
  readonly bookId: string;
  readonly issuerTaxId: string;
  readonly establishment: string;
  readonly pointOfSale: string;
  readonly currency: string;
  readonly today: string;
}

type ExternalMethod = typeof paymentMethods[number];
type SettlementLine = {method:ExternalMethod;amountMinor:string};
type Common = {
  eventId:string;
  invoiceId:string;
  version:number;
  date:string;
  currency:string;
  issuerTaxId:string;
  establishment:string;
  pointOfSale:string;
};
type CommercialAmounts = {baseMinor:string;taxMinor:string;amountMinor:string;fiscalKey?:string};
type Action =
  | ({kind:"issued";number:string;dueDate:string} & CommercialAmounts)
  | ({kind:"credit";creditId:string} & CommercialAmounts)
  | {kind:"paid";paymentId:string;amountMinor:string;lines:SettlementLine[]}
  | {kind:"refunded";refundId:string;paymentId:string;amountMinor:string;lines:SettlementLine[]}
  | {kind:"voided"};
export type InvoiceEvent = Common & Action;

export class InvoiceInputError extends Error {
  readonly code:string;
  constructor(code:string) {
    // Codes only. External identifiers, document contents and personal data stay out of logs.
    super(code);
    this.code=code;
  }
}

function reject(code:string):never {
  throw new InvoiceInputError(code);
}

const internal = /^[A-Za-z0-9_-]{1,128}$/;
const external = /^[A-Za-z0-9][A-Za-z0-9_.:/-]{0,127}$/;
const methods = new Set<string>(paymentMethods);
const isDate = (value:unknown):value is string=>typeof value==="string" &&
  /^[1-9]\d{3}-\d\d-\d\d$/.test(value) && Number.isFinite(Date.parse(value)) &&
  new Date(value).toISOString().slice(0,10)===value;
const isCode = (value:unknown):value is string=>typeof value==="string" && external.test(value);

function validateScope(scope:InvoiceScope) {
  if (!scope || scope.enabled!==true ||
      ![scope.connectionId,scope.familyId,scope.legalEntityId,scope.bookId].every(x=>typeof x==="string" && internal.test(x)) ||
      ![scope.issuerTaxId,scope.establishment,scope.pointOfSale].every(isCode) ||
      !currencyInfo(scope.currency) || !isDate(scope.today)) reject("INVALID_CONNECTOR_SCOPE");
}

function plain(value:unknown):Record<string,unknown> {
  if (!value || typeof value!=="object" || Array.isArray(value) ||
      (Object.getPrototypeOf(value)!==Object.prototype && Object.getPrototypeOf(value)!==null)) reject("INVALID_OBJECT");
  return value as Record<string,unknown>;
}

function allowOnly(object:Record<string,unknown>,keys:string[]) {
  if (Object.keys(object).some(key=>!keys.includes(key))) reject("UNEXPECTED_FIELD");
}

function code(value:unknown) {
  if (!isCode(value)) reject("INVALID_EXTERNAL_ID");
  return value;
}

function amount(value:unknown,zero=false) {
  if (typeof value!=="string" || !/^(0|[1-9]\d{0,12})$/.test(value) ||
      (!zero && value==="0") || BigInt(value)>1_000_000_000_000n) reject("INVALID_AMOUNT");
  return value;
}

function amounts(raw:Record<string,unknown>):CommercialAmounts {
  const baseMinor=amount(raw.baseMinor,true);
  const taxMinor=amount(raw.taxMinor,true);
  const amountMinor=amount(raw.amountMinor);
  if (BigInt(baseMinor)+BigInt(taxMinor)!==BigInt(amountMinor)) reject("TOTAL_MISMATCH");
  const fiscalKey=Object.hasOwn(raw,"fiscalKey") ? code(raw.fiscalKey) : undefined;
  return {baseMinor,taxMinor,amountMinor,...(fiscalKey ? {fiscalKey} : {})};
}

function payment(raw:Record<string,unknown>) {
  const amountMinor=amount(raw.amountMinor);
  if (!Array.isArray(raw.lines) || !raw.lines.length || raw.lines.length>10) reject("INVALID_PAYMENT_LINES");
  const lines:SettlementLine[]=[];
  const seen=new Set<string>();
  let total=0n;
  for (const value of raw.lines) {
    const line=plain(value);
    allowOnly(line,["method","amountMinor"]);
    const method=line.method;
    if (typeof method!=="string" || !methods.has(method) || seen.has(method)) reject("INVALID_PAYMENT_METHOD");
    seen.add(method);
    const part=amount(line.amountMinor);
    total+=BigInt(part);
    lines.push({method:method as ExternalMethod,amountMinor:part});
  }
  if (total!==BigInt(amountMinor)) reject("PAYMENT_TOTAL_MISMATCH");
  // A split represents totals by method. Reordering lines does not change event identity.
  lines.sort((a,b)=>a.method===b.method ? 0 : a.method<b.method ? -1 : 1);
  return {paymentId:code(raw.paymentId),amountMinor,lines};
}

function normalize(scope:InvoiceScope,input:unknown):InvoiceEvent {
  const raw=plain(input);
  const {version,date,currency,issuerTaxId,establishment,pointOfSale,kind}=raw;
  if (issuerTaxId!==scope.issuerTaxId || establishment!==scope.establishment || pointOfSale!==scope.pointOfSale)
    reject("ISSUER_SCOPE_MISMATCH");
  if (currency!==scope.currency) reject("BOOK_CURRENCY_MISMATCH");
  if (typeof version!=="number" || !Number.isSafeInteger(version) || version<1) reject("INVALID_VERSION");
  if (!isDate(date) || date>scope.today) reject("INVALID_EVENT_DATE");
  if ((kind==="issued")!==(version===1)) reject("INVALID_VERSION");
  const common={eventId:code(raw.eventId),invoiceId:code(raw.invoiceId),version,date,currency,
    issuerTaxId,establishment,pointOfSale};
  const base=[...Object.keys(common),"kind"];
  const totals=["baseMinor","taxMinor","amountMinor","fiscalKey"];
  const settlement=["paymentId","amountMinor","lines"];
  switch (kind) {
    case "issued":
      allowOnly(raw,[...base,...totals,"number","dueDate"]);
      if (!isDate(raw.dueDate) || raw.dueDate<date) reject("INVALID_DUE_DATE");
      return {...common,kind,number:code(raw.number),dueDate:raw.dueDate,...amounts(raw)};
    case "credit":
      allowOnly(raw,[...base,...totals,"creditId"]);
      return {...common,kind,creditId:code(raw.creditId),...amounts(raw)};
    case "paid":
      allowOnly(raw,[...base,...settlement]);
      return {...common,kind,...payment(raw)};
    case "refunded":
      allowOnly(raw,[...base,...settlement,"refundId"]);
      return {...common,kind,refundId:code(raw.refundId),...payment(raw)};
    case "voided":
      allowOnly(raw,base);
      return {...common,kind};
    default: reject("UNKNOWN_INVOICE_EVENT");
  }
}

/** Validate and copy one adapter event without presuming the invoice is ready for posting. */
export function normalizeInvoiceEvent(scope:InvoiceScope,input:unknown):InvoiceEvent {
  validateScope(scope);
  return normalize(scope,input);
}

function claim(set:Set<string>,id:string,error:string) {
  if (set.has(id)) reject(error);
  set.add(id);
}

function project(events:InvoiceEvent[]) {
  const invoice=events[0];
  if (invoice.kind!=="issued") reject("MISSING_INVOICE");
  const payments=new Map<string,bigint>();
  let base=BigInt(invoice.baseMinor),tax=BigInt(invoice.taxMinor);
  let paid=0n,refunded=0n,credited=0n,voided=0n;
  let cancelled=false;
  for (let i=1;i<events.length;i++) {
    const entry=events[i];
    if (entry.version!==i+1) reject("MISSING_VERSION");
    if (entry.date<invoice.date) reject("EVENT_BEFORE_ISSUE");
    if (entry.date<events[i-1].date) reject("EVENT_DATE_REGRESSION");
    if (cancelled && entry.kind!=="refunded") reject("INVOICE_VOIDED");
    switch (entry.kind) {
      case "issued": reject("REPEATED_ISSUE");
      case "paid": {
        const value=BigInt(entry.amountMinor);
        if (value>base+tax-(paid-refunded)) reject("PAYMENT_EXCEEDS_DUE");
        payments.set(entry.paymentId,value);
        paid+=value;
        break;
      }
      case "credit":
        base-=BigInt(entry.baseMinor);
        tax-=BigInt(entry.taxMinor);
        if (base<0n || tax<0n) reject("CREDIT_EXCEEDS_INVOICE");
        credited+=BigInt(entry.amountMinor);
        break;
      case "voided":
        voided=base+tax;
        base=tax=0n;
        cancelled=true;
        break;
      case "refunded": {
        const remaining=payments.get(entry.paymentId);
        if (remaining===undefined) reject("UNKNOWN_PAYMENT");
        const value=BigInt(entry.amountMinor);
        if (value>remaining || value>paid-refunded-base-tax) reject("REFUND_EXCEEDS_DUE");
        payments.set(entry.paymentId,remaining-value);
        refunded+=value;
        break;
      }
    }
  }
  const net=base+tax;
  const due=net-paid+refunded;
  return {
    invoiceId:invoice.invoiceId,number:invoice.number,date:invoice.date,dueDate:invoice.dueDate,
    version:events.length,documentStatus:cancelled ? "voided" : credited===0n ? "issued" : net===0n ? "credited" : "adjusted",
    settlementStatus:due<0n ? "refund_due" : due===0n ? "settled" : paid===refunded ? "pending" : "partial",
    issuedMinor:invoice.amountMinor,creditedMinor:String(credited),voidedMinor:String(voided),
    netBaseMinor:String(base),netTaxMinor:String(tax),netMinor:String(net),
    paidMinor:String(paid),refundedMinor:String(refunded),netCollectedMinor:String(paid-refunded),
    dueMinor:String(due>0n ? due : 0n),refundDueMinor:String(due<0n ? -due : 0n),
  };
}

/**
 * Rebuild complete, bounded invoice histories for ONE previously verified scope.
 * Deliveries include known history where needed. No I/O, persistence, trust establishment or journal postings.
 * A missing version or a collision rejects the batch without returning a partial projection.
 */
export function projectInvoiceBatch(scope:InvoiceScope,deliveries:readonly unknown[]) {
  validateScope(scope);
  if (!Array.isArray(deliveries) || !deliveries.length || deliveries.length>200) reject("INVALID_BATCH_SIZE");
  const ids=new Map<string,string>();
  const versions=new Map<string,Map<number,InvoiceEvent>>();
  const fiscalKeys=new Set<string>(),numbers=new Set<string>(),credits=new Set<string>();
  const payments=new Set<string>(),refunds=new Set<string>();
  let duplicates=0;
  for (const input of deliveries) {
    const event=normalize(scope,input);
    const canonical=JSON.stringify(event);
    const previous=ids.get(event.eventId);
    if (previous!==undefined) {
      if (previous!==canonical) reject("EVENT_ID_CONFLICT");
      duplicates++;
      continue;
    }
    ids.set(event.eventId,canonical);
    const history=versions.get(event.invoiceId) ?? new Map<number,InvoiceEvent>();
    if (history.has(event.version)) reject("VERSION_CONFLICT");
    history.set(event.version,event);
    versions.set(event.invoiceId,history);
    if ((event.kind==="issued" || event.kind==="credit") && event.fiscalKey)
      claim(fiscalKeys,event.fiscalKey,"FISCAL_KEY_CONFLICT");
    switch (event.kind) {
      case "issued": claim(numbers,event.number,"DOCUMENT_NUMBER_CONFLICT"); break;
      case "credit": claim(credits,event.creditId,"CREDIT_ID_CONFLICT"); break;
      case "paid": claim(payments,event.paymentId,"PAYMENT_ID_CONFLICT"); break;
      case "refunded": claim(refunds,event.refundId,"REFUND_ID_CONFLICT"); break;
    }
  }
  const histories=[...versions.keys()].sort().map(id=>[...versions.get(id)!.values()].sort((a,b)=>a.version-b.version));
  return {reviewRequired:true as const,scope:{connectionId:scope.connectionId,familyId:scope.familyId,
    legalEntityId:scope.legalEntityId,bookId:scope.bookId,currency:scope.currency},
    duplicates,events:histories.flat(),invoices:histories.map(project)};
}
