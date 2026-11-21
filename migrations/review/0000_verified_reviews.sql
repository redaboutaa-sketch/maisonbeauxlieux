CREATE TABLE "review_entries" (
	"id" uuid PRIMARY KEY NOT NULL,
	"invite_id" uuid NOT NULL,
	"note" integer NOT NULL,
	"comment" text NOT NULL,
	"display_name" text NOT NULL,
	"profession" text NOT NULL,
	"consent" boolean NOT NULL,
	"consent_version" text NOT NULL,
	"status" text NOT NULL,
	"version" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"published_at" timestamp with time zone,
	"withdrawn_at" timestamp with time zone,
	CONSTRAINT "review_entries_invite_id_unique" UNIQUE("invite_id"),
	CONSTRAINT "review_entry_valid_note" CHECK ("review_entries"."note" between 1 and 5),
	CONSTRAINT "review_entry_publication" CHECK ("review_entries"."status" in ('pending','internal','published','hidden','withdrawn')
    and ("review_entries"."status" <> 'published' or ("review_entries"."consent" and "review_entries"."published_at" is not null and "review_entries"."withdrawn_at" is null)))
);
--> statement-breakpoint
CREATE TABLE "review_events" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "review_events_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"entry_id" uuid NOT NULL,
	"actor_id" integer NOT NULL,
	"from" text NOT NULL,
	"to" text NOT NULL,
	"reason" text NOT NULL,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "review_invites" (
	"id" uuid PRIMARY KEY NOT NULL,
	"thread_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"training_id" integer,
	"space_id" integer,
	"title" text NOT NULL,
	"experience_date" timestamp with time zone NOT NULL,
	"digest" text,
	"expires_at" timestamp with time zone,
	"used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "review_invites_thread_id_unique" UNIQUE("thread_id"),
	CONSTRAINT "review_invites_digest_unique" UNIQUE("digest"),
	CONSTRAINT "review_invite_context" CHECK (("review_invites"."kind" = 'training' and "review_invites"."training_id" is not null and "review_invites"."space_id" is null)
  or ("review_invites"."kind" = 'rental' and "review_invites"."space_id" is not null and "review_invites"."training_id" is null)),
	CONSTRAINT "review_invite_token_fields" CHECK (("review_invites"."digest" is null and "review_invites"."expires_at" is null and "review_invites"."used_at" is null)
    or ("review_invites"."digest" is not null and "review_invites"."expires_at" is not null))
);
--> statement-breakpoint
ALTER TABLE "review_entries" ADD CONSTRAINT "review_entries_invite_id_review_invites_id_fk" FOREIGN KEY ("invite_id") REFERENCES "public"."review_invites"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "review_events" ADD CONSTRAINT "review_events_entry_id_review_entries_id_fk" FOREIGN KEY ("entry_id") REFERENCES "public"."review_entries"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "review_events" ADD CONSTRAINT "review_events_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "review_invites" ADD CONSTRAINT "review_invites_thread_id_agenda_dossiers_thread_id_fk" FOREIGN KEY ("thread_id") REFERENCES "public"."agenda_dossiers"("thread_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "review_invites" ADD CONSTRAINT "review_invites_training_id_trainings_id_fk" FOREIGN KEY ("training_id") REFERENCES "public"."trainings"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "review_invites" ADD CONSTRAINT "review_invites_space_id_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "public"."spaces"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "review_entries_public" ON "review_entries" USING btree ("status","published_at","id");--> statement-breakpoint
CREATE INDEX "review_events_entry" ON "review_events" USING btree ("entry_id","id");