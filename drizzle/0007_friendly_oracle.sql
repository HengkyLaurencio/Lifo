CREATE TABLE "usage_events" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"user_id" uuid NOT NULL,
	"name" text NOT NULL,
	"props" jsonb,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "usage_events_name_ck" CHECK (name in ('app_opened', 'capture_saved', 'bill_missed', 'ai_confirmed', 'ai_undone'))
);
--> statement-breakpoint
ALTER TABLE "usage_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "user_settings" ADD COLUMN "weekly_goal_kind" text DEFAULT 'tasks' NOT NULL;--> statement-breakpoint
ALTER TABLE "user_settings" ADD COLUMN "weekly_goal_ref_id" uuid;--> statement-breakpoint
ALTER TABLE "user_settings" ADD COLUMN "today_layout" jsonb;--> statement-breakpoint
ALTER TABLE "user_settings" ADD COLUMN "usage_events_enabled" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "user_settings" ADD COLUMN "sample_data" jsonb;--> statement-breakpoint
ALTER TABLE "calendars" ADD COLUMN "ics_url" text;--> statement-breakpoint
ALTER TABLE "calendars" ADD COLUMN "synced_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "usage_events" ADD CONSTRAINT "usage_events_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "usage_events_user_idx" ON "usage_events" USING btree ("user_id","occurred_at");--> statement-breakpoint
CREATE UNIQUE INDEX "events_external_uq" ON "events" USING btree ("calendar_id","external_id") WHERE "events"."external_id" is not null;--> statement-breakpoint
ALTER TABLE "user_settings" ADD CONSTRAINT "user_settings_goal_kind_ck" CHECK ("user_settings"."weekly_goal_kind" in ('tasks', 'budget', 'savings'));--> statement-breakpoint
CREATE POLICY "usage_events_owner" ON "usage_events" AS PERMISSIVE FOR ALL TO "lifo_app" USING (user_id = nullif(current_setting('app.user_id', true), '')::uuid) WITH CHECK (user_id = nullif(current_setting('app.user_id', true), '')::uuid);