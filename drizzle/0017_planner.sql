CREATE TABLE "google_connections" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"email" text NOT NULL,
	"refresh_token" text NOT NULL,
	"refresh_iv" text NOT NULL,
	"access_token" text,
	"access_iv" text,
	"access_expires_at" timestamp with time zone,
	"status" text DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "google_connections_status_ck" CHECK ("google_connections"."status" in ('active', 'reconnect'))
);
--> statement-breakpoint
ALTER TABLE "google_connections" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "habit_checks" (
	"habit_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"day" date NOT NULL,
	CONSTRAINT "habit_checks_habit_id_day_pk" PRIMARY KEY("habit_id","day")
);
--> statement-breakpoint
ALTER TABLE "habit_checks" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "habits" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"user_id" uuid NOT NULL,
	"name" text NOT NULL,
	"tone" text DEFAULT 'brand' NOT NULL,
	"days" text[] NOT NULL,
	"starts_on" date NOT NULL,
	"reminder_time" time,
	"position" integer NOT NULL,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "habits_name_ck" CHECK (char_length("habits"."name") between 1 and 80),
	CONSTRAINT "habits_tone_ck" CHECK ("habits"."tone" in ('brand', 'peach')),
	CONSTRAINT "habits_days_ck" CHECK (cardinality("habits"."days") between 1 and 7 and "habits"."days" <@ array['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'])
);
--> statement-breakpoint
ALTER TABLE "habits" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "notifications" DROP CONSTRAINT "notifications_type_ck";--> statement-breakpoint
ALTER TABLE "user_settings" ALTER COLUMN "notify_prefs" SET DEFAULT '{"task":true,"event":true,"subscription":true,"budget":true,"summary":true,"credit_card":true,"debt":true,"habit":true}'::jsonb;--> statement-breakpoint
ALTER TABLE "user_settings" ADD COLUMN "reviewed_week" date;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "estimate_minutes" integer;--> statement-breakpoint
ALTER TABLE "calendars" ADD COLUMN "google_id" text;--> statement-breakpoint
ALTER TABLE "calendars" ADD COLUMN "google_synced" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "calendars" ADD COLUMN "google_writable" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "calendars" ADD COLUMN "sync_token" text;--> statement-breakpoint
ALTER TABLE "calendars" ADD COLUMN "channel_id" text;--> statement-breakpoint
ALTER TABLE "calendars" ADD COLUMN "channel_resource_id" text;--> statement-breakpoint
ALTER TABLE "calendars" ADD COLUMN "channel_expires_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "etag" text;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "google_link" text;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "google_locked" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "task_id" uuid;--> statement-breakpoint
ALTER TABLE "google_connections" ADD CONSTRAINT "google_connections_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "habit_checks" ADD CONSTRAINT "habit_checks_habit_id_habits_id_fk" FOREIGN KEY ("habit_id") REFERENCES "public"."habits"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "habit_checks" ADD CONSTRAINT "habit_checks_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "habits" ADD CONSTRAINT "habits_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "habit_checks_user_idx" ON "habit_checks" USING btree ("user_id","day");--> statement-breakpoint
CREATE INDEX "habits_user_idx" ON "habits" USING btree ("user_id","position");--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_task_id_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."tasks"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "calendars_google_uq" ON "calendars" USING btree ("user_id","google_id") WHERE "calendars"."google_id" is not null;--> statement-breakpoint
CREATE INDEX "events_task_idx" ON "events" USING btree ("task_id") WHERE "events"."task_id" is not null;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_type_ck" CHECK ("notifications"."type" in ('task', 'event', 'subscription', 'budget', 'summary', 'credit_card', 'debt', 'habit'));--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_estimate_ck" CHECK ("tasks"."estimate_minutes" between 5 and 1440);--> statement-breakpoint
CREATE POLICY "google_connections_owner" ON "google_connections" AS PERMISSIVE FOR ALL TO "lifo_app" USING (user_id = nullif(current_setting('app.user_id', true), '')::uuid) WITH CHECK (user_id = nullif(current_setting('app.user_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "habit_checks_owner" ON "habit_checks" AS PERMISSIVE FOR ALL TO "lifo_app" USING (user_id = nullif(current_setting('app.user_id', true), '')::uuid) WITH CHECK (user_id = nullif(current_setting('app.user_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "habits_owner" ON "habits" AS PERMISSIVE FOR ALL TO "lifo_app" USING (user_id = nullif(current_setting('app.user_id', true), '')::uuid) WITH CHECK (user_id = nullif(current_setting('app.user_id', true), '')::uuid);