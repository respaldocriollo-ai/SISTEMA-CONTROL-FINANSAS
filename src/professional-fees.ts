import {feeSettlements} from "./fee-settlements.ts";
import type {Database} from "./database.ts";
import {authenticatedUser} from "./identity/routes.ts";
import {readJsonObject} from "./http.ts";

type Rule={income:string;bps:number;costs:string[];template?:{label:string;amount:string}[]};
export type Terms={payment:string;rules:Rule[]};
type Total={id:string;name:string;kind:string;amount:string};
const valid=(s:unknown):s is string=>typeof s==="string" && /^[\w-]{1,128}$/.test(s);

function normalize(input:Record<string,unknown>):Terms|null{
  const {payment,rules}=input;
  if(!valid(payment)||!Array.isArray(rules)||rules.length>100)return null;
  const used=new Set([payment]),clean:Rule[]=[];
  for(const r of rules){
    if(!r||!valid(r.income)||!Number.isInteger(r.bps)||r.bps<0||r.bps>10000||
       !Array.isArray(r.costs)||r.costs.length>100)return null;
    for(const key of [r.income,...r.costs]){
      if(!valid(key)||used.has(key))return null;
      used.add(key);
    }
    const item:Rule={income:r.income,bps:r.bps,costs:r.costs};
    if(r.template!==undefined){
      if(!Array.isArray(r.template)||r.template.length>30)return null;
      item.template=[];
      for(const c of r.template){
        if(typeof c?.label!=="string"||c.label.trim().length<2||c.label.length>90||
          typeof c.amount!=="string"||!/^[1-9]\d{0,12}$/.test(c.amount)||BigInt(c.amount)>1000000000000n)return null;
        item.template.push({label:c.label.trim(),amount:c.amount});
      }
    }
    clean.push(item);
  }
  return {payment,rules:clean};
}

export function settlement(terms:Terms,totals:Total[]){
  const byId=new Map(totals.map(row=>[row.id,row]));
  const value=(id:string)=>BigInt(byId.get(id)?.amount??0);
  const assigned=new Set([terms.payment]);
  let earned=0n;
  const lines=terms.rules.map(rule=>{
    assigned.add(rule.income);
    const income=value(rule.income);
    let costs=0n;
    for(const id of rule.costs){assigned.add(id);costs+=value(id);}
    const base=income>costs?income-costs:0n;
    const fee=(base*BigInt(rule.bps)+5000n)/10000n;
    earned+=fee;
    return {...rule,gross:String(income),deductions:String(costs),base:String(base),fee:String(fee)};
  });
  const paid=value(terms.payment);
  return {lines,earned:String(earned),paid:String(paid),difference:String(earned-paid),
    unassigned:totals.filter(t=>!assigned.has(t.id)&&value(t.id)!==0n)};
}

