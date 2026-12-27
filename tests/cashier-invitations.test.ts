import assert from "node:assert/strict";
import {test} from "node:test";
import {fixture} from "./planning-fixture.ts";

test("pending staff invitations require an active family manager and active project scope", async () => {
  const {sql} = await fixture();
  try {
    sql.exec(`
      UPDATE family_memberships SET role='administrator' WHERE user_id='b';
      INSERT INTO invitations(token_hash,family_id,created_by,role,created_at,expires_at,cashier_book_id) VALUES
        ('staff','home','b','reader',1,9000000000000,'one'),
        ('foreign','home','c','reader',1,9000000000000,'one'),
        ('reader','home','b','reader',1,9000000000000,NULL),
        ('family','home','b','administrator',1,9000000000000,NULL),
        ('owner','home','a','administrator',1,9000000000000,NULL);
      INSERT INTO invitation_accounts VALUES
        ('staff','home','one','cash'),('staff','home','one','expense'),
        ('foreign','home','one','cash'),('foreign','home','one','expense');
    `);
    const available = () => sql.prepare("SELECT token_hash FROM available_invitations ORDER BY token_hash")
      .all().map(row=>row.token_hash);
    assert.deepEqual(available(), ["owner","staff"]);
    for (const update of [
      "UPDATE family_memberships SET role='reader' WHERE user_id='b'",
      "UPDATE family_memberships SET revoked_at=2 WHERE user_id='b'",
      "UPDATE users SET disabled_at=2 WHERE id='b'",
      "UPDATE books SET archived_at=2 WHERE family_id='home' AND id='one'",
      "UPDATE ledger_accounts SET archived_at=2 WHERE id='expense'",
      "UPDATE invitations SET consumed_at=2 WHERE token_hash='staff'",
    ]) {
      sql.exec("SAVEPOINT scenario");
      sql.exec(update);
      assert.deepEqual(available(), ["owner"], update);
      sql.exec("ROLLBACK TO scenario; RELEASE scenario");
    }
  } finally { sql.close(); }
});
