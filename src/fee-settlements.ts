import {distributeCosts} from "../public/fee-allocation.js";
import type {Database} from "./database.ts";
import {readJsonObject} from "./http.ts";
import {tokenHash} from "./identity/crypto.ts";
import {dateInZone,validDate} from "./cash-closures.ts";
import type {Terms} from "./professional-fees.ts";

type Cost={label:string;amount:string;source?:string;material?:string;shared?:boolean};
type Service={id:string;day:string;name:string;category:string;gross:string;note:string;recorded:number;materialJson:string};
type Agreement={since:string;terms:string;revision:number};
const amount=(s:unknown):s is string=>typeof s==="string"&&/^[1-9]\d{0,12}$/.test(s)&&BigInt(s)<=1000000000000n;
const note=(s:unknown,min=0,max=200):s is string=>typeof s==="string"&&s.trim().length>=min&&s.length<=max;
const live=`j.reversal_of_entry_id IS NULL AND NOT EXISTS(SELECT 1 FROM journal_entries r
  WHERE r.family_id=j.family_id AND r.book_id=j.book_id AND r.reversal_of_entry_id=j.id)`;
const version=`SELECT coalesce(max(rowid),0) FROM fee_events WHERE family_id=? AND book_id=? AND cash_id=?`;
const history=`SELECT e.rowid seq,e.id,e.action,e.from_day AS "from",e.to_day AS "to",CAST(e.amount AS TEXT) amount,
  e.created_at recorded,e.method,e.note,u.username actor,e.payment_id paymentId,
  EXISTS(SELECT 1 FROM journal_entries r WHERE r.family_id=e.family_id AND r.book_id=e.book_id AND r.reversal_of_entry_id=e.payment_id) reversed`;
const source=`FROM fee_events e JOIN users u ON u.id=e.actor_id WHERE e.family_id=? AND e.book_id=? AND e.cash_id=?`;
const balances=`SELECT CAST(coalesce(sum(earned),0) AS TEXT) earned,
  CAST((SELECT coalesce(sum(amount),0) FROM fee_active_payments WHERE family_id=? AND book_id=? AND cash_id=?) AS TEXT) paid
  FROM fee_active_items WHERE family_id=? AND book_id=? AND cash_id=?`;

