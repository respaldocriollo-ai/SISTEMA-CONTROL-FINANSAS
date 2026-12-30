import {stockAlerts,forecastPage} from "./stock-alerts.ts";
import type { Database } from "./database.ts";
import { readJsonObject } from "./http.ts";
import { authenticatedUser } from "./identity/routes.ts";

const identifier = /^[\w-]{1,128}$/;
const normalize = (s:string)=>s.normalize("NFD").replace(/\p{M}/gu,"").toLowerCase();
const validDate = (value:unknown):value is string=>typeof value==="string" &&
  /^[1-9]\d{3}-\d\d-\d\d$/.test(value) && Number.isFinite(Date.parse(value)) &&
  new Date(value).toISOString().slice(0,10)===value;

function product(data:Record<string,unknown>) {
  const {name,sku,unit,minimumMilli} = data;
  if (typeof name!=="string" || !name.trim() || name.trim().length>100 ||
      typeof unit!=="string" || !unit.trim() || unit.trim().length>24 || /[\x00-\x1f\x7f]/.test(name+unit) ||
      typeof sku!=="string" || !/^[A-Za-z0-9_./-]{1,48}$/.test(sku.trim()) ||
      typeof minimumMilli!=="string" || !/^(0|[1-9]\d{0,12})$/.test(minimumMilli) ||
      Number(minimumMilli)>1_000_000_000_000) return;
  return {name:name.trim(),sku:sku.trim().toUpperCase(),unit:unit.trim(),minimum:Number(minimumMilli),
    search:normalize(name.trim()+" "+sku.trim())};
}

const writable = `SELECT 1 FROM books b JOIN family_memberships m ON m.family_id=b.family_id
  WHERE b.family_id=? AND b.id=? AND b.archived_at IS NULL AND m.user_id=?
    AND m.revoked_at IS NULL AND m.role IN ('owner','administrator')`;

export const inventoryList = `WITH totals AS (
  SELECT COUNT(*) AS activeCount,COALESCE(SUM(stock_milli<=minimum_milli),0) AS lowCount
  FROM inventory_items WHERE family_id=? AND book_id=? AND archived_at IS NULL
), page AS (
  SELECT family_id,book_id,id,name,sku,unit,revision,archived_at AS archivedAt,unit_locked AS unitLocked,
    CAST(stock_milli AS TEXT) AS stockMilli,CAST(minimum_milli AS TEXT) AS minimumMilli,
    (stock_milli<=minimum_milli AND archived_at IS NULL) AS low
  FROM inventory_items WHERE family_id=? AND book_id=?
    AND CASE ? WHEN 'archived' THEN archived_at IS NOT NULL
      WHEN 'low' THEN archived_at IS NULL AND stock_milli<=minimum_milli ELSE archived_at IS NULL END
    AND instr(search_key,?)>0 ORDER BY sku LIMIT ? OFFSET ?
)
SELECT t.*,p.id,p.name,p.sku,p.unit,p.revision,p.archivedAt,p.unitLocked,p.stockMilli,p.minimumMilli,p.low,
  CAST(c.unit_cost AS TEXT) AS servicePrice,c.effective_day AS priceSince
  FROM totals t LEFT JOIN page p ON 1
  LEFT JOIN service_prices c ON c.family_id=p.family_id AND c.book_id=p.book_id AND c.item_id=p.id
    AND c.version=(SELECT max(version) FROM service_prices WHERE family_id=p.family_id AND book_id=p.book_id AND item_id=p.id)
  ORDER BY p.sku`;
type ItemRow = {
  activeCount:number; lowCount:number; id:string|null; low:number; unitLocked:number; servicePrice:string|null; priceSince:string|null;
};

