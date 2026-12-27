CREATE TABLE "geo_citations" (
	"id" uuid PRIMARY KEY NOT NULL,
	"observed_on" date NOT NULL,
	"assistant" text NOT NULL,
	"question" text NOT NULL,
	"result" text NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"created_by" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "geo_visits" (
	"day" date NOT NULL,
	"assistant" text NOT NULL,
	"path" text NOT NULL,
	"visits" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "geo_visits_day_assistant_path_pk" PRIMARY KEY("day","assistant","path")
);
--> statement-breakpoint
ALTER TABLE "geo_citations" ADD CONSTRAINT "geo_citations_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "geo_citations_day" ON "geo_citations" USING btree ("observed_on");