-- Role runtime lifo_app dibuat di Neon console (tanpa BYPASSRLS); di sini hanya hak aksesnya.
GRANT USAGE ON SCHEMA public TO lifo_app;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO lifo_app;--> statement-breakpoint
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO lifo_app;--> statement-breakpoint

-- Transaksi hasil tagihan dihapus (hard atau soft) → tagihannya kembali pending.
CREATE FUNCTION reset_subscription_charge() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE subscription_charges
     SET status = 'pending', transaction_id = NULL, resolved_at = NULL, updated_at = now()
   WHERE transaction_id = OLD.id;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END $$;--> statement-breakpoint

CREATE TRIGGER transactions_reset_charge_on_delete
  BEFORE DELETE ON transactions
  FOR EACH ROW EXECUTE FUNCTION reset_subscription_charge();--> statement-breakpoint

CREATE TRIGGER transactions_reset_charge_on_soft_delete
  AFTER UPDATE OF deleted_at ON transactions
  FOR EACH ROW WHEN (OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL)
  EXECUTE FUNCTION reset_subscription_charge();
