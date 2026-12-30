CREATE TABLE "commercial_actions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"thread_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"actor_id" integer NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "commercial_heures" (
	"id" uuid PRIMARY KEY NOT NULL,
	"dossier_id" uuid NOT NULL,
	"hours" integer NOT NULL,
	"validity_days" integer NOT NULL,
	"scope" text NOT NULL,
	"granted_by" integer NOT NULL,
	"granted_at" timestamp with time zone DEFAULT now() NOT NULL,
	"cancelled_at" timestamp with time zone,
	"cancelled_by" integer,
	"reason" text,
	CONSTRAINT "commercial_heures_dossier_id_unique" UNIQUE("dossier_id")
);
--> statement-breakpoint
CREATE TABLE "commercial_suivi" (
	"thread_id" uuid PRIMARY KEY NOT NULL,
	"source" text,
	"next_on" text,
	"outcome" text DEFAULT 'open' NOT NULL,
	"reason" text,
	"updated_by" integer,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "commercial_utilisations" (
	"rental_id" uuid PRIMARY KEY NOT NULL,
	"grant_id" uuid NOT NULL,
	"settlement_id" uuid,
	"actor_id" integer NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "commercial_actions" ADD CONSTRAINT "commercial_actions_thread_id_support_threads_id_fk" FOREIGN KEY ("thread_id") REFERENCES "public"."support_threads"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "commercial_actions" ADD CONSTRAINT "commercial_actions_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "commercial_heures" ADD CONSTRAINT "commercial_heures_dossier_id_agenda_dossiers_thread_id_fk" FOREIGN KEY ("dossier_id") REFERENCES "public"."agenda_dossiers"("thread_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "commercial_heures" ADD CONSTRAINT "commercial_heures_granted_by_users_id_fk" FOREIGN KEY ("granted_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "commercial_heures" ADD CONSTRAINT "commercial_heures_cancelled_by_users_id_fk" FOREIGN KEY ("cancelled_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "commercial_suivi" ADD CONSTRAINT "commercial_suivi_thread_id_support_threads_id_fk" FOREIGN KEY ("thread_id") REFERENCES "public"."support_threads"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "commercial_suivi" ADD CONSTRAINT "commercial_suivi_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "commercial_utilisations" ADD CONSTRAINT "commercial_utilisations_rental_id_agenda_dossiers_thread_id_fk" FOREIGN KEY ("rental_id") REFERENCES "public"."agenda_dossiers"("thread_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "commercial_utilisations" ADD CONSTRAINT "commercial_utilisations_grant_id_commercial_heures_id_fk" FOREIGN KEY ("grant_id") REFERENCES "public"."commercial_heures"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "commercial_utilisations" ADD CONSTRAINT "commercial_utilisations_settlement_id_payment_settlements_id_fk" FOREIGN KEY ("settlement_id") REFERENCES "public"."payment_settlements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "commercial_utilisations" ADD CONSTRAINT "commercial_utilisations_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "commercial_actions_thread" ON "commercial_actions" USING btree ("thread_id","at");--> statement-breakpoint
CREATE INDEX "commercial_utilisations_grant" ON "commercial_utilisations" USING btree ("grant_id");