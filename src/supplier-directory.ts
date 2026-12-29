import type { Database } from "./database.ts";
import { readJsonObject } from "./http.ts";

const identifier = /^[\w-]{1,128}$/;
const text = (s: unknown) => typeof s === "string" ? s.normalize("NFC").trim().replace(/\s+/g," ") : "";
const editor = `SELECT 1 FROM books b JOIN family_memberships m ON m.family_id=b.family_id
  WHERE b.family_id=? AND b.id=? AND b.archived_at IS NULL AND m.user_id=?
    AND m.revoked_at IS NULL AND m.role IN ('owner','administrator')`;

function validatedProfile(input:unknown) {
  if (!input || typeof input!=="object" || Array.isArray(input)) return;
  const limits: Record<string,number> = {taxId:48,contact:120,phone:40,email:180,address:240,
    city:80,terms:300,bank:280,bank2:280,bank3:280,notes:500};
  const profile: Record<string,string> = {};
  for(const [key,value] of Object.entries(input)) {
    if (!Object.hasOwn(limits,key) || typeof value!=="string" || value.length>limits[key]) return;
    if (value.trim()) profile[key]=value.trim();
  }
  return JSON.stringify(profile);
}

// Called only after checking owner/administrator membership of the requested family.
// Ordinary suppliers and journal endpoints never return contact or payment details.
export async function supplierDirectory(request: Request, db: Database, headers: Headers,
  family:string, book:string, actor:string, currency:string, id?:string) {
  const h = new Headers(headers);
  h.set("cache-control","private, no-store");
  const json=(value:unknown,status=200)=>Response.json(value,{headers:h,status});
  const error=(status=400)=>json({code:status===409?"SUPPLIER_CONFLICT":status===404?"NOT_FOUND":"INVALID_INPUT"},status);
  const auth=[family,book,actor];
  const url=new URL(request.url);
  const scope=[family,book,id??""];
  if(request.method==="GET"){
    if(!id){
      const search=text(url.searchParams.get("q")).toLowerCase();
      if (search.length>120) return error();
      const {results}=await db.prepare(`SELECT s.id,s.name,s.book_id AS origin,b.name AS space
        FROM suppliers s JOIN books b ON s.family_id=b.family_id AND s.book_id=b.id
        WHERE s.family_id=? AND s.origin_book IS NULL AND s.archived_at IS NULL AND b.archived_at IS NULL
          AND instr(s.name_key,?)>0 AND NOT EXISTS (
            SELECT 1 FROM suppliers local WHERE local.family_id=s.family_id AND local.book_id=? AND local.id=s.id)
          AND EXISTS (${editor})
        ORDER BY s.name_key,s.book_id LIMIT 51`).bind(family,search,book,...auth).all();
      return json({available:results.slice(0,50),more:results.length>50});
    }
    if(id==="stock"){
      // One bounded lookup per user search. Keep the suggested local item in view.
      const search=text(url.searchParams.get("q")).normalize("NFD").replace(/\p{M}/gu,"").toLowerCase();
      if(search.length>150)return error();
      const {results}=await db.prepare(`SELECT id,sku,name,unit FROM inventory_items
        WHERE family_id=? AND book_id=? AND archived_at IS NULL AND instr(search_key,?)>0
          AND EXISTS (${editor}) ORDER BY (id=?) DESC,sku LIMIT 51`)
        .bind(family,book,search,...auth,url.searchParams.get("item")??"").all();
      return json({items:results.slice(0,50),more:results.length>50});
    }
    if(id==="offers"){
      // Choose one current quote per seller and presentation. A local price takes precedence.
      // A quote from another space must never supply its category or stock identity.
      const search=text(url.searchParams.get("q")).toLowerCase();
      if(search.length>120)return error();
      const {results}=await db.prepare(`WITH current AS (
        SELECT q.*,s.name AS seller,b.name AS space,
          ROW_NUMBER() OVER (PARTITION BY q.supplier_id,q.product_key
            ORDER BY (q.book_id=?) DESC,q.changed_at DESC,q.book_id) AS priority
        FROM suppliers s JOIN supplier_quotes q ON q.family_id=s.family_id AND q.supplier_id=s.id
        JOIN suppliers src ON src.family_id=q.family_id AND src.book_id=q.book_id AND src.id=q.supplier_id
          AND COALESCE(src.origin_book,src.book_id)=COALESCE(s.origin_book,s.book_id)
        JOIN books b ON b.family_id=q.family_id AND b.id=q.book_id
        WHERE s.family_id=? AND s.book_id=? AND s.archived_at IS NULL AND src.archived_at IS NULL
          AND b.archived_at IS NULL AND q.currency=? AND instr(q.product_key,?)>0 AND EXISTS (${editor})
          AND q.revision=(SELECT MAX(t.revision) FROM supplier_quotes t WHERE t.family_id=q.family_id
            AND t.book_id=q.book_id AND t.supplier_id=q.supplier_id AND t.product_key=q.product_key)
      ) SELECT product,unit,product_key AS productKey,seller,supplier_id AS supplierId,price,shipping,space,
        changed_at AS changedAt, CASE WHEN book_id=? THEN category_id END AS categoryId,
        CASE WHEN book_id=? THEN item_id END AS itemId FROM current
        WHERE priority=1 AND inactive=0 ORDER BY product_key,price+shipping LIMIT 101`)
        .bind(book,family,book,currency,search,...auth,book,book).all();
      return json({offers:results.slice(0,100),more:results.length>100});
    }
    const query=text(url.searchParams.get("q")).toLowerCase();
    if(query.length>120)return error();
    const profile=await db.prepare(`SELECT COALESCE(p.profile,'{}') AS details,COALESCE(p.revision,0) AS revision,
      s.origin_book IS NOT NULL AS linked FROM suppliers s LEFT JOIN supplier_profiles p
      ON p.family_id=s.family_id AND p.origin_book=COALESCE(s.origin_book,s.book_id) AND p.supplier_id=s.id
      WHERE s.family_id=? AND s.book_id=? AND s.id=? AND EXISTS (${editor}) ORDER BY p.revision DESC LIMIT 1`)
      .bind(...scope,...auth).first<{details:string;revision:number;linked:number}>();
    if(!profile)return error(404);
    const {results:history}=await db.prepare(`SELECT p.revision,p.changed_at AS changedAt,u.username AS actor
      FROM suppliers s JOIN supplier_profiles p ON p.family_id=s.family_id
      AND p.origin_book=COALESCE(s.origin_book,s.book_id) AND p.supplier_id=s.id JOIN users u ON u.id=p.actor_id
      WHERE s.family_id=? AND s.book_id=? AND s.id=? AND EXISTS (${editor}) ORDER BY p.revision DESC LIMIT 10`).bind(...scope,...auth).all();
    const {results:quotes}=await db.prepare(`SELECT product,unit,product_key AS productKey,price,shipping,category_id AS categoryId,
      item_id AS itemId,revision,changed_at AS changedAt,inactive FROM supplier_quotes
      WHERE family_id=? AND book_id=? AND supplier_id=? AND currency=? AND instr(product_key,?)>0
        AND EXISTS (${editor}) ORDER BY changed_at DESC,revision DESC LIMIT 101`)
      .bind(...scope,currency,query,...auth).all();
    return json({profile:JSON.parse(profile.details),revision:profile.revision,linked:!!profile.linked,history,
      quotes:quotes.slice(0,100),more:quotes.length>100});
  }
  if (request.method!=="POST" || !id) return error(405);
  if (request.headers.get("origin")!==url.origin) return error(403);
  const input=await readJsonObject(request,12288);
  const now=Date.now();
  if(input.action==="link"){
    const origin=text(input.origin);
    if(!identifier.test(origin) || origin===book) return error();
    const row=await db.prepare(`INSERT INTO suppliers (family_id,book_id,id,name,name_key,updated_at,actor_id,origin_book)
      SELECT family_id,?,id,name,name_key,?,?,book_id FROM suppliers s
      WHERE family_id=? AND book_id=? AND id=? AND origin_book IS NULL AND archived_at IS NULL
        AND EXISTS (SELECT 1 FROM books b WHERE b.family_id=s.family_id AND b.id=s.book_id AND b.archived_at IS NULL)
        AND EXISTS (${editor}) AND (SELECT COUNT(*) FROM suppliers WHERE family_id=? AND book_id=?)<500
      ON CONFLICT DO NOTHING RETURNING id`).bind(book,now,actor,family,origin,id,...auth,family,book).first();
    return row?json(row,201):error(409);
  }
  const revision=input.revision;
  if(typeof revision!=="number" || !Number.isSafeInteger(revision) || revision<0) return error();
  if(input.action==="profile"){
    const profile=validatedProfile(input.profile);
    if(!profile) return error();
    const row=await db.prepare(`INSERT INTO supplier_profiles
      SELECT family_id,COALESCE(origin_book,book_id),id,?,?,?,? FROM suppliers s
      WHERE s.family_id=? AND s.book_id=? AND s.id=? AND s.archived_at IS NULL AND EXISTS (${editor})
        AND ?=COALESCE((SELECT MAX(p.revision) FROM supplier_profiles p
          WHERE p.family_id=s.family_id AND p.origin_book=COALESCE(s.origin_book,s.book_id) AND p.supplier_id=s.id),0)
      ON CONFLICT DO NOTHING RETURNING revision`)
      .bind(revision+1,profile,actor,now,...scope,...auth,revision).first();
    return row?json(row,201):error(409);
  }
  if(input.action!=="quote" || input.currency!==currency) return error();
  const product=text(input.product),unit=text(input.unit);
  const {price,shipping,categoryId=null,itemId=null,inactive=false}=input;
  if(!product || product.length>100 || !unit || unit.length>24 || typeof inactive!=="boolean" ||
    typeof price!=="number" || !Number.isSafeInteger(price) || price<1 || price>1e12 ||
    typeof shipping!=="number" || !Number.isSafeInteger(shipping) || shipping<0 || shipping>1e12 ||
    (categoryId!==null && (typeof categoryId!=="string" || !identifier.test(categoryId))) ||
    (itemId!==null && (typeof itemId!=="string" || !identifier.test(itemId)))) return error();
  const key=JSON.stringify([product.toLowerCase(),unit.toLowerCase()]);
  const row=await db.prepare(`INSERT INTO supplier_quotes
    SELECT family_id,book_id,id,?,?,?,?,?,?,?,?,?,?,?,? FROM suppliers s
    WHERE s.family_id=? AND s.book_id=? AND s.id=? AND s.archived_at IS NULL AND EXISTS (${editor})
      AND (? IS NULL OR EXISTS (SELECT 1 FROM ledger_accounts a WHERE a.family_id=s.family_id AND a.book_id=s.book_id
        AND a.id=? AND a.kind='expense' AND a.archived_at IS NULL))
      AND (? IS NULL OR EXISTS (SELECT 1 FROM inventory_items i WHERE i.family_id=s.family_id AND i.book_id=s.book_id
        AND i.id=? AND i.unit=? AND i.archived_at IS NULL))
      AND ?=COALESCE((SELECT MAX(q.revision) FROM supplier_quotes q WHERE q.family_id=s.family_id AND q.book_id=s.book_id
        AND q.supplier_id=s.id AND q.product_key=?),0)
    ON CONFLICT DO NOTHING RETURNING revision`)
    .bind(key,product,unit,price,shipping,currency,itemId,categoryId,revision+1,actor,now,Number(inactive),
      ...scope,...auth,categoryId,categoryId,itemId,itemId,unit,revision,key).first();
  return row?json(row,201):error(409);
}
