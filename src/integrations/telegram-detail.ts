import type {Database} from "../database.ts";
import type {TelegramAction} from "./telegram.ts";

type Request=Extract<TelegramAction,{kind:"summary"}>;
type Row={day:string;at:number;category:string;amount:string};

// The two sets are disjoint. Read the dated result lines once (never join
// payment splits), then use the existing indexed feeds for late entries.
// Only the category and the signed amount leave the ledger, never private notes.
const query=`WITH lines AS (
  SELECT r.effective_date AS day,r.created_at AS at,r.ledger_account_id AS category_id,r.signed_minor AS amount
  FROM result_lines_v2 r
  WHERE r.family_id=?1 AND r.book_id=?2 AND r.effective_date BETWEEN ?3 AND ?6 AND r.account_kind=?7
  UNION ALL
  SELECT j.effective_date,j.created_at,j.category_account_id,
    CASE WHEN j.kind=?7 THEN j.amount_minor ELSE -j.amount_minor END
  FROM journal_notifications n CROSS JOIN journal_entries j
  WHERE ?3=?6 AND n.family_id=?1 AND n.book_id=?2 AND n.created_at>=?4 AND n.created_at<?5
    AND j.family_id=n.family_id AND j.book_id=n.book_id AND j.id=n.entry_id AND j.effective_date<>?3
  UNION ALL
  SELECT f.effective_date,f.recorded_at,p.account_id,
    CASE WHEN (p.side='credit')=(?7='income') THEN p.amount_minor ELSE -p.amount_minor END
  FROM finance_events f CROSS JOIN finance_postings p
  WHERE ?3=?6 AND f.family_id=?1 AND f.book_id=?2 AND f.recorded_at>=?4 AND f.recorded_at<?5
    AND (f.effective_date<f.local_today OR f.reversal_of_event_id IS NOT NULL) AND f.effective_date<>?3
    AND NOT (f.operation='opening' AND p.ordinal=0) AND p.family_id=f.family_id AND p.book_id=f.book_id AND p.event_id=f.id
)
SELECT l.day,l.at,a.name AS category,CAST(l.amount AS TEXT) AS amount
FROM lines l CROSS JOIN ledger_accounts a
WHERE a.family_id=?1 AND a.book_id=?2 AND a.id=l.category_id AND a.kind=?7
LIMIT 1001`;

export async function detailLines(db:Database,action:Request){
  const {familyId,bookId,from,timeZone}=action;
  const midnight=Date.parse(from);
  // Cover all UTC offsets, then compare civil days in the book's own zone,
  // including days when the offset changes. Never assume a fixed UTC-5.
  const {results}=await db.prepare(query).bind(familyId,bookId,from,
    midnight-14*3600000,midnight+36*3600000,action.to,action.direction!).all<Row>();
  if(results.length>1000)return;
  if(action.detail==="rank"){
    const grouped=new Map<string,bigint>();
    for(const r of results)if(r.day>=from&&r.day<=action.to)grouped.set(r.category,(grouped.get(r.category)??0n)+BigInt(r.amount));
    return Array.from(grouped,([category,n])=>({day:"",at:0,category,amount:String(n)}))
      .sort((a,b)=>Number(BigInt(b.amount)-BigInt(a.amount))||a.category.localeCompare(b.category));
  }
  const order=(a:Row,b:Row)=>b.at-a.at||a.category.localeCompare(b.category)||a.amount.localeCompare(b.amount);
  if(from!==action.to)return results.sort((a,b)=>b.day.localeCompare(a.day)||order(a,b));
  const formatter=new Intl.DateTimeFormat("sv-SE",{timeZone,year:"numeric",month:"2-digit",day:"2-digit"});
  const selected=results.filter(row=>(action.detail==="both" && row.day===from)||formatter.format(row.at)===from);
  return selected.sort(order);
}

export function detailReply(action:Request,rows:Row[]|undefined,es:boolean,money:(s:string)=>string){
  const title=action.project+" · "+action.from+(action.to===action.from?"":" – "+action.to);
  if(!rows)return title+"\n"+(es?"Demasiados movimientos. Consulta el informe en Finansas.":"Too many entries. Check the report in Finansas.");
  const label=action.direction==="expense"?(es?"Gastos":"Expenses"):(es?"Ingresos":"Income");
  const out=[title];
  const page=action.detailPage??0;
  const pages=Math.ceil(rows.length/8);
  if(pages>1)out.push((es?"Página ":"Page ")+(page+1)+" / "+pages);
  if(page>0 && page>=pages)return title+"\n"+(es?"No hay más resultados.":"No more results.");
  let offset=0;
  function section(label:string,items:Row[]){
    const total=items.reduce((sum,r)=>sum+BigInt(r.amount),0n);
    out.push(label+" · "+money(String(total)));
    if(!items.length)out.push(es?"Sin movimientos.":"No entries.");
    // Shares are meaningful only for non-negative net categories. Round
    // independently at one decimal place and leave the amounts exact.
    const bars=action.detail==="rank" && total>0n && items.every(r=>BigInt(r.amount)>=0n);
    const start=Math.max(0,page*8-offset),end=Math.max(0,(page+1)*8-offset);
    offset+=items.length;
    for(const item of items.slice(start,end)){
      const category=item.category.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu," ");
      out.push("• "+(item.day?item.day+" · ":"")+category+" · "+money(item.amount));
      if(bars){
        const n=BigInt(item.amount);
        const tenths=(n*1000n+total/2n)/total;
        const width=Number((n*10n+total/2n)/total);
        const percent=n>0n && tenths===0n?(es?"<0,1":"<0.1"):
          String(tenths/10n)+(tenths%10n?(es?",":".")+String(tenths%10n):"");
        out.push("█".repeat(width)+"░".repeat(10-width)+"  "+percent+" %");
      }
    }
  }
  if(action.detail==="rank"){
    section(label+(es?" por rubro · de mayor a menor":" by category · highest first"),rows);
  }else if(action.from!==action.to){
    section(label+(es?" del período":" for this period"),rows);
  }else if(action.detail==="recorded"){
    section(label+(es?" registrados ese día":" recorded that day"),rows);
    out.push(es?"Cada línea indica la fecha del movimiento.":"Each line shows the transaction date.");
  }else{
    section(label+(es?" con fecha de ese día":" dated that day"),rows.filter(r=>r.day===action.from));
    const late=rows.filter(r=>r.day!==action.from);
    if(late.length){
      section(es?"Registrados ese día con otra fecha":"Recorded that day for other dates",late);
      out.push(es?"Estos importes cuentan en sus fechas originales. No se suman al total del día.":
        "These amounts count on their original dates and are excluded from the day's total.");
    }
  }
  if(pages>1)out.push(es?"Los totales incluyen todas las páginas.":"Totals include all pages.");
  return out.join("\n");
}
