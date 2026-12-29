import { receptionPending } from "./reception-reviews.ts";
import { reasonsForDifference } from "../public/opening-reasons.js";
import type { Database } from "./database.ts";
import { authenticatedUser } from "./identity/routes.ts";
import { readJsonObject } from "./http.ts";
import { dateInZone, validDate, validAmount } from "./cash-closures.ts";

// Physical custody spans operators. A grant must cover every participating cash
// account. Validate membership again in the same statement that commits the event.
const access = `WITH context(f,b,u,d,ids) AS (VALUES(?,?,?,?,?)),
  selected AS MATERIALIZED (SELECT value id FROM context,json_each(ids)),
  allowed AS MATERIALIZED (
    SELECT c.*, CASE WHEN m.user_id IS NOT NULL THEN 1 ELSE 0 END manager, p.time_zone zone
    FROM context c JOIN books p ON p.family_id=c.f AND p.id=c.b AND p.kind='project' AND p.archived_at IS NULL
    LEFT JOIN family_memberships m ON m.family_id=c.f AND m.user_id=c.u
      AND m.role IN ('owner','administrator') AND m.revoked_at IS NULL
    LEFT JOIN cashier_grants g ON g.family_id=c.f AND g.book_id=c.b AND g.user_id=c.u AND g.revoked_at IS NULL
    WHERE m.user_id IS NOT NULL OR (g.id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM selected s WHERE NOT EXISTS (SELECT 1 FROM cashier_accounts a
        WHERE a.grant_id=g.id AND a.family_id=c.f AND a.book_id=c.b AND a.account_id=s.id)))
  )`;

// Only cash actually crossing the boundary changes the count. Non-cash legs
// (including split payments) stay in the original professional reports.
const balance = `, parts AS (
  SELECT
    COALESCE((SELECT SUM(CASE WHEN e.kind='income' THEN p.amount_minor ELSE -p.amount_minor END)
      FROM journal_entries e JOIN journal_payments p ON p.family_id=e.family_id AND p.book_id=e.book_id AND p.entry_id=e.id
      WHERE e.family_id=f AND e.book_id=b AND e.effective_date=d AND p.account_id IN selected AND p.method='cash'),0) sales,
    (SELECT COUNT(*) FROM journal_entries e JOIN journal_payments p ON p.family_id=e.family_id AND p.book_id=e.book_id AND p.entry_id=e.id
      WHERE e.family_id=f AND e.book_id=b AND e.effective_date=d AND p.account_id IN selected AND p.method='unspecified') missing,
    COALESCE((SELECT SUM(delta_minor) FROM change_events WHERE family_id=f AND book_id=b AND effective_date=d AND account_id IN selected),0) credits,
    COALESCE((SELECT SUM(CASE WHEN p.side='debit' THEN p.amount_minor ELSE -p.amount_minor END)
      FROM finance_events e JOIN finance_postings p ON p.family_id=e.family_id AND p.book_id=e.book_id
      AND p.event_id=e.id AND p.account_id=e.cash_account_id AND p.contract_id IS NULL
      WHERE e.family_id=f AND e.book_id=b AND e.effective_date=d AND e.method='cash' AND e.cash_account_id IN selected),0) finance,
    COALESCE((SELECT SUM(amount_minor*((to_account_id IN selected)-(from_account_id IN selected)))
      FROM journal_transfers WHERE family_id=f AND book_id=b AND effective_date=d),0) transfers,
    COALESCE((SELECT SUM(CASE WHEN action='deliver' THEN -amount ELSE amount END) FROM reception_events
      WHERE family_id=f AND book_id=b AND effective_date=d AND action IN ('open','fund','deliver')),0) custody
  FROM allowed
), totals AS (
  SELECT CAST(sales+credits+finance+transfers+custody AS TEXT) total,
    json_object('sales',CAST(sales AS TEXT),'credits',CAST(credits AS TEXT),
      'finance',CAST(finance AS TEXT),'transfers',CAST(transfers AS TEXT),
      'custody',CAST(custody AS TEXT),'missing',missing) summary FROM parts
)`;