export async function feeSettlements(req:Request,db:Database,headers:Headers,keys:string[],actor:string,
    account:{currency:string;name:string;zone:string},access:string,latest:string){
  const [family,book,cash]=keys,url=new URL(req.url),p=url.searchParams;
  const reply=(data:unknown,status=200)=>Response.json(data,{status,headers});
  const error=(code="FEE_CONFLICT",status=409)=>reply({code},status);
  const invalid=()=>error("INVALID_INPUT",422);
  const today=dateInZone(new Date(),account.zone);
  if(req.method==="GET"&&p.has("event")){
    const row=await db.prepare(history+",e.payload "+source+" AND e.id=?").bind(...keys,p.get("event")).first<{payload:string}>();
    if(!row)return error("NOT_FOUND",404);
    const {payload,...data}=row;
    const {results:active}=await db.prepare("SELECT entry_id id FROM fee_active_items WHERE family_id=? AND book_id=? AND event_id=?")
      .bind(family,book,p.get("event")).all();
    const {results:payments}=await db.prepare(`SELECT p.day,coalesce(p.method,(SELECT group_concat(DISTINCT json_extract(line.value,'$.method'))
        FROM journal_entries j,json_each(j.payment_lines) line
        WHERE j.family_id=p.family_id AND j.book_id=p.book_id AND j.id=p.payment_id)) method,p.payment_id paymentId,p.action,
      CAST(min(a.finish,p.finish)-max(a.finish-a.amount,p.finish-p.amount) AS TEXT) amount
      FROM fee_approval_ranges a JOIN fee_payment_ranges p
        ON p.family_id=a.family_id AND p.book_id=a.book_id AND p.cash_id=a.cash_id
      WHERE a.family_id=? AND a.book_id=? AND a.cash_id=? AND a.id=? AND a.amount>0
        AND a.finish>p.finish-p.amount AND p.finish>a.finish-a.amount ORDER BY p.finish`)
      .bind(...keys,p.get("event")).all();
    return reply({...data,...JSON.parse(payload),active,payments});
  }
  const from=p.get("from"),to=p.get("to");
  if(!validDate(from)||!validDate(to)||to<from||to>today||Date.parse(to)-Date.parse(from)>365*86400000)return invalid();
  const post=req.method==="POST";
  if(!post&&req.method!=="GET")return error("METHOD_NOT_ALLOWED",405);
  if(post&&req.headers.get("origin")!==url.origin)return error("ORIGIN_REQUIRED",403);
  const input=post?await readJsonObject(req,90000):{};
  const id=req.headers.get("idempotency-key")??"";
  const hash=post?await tokenHash(JSON.stringify([actor,cash,from,to,input])):"";
  async function replay(){
    const prior=await db.prepare("SELECT fingerprint FROM fee_events WHERE family_id=? AND book_id=? AND id=?")
      .bind(family,book,id).first<{fingerprint:string}>();
    return prior?prior.fingerprint===hash?reply({id},201):error("IDEMPOTENCY_CONFLICT"):null;
  }
  if(post){
    if(!/^[\w-]{8,128}$/.test(id))return invalid();
    const repeated=await replay();
    if(repeated)return repeated;
  }
  const {results:revisions}=await db.prepare(`SELECT since,terms,revision FROM fee_agreements
    WHERE family_id=? AND book_id=? AND cash_id=? ORDER BY since DESC,revision DESC`).bind(...keys).all<Agreement>();
  const revision=revisions.reduce((n,a)=>Math.max(a.revision,n),0);
  const agreements=new Map<string,Terms>();
  for(const r of revisions)if(!agreements.has(r.since))agreements.set(r.since,JSON.parse(r.terms));
  const terms=(day:string)=>agreements.get([...agreements.keys()].find(m=>m<=day.slice(0,7))??"");
  const state=await db.prepare(`SELECT (${version}) seq,(${latest}) revision`).bind(...keys,...keys).first<{seq:number;revision:number}>();
  if(!state||state.revision!==revision||post&&(input.seq!==state.seq||input.revision!==revision||input.currency!==account.currency))return error();
  const action=input.action;
  const data:Record<string,unknown>={};
  let total=0n,first=from,last=to,paymentId:string|null=null,category:string|null=null,method:string|null=null;
  if(post&&!note(input.note))return invalid();

  if(action==="advance"||action==="pay"||action==="link"){
    const day=input.day;
    if(!validDate(day)||day>today||!amount(input.amount)||!note(input.note,3))return invalid();
    category=terms(day)?.payment??null;
    if(!category)return error("NO_AGREEMENT");
    total=BigInt(input.amount);
    first=last=day;
    if(action==="link"){
      if(!note(input.entryId,1,128))return invalid();
      paymentId=input.entryId;
    }else{
      if(typeof input.method!=="string"||!["cash","transfer","deposit","credit_card","debit_card","other"].includes(input.method))return invalid();
      method=input.method;
      paymentId=crypto.randomUUID();
      if(day<today)data.late=input.note;
    }
  }else{
    // A delayed service earns a fee on fulfillment, never twice on both dates.
    const {results:rows}=await db.prepare(`SELECT j.id,coalesce(f.effective_date,j.effective_date) day,a.name,
      j.category_account_id category,CAST(j.amount_minor AS TEXT) gross,j.note,j.created_at recorded,
      (WITH RECURSIVE originals(id) AS (
        SELECT j.id UNION SELECT v.entry_id FROM originals x CROSS JOIN visit_adjustments v
        ON v.family_id=j.family_id AND v.book_id=j.book_id AND v.replacement_id=x.id
      ) SELECT json_group_array(json_object('material',z.item_id,'label',z.name,'sku',z.sku,'unit',z.unit,
        'qty',z.quantity_milli,'price',z.unit_cost)) FROM (
          SELECT item_id,name,sku,unit,quantity_milli,unit_cost FROM service_supplies
          WHERE family_id=j.family_id AND book_id=j.book_id AND entry_id IN (SELECT id FROM originals)
          UNION ALL
          SELECT 'free:'||item_id,name,sku,unit,quantity_milli,unit_cost FROM free_visit_supplies
          WHERE family_id=j.family_id AND book_id=j.book_id AND visit_id=f.id
        ) z) materialJson
      FROM journal_entries j JOIN ledger_accounts a ON a.family_id=j.family_id AND a.book_id=j.book_id AND a.id=j.category_account_id
      LEFT JOIN visit_adjustments v ON v.family_id=j.family_id AND v.book_id=j.book_id AND v.entry_id=j.id AND v.operation='defer'
      LEFT JOIN free_visits f ON f.family_id=v.family_id AND f.book_id=v.book_id AND f.prepaid_entry=v.entry_id AND f.cancelled_at IS NULL
      WHERE j.family_id=? AND j.book_id=? AND j.cash_account_id=? AND j.kind='income' AND ${live}
        AND ((v.entry_id IS NULL AND j.effective_date BETWEEN ? AND ?) OR f.effective_date BETWEEN ? AND ?)
        AND NOT EXISTS(SELECT 1 FROM fee_items i WHERE i.family_id=j.family_id AND i.book_id=j.book_id AND i.entry_id=j.id)
      ORDER BY day,j.created_at,j.id LIMIT 501`).bind(...keys,from,to,from,to).all<Service>();
    const services=rows.map(({materialJson,...r})=>{
      const rule=terms(r.day)?.rules.find(rule=>rule.income===r.category);
      const used:{material:string;label:string;sku:string;unit:string;qty:number;price:number}[]=JSON.parse(materialJson);
      const materials=used.map(m=>({
        material:m.material,qty:m.qty,price:m.price,unit:m.unit,sku:m.sku,name:m.label,
        label:(m.qty/1000+" "+m.unit+" · "+m.sku+" · "+m.label).slice(0,90).trim(),
        amount:String((BigInt(m.qty)*BigInt(m.price)+500n)/1000n)
      }));
      // Never silently count a template and an actual material for the same procedure.
      const template=rule?.template??[];
      return {...r,bps:rule?.bps??null,costs:materials.length?materials.filter(m=>m.amount!=="0").map(({material,amount,label})=>({material,amount,label})):template,
        ...(materials.length?{materials,template}:{}),categories:rule?.costs??[]};
    });
    if(!post){
      const before=Number(p.get("before")??Number.MAX_SAFE_INTEGER);
      if(!Number.isSafeInteger(before))return invalid();
      const {results:events}=await db.prepare(history+" "+source+" AND e.rowid<? ORDER BY e.rowid DESC LIMIT 31").bind(...keys,before).all();
      const {results:expenses}=await db.prepare(`SELECT j.id,j.effective_date day,j.category_account_id category,
        j.cash_account_id cash,a.name,c.name account,CAST(j.amount_minor AS TEXT) amount,
        CAST(j.amount_minor-coalesce((SELECT sum(amount) FROM fee_cost_links l WHERE l.family_id=j.family_id AND l.book_id=j.book_id AND l.source_id=j.id),0) AS TEXT) available
        FROM journal_entries j JOIN ledger_accounts a ON a.family_id=j.family_id AND a.book_id=j.book_id AND a.id=j.category_account_id
        JOIN ledger_accounts c ON c.family_id=j.family_id AND c.book_id=j.book_id AND c.id=j.cash_account_id
        WHERE j.family_id=? AND j.book_id=? AND j.kind='expense' AND j.effective_date BETWEEN ? AND ? AND ${live}
        AND NOT EXISTS(SELECT 1 FROM purchase_receipts b WHERE b.family_id=j.family_id AND b.book_id=j.book_id AND b.entry_id=j.id)
        AND NOT EXISTS(SELECT 1 FROM fee_events e WHERE e.family_id=j.family_id AND e.book_id=j.book_id AND e.payment_id=j.id)
        ORDER BY j.effective_date DESC,j.id LIMIT 501`).bind(family,book,from,to)
        .all<{id:string;day:string;cash:string;category:string;amount:string;available:string}>();
      const past=await db.prepare(balances).bind(...keys,...keys).first<{earned:string;paid:string}>();
      const approved=await db.prepare("SELECT max(to_day) day FROM fee_events WHERE family_id=? AND book_id=? AND cash_id=? AND action='approve'")
        .bind(...keys).first<{day:string|null}>();
      return reply({...state,...past,through:approved?.day,events:events.slice(0,30),more:events.length>30,
        services:services.slice(0,500),limited:rows.length>500||expenses.length>500,
        expenses:expenses.slice(0,500).map(e=>({...e,payout:e.cash===cash&&e.category===terms(e.day)?.payment,
          reserved:[...agreements.values()].some(a=>a.payment===e.category)}))});
    }
    if((action!=="draft"&&action!=="review"&&action!=="approve")||!Array.isArray(input.items)||!input.items.length||input.items.length>500)return invalid();
    const shared:Cost[]=[];
    if(input.shared!==undefined){
      if(!Array.isArray(input.shared)||input.shared.length>10)return invalid();
      for(const c of input.shared){
        if(!amount(c?.amount)||!note(c.label,2,90)||Object.keys(c).some(k=>k!=="label"&&k!=="amount"))return invalid();
        shared.push({label:c.label.trim(),amount:c.amount});
      }
    }
    const chosen=new Set<string>(),byId=new Map(services.map(s=>[s.id,s])),items=[];
    for(const row of input.items){
      const s=byId.get(row?.id);
      if(!s||s.bps===null||chosen.has(s.id))return error();
      if(!Number.isInteger(row.bps)||row.bps<0||row.bps>10000||!note(row.reason,row.bps===s.bps?0:3)||
        !Array.isArray(row.costs)||row.costs.length>30)return invalid();
      chosen.add(s.id);
      let deductions=0n;
      const costs:Cost[]=[];
      const pending=new Map(s.materials?.filter(m=>m.amount!=="0").map(m=>[m.material,m]));
      for(const cost of row.costs){
        if(!amount(cost?.amount)||!note(cost.label,2,90))return invalid();
        const item:Cost={amount:cost.amount,label:cost.label.trim()};
        if(cost.shared!==undefined)return invalid();
        if(cost.material!==undefined){
          const original=pending.get(cost.material);
          if(!original||original.amount!==item.amount||original.label.trim()!==item.label||cost.source!==undefined)return invalid();
          item.material=cost.material;
          pending.delete(cost.material);
        }
        if(cost.source!==undefined){
          if(!note(cost.source,1,128))return invalid();
          item.source=cost.source;
        }
        deductions+=BigInt(item.amount);costs.push(item);
      }
      if(pending.size&&!note(row.reason,3))return invalid();
      const base=BigInt(s.gross)>deductions?BigInt(s.gross)-deductions:0n;
      items.push({id:s.id,day:s.day,name:s.name,gross:s.gross,bps:row.bps,costs,reason:row.reason,base:String(base),fee:"0"});
    }
    if(shared.length)data.shared=shared;
    const order=new Map(services.map((s,i)=>[s.id,i]));
    items.sort((a,b)=>order.get(a.id)!-order.get(b.id)!);
    const portions=distributeCosts(items.map(item=>BigInt(item.base)),shared);
    if(!portions)return invalid();
    items.forEach((item,index)=>{
      let base=BigInt(item.base);
      for(const share of portions[index]){
        item.costs.push(share);
        base-=BigInt(share.amount);
      }
      const fee=(base*BigInt(item.bps)+5000n)/10000n;
      item.base=String(base);
      item.fee=String(fee);
      total+=fee;
    });
    data.items=items;
    if(input.expected!==String(total))return error();
  }
  if(typeof action!=="string"||typeof input.note!=="string")return invalid();
  const payload=JSON.stringify(data);
  if(new TextEncoder().encode(payload).length>92000)return error("FEE_LIMIT",422);
  try{
    const saved=await db.prepare(`INSERT INTO fee_events
      SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,? WHERE EXISTS(${access} AND a.archived_at IS NULL)
        AND (${version})=? AND (${latest})=?
        AND (? IS NULL OR EXISTS(SELECT 1 FROM ledger_accounts WHERE family_id=? AND book_id=? AND id=? AND kind='expense' AND archived_at IS NULL))
      RETURNING id`).bind(...keys,id,actor,Date.now(),action,first,last,Number(total),payload,hash,paymentId,category,method,input.note.trim(),
        ...keys,actor,...keys,state.seq,...keys,revision,category,family,book,category).first();
    if(saved)return reply({id},201);
  }catch(e){
    if(String(e).includes("FEE_COST"))return error("FEE_COST");
    if(!/FEE_CONFLICT|UNIQUE constraint failed/.test(String(e)))throw e;
  }
  return await replay()??error();
}