// A bounded JSON snapshot avoids materializing and re-encoding 1,000 D1 rows in the Worker.
export const inventoryExport = `WITH snapshot AS MATERIALIZED (
  SELECT id,name,sku,unit,minimum_milli,stock_milli,revision,archived_at,unit_locked
  FROM inventory_items WHERE family_id=? AND book_id=? ORDER BY sku LIMIT 1001
)
SELECT CASE WHEN (SELECT COUNT(*) FROM snapshot)<=1000 THEN (
  SELECT json_object('activeCount',COUNT(*) FILTER (WHERE archived_at IS NULL),
    'lowCount',COUNT(*) FILTER (WHERE archived_at IS NULL AND stock_milli<=minimum_milli),
    'nextOffset',NULL,'items',json_group_array(json_object(
      'id',id,'name',name,'sku',sku,'unit',unit,'revision',revision,'archivedAt',archived_at,
      'unitLocked',json(CASE WHEN unit_locked THEN 'true' ELSE 'false' END),
      'stockMilli',CAST(stock_milli AS TEXT),'minimumMilli',CAST(minimum_milli AS TEXT),
      'low',json(CASE WHEN archived_at IS NULL AND stock_milli<=minimum_milli THEN 'true' ELSE 'false' END))))
  FROM snapshot
) END AS body`;

export const inventoryMovements = `SELECT m.id,m.kind,CAST(m.quantity_milli AS TEXT) AS quantityMilli,
  m.effective_date AS effectiveDate,m.reason,u.username AS actor,m.recorded_at AS recordedAt
  FROM inventory_movements m JOIN users u ON m.actor_id=u.id
  WHERE m.family_id=? AND m.book_id=? AND m.item_id=?
  ORDER BY m.effective_date DESC,m.revision DESC LIMIT 51 OFFSET ?`;

const conflicts = ["INVENTORY_NEGATIVE","INVENTORY_OVERFLOW","INVENTORY_NOT_EMPTY",
  "INVENTORY_UNIT_LOCKED","INVENTORY_CONFLICT"];

