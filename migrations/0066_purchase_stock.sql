-- Link a paid journal expense to its stock receipts. Roll back both on any failure.
CREATE TABLE purchase_receipts (
  family_id TEXT NOT NULL, book_id TEXT NOT NULL, entry_id TEXT NOT NULL, item_id TEXT NOT NULL,
  quantity_milli INTEGER NOT NULL CHECK(quantity_milli BETWEEN 1 AND 1000000000000),
  PRIMARY KEY(family_id,book_id,entry_id,item_id),
  FOREIGN KEY(family_id,book_id,entry_id) REFERENCES journal_entries(family_id,book_id,id),
  FOREIGN KEY(family_id,book_id,item_id) REFERENCES inventory_items(family_id,book_id,id)
) STRICT;
CREATE INDEX purchase_history ON purchase_receipts(family_id,book_id,item_id);
CREATE TRIGGER receive_purchase AFTER INSERT ON purchase_receipts BEGIN
  INSERT INTO inventory_movements
    SELECT i.family_id,i.book_id,i.id,'purchase:'||e.id||':'||i.id,i.revision+1,'in',NEW.quantity_milli,
      e.effective_date,'Compra · '||coalesce(e.supplier_name,e.id),e.actor_id,e.created_at,'purchase:'||e.id||':'||i.id
    FROM inventory_items i JOIN journal_entries e ON e.family_id=i.family_id AND e.book_id=i.book_id
      AND e.id=NEW.entry_id AND e.kind='expense' AND e.reversal_of_entry_id IS NULL
    WHERE i.family_id=NEW.family_id AND i.book_id=NEW.book_id AND i.id=NEW.item_id AND i.archived_at IS NULL;
  SELECT RAISE(ABORT,'INVENTORY_CONFLICT') WHERE changes()<>1;
END;
CREATE TRIGGER reverse_purchase AFTER INSERT ON journal_entries WHEN NEW.reversal_of_entry_id IS NOT NULL BEGIN
  SELECT RAISE(ABORT,'INVENTORY_CONFLICT') WHERE EXISTS(
    SELECT 1 FROM purchase_receipts p JOIN journal_entries e
      ON e.family_id=p.family_id AND e.book_id=p.book_id AND e.id=p.entry_id
    WHERE p.family_id=NEW.family_id AND p.book_id=NEW.book_id AND p.entry_id=NEW.reversal_of_entry_id
      AND e.effective_date>NEW.effective_date
  );
  INSERT INTO inventory_movements
    SELECT i.family_id,i.book_id,i.id,'return:'||NEW.id||':'||i.id,i.revision+1,'out',p.quantity_milli,
      NEW.effective_date,'Reverso de compra · '||p.entry_id,NEW.actor_id,NEW.created_at,'return:'||NEW.id||':'||i.id
    FROM purchase_receipts p JOIN inventory_items i ON i.family_id=p.family_id AND i.book_id=p.book_id AND i.id=p.item_id
    WHERE p.family_id=NEW.family_id AND p.book_id=NEW.book_id AND p.entry_id=NEW.reversal_of_entry_id;
END;
