CREATE TABLE "google_optouts" (
	"person_hash" text PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "google_requests" (
	"id" uuid PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"subject_id" uuid NOT NULL,
	"person_hash" text NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"reason" text,
	"attempts" integer DEFAULT 0 NOT NULL,
	"due_at" timestamp with time zone NOT NULL,
	"started_at" timestamp with time zone,
	"sent_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "google_requests_subject_id_unique" UNIQUE("subject_id")
);
--> statement-breakpoint
CREATE TABLE "google_settings" (
	"id" integer PRIMARY KEY NOT NULL,
	"value" jsonb NOT NULL,
	"requests_since" timestamp with time zone,
	"updated_by" integer,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "google_usage" (
	"month" text NOT NULL,
	"source" text NOT NULL,
	"calls" integer DEFAULT 0 NOT NULL,
	"last_success_at" timestamp with time zone,
	"last_error" text,
	CONSTRAINT "google_usage_month_source_pk" PRIMARY KEY("month","source")
);
--> statement-breakpoint
ALTER TABLE "google_settings" ADD CONSTRAINT "google_settings_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "google_requests_ready" ON "google_requests" USING btree ("status","due_at");--> statement-breakpoint
CREATE INDEX "google_requests_person" ON "google_requests" USING btree ("person_hash");