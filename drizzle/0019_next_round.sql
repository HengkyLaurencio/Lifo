ALTER TABLE "notifications" DROP CONSTRAINT "notifications_type_ck";--> statement-breakpoint
ALTER TABLE "user_settings" ALTER COLUMN "notify_prefs" SET DEFAULT '{"task":true,"event":true,"subscription":true,"budget":true,"summary":true,"credit_card":true,"debt":true,"habit":true,"backup":true}'::jsonb;--> statement-breakpoint
ALTER TABLE "extension_tokens" ADD COLUMN "shows_agenda" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "user_settings" ADD COLUMN "last_export_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "wallets" ADD COLUMN "statement_format" jsonb;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_type_ck" CHECK ("notifications"."type" in ('task', 'event', 'subscription', 'budget', 'summary', 'credit_card', 'debt', 'habit', 'backup'));