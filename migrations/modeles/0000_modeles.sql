CREATE TABLE "modeles_creneaux" (
	"id" uuid PRIMARY KEY NOT NULL,
	"service_id" uuid NOT NULL,
	"session_id" uuid NOT NULL,
	"start_at" timestamp with time zone NOT NULL,
	"end_at" timestamp with time zone NOT NULL,
	"capacity" integer NOT NULL,
	"last_minute_price" numeric(8, 2),
	"status" text DEFAULT 'open' NOT NULL,
	"created_by" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "modeles_mails" (
	"id" uuid PRIMARY KEY NOT NULL,
	"booking_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"event_key" text NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"next_at" timestamp with time zone DEFAULT now() NOT NULL,
	"started_at" timestamp with time zone,
	"sent_at" timestamp with time zone,
	"error_kind" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "modeles_mails_event_key_unique" UNIQUE("event_key")
);
--> statement-breakpoint
CREATE TABLE "modeles_prestations" (
	"id" uuid PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"technique" text NOT NULL,
	"training_id" integer,
	"description" text DEFAULT '' NOT NULL,
	"conditions" text DEFAULT '' NOT NULL,
	"duration" integer NOT NULL,
	"price" numeric(8, 2) NOT NULL,
	"questions" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"active" boolean DEFAULT false NOT NULL,
	"updated_by" integer,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "modeles_reservations" (
	"id" uuid PRIMARY KEY NOT NULL,
	"slot_id" uuid NOT NULL,
	"status" text NOT NULL,
	"first_name" text NOT NULL,
	"last_name" text NOT NULL,
	"email" text NOT NULL,
	"phone" text NOT NULL,
	"price" numeric(8, 2) NOT NULL,
	"answers" jsonb,
	"consent_at" timestamp with time zone,
	"needs_check" boolean DEFAULT false NOT NULL,
	"offered_until" timestamp with time zone,
	"source" text DEFAULT 'site' NOT NULL,
	"cancelled_by" text,
	"reason" text,
	"handled_by" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "modeles_creneaux" ADD CONSTRAINT "modeles_creneaux_service_id_modeles_prestations_id_fk" FOREIGN KEY ("service_id") REFERENCES "public"."modeles_prestations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "modeles_creneaux" ADD CONSTRAINT "modeles_creneaux_session_id_agenda_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."agenda_sessions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "modeles_creneaux" ADD CONSTRAINT "modeles_creneaux_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "modeles_mails" ADD CONSTRAINT "modeles_mails_booking_id_modeles_reservations_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."modeles_reservations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "modeles_prestations" ADD CONSTRAINT "modeles_prestations_training_id_trainings_id_fk" FOREIGN KEY ("training_id") REFERENCES "public"."trainings"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "modeles_prestations" ADD CONSTRAINT "modeles_prestations_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "modeles_reservations" ADD CONSTRAINT "modeles_reservations_slot_id_modeles_creneaux_id_fk" FOREIGN KEY ("slot_id") REFERENCES "public"."modeles_creneaux"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "modeles_reservations" ADD CONSTRAINT "modeles_reservations_handled_by_users_id_fk" FOREIGN KEY ("handled_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "modeles_creneaux_start" ON "modeles_creneaux" USING btree ("status","start_at");--> statement-breakpoint
CREATE INDEX "modeles_creneaux_session" ON "modeles_creneaux" USING btree ("session_id");--> statement-breakpoint
CREATE INDEX "modeles_mails_ready" ON "modeles_mails" USING btree ("status","next_at");--> statement-breakpoint
CREATE INDEX "modeles_mails_booking" ON "modeles_mails" USING btree ("booking_id");--> statement-breakpoint
CREATE INDEX "modeles_reservations_slot" ON "modeles_reservations" USING btree ("slot_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "modeles_reservations_once" ON "modeles_reservations" USING btree ("slot_id","email") WHERE status in ('review', 'confirmed', 'offered', 'waitlist');