export async function inventoryRoute(request:Request,db:Database,headers:Headers) {
  const url = new URL(request.url);
  const match = /^\/api\/v1\/books\/([\w-]{1,128})\/inventory(?:\/([\w-]{1,128})(\/movements)?)?$/.exec(url.pathname);
  if (!match) return;
  const [,book,item,moves] = match;
  const json = (data:unknown,status=200)=>Response.json(data,{status,headers});
  const error = (code:string,status=400)=>json({code,requestId:headers.get("x-request-id")},status);
  const user = await authenticatedUser(request,db);
  if (!user) return error("AUTH_REQUIRED",401);
  const params = url.searchParams;
  const family = params.get("familyId") ?? "";
  if (!identifier.test(family)) return error("INVALID_INPUT");
  if (params.get("mode")==="service") {
    if (request.method!=="GET" || item) return error("METHOD_NOT_ALLOWED",405);
    const cash=params.get("cashId")??"",category=params.get("categoryId")??"",day=params.get("date");
    const search=(params.get("search")??"").trim(),offset=params.get("offset")??"0";
    if (!identifier.test(cash)||!identifier.test(category)||!validDate(day)||search.length>150||
        !/^(0|[1-9]\d{0,8})$/.test(offset)) return error("INVALID_INPUT");
    const scope=await db.prepare(`SELECT b.time_zone zone FROM books b
      JOIN ledger_accounts c ON c.family_id=b.family_id AND c.book_id=b.id AND c.kind='cash' AND c.archived_at IS NULL
      JOIN ledger_accounts a ON a.family_id=b.family_id AND a.book_id=b.id AND a.kind='income' AND a.archived_at IS NULL
      WHERE b.family_id=? AND b.id=? AND b.kind='project' AND b.archived_at IS NULL AND c.id=? AND a.id=? AND (
        EXISTS (SELECT 1 FROM family_memberships m WHERE m.family_id=b.family_id AND m.user_id=?
          AND m.role IN ('owner','administrator') AND m.revoked_at IS NULL) OR
        EXISTS (SELECT 1 FROM cashier_grants g JOIN cashier_accounts gc ON gc.grant_id=g.id AND gc.account_id=c.id
          JOIN cashier_accounts ga ON ga.grant_id=g.id AND ga.account_id=a.id
          WHERE g.family_id=b.family_id AND g.book_id=b.id AND g.user_id=? AND g.revoked_at IS NULL))`)
      .bind(family,book,cash,category,user.id,user.id).first<{zone:string}>();
    if (!scope) return error("NOT_FOUND",404);
    if (day>new Intl.DateTimeFormat("sv-SE",{timeZone:scope.zone}).format(Date.now())) return error("INVENTORY_FUTURE",422);
    // No cost, supplier, movement history or unrelated product in the cashier's response.
    const snapshot=params.get("snapshot")==="1",page=snapshot?250:25;
    const {results}=await db.prepare(`SELECT i.id,i.name,i.sku,i.unit,CAST(i.stock_milli AS TEXT) stockMilli,p.version
        ${snapshot?",p.effective_day AS since":""}
      FROM inventory_items i JOIN service_prices p ON p.family_id=i.family_id AND p.book_id=i.book_id AND p.item_id=i.id
        AND p.version=(SELECT max(version) FROM service_prices WHERE family_id=i.family_id AND book_id=i.book_id
          AND item_id=i.id AND effective_day<=?)
      WHERE i.family_id=? AND i.book_id=? AND i.archived_at IS NULL AND instr(i.search_key,?)>0 AND p.unit_cost IS NOT NULL
        AND (SELECT unit_cost FROM service_prices WHERE family_id=i.family_id AND book_id=i.book_id AND item_id=i.id
          ORDER BY version DESC LIMIT 1) IS NOT NULL
      ORDER BY i.sku LIMIT ? OFFSET ?`).bind(day,family,book,normalize(search),page+1,Number(offset)).all();
    return json({items:results.slice(0,page),nextOffset:results.length>page?Number(offset)+page:null});
  }
  const access = await db.prepare(`SELECT m.role,b.time_zone AS timeZone,b.kind FROM books b
    JOIN family_memberships m ON m.family_id=b.family_id AND m.revoked_at IS NULL
    WHERE b.family_id=? AND b.id=? AND m.user_id=? AND b.archived_at IS NULL`)
    .bind(family,book,user.id).first<{role:string;timeZone:string;kind:string}>();
  if (!access) return error("NOT_FOUND",404);
  if (request.method==="GET") {
    const raw = params.get("offset") ?? "0";
    if (!/^(0|[1-9]\d{0,8})$/.test(raw)) return error("INVALID_INPUT");
    const offset = Number(raw);
    if (moves) {
      const {results} = await db.prepare(inventoryMovements).bind(family,book,item,offset).all();
      return json({movements:results.slice(0,50),nextOffset:results.length>50 ? offset+50 : null});
    }
    if (item) return error("METHOD_NOT_ALLOWED",405);
    const exporting = params.get("export")==="1";
    const state = params.get("state") ?? "active";
    const search = (params.get("search") ?? "").trim();
    if (!["active","archived","low"].includes(state) || search.length>150 ||
        (params.has("export") && !exporting)) return error("INVALID_INPUT");
    if (exporting) {
      const row = await db.prepare(inventoryExport).bind(family,book).first<{body:string|null}>();
      if (!row) throw new Error("INVENTORY_SNAPSHOT_MISSING");
      if (row.body===null) return error("INVENTORY_EXPORT_LIMIT",422);
      const responseHeaders=new Headers(headers);
      responseHeaders.set("content-type","application/json; charset=utf-8");
      return new Response(row.body,{headers:responseHeaders});
    }
    const size = 50;
    const {results} = await db.prepare(inventoryList)
      .bind(family,book,family,book,state,normalize(search),size+1,offset).all<ItemRow>();
    const {activeCount,lowCount} = results[0];
    const items = results.slice(0,size).filter(row=>row.id)
      .map(({activeCount,lowCount,low,unitLocked,servicePrice,priceSince,...row})=>({...row,low:Boolean(low),
        unitLocked:Boolean(unitLocked||servicePrice),
        ...(servicePrice&&["owner","administrator"].includes(access.role)?{servicePrice,priceSince}:{})}));
    const page={items,activeCount,lowCount,nextOffset:results.length>size?offset+size:null};
    if (access.kind!=="project"||!["owner","administrator"].includes(access.role)||!activeCount)return json(page);
    const day=new Intl.DateTimeFormat("sv-SE",{timeZone:access.timeZone}).format(Date.now());
    const [stockAlert,dates]=await Promise.all([
      lowCount?stockAlerts(db,family,book):{items:[],more:false},
      forecastPage(db,family,book,day,state==="archived"?[]:items.flatMap(i=>i.id?[i.id]:[]))
    ]);
    return json({...page,stockAlert,asOf:day,forecasts:Object.fromEntries(dates)});
  }
  if (request.method!==(item && !moves ? "PATCH" : "POST")) return error("METHOD_NOT_ALLOWED",405);
  if (request.headers.get("origin")!==url.origin) return error("ORIGIN_REQUIRED",403);
  if (!["owner","administrator"].includes(access.role)) return error("NOT_FOUND",404);
  const data = await readJsonObject(request,4096);
  const key = request.headers.get("idempotency-key") ?? "";
  if (request.method==="POST" && !identifier.test(key)) return error("IDEMPOTENCY_KEY_REQUIRED");
  const now = Date.now();
  if (!item) {
    const fields = product(data);
    if (!fields) return error("INVALID_INPUT");
    const {name,sku,unit,minimum,search} = fields;
    const created = await db.prepare(`INSERT INTO inventory_items
      (family_id,book_id,id,name,sku,unit,minimum_milli,search_key,actor_id,updated_at,creator_id,idempotency_key)
      SELECT ?,?,?,?,?,?,?,?,?,?,?,? WHERE EXISTS (${writable})
      ON CONFLICT DO NOTHING RETURNING id,revision`)
      .bind(family,book,crypto.randomUUID(),name,sku,unit,minimum,search,user.id,now,user.id,key,family,book,user.id).first();
    if (created) return json(created,201);
    const prior = await db.prepare(`SELECT i.id,h.name,h.sku,h.unit,h.minimum_milli AS minimum
      FROM inventory_items i JOIN inventory_history h ON h.family_id=i.family_id AND h.book_id=i.book_id
        AND h.item_id=i.id AND h.revision=1
      WHERE i.family_id=? AND i.book_id=? AND i.creator_id=? AND i.idempotency_key=?`)
      .bind(family,book,user.id,key).first<{id:string;name:string;sku:string;unit:string;minimum:number}>();
    if (!prior) return error("SKU_CONFLICT",409);
    return prior.name===name && prior.sku===sku && prior.unit===unit && prior.minimum===minimum ?
      json({id:prior.id,revision:1},201) : error("IDEMPOTENCY_CONFLICT",409);
  }

  const {revision} = data;
  if (typeof revision!=="number" || !Number.isSafeInteger(revision) || revision<1 || revision===Number.MAX_SAFE_INTEGER)
    return error("INVALID_INPUT");
  try {
    if (moves) {
      const {kind,quantityMilli,effectiveDate,reason} = data;
      if ((kind!=="in" && kind!=="out" && kind!=="adjustment") ||
          typeof quantityMilli!=="string" || !/^-?[1-9]\d{0,12}$/.test(quantityMilli) ||
          Math.abs(Number(quantityMilli))>1_000_000_000_000 || (kind!=="adjustment" && Number(quantityMilli)<0) ||
          !validDate(effectiveDate) || typeof reason!=="string" || !reason.trim() || reason.trim().length>500 ||
          reason.includes("\0")) return error("INVALID_INPUT");
      const today = new Intl.DateTimeFormat("sv-SE",{timeZone:access.timeZone,year:"numeric",month:"2-digit",day:"2-digit"}).format(now);
      if (effectiveDate>today) return error("INVENTORY_FUTURE",422);
      const movement = await db.prepare(`INSERT INTO inventory_movements
        (family_id,book_id,item_id,id,revision,kind,quantity_milli,effective_date,reason,actor_id,recorded_at,idempotency_key)
        SELECT family_id,book_id,id,?,revision+1,?,?,?,?,?,?,? FROM inventory_items
        WHERE family_id=? AND book_id=? AND id=? AND revision=? AND archived_at IS NULL AND EXISTS (${writable})
        ON CONFLICT DO NOTHING RETURNING id,revision`)
        .bind(crypto.randomUUID(),kind,Number(quantityMilli),effectiveDate,reason.trim(),user.id,now,key,
          family,book,item,revision,family,book,user.id).first();
      if (movement) return json(movement,201);
      const prior = await db.prepare(`SELECT id,revision,item_id AS itemId,kind,quantity_milli AS quantity,
        effective_date AS effectiveDate,reason FROM inventory_movements
        WHERE family_id=? AND book_id=? AND actor_id=? AND idempotency_key=?`)
        .bind(family,book,user.id,key).first<{id:string;revision:number;itemId:string;kind:string;
          quantity:number;effectiveDate:string;reason:string}>();
      if (!prior) return error("INVENTORY_CONFLICT",409);
      return prior.itemId===item && prior.revision===revision+1 && prior.kind===kind &&
        prior.quantity===Number(quantityMilli) && prior.effectiveDate===effectiveDate && prior.reason===reason.trim() ?
        json({id:prior.id,revision:prior.revision},201) : error("IDEMPOTENCY_CONFLICT",409);
    }
    const patch = `UPDATE inventory_items SET actor_id=?,updated_at=?,revision=revision+1,`;
    const where = ` WHERE family_id=? AND book_id=? AND id=? AND revision=? AND EXISTS (${writable})`;
    const scope = [family,book,item,revision,family,book,user.id];
    if ("servicePrice" in data) {
      const price=data.servicePrice;
      if (Object.keys(data).some(k=>k!=="revision"&&k!=="servicePrice") ||
          price!==null && (typeof price!=="string" || !/^[1-9]\d{0,12}$/.test(price) || Number(price)>1e12))
        return error("INVALID_INPUT");
      const day=new Intl.DateTimeFormat("sv-SE",{timeZone:access.timeZone}).format(now);
      const saved=await db.prepare(`INSERT INTO service_prices
        SELECT family_id,book_id,id,revision+1,?,?,?,? FROM inventory_items
        WHERE family_id=? AND book_id=? AND id=? AND revision=? AND archived_at IS NULL
        AND EXISTS (${writable} AND b.kind='project') RETURNING version AS revision`)
        .bind(price===null?null:Number(price),day,user.id,now,...scope).first();
      return saved?json(saved):error("INVENTORY_CONFLICT",409);
    }
    if ("archived" in data) {
      if (typeof data.archived!=="boolean" || Object.keys(data).some(k=>k!=="revision" && k!=="archived"))
        return error("INVALID_INPUT");
      const row = await db.prepare(patch+"archived_at=?"+where+" AND (archived_at IS NULL)=? RETURNING revision")
        .bind(user.id,now,data.archived ? now : null,...scope,Number(data.archived)).first();
      return row ? json(row) : error("INVENTORY_CONFLICT",409);
    }
    const fields = product(data);
    if (!fields) return error("INVALID_INPUT");
    const row = await db.prepare(patch+"name=?,sku=?,unit=?,minimum_milli=?,search_key=?"+where+
      " AND archived_at IS NULL RETURNING revision")
      .bind(user.id,now,fields.name,fields.sku,fields.unit,fields.minimum,fields.search,...scope).first();
    return row ? json(row) : error("INVENTORY_CONFLICT",409);
  } catch (cause) {
    if (cause instanceof Error) {
      const code = conflicts.find(c=>cause.message.includes(c));
      if (code) return error(code,409);
      if (cause.message.includes("UNIQUE constraint failed") && cause.message.includes("inventory_items.sku"))
        return error("SKU_CONFLICT",409);
    }
    throw cause;
  }
}
