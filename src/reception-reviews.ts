import type { Database } from "./database.ts";

// Used both on project entry and inside Reception. Only the family managers
// may review. Omit one's own events so they never block the next 20 items.
export async function receptionPending(db:Database,family:string,book:string,user:string,preview=false) {
  const {results}=await db.prepare(`SELECT r.seq,r.effective_date date,r.action,r.amount,r.due,
      CASE WHEN r.action='close' THEN COALESCE(r.reserve,r.amount) END reserve, r.expected, r.opening_reason openingReason,
      r.recorded_at at, u.username actor ${preview?"":",r.note"}
    FROM reception_inbox i JOIN reception_review_amounts r ON r.seq=i.seq JOIN users u ON u.id=r.actor
    WHERE i.family_id=? AND i.book_id=? AND i.actor<>?
      AND r.family_id=i.family_id AND r.book_id=i.book_id AND r.actor=i.actor
      AND EXISTS (SELECT 1 FROM family_memberships m WHERE m.family_id=r.family_id
        AND m.user_id=? AND m.role IN ('owner','administrator') AND m.revoked_at IS NULL)
      AND NOT EXISTS (SELECT 1 FROM reception_events x WHERE x.delivery=r.seq)
    ORDER BY i.seq DESC LIMIT ${preview?1:20}`).bind(family,book,user,user).all();
  return results;
}
