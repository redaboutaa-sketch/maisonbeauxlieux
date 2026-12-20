-- Images éditoriales de l'accueil (photo principale, cartes « me former » et « louer un espace ») : table additive,
-- vide au départ ; aucune donnée existante modifiée.
CREATE TABLE IF NOT EXISTS "media_site_images" (
	"id" uuid PRIMARY KEY NOT NULL,
	"slot" text NOT NULL,
	"content_type" text NOT NULL,
	"bytes" "bytea" NOT NULL,
	"size" integer NOT NULL,
	"sha256" text NOT NULL,
	"created_by" integer REFERENCES "public"."users"("id"),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "media_site_images_slot" ON "media_site_images" USING btree ("slot","created_at");
