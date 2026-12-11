CREATE TABLE "links" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"user_id" uuid NOT NULL,
	"a_kind" text NOT NULL,
	"a_id" uuid NOT NULL,
	"b_kind" text NOT NULL,
	"b_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "links_pair_uq" UNIQUE("user_id","a_kind","a_id","b_kind","b_id"),
	CONSTRAINT "links_a_kind_ck" CHECK ("links"."a_kind" in ('task', 'event', 'note', 'transaction', 'subscription', 'goal', 'debt', 'wallet')),
	CONSTRAINT "links_b_kind_ck" CHECK ("links"."b_kind" in ('task', 'event', 'note', 'transaction', 'subscription', 'goal', 'debt', 'wallet')),
	CONSTRAINT "links_not_self_ck" CHECK (("links"."a_kind", "links"."a_id") <> ("links"."b_kind", "links"."b_id"))
);
--> statement-breakpoint
ALTER TABLE "links" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "links" ADD CONSTRAINT "links_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "links_a_idx" ON "links" USING btree ("user_id","a_kind","a_id");--> statement-breakpoint
CREATE INDEX "links_b_idx" ON "links" USING btree ("user_id","b_kind","b_id");--> statement-breakpoint
CREATE POLICY "links_owner" ON "links" AS PERMISSIVE FOR ALL TO "lifo_app" USING (user_id = nullif(current_setting('app.user_id', true), '')::uuid) WITH CHECK (user_id = nullif(current_setting('app.user_id', true), '')::uuid);