import {projectedCosts} from "../public/loan-cycle.js";
import {readOpening,openingPlans} from "./finance-opening.ts";
import {contractStatement} from "./contract-statement.ts";
import type {Database} from "./database.ts";
import {readJsonObject} from "./http.ts";
import {authenticatedUser} from "./identity/routes.ts";
import {tokenHash} from "./identity/crypto.ts";
import {financingEntry} from "./domain/financing.ts";

const id=/^[\w-]{1,128}$/;
const validDate=(d:unknown):d is string=>typeof d==="string" && /^[1-9]\d{3}-\d\d-\d\d$/.test(d) &&
  Number.isFinite(Date.parse(d)) && new Date(d).toISOString().slice(0,10)===d;
type Terms={dueDay:number|null;limitMinor:string;kind:"borrowed"|"lent"|"card";currency:string;zone:string;role:string;startDate:string;archived:number};
type Operation="opening"|"disbursement"|"payment"|"purchase"|"charge"|"refund";
type Components={
  operation:Operation;principalMinor:number;interestMinor:number;feeMinor:number;
  cashId:string|null;purchaseId:string|null;interestId:string|null;feeId:string|null;
  method:string|null;purchaseEventId:string|null;
};
const projection=`operation,principal_minor principalMinor,interest_minor interestMinor,fee_minor feeMinor,
  cash_account_id cashId,purchase_account_id purchaseId,interest_category_id interestId,fee_category_id feeId,
  method,purchase_event_id purchaseEventId`;

function parse(body:Record<string,unknown>):Components|null {
  const {operation,cashId=null,purchaseId=null,interestId=null,feeId=null,method=null,purchaseEventId=null}=body;
  if(operation!=="opening" && operation!=="disbursement" && operation!=="payment" && operation!=="purchase" && operation!=="charge" && operation!=="refund") return null;
  if([cashId,purchaseId,interestId,feeId,purchaseEventId].some(v=>v!==null && (typeof v!=="string" || !id.test(v)))) return null;
  if(cashId===null ? method!==null : method!=="cash" && method!=="transfer" && method!=="deposit") return null;
  if((operation==="refund")!==(purchaseEventId!==null)) return null;
  const parts=[body.principalMinor??"0",body.interestMinor??"0",body.feeMinor??"0"];
  if(parts.some(n=>typeof n!=="string" || !/^(0|[1-9]\d{0,12})$/.test(n) || Number(n)>1e12)) return null;
  const [principalMinor,interestMinor,feeMinor]=parts.map(Number);
  return {operation,principalMinor,interestMinor,feeMinor,cashId,purchaseId,interestId,feeId,method,purchaseEventId} as Components;
}

