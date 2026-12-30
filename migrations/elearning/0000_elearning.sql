CREATE TABLE "elearning_access" (
	"id" uuid PRIMARY KEY NOT NULL,
	"module_id" uuid NOT NULL,
	"user_id" integer NOT NULL,
	"granted_by" integer,
	"granted_at" timestamp with time zone DEFAULT now() NOT NULL,
	"revoked_at" timestamp with time zone,
	"practical_at" timestamp with time zone,
	"practical_by" integer,
	"certificate_name" text,
	"certificate_data" text,
	"certificate_at" timestamp with time zone,
	"certificate_by" integer
);
--> statement-breakpoint
CREATE TABLE "elearning_lessons" (
	"id" uuid PRIMARY KEY NOT NULL,
	"module_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"kind" text NOT NULL,
	"title" text NOT NULL,
	"body" text DEFAULT '' NOT NULL,
	"video_url" text,
	"file_name" text,
	"file_data" text,
	"questions" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"pass_mark" integer DEFAULT 70 NOT NULL,
	"removed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "elearning_modules" (
	"id" uuid PRIMARY KEY NOT NULL,
	"training_id" integer NOT NULL,
	"title" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"open" boolean DEFAULT false NOT NULL,
	"practical" boolean DEFAULT true NOT NULL,
	"updated_by" integer,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "elearning_progress" (
	"access_id" uuid NOT NULL,
	"lesson_id" uuid NOT NULL,
	"done_at" timestamp with time zone,
	"best_score" integer,
	"attempts" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "elearning_progress_access_id_lesson_id_pk" PRIMARY KEY("access_id","lesson_id")
);
--> statement-breakpoint
CREATE TABLE "elearning_visits" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "elearning_visits_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"access_id" uuid NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "elearning_access" ADD CONSTRAINT "elearning_access_module_id_elearning_modules_id_fk" FOREIGN KEY ("module_id") REFERENCES "public"."elearning_modules"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "elearning_access" ADD CONSTRAINT "elearning_access_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "elearning_access" ADD CONSTRAINT "elearning_access_granted_by_users_id_fk" FOREIGN KEY ("granted_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "elearning_access" ADD CONSTRAINT "elearning_access_practical_by_users_id_fk" FOREIGN KEY ("practical_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "elearning_access" ADD CONSTRAINT "elearning_access_certificate_by_users_id_fk" FOREIGN KEY ("certificate_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "elearning_lessons" ADD CONSTRAINT "elearning_lessons_module_id_elearning_modules_id_fk" FOREIGN KEY ("module_id") REFERENCES "public"."elearning_modules"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "elearning_modules" ADD CONSTRAINT "elearning_modules_training_id_trainings_id_fk" FOREIGN KEY ("training_id") REFERENCES "public"."trainings"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "elearning_modules" ADD CONSTRAINT "elearning_modules_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "elearning_progress" ADD CONSTRAINT "elearning_progress_access_id_elearning_access_id_fk" FOREIGN KEY ("access_id") REFERENCES "public"."elearning_access"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "elearning_progress" ADD CONSTRAINT "elearning_progress_lesson_id_elearning_lessons_id_fk" FOREIGN KEY ("lesson_id") REFERENCES "public"."elearning_lessons"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "elearning_visits" ADD CONSTRAINT "elearning_visits_access_id_elearning_access_id_fk" FOREIGN KEY ("access_id") REFERENCES "public"."elearning_access"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "elearning_access_once" ON "elearning_access" USING btree ("module_id","user_id");--> statement-breakpoint
CREATE INDEX "elearning_lessons_module" ON "elearning_lessons" USING btree ("module_id","position");--> statement-breakpoint
CREATE INDEX "elearning_visits_access" ON "elearning_visits" USING btree ("access_id","last_at");