export async function feesRoute(request:Request,db:Database,headers:Headers){
  const url=new URL(request.url);
  const match=/^\/api\/v1\/books\/([\w-]{1,128})\/fees$/.exec(url.pathname);
  if(!match)return;
  const json=(data:unknown,status=200)=>Response.json(data,{headers,status});
  const fail=(code:string,status=400)=>json({code,requestId:headers.get("x-request-id")},status);
  const user=await authenticatedUser(request,db);
  if(!user)return fail("AUTH_REQUIRED",401);
  const book=match[1],family=url.searchParams.get("familyId"),cash=url.searchParams.get("cashId"),month=url.searchParams.get("month");
  if(!valid(family)||!valid(cash)||!month||!/^([1-9]\d{3})-(0[1-9]|1[0-2])$/.test(month))return fail("INVALID_INPUT");
  const access=`SELECT b.currency,a.name,b.time_zone zone,
    EXISTS(SELECT 1 FROM service_prices s WHERE s.family_id=b.family_id AND s.book_id=b.id) hasServicePrices,
    EXISTS(SELECT 1 FROM fee_events e
    WHERE e.family_id=a.family_id AND e.book_id=a.book_id AND e.cash_id=a.id) hasEvents FROM books b JOIN family_memberships m ON m.family_id=b.family_id
    JOIN ledger_accounts a ON a.family_id=b.family_id AND a.book_id=b.id
    WHERE b.family_id=? AND b.id=? AND a.id=? AND m.user_id=? AND m.role IN ('owner','administrator')
    AND m.revoked_at IS NULL AND b.kind='project' AND b.archived_at IS NULL AND a.kind='cash'`;
  const keys=[family,book,cash];
  const account=await db.prepare(access).bind(...keys,user.id).first<{currency:string;name:string;zone:string}>();
  if(!account)return fail("NOT_FOUND",404);
  const latest=`SELECT coalesce(max(revision),0) FROM fee_agreements WHERE family_id=? AND book_id=? AND cash_id=?`;
  if(url.searchParams.get("mode")==="settlements")return feeSettlements(request,db,headers,keys,user.id,account,access,latest);
  if(request.method==="POST"){
    if(request.headers.get("origin")!==url.origin)return fail("ORIGIN_REQUIRED",403);
    const input=await readJsonObject(request,32000);
    const terms=normalize(input),revision=input.revision;
    if(!terms||typeof revision!=="number"||!Number.isSafeInteger(revision)||revision<0||input.currency!==account.currency)
      return fail("INVALID_INPUT");
    const expected=[{id:terms.payment,kind:"expense"},...terms.rules.flatMap(r=>[
      {id:r.income,kind:"income"},...r.costs.map(id=>({id,kind:"expense"}))])];
    const saved=await db.prepare(`INSERT INTO fee_agreements
      SELECT ?,?,?,?,?,?,?,? WHERE EXISTS(${access} AND a.archived_at IS NULL
        AND a.id IS NOT (SELECT json_extract(r.accounts,'$[0]') FROM reception_events r
          WHERE r.family_id=a.family_id AND r.book_id=a.book_id AND r.action!='confirm' ORDER BY seq DESC LIMIT 1))
      AND (${latest})=? AND NOT EXISTS(
        SELECT 1 FROM json_each(?) j WHERE NOT EXISTS(SELECT 1 FROM ledger_accounts l
        WHERE l.family_id=? AND l.book_id=? AND l.id=json_extract(j.value,'$.id')
        AND l.kind=json_extract(j.value,'$.kind')))
      RETURNING revision`).bind(...keys,revision+1,month,JSON.stringify(terms),user.id,Date.now(),
        ...keys,user.id,...keys,revision,JSON.stringify(expected),family,book).first();
    return saved?json(saved,201):fail("STALE_ACCESS",409);
  }
  if(request.method!=="GET")return fail("METHOD_NOT_ALLOWED",405);
  // One row per original receipt, even for split payments. Restate the original
  // month on reversal, so a different month's percentage never applies to it.
  const {results}=await db.prepare(`WITH amounts AS (
    SELECT e.category_account_id id,SUM(e.amount_minor) amount FROM journal_entries e
    WHERE e.family_id=? AND e.book_id=? AND e.cash_account_id=? AND e.effective_date BETWEEN ? AND ?
    AND NOT EXISTS(SELECT 1 FROM purchase_receipts p WHERE p.family_id=e.family_id AND p.book_id=e.book_id AND p.entry_id=e.id)
    AND e.reversal_of_entry_id IS NULL AND NOT EXISTS(SELECT 1 FROM journal_entries r
      WHERE r.family_id=e.family_id AND r.book_id=e.book_id AND r.reversal_of_entry_id=e.id)
    GROUP BY e.category_account_id)
    SELECT a.id,a.name,a.kind,CAST(coalesce(t.amount,0) AS TEXT) amount FROM ledger_accounts a
    LEFT JOIN amounts t ON t.id=a.id WHERE a.family_id=? AND a.book_id=? AND a.kind IN ('income','expense')
    ORDER BY a.name,a.id LIMIT 501`).bind(...keys,month+"-01",month+"-31",family,book).all<Total>();
  if(results.length>500)return fail("CATEGORY_LIMIT",422);
  const version=await db.prepare(`SELECT (${latest}) revision,v.since,v.terms,
    (SELECT min(since) FROM fee_agreements WHERE family_id=? AND book_id=? AND cash_id=? AND since>?) next
    FROM (SELECT 1) LEFT JOIN (SELECT since,terms FROM fee_agreements
    WHERE family_id=? AND book_id=? AND cash_id=? AND since<=? ORDER BY since DESC,revision DESC LIMIT 1) v ON 1
    WHERE EXISTS(${access})`).bind(...keys,...keys,month,...keys,month,...keys,user.id)
    .first<{revision:number;since:string|null;terms:string|null;next:string|null}>();
  if(!version)return fail("NOT_FOUND",404);
  const terms:Terms=version.terms?JSON.parse(version.terms):{payment:"",rules:[]};
  return json({...account,...version,terms,month,totals:results,...settlement(terms,results)});
}