// The route is gated independently of contract registration while report consumers migrate.
export async function financeEventRoute(request:Request,db:Database,headers:Headers) {
  const url=new URL(request.url);
  const match=/^\/api\/v1\/books\/([\w-]{1,128})\/finance\/contracts\/([\w-]{1,128})\/events$/.exec(url.pathname);
  if(!match) return;
  const [,book,contract]=match;
  const json=(data:unknown,status=200)=>Response.json(data,{status,headers});
  const error=(code:string,status=400)=>json({code,requestId:headers.get("x-request-id")},status);
  const user=await authenticatedUser(request,db);
  if(!user) return error("AUTH_REQUIRED",401);
  const family=url.searchParams.get("familyId")??"";
  if(!id.test(family)) return error("INVALID_INPUT");
  const scope=[family,book,contract];
  const terms=await db.prepare(`SELECT c.kind,c.due_day dueDay,CAST(c.limit_minor AS TEXT) limitMinor,b.currency,b.time_zone zone,m.role,c.start_date startDate,
      EXISTS(SELECT 1 FROM finance_contract_history a WHERE a.family_id=c.family_id AND a.book_id=c.book_id
        AND a.contract_id=c.id AND a.action='archive') archived
    FROM finance_contracts c JOIN books b ON b.family_id=c.family_id AND b.id=c.book_id AND b.currency=c.currency
    JOIN family_memberships m ON m.family_id=b.family_id AND m.user_id=? AND m.revoked_at IS NULL
    WHERE c.family_id=? AND c.book_id=? AND c.id=? AND b.archived_at IS NULL`)
    .bind(user.id,...scope).first<Terms>();
  if(!terms) return error("NOT_FOUND",404);
  if(request.method==="GET"){
    if(url.searchParams.has("from") || url.searchParams.has("to")){
      const from=url.searchParams.get("from"),to=url.searchParams.get("to");
      if(!validDate(from) || !validDate(to) || from>to || Date.parse(to)-Date.parse(from)>365*86400000 ||
        url.searchParams.has("before")) return error("INVALID_DATE_RANGE");
      const statement=await contractStatement(db,scope,from,to,terms.currency);
      return statement?json(statement):error("STATEMENT_CAPACITY",422);
    }
    const cursor=url.searchParams.get("before")??"9007199254740991";
    if(!/^[1-9]\d{0,15}$/.test(cursor) || !Number.isSafeInteger(Number(cursor))) return error("INVALID_CURSOR");
    // Capture the latest book balance and its first page in one snapshot.
    const first=!url.searchParams.has("before");
    const {results}=await db.prepare(`WITH latest AS MATERIALIZED (
      SELECT CAST(balance_minor AS TEXT) AS balanceMinor,CAST(drawn_minor AS TEXT) AS drawnMinor
      FROM finance_event_balances WHERE family_id=? AND book_id=? AND contract_id=? AND ?=1
      ORDER BY sequence DESC LIMIT 1
    )
    SELECT id,sequence,effective_date effectiveDate,recorded_at recordedAt,
      reversal_of_event_id reversalOf,reason,external_reference reference,${projection},
      loan_action loanAction,revised_minor revisedMinor,insurance_minor insuranceMinor,plan_id planId,obligation_id obligationId,obligation_revision obligationRevision,latest.balanceMinor,latest.drawnMinor
      FROM finance_events LEFT JOIN latest ON 1
      WHERE family_id=? AND book_id=? AND contract_id=? AND sequence<? ORDER BY sequence DESC LIMIT 51`)
      .bind(...scope,Number(first),...scope,Number(cursor))
      .all<Components & {sequence:number;balanceMinor:string|null;drawnMinor:string|null}>();
    const events=results.slice(0,50).map(({balanceMinor,drawnMinor,...row})=>({...row,
      principalMinor:String(row.principalMinor),interestMinor:String(row.interestMinor),feeMinor:String(row.feeMinor)}));
    const balance=first?{plans:results.length?await openingPlans(db,scope,results[0].sequence,terms.dueDay??undefined):[],balanceMinor:results[0]?.balanceMinor??"0",drawnMinor:results[0]?.drawnMinor??"0"}:{};
    return json({currency:terms.currency,events,nextBefore:results.length>50?events.at(-1)!.sequence:null,...balance});
  }
  if(request.method!=="POST") return error("METHOD_NOT_ALLOWED",405);
  if(request.headers.get("origin")!==url.origin) return error("ORIGIN_REQUIRED",403);
  if(!["owner","administrator"].includes(terms.role)) return error("NOT_FOUND",404);
  const key=request.headers.get("idempotency-key")??"";
  if(!id.test(key)) return error("IDEMPOTENCY_KEY_REQUIRED");
  const body=await readJsonObject(request,4096);
  const {currency,sequence,effectiveDate,reversalOf=null}=body;
  const common=["currency","sequence","effectiveDate","reason","reference"];
  const allowed=common.concat(reversalOf===null?["operation","principalMinor","interestMinor","feeMinor","cashId",
    "purchaseId","interestId","feeId","method","purchaseEventId"]:["reversalOf"]);
  let planId:string|null=null;
  const newLoan=body.operation==="disbursement" && terms.kind==="borrowed" && Object.hasOwn(body,"plan");
  if(body.operation==="opening" || newLoan)allowed.push("plan");
  if(Object.hasOwn(body,"planId")){
    if(body.operation!=="payment" || typeof body.planId!=="string" || !id.test(body.planId)
        || Object.hasOwn(body,"obligationId"))return error("FINANCE_PLAN_INVALID",422);
    planId=body.planId;
    allowed.push("planId");
  }
  const {loanAction,revisedMinor,insuranceMinor}=body;
  const amount=(n:unknown)=>typeof n==="string" && /^[1-9]\d{0,12}$/.test(n) && Number(n)<=1e12;
  if(loanAction!==undefined || revisedMinor!==undefined || insuranceMinor!==undefined){
    if(terms.kind!=="borrowed" || body.operation!=="payment" || reversalOf!==null
      || (loanAction!==undefined && (!planId || !["shorten","reduce","payoff"].includes(String(loanAction)) || typeof loanAction!=="string"))
      || (loanAction==="reduce"?!amount(revisedMinor):revisedMinor!==undefined)
      || (insuranceMinor!==undefined && (!amount(insuranceMinor)||Number(insuranceMinor)>Number(body.feeMinor??0))))
      return error("FINANCE_PLAN_INVALID",422);
    allowed.push("loanAction","revisedMinor","insuranceMinor");
  }
  // Preserve the exact pre-0040 fingerprint for every unallocated operation.
  let obligationId:string|null=null,obligationRevision:number|null=null;
  if(Object.hasOwn(body,"obligationId") || Object.hasOwn(body,"obligationRevision")){
    if(reversalOf!==null || body.operation!=="payment" || typeof body.obligationId!=="string" ||
      !id.test(body.obligationId) || typeof body.obligationRevision!=="number" ||
      !Number.isSafeInteger(body.obligationRevision) || body.obligationRevision<1) return error("INVALID_INPUT");
    obligationId=body.obligationId;
    obligationRevision=body.obligationRevision;
    allowed.push("obligationId","obligationRevision");
  }
  if(Object.keys(body).some(k=>!allowed.includes(k)) || currency!==terms.currency || !validDate(effectiveDate) ||
    typeof sequence!=="number" || !Number.isSafeInteger(sequence) || sequence<1 ||
    (reversalOf!==null && (typeof reversalOf!=="string" || !id.test(reversalOf)))) return error("INVALID_INPUT");
  let planTerms:string|null=null;
  if(body.operation==="opening" || newLoan){
    const plan=readOpening(body.plan,effectiveDate,terms.kind==="borrowed"?terms.limitMinor:undefined);
    if(!plan || terms.kind==="lent")return error("FINANCE_PLAN_INVALID",422);
    if(newLoan && (plan.loanDate!==effectiveDate || plan.firstDue<effectiveDate ||
      body.principalMinor!==terms.limitMinor || plan.paid || BigInt(plan.paidMinor??0)))
      return error("FINANCE_PLAN_INVALID",422);
    planTerms=JSON.stringify(plan);
  }
  const {reason="",reference=""}=body;
  if(typeof reason!=="string" || typeof reference!=="string" || reason.length>180 || reference.length>80 ||
      /[\p{Cc}\p{Cf}]/u.test(reason+reference) || /(?:\p{Nd}[ ./-]*){12}/u.test(reason+reference)) return error("INVALID_INPUT");
  const now=Date.now();
  const today=new Intl.DateTimeFormat("sv-SE",{timeZone:terms.zone,year:"numeric",month:"2-digit",day:"2-digit"}).format(now);
  if(effectiveDate<terms.startDate || effectiveDate>today) return error("INVALID_DATE",422);
  const fingerprint=await tokenHash(JSON.stringify([contract,allowed.map(k=>body[k]??null)]));
  async function replay() {
    const prior=await db.prepare(`SELECT id,sequence,fingerprint FROM finance_events
      WHERE family_id=? AND book_id=? AND actor_id=? AND idempotency_key=?`)
      .bind(family,book,user!.id,key).first<{id:string;sequence:number;fingerprint:string}>();
    if(prior) return prior.fingerprint===fingerprint?json({id:prior.id,sequence:prior.sequence},201):error("IDEMPOTENCY_CONFLICT",409);
  }
  const previous=await replay();
  if(previous) return previous;
  if(terms.archived) return error("CONTRACT_ARCHIVED",409);
  if((reversalOf || effectiveDate<today) && !reason.trim()) return error("REASON_REQUIRED",422);
  let part:Components|null;
  if(reversalOf){
    // The caller never chooses the installment for a reversal. SQL checks
    // the observed revision again when the new event is inserted.
    const original=await db.prepare(`SELECT ${projection},plan_id planId,obligation_id obligationId,
        (SELECT o.revision FROM obligation_status o WHERE o.family_id=e.family_id AND o.book_id=e.book_id
          AND o.id=e.obligation_id) obligationRevision
      FROM finance_events e WHERE family_id=? AND book_id=? AND contract_id=?
        AND id=? AND reversal_of_event_id IS NULL AND effective_date<=?`)
      .bind(...scope,reversalOf,effectiveDate).first<Components & {planId:string|null;obligationId:string|null;obligationRevision:number|null}>();
    if(!original) return error("INVALID_OPERATION",422);
    obligationId=original.obligationId;
    obligationRevision=original.obligationRevision;
    part=original;
    planId=original.planId;
  }else part=parse(body);
  if(!part) return error("INVALID_OPERATION",422);
  if(planTerms && terms.kind==="borrowed"){
    const opening=JSON.parse(planTerms);
    if(projectedCosts(opening,part.principalMinor)>=BigInt(opening.installmentMinor))
      return error("FINANCE_PLAN_INVALID",422);
  }
  if(loanAction==="reduce"){
    const [plan]=await openingPlans(db,scope,sequence-1);
    if(!plan || !("progress" in plan) || plan.id!==planId ||
      BigInt(String(revisedMinor))>=BigInt(plan.progress.unit) ||
      BigInt(String(revisedMinor))<=projectedCosts(plan,BigInt(plan.balanceMinor)-BigInt(part.principalMinor)))
      return error("FINANCE_PLAN_INVALID",422);
  }
  const base={familyId:family,bookId:book,currency};
  const account=(value:string|null,kind:"income"|"expense"|"cash")=>value ? {...base,id:value,kind} : undefined;
  const category=terms.kind==="lent"?"income":"expense";
  try {
    financingEntry({...base,id:contract,kind:terms.kind},{operation:part.operation,principal:BigInt(part.principalMinor),
      interest:BigInt(part.interestMinor),fee:BigInt(part.feeMinor),cash:account(part.cashId,"cash"),
      purchase:account(part.purchaseId,"expense"),interestCategory:account(part.interestId,category),
      feeCategory:account(part.feeId,category)});
  }catch{return error("INVALID_COMPONENTS",422);}
  const event=crypto.randomUUID();
  if(planTerms)planId=event;
  try{
    const result=await db.prepare(`INSERT INTO finance_events
      (family_id,book_id,id,contract_id,sequence,currency,operation,effective_date,recorded_at,actor_id,reason,
       external_reference,idempotency_key,fingerprint,principal_minor,interest_minor,fee_minor,cash_account_id,
       purchase_account_id,interest_category_id,fee_category_id,method,purchase_event_id,reversal_of_event_id,local_today,
       obligation_id,obligation_revision,plan_id,plan_terms,loan_action,revised_minor,insurance_minor)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) RETURNING id`)
      .bind(family,book,event,contract,sequence,currency,part.operation,effectiveDate,now,user.id,reason.trim()||null,
        reference.trim()||null,key,fingerprint,part.principalMinor,part.interestMinor,part.feeMinor,part.cashId,
        part.purchaseId,part.interestId,part.feeId,part.method,part.purchaseEventId,reversalOf,today,
        obligationId,obligationRevision,planId,planTerms,typeof loanAction==="string"?loanAction:null,Number(revisedMinor)||null,Number(insuranceMinor)||0).first<{id:string}>();
    if(result?.id===event) return json({id:event,sequence},201);
  } catch(cause) {
    if(!(cause instanceof Error) || !/FINANCE_|UNIQUE constraint failed|CHECK constraint failed|FOREIGN KEY constraint failed/.test(cause.message)) throw cause;
    const prior=await replay();
    if(prior) return prior;
    const code=cause.message.match(/\bFINANCE_[A-Z_]+\b/)?.[0];
    if(code==="FINANCE_SCOPE_DENIED") return error("NOT_FOUND",404);
    if(code && /^FINANCE_(PLAN_INVALID|PLAN_BALANCE|PLAN_SCHEDULE|OVERPAYMENT|LIMIT_EXCEEDED|DATE_INVALID|OPERATION_INVALID|AMOUNT_INVALID|ACCOUNT_INVALID|METHOD_INVALID|REASON_REQUIRED|REFUND_INVALID|SHARED_CASH|SCHEDULE_REQUIRED|SCHEDULE_MISMATCH|SCHEDULE_EXCESS)$/.test(code))
      return error(code,422);
    return error(code??"FINANCE_CONFLICT",409);
  }
  return error("FINANCE_CONFLICT",409);
}
