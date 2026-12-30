import type {Database} from "../database.ts";
import type {TelegramAction} from "./telegram.ts";

type Drawer=Extract<TelegramAction,{kind:"drawer"}>;
type Row={operation:"open"|"close"|"handover"|"fund"|"deliver";amount:number;reserve:number|null};

// The Telegram shift opt-in covers personal activity only. Require every
// physical account in the current grant. Never return other operators, the
// shared live balance, handover recipients, review notes or historical grants.
export async function personalDrawer(db:Database,a:Drawer,es:boolean,money:(minor:string)=>string){
  const {results}=await db.prepare(`SELECT r.action AS operation,r.amount,r.reserve
    FROM reception_events r
    WHERE r.family_id=?1 AND r.book_id=?2 AND r.effective_date=?3 AND r.actor=?4
      AND r.action IN ('open','close','handover','fund','deliver')
      AND ((?5 IS NULL AND EXISTS (SELECT 1 FROM family_memberships m WHERE m.family_id=r.family_id
        AND m.user_id=r.actor AND m.revoked_at IS NULL AND m.role IN ('owner','administrator')))
      OR EXISTS (SELECT 1 FROM cashier_grants g WHERE g.family_id=r.family_id AND g.book_id=r.book_id
        AND g.id=?5 AND g.user_id=r.actor AND g.created_at<=r.recorded_at AND g.revoked_at IS NULL
        AND NOT EXISTS(SELECT 1 FROM json_each(r.accounts) s WHERE NOT EXISTS(
          SELECT 1 FROM cashier_accounts ca WHERE ca.family_id=g.family_id AND ca.book_id=g.book_id
            AND ca.grant_id=g.id AND ca.account_id=s.value))))
    ORDER BY r.seq DESC LIMIT 13`).bind(a.familyId,a.bookId,a.date,a.userId,a.grantId).all<Row>();
  const title=a.project+" · "+a.date;
  const labels=es?{open:"Apertura",fund:"Fondo adicional",deliver:"Entrega",handover:"Turno recibido",close:"Cierre contado"}:
    {open:"Opening",fund:"Extra float",deliver:"Handed over",handover:"Shift received",close:"Closing count"};
  const lines=[title,es?"Mis movimientos de recepción · últimos primero":"My drawer events · newest first"];
  if(!results.length)lines.push(es?"No encuentro movimientos propios visibles hoy. Revisa Recepción antes de repetir una operación.":
    "No visible personal events today. Check Reception before repeating an operation.");
  for(const row of results.slice(0,12)){
    lines.push(labels[row.operation]+" · "+money(String(row.amount)));
    if(row.operation==="close" && row.reserve!==null){
      lines.push((es?"Fondo previsto · ":"Planned float · ")+money(String(row.reserve)),
        (es?"Entrega prevista · ":"Planned handover · ")+money(String(row.amount-row.reserve)));
    }
  }
  if(results.length>12)lines.push(es?"Mostrando los últimos 12.":"Showing the latest 12.");
  lines.push(es?"Consulta el estado compartido y las confirmaciones en Registros → Recepción.":
    "Check shared drawer status and confirmations under Records → Reception.");
  return lines.join("\n");
}
