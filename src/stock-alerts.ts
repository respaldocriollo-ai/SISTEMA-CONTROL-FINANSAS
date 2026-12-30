import type {Database} from "./database.ts";

// Only for owners/administrators of the active project. Fetch one extra row for “more”.
export const lowStockSql=`SELECT name,sku,unit,CAST(stock_milli AS TEXT) stockMilli
  FROM inventory_items WHERE family_id=? AND book_id=? AND archived_at IS NULL AND stock_milli<=minimum_milli
  ORDER BY (stock_milli=0) DESC,sku LIMIT 4`;
export async function stockAlerts(db:Database,family:string,book:string){
  const {results}=await db.prepare(lowStockSql).bind(family,book).all();
  return {items:results.slice(0,3),more:results.length>3};
}

// Days of cover = remaining stock / daily use. The observation window ends on the
// project day, including days without consumption. Receipts, corrections and returns
// never contribute to usage. No fabricated dates when evidence is too sparse.
export function estimatedEnd(today:string,firstDay:string,daysUsed:number,consumed:string,stock:string){
  const day=86400000;
  const days=Math.min(30,1+(Date.parse(today)-Date.parse(firstDay))/day);
  if(!Number.isInteger(days)||days<7||daysUsed<2||BigInt(consumed)<=0n||BigInt(stock)<=0n)return null;
  const used=BigInt(consumed);
  const cover=(BigInt(stock)*BigInt(days)+used-1n)/used;
  return cover<=365n?new Date(Date.parse(today)+Number(cover)*day).toISOString().slice(0,10):null;
}

export async function forecastPage(db:Database,family:string,book:string,today:string,ids:string[]){
  const dates=new Map<string,string|null>();
  if(!ids.length)return dates;
  // One bounded page and two indexed ranges per product, independent of total inventory size.
  const {results}=await db.prepare(`SELECT i.id,CAST(i.stock_milli AS TEXT) stock,
    (SELECT min(effective_date) FROM inventory_movements h WHERE h.family_id=i.family_id AND h.book_id=i.book_id
      AND h.item_id=i.id) firstDay,
    count(DISTINCT m.effective_date) daysUsed,CAST(sum(m.quantity_milli) AS TEXT) consumed
    FROM json_each(?) page CROSS JOIN inventory_items i ON i.family_id=? AND i.book_id=? AND i.id=page.value
    CROSS JOIN inventory_movements m ON m.family_id=i.family_id AND m.book_id=i.book_id AND m.item_id=i.id
      AND m.effective_date BETWEEN date(?,'-29 days') AND ? AND m.kind='out' AND m.id NOT LIKE 'return:%'
    WHERE i.archived_at IS NULL AND i.stock_milli>0 GROUP BY i.id`)
    .bind(JSON.stringify(ids),family,book,today,today)
    .all<{id:string;firstDay:string;daysUsed:number;consumed:string;stock:string}>();
  for(const row of results)dates.set(row.id,estimatedEnd(today,row.firstDay,row.daysUsed,row.consumed,row.stock));
  return dates;
}
