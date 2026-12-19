ALTER TABLE "user_settings" DROP CONSTRAINT "user_settings_theme_ck";--> statement-breakpoint
ALTER TABLE "user_settings" ALTER COLUMN "theme" SET DEFAULT 'auto';--> statement-breakpoint
ALTER TABLE "user_settings" ADD CONSTRAINT "user_settings_theme_ck" CHECK ("user_settings"."theme" in ('light', 'dark', 'system', 'auto'));