const latest = `COALESCE((SELECT seq FROM reception_events WHERE family_id=f AND book_id=b ORDER BY seq DESC LIMIT 1),0)`;
const id = (s:unknown):s is string => typeof s==="string" && /^[\w-]{1,128}$/.test(s);
type Head = {version:number; accounts:string|null; last:string|null; lastAction:string|null; previous:number|null; lastCount:number|null; decision:string|null; manager:number; zone:string};
type Event = {seq:number;action:string;amount:number;openingReason:string|null;expected:number|null;note:string;at:number;actor:string;snapshot:string|null;confirmed:number};

export async function receptionRoute(request:Request, db:Database, headers:Headers) {
  const url=new URL(request.url);
  const path=/^\/api\/v1\/books\/([\w-]{1,128})\/reception$/.exec(url.pathname);
  if (!path) return;
  const json=(data:unknown,status=200)=>Response.json(data,{headers,status});
  const fail=(code:string,status=400)=>json({code,requestId:headers.get("x-request-id")},status);
  const family=url.searchParams.get("familyId"),book=path[1];
  if (!id(family)) return fail("INVALID_INPUT");
  const user=await authenticatedUser(request,db);
  if (!user) return fail("AUTH_REQUIRED",401);
  const write=request.method==="POST";
  if (!write && request.method!=="GET") return fail("METHOD_NOT_ALLOWED",405);
  if (write && request.headers.get("origin")!==url.origin) return fail("ORIGIN_REQUIRED",403);
  const input=write?await readJsonObject(request,6000):{};
  const keys=[family,book,user.id];
  const head=await db.prepare(access+`
    SELECT ${latest} version, manager, zone,
      (SELECT accounts FROM reception_events WHERE family_id=f AND book_id=b AND action!='confirm' ORDER BY seq DESC LIMIT 1) accounts,
      day.effective_date last,day.action lastAction,day.amount lastCount,review.decision,
      CASE WHEN review.decision='adjusted' THEN day.amount-review.received
        ELSE COALESCE(day.reserve,day.amount) END previous
    FROM allowed LEFT JOIN reception_events day ON day.seq=(SELECT seq FROM reception_events
      WHERE family_id=f AND book_id=b AND action IN ('open','close') ORDER BY seq DESC LIMIT 1)
    LEFT JOIN reception_events review ON review.delivery=day.seq`)
    .bind(...keys,"","[]").first<Head>();
  if (!head) return fail("NOT_FOUND",404);
  const now=new Date(),today=dateInZone(now,head.zone);
  const active=head.lastAction==="open"?head.last:null;
  const date=url.searchParams.get("date")??active??today;
  if (!validDate(date) || date>today) return fail("INVALID_DATE");
  const action=input.action;
  const manager=!!head.manager;
  const config=action==="configure",confirm=action==="confirm";
  if (write && (config||confirm) && !manager) return fail("NOT_FOUND",404);
  if (write && input.version!==head.version) return fail("RECEPTION_CHANGED",409);
  let accounts=head.accounts??"[]";
  if (config) {
    const list=input.accounts;
    if (active || date!==today) return fail("CLOSE_FIRST",409);
    if (!Array.isArray(list)||!list.length||list.length>20||!list.every(id)||new Set(list).size!==list.length)
      return fail("INVALID_INPUT");
    accounts=JSON.stringify(list);
  } else if (!write && head.last && date<=head.last) {
    const history=await db.prepare(`SELECT accounts FROM reception_events WHERE family_id=? AND book_id=?
      AND effective_date=? AND action='open'`).bind(family,book,date).first<{accounts:string}>();
    if (history) accounts=history.accounts;
  }
  const args=[...keys,date,accounts];
  if (!write) {
    const state=await db.prepare(access+balance+`
      SELECT total,summary FROM allowed, totals WHERE ${latest}=?`).bind(...args,head.version).first<{total:string;summary:string}>();
    if (!state) return manager?fail("RECEPTION_CHANGED",409):json({restricted:true});
    const {results:events}=await db.prepare(access+`
      SELECT r.seq,r.action,r.amount,r.opening_reason AS openingReason,r.expected,r.note,r.recorded_at at,u.username actor,r.snapshot,
        CASE WHEN r.action='close' THEN COALESCE(r.reserve,r.amount) END reserve, x.seq IS NOT NULL AND COALESCE(x.decision,'accepted')='accepted' confirmed,
        CASE WHEN x.seq IS NOT NULL THEN COALESCE(x.decision,'accepted') END decision,
        CASE WHEN x.seq IS NOT NULL THEN COALESCE(x.received,CASE WHEN r.action='deliver' THEN r.amount END) END received,
        reviewer.username reviewer,x.recorded_at reviewedAt,x.note reviewNote
      FROM allowed JOIN reception_events r ON r.family_id=f AND r.book_id=b AND r.effective_date=d
        JOIN users u ON u.id=r.actor
        LEFT JOIN reception_events x ON x.delivery=r.seq AND x.seq<=?
        LEFT JOIN users reviewer ON reviewer.id=x.actor
      WHERE r.action NOT IN ('configure','confirm') AND r.seq<=? ORDER BY r.seq`)
      .bind(...args,head.version,head.version).all<Event>();
    const pending=manager?await receptionPending(db,family,book,user.id):[];
    const upcoming=head.lastAction==="close" && date>head.last!;
    const close=events.find(e=>e.action==="close");
    return json({version:head.version,date,today,active,last:head.last,manager,accounts:JSON.parse(accounts),
      previous:upcoming?head.previous:null, lastCount:upcoming?head.lastCount:null,
      previousDecision:upcoming?head.decision:null,
      events,pending,expected:close?String(close.expected):state.total,summary:JSON.parse(close?.snapshot??state.summary),
      changed:!!close && close.snapshot!==state.summary});
  }

  if(typeof action!=="string" || !["configure","open","fund","deliver","handover","close","confirm"].includes(action))
    return fail("INVALID_INPUT");
  const note=typeof input.note==="string"?input.note.trim():"";
  // The last close is a comparison point only. The physical count is the
  // complete opening balance, even when the previous count was zero.
  if (Object.hasOwn(input,"added")) return fail("INVALID_INPUT");
  const openingExpected=action==="open"?head.previous:null;
  const reserve=action==="close"?(Object.hasOwn(input,"reserve")?input.reserve:input.amount):null;
  if(action==="close" ? !validAmount(reserve)||Number(reserve)>Number(input.amount) : Object.hasOwn(input,"reserve"))
    return fail("INVALID_INPUT");
  if(!confirm && (Object.hasOwn(input,"decision")||Object.hasOwn(input,"received")))return fail("INVALID_INPUT");
  const amount=config||confirm?"0":input.amount;
  if (!validAmount(amount)||note.length>300) return fail("INVALID_INPUT");
  const openingReason=input.openingReason??null;
  if (openingReason!==null && typeof openingReason!=="string") return fail("INVALID_INPUT");
  // Check access before exposing differences through validation errors.
  if (action==="open" && !manager && !await db.prepare(access+" SELECT 1 FROM allowed").bind(...args).first())
    return fail("NOT_FOUND",404);
  if (openingExpected!==null && Number(amount)!==openingExpected) {
    if (!reasonsForDifference(Number(amount)-openingExpected).some(r=>r.id===openingReason))
      return fail("OPENING_REASON_REQUIRED",422);
  } else if (openingReason!==null) return fail("INVALID_INPUT");
  const moving=action==="fund"||action==="deliver";
  const count=action==="close"||action==="handover";
  if (!config&&!confirm) {
    if (!head.accounts) return fail("SETUP_REQUIRED",409);
    if (action==="open" ? active || (head.last && date<=head.last) : date!==active)
      return fail("RECEPTION_CHANGED",409);
    if (moving && amount==="0") return fail("INVALID_INPUT");
    if ((moving||date<today||action==="handover"||
        (count && amount!==input.expected)||
        openingReason==="other") && !note)
      return fail("NOTE_REQUIRED",422);
  }
  const delivery=confirm && typeof input.delivery==="number" && Number.isSafeInteger(input.delivery)?input.delivery:null;
  if(confirm && !delivery)return fail("INVALID_INPUT");
  let decision:string|null=null,received:number|null=null;
  if(confirm){
    const source=await db.prepare(`SELECT accounts,action,amount,due,effective_date date
      FROM reception_review_amounts WHERE family_id=? AND book_id=? AND seq=? AND actor<>?`)
      .bind(family,book,delivery,user.id)
      .first<{action:string;amount:number;due:number|null;date:string;accounts:string}>();
    if(!source)return fail("NOT_FOUND",404);
    const proposed=source.due;
    // A legacy confirmation is valid only for a previously supported delivery.
    const choice=Object.hasOwn(input,"decision")?input.decision:(source.action==="deliver"?"accepted":null);
    if(choice!=="accepted"&&choice!=="disputed"&&choice!=="adjusted")return fail("INVALID_INPUT");
    if(choice!=="accepted"&&!note)return fail("NOTE_REQUIRED",422);
    if(choice==="adjusted"){
      if(proposed===null||!validAmount(input.received))return fail("INVALID_INPUT");
      received=Number(input.received);
      if(received===proposed || (source.action==="close" ? received>source.amount :
        received===0||received>proposed))return fail("INVALID_INPUT");
    }else{
      if(Object.hasOwn(input,"received"))return fail("INVALID_INPUT");
      if(proposed!==null)received=choice==="accepted"?proposed:0;
    }
    decision=choice;
    // The date belongs to the source even when reviewed from another shift.
    args[3]=source.date;
    args[4]=source.accounts;
  }
  const expected=typeof input.expected==="string"?input.expected:"";
  // The revision catches parallel clicks, including retries after a lost response.
  // The live balance catches a second operator posting while cash is being counted.
  const usesBalance=count||moving;
  const result=await db.prepare(access+(usesBalance?balance:"")+`
    INSERT INTO reception_events(family_id,book_id,effective_date,recorded_at,actor,action,accounts,amount,opening_reason,expected,note,snapshot,delivery,reserve,decision,received)
    SELECT f,b,d,?,u,?,ids,?,?,${count?"CAST(total AS INTEGER)":"?"},?,${action==="close"?"summary":"NULL"},?,?,?,?
    FROM allowed${usesBalance?",totals":""} WHERE ${latest}=?
      ${config||confirm?"AND manager=1":""}
      ${config?`AND NOT EXISTS (SELECT 1 FROM selected s WHERE NOT EXISTS(SELECT 1 FROM ledger_accounts a
        WHERE a.family_id=f AND a.book_id=b AND a.id=s.id AND a.kind='cash' AND a.archived_at IS NULL))
        AND NOT EXISTS (SELECT 1 FROM fee_agreements WHERE family_id=f AND book_id=b AND cash_id=json_extract(ids,'$[0]'))`:""}
      ${confirm?`AND EXISTS(SELECT 1 FROM reception_events r WHERE r.seq=? AND r.family_id=f AND r.book_id=b
        AND r.action IN ('open','fund','deliver','close') AND r.actor<>u AND NOT EXISTS (SELECT 1 FROM reception_events x WHERE x.delivery=r.seq))`:""}
      ${count||moving?"AND total=?":""}
      ${action==="deliver"?"AND CAST(total AS INTEGER)>=?":""}
      ${action==="close"?"AND json_extract(summary,'$.missing')=0":""}
    RETURNING seq`).bind(...args,now.getTime(),action,Number(amount),openingReason,...(count?[]:[openingExpected]),
      note,delivery,reserve===null?null:Number(reserve),decision,received,head.version,...(confirm?[delivery]:[]),...(count||moving?[expected]:[]),
      ...(action==="deliver"?[Number(amount)]:[])).first<{seq:number}>();
  return result?json({seq:result.seq},201):fail(config?"INVALID_ACCOUNTS":"RECEPTION_CHANGED",409);
}
