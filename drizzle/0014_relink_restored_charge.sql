-- FIN-03: a bill's transaction in Trash keeps its place on the charge, so restoring it makes the bill paid again.
-- Deleting it for good still clears the link; paying or skipping the bill meanwhile replaces it.
CREATE OR REPLACE FUNCTION reset_subscription_charge() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    UPDATE subscription_charges
       SET status = 'pending', transaction_id = NULL, resolved_at = NULL, updated_at = now()
     WHERE transaction_id = OLD.id;
    RETURN OLD;
  END IF;
  UPDATE subscription_charges
     SET status = 'pending', resolved_at = NULL, updated_at = now()
   WHERE transaction_id = OLD.id;
  RETURN NEW;
END $$;--> statement-breakpoint

CREATE FUNCTION relink_subscription_charge() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE subscription_charges
     SET status = 'paid', resolved_at = now(), updated_at = now()
   WHERE transaction_id = NEW.id AND status = 'pending';
  RETURN NEW;
END $$;--> statement-breakpoint

CREATE TRIGGER transactions_relink_charge_on_restore
  AFTER UPDATE OF deleted_at ON transactions
  FOR EACH ROW WHEN (OLD.deleted_at IS NOT NULL AND NEW.deleted_at IS NULL)
  EXECUTE FUNCTION relink_subscription_charge();
