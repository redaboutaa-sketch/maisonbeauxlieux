CREATE TABLE "agenda_dossiers" (
	"thread_id" uuid PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"session_id" uuid,
	"training_id" integer,
	"space_id" integer,
	"status" text DEFAULT 'received' NOT NULL,
	"funding" text,
	"funding_status" text,
	"form" jsonb NOT NULL,
	"snapshot" jsonb NOT NULL,
	"current_slot" jsonb,
	"proposal" jsonb,
	"proposal_quote" jsonb,
	"validated_price" numeric(10, 2),
	"validated_reason" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "agenda_events" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "agenda_events_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"thread_id" uuid,
	"session_id" uuid,
	"space_id" integer,
	"occupation_id" uuid,
	"actor_id" integer,
	"field" text NOT NULL,
	"from_value" text,
	"to_value" text,
	"reason" text,
	"data" jsonb,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "agenda_occupations" (
	"id" uuid PRIMARY KEY NOT NULL,
	"space_id" integer NOT NULL,
	"session_id" uuid,
	"thread_id" uuid,
	"type" text NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"before" integer DEFAULT 0 NOT NULL,
	"after" integer DEFAULT 0 NOT NULL,
	"note" text,
	"released_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "agenda_policies" (
	"space_id" integer PRIMARY KEY NOT NULL,
	"data" jsonb NOT NULL,
	"editor_id" integer NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "agenda_sessions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"training_id" integer NOT NULL,
	"space_id" integer,
	"variant" text,
	"capacity" integer NOT NULL,
	"slots" jsonb NOT NULL,
	"first_at" timestamp with time zone NOT NULL,
	"last_at" timestamp with time zone NOT NULL,
	"deadline" timestamp with time zone,
	"location" text NOT NULL,
	"trainer" text,
	"status" text DEFAULT 'draft' NOT NULL,
	"price_override" numeric(10, 2),
	"override_reason" text,
	"schedule_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "agenda_dossiers" ADD CONSTRAINT "agenda_dossiers_thread_id_support_threads_id_fk" FOREIGN KEY ("thread_id") REFERENCES "public"."support_threads"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agenda_dossiers" ADD CONSTRAINT "agenda_dossiers_session_id_agenda_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."agenda_sessions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agenda_dossiers" ADD CONSTRAINT "agenda_dossiers_training_id_trainings_id_fk" FOREIGN KEY ("training_id") REFERENCES "public"."trainings"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agenda_dossiers" ADD CONSTRAINT "agenda_dossiers_space_id_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "public"."spaces"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agenda_events" ADD CONSTRAINT "agenda_events_thread_id_agenda_dossiers_thread_id_fk" FOREIGN KEY ("thread_id") REFERENCES "public"."agenda_dossiers"("thread_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agenda_events" ADD CONSTRAINT "agenda_events_session_id_agenda_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."agenda_sessions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agenda_events" ADD CONSTRAINT "agenda_events_space_id_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "public"."spaces"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agenda_events" ADD CONSTRAINT "agenda_events_occupation_id_agenda_occupations_id_fk" FOREIGN KEY ("occupation_id") REFERENCES "public"."agenda_occupations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agenda_events" ADD CONSTRAINT "agenda_events_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agenda_occupations" ADD CONSTRAINT "agenda_occupations_space_id_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "public"."spaces"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agenda_occupations" ADD CONSTRAINT "agenda_occupations_session_id_agenda_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."agenda_sessions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agenda_occupations" ADD CONSTRAINT "agenda_occupations_thread_id_agenda_dossiers_thread_id_fk" FOREIGN KEY ("thread_id") REFERENCES "public"."agenda_dossiers"("thread_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agenda_policies" ADD CONSTRAINT "agenda_policies_space_id_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "public"."spaces"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agenda_policies" ADD CONSTRAINT "agenda_policies_editor_id_users_id_fk" FOREIGN KEY ("editor_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agenda_sessions" ADD CONSTRAINT "agenda_sessions_training_id_trainings_id_fk" FOREIGN KEY ("training_id") REFERENCES "public"."trainings"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agenda_sessions" ADD CONSTRAINT "agenda_sessions_space_id_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "public"."spaces"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "agenda_dossiers_session_state" ON "agenda_dossiers" USING btree ("session_id","status");--> statement-breakpoint
CREATE INDEX "agenda_dossiers_space_state" ON "agenda_dossiers" USING btree ("space_id","status");--> statement-breakpoint
CREATE INDEX "agenda_events_thread" ON "agenda_events" USING btree ("thread_id","id");--> statement-breakpoint
CREATE INDEX "agenda_events_session" ON "agenda_events" USING btree ("session_id","id");--> statement-breakpoint
CREATE INDEX "agenda_occupations_space_time" ON "agenda_occupations" USING btree ("space_id","released_at","starts_at","ends_at");--> statement-breakpoint
CREATE INDEX "agenda_occupations_session" ON "agenda_occupations" USING btree ("session_id");--> statement-breakpoint
CREATE INDEX "agenda_occupations_thread" ON "agenda_occupations" USING btree ("thread_id");--> statement-breakpoint
CREATE INDEX "agenda_sessions_dates" ON "agenda_sessions" USING btree ("status","first_at","last_at");--> statement-breakpoint
CREATE INDEX "agenda_sessions_training" ON "agenda_sessions" USING btree ("training_id");