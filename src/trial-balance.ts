import type {Database} from "./database.ts";
import {authenticatedUser} from "./identity/routes.ts";

type Row={id:string|null;name:string;kind:string;opening:string;debit:string;credit:string;
  count:number;total:number;currency:string;bookName:string;archived:boolean};

// 50,000 lines at the ledger cap of 10^12 minor units each fit SQLite INTEGER.
// Cast before crossing D1's JS boundary. Fail closed on oversized or broken books.
const trial=`WITH access AS MATERIALIZED (
  SELECT b.family_id,b.id,b.name,b.currency FROM books b JOIN family_memberships m
    ON m.family_id=b.family_id AND m.user_id=? AND m.revoked_at IS NULL
  WHERE b.family_id=? AND b.id=? AND b.archived_at IS NULL
), lines AS MATERIALIZED (
  SELECT p.account_id,p.effective_date,p.side,p.amount_minor FROM access b
    JOIN journal_postings p ON p.family_id=b.family_id AND p.book_id=b.id
    WHERE p.effective_date<=? LIMIT 50001
), balances AS (
  SELECT account_id,COUNT(*) AS n,
    SUM(CASE WHEN effective_date<? THEN CASE side WHEN 'debit' THEN amount_minor ELSE -amount_minor END ELSE 0 END) AS opening,
    SUM(CASE WHEN effective_date>=? AND side='debit' THEN amount_minor ELSE 0 END) AS debit,
    SUM(CASE WHEN effective_date>=? AND side='credit' THEN amount_minor ELSE 0 END) AS credit
  FROM lines GROUP BY account_id
)
SELECT b.name AS bookName,b.currency,a.id,a.name,a.kind,a.archived_at IS NOT NULL AS archived,
   (SELECT COUNT(*) FROM lines) AS total,v.n AS count,CAST(v.opening AS TEXT) AS opening,
   CAST(v.debit AS TEXT) AS debit,CAST(v.credit AS TEXT) AS credit
FROM access b LEFT JOIN balances v ON 1
LEFT JOIN ledger_accounts a ON a.family_id=b.family_id AND a.book_id=b.id AND a.id=v.account_id
ORDER BY a.kind,a.name,a.id LIMIT 501`;

function date(value:string) {
  return /^[1-9]\d{3}-\d\d-\d\d$/.test(value) && Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().slice(0,10)===value;
}
export async function trialBalanceRoute(request:Request,db:Database,headers:Headers) {
  const url=new URL(request.url);
  const match=/^\/api\/v1\/books\/([\w-]{1,128})\/trial-balance$/.exec(url.pathname);
  if(!match) return;
  const json=(body:unknown,status=200)=>Response.json(body,{status,headers});
  const error=(code:string,status:number)=>json({code,requestId:headers.get("x-request-id")},status);
  if(request.method!=="GET") return error("METHOD_NOT_ALLOWED",405);
  const user=await authenticatedUser(request,db);
  if(!user) return error("AUTH_REQUIRED",401);
  const family=url.searchParams.get("familyId")??"";
  const from=url.searchParams.get("from")??"",to=url.searchParams.get("to")??"";
  if(!/^[\w-]{1,128}$/.test(family) || !date(from) || !date(to) || from>to ||
      Date.parse(to)-Date.parse(from)>365*86400000) return error("INVALID_DATE_RANGE",400);
  const {results}=await db.prepare(trial).bind(user.id,family,match[1],to,from,from,from).all<Row>();
  if(!results.length) return error("NOT_FOUND",404);
  const {bookName,currency,total}=results[0];
  if(total>50000 || results.length>500) return error("TRIAL_CAPACITY",422);
  let opening=0n,debit=0n,credit=0n,positive=0n,negative=0n,count=0;
  const rows=[];
  for(const item of results) {
    if(!item.id) continue;
    count+=item.count;
    const initial=BigInt(item.opening),dr=BigInt(item.debit),cr=BigInt(item.credit);
    opening+=initial;
    debit+=dr;
    credit+=cr;
    const end=initial+dr-cr;
    const closingDebit=end>0n?end:0n,closingCredit=end<0n?-end:0n;
    positive+=closingDebit;
    negative+=closingCredit;
    rows.push({id:item.id,name:item.name,kind:item.kind,archived:Boolean(item.archived),
      openingMinor:String(initial),debitMinor:String(dr),creditMinor:String(cr),
      closingDebitMinor:String(closingDebit),closingCreditMinor:String(closingCredit)});
  }
  if(count!==total || opening!==0n || debit!==credit || positive!==negative) return error("TRIAL_IMBALANCE",409);
  return json({bookName,currency,from,to,rows,postingCount:total,totals:{
    openingMinor:"0",debitMinor:String(debit),creditMinor:String(credit),
    closingDebitMinor:String(positive),closingCreditMinor:String(negative)}});
}
