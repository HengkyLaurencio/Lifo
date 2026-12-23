CREATE TABLE "error_log" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"day" date NOT NULL,
	"kind" text NOT NULL,
	"route" text NOT NULL,
	"name" text NOT NULL,
	"code" text NOT NULL,
	"digest" text NOT NULL,
	"count" integer DEFAULT 1 NOT NULL,
	"last_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "error_log_uq" ON "error_log" USING btree ("day","kind","route","name","code");