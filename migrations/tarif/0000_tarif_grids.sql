CREATE TABLE "tarif_grids" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "tarif_grids_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"version" text NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"effective_from" text,
	"source" text NOT NULL,
	"data" jsonb NOT NULL,
	"previous" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"activated_at" timestamp with time zone,
	"archived_at" timestamp with time zone,
	"note" text
);
--> statement-breakpoint
CREATE UNIQUE INDEX "tarif_grids_version" ON "tarif_grids" USING btree ("version");--> statement-breakpoint
CREATE INDEX "tarif_grids_status" ON "tarif_grids" USING btree ("status");--> statement-breakpoint
CREATE UNIQUE INDEX "tarif_grids_one_active" ON "tarif_grids" USING btree ("status") WHERE status = 'active';