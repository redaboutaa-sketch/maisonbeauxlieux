import { customType, index, integer, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { spaces, users } from "./schema";

const bytea = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => "bytea" });

/**
 * Photos des espaces · fichiers conservés en base (stockage durable du projet, comme les images du contenu du site),
 * un enregistrement par envoi (identifiant unique, jamais écrasé). La photo affichée est celle référencée par spaces.image_url
 * (/media/espaces/<id>.<ext>) ; les anciennes versions restent consultables pour l'historique et le retour arrière.
 */
export const mediaSpacePhotos = pgTable("media_space_photos", {
  id: uuid("id").primaryKey(),
  spaceId: integer("space_id").notNull().references(() => spaces.id),
  contentType: text("content_type").$type<"image/jpeg" | "image/png" | "image/webp">().notNull(),
  bytes: bytea("bytes").notNull(),
  size: integer("size").notNull(),
  sha256: text("sha256").notNull(),
  createdBy: integer("created_by").references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, t => [index("media_space_photos_space").on(t.spaceId, t.createdAt)]);

/**
 * Images éditoriales du site (accueil : photo principale et cartes des deux parcours) · même stockage durable que les photos
 * des espaces : un enregistrement par envoi, jamais écrasé. La référence affichée est site_content (section « images »,
 * clé de l'emplacement) = /media/site/<id>.<ext> ; changer un emplacement ne touche ni les autres ni les espaces.
 */
export const mediaSiteImages = pgTable("media_site_images", {
  id: uuid("id").primaryKey(),
  slot: text("slot").notNull(),
  contentType: text("content_type").$type<"image/jpeg" | "image/png" | "image/webp">().notNull(),
  bytes: bytea("bytes").notNull(),
  size: integer("size").notNull(),
  sha256: text("sha256").notNull(),
  createdBy: integer("created_by").references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, t => [index("media_site_images_slot").on(t.slot, t.createdAt)]);
