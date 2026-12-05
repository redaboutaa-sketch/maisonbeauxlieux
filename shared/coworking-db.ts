import { index, integer, pgTable, primaryKey, timestamp } from "drizzle-orm/pg-core";
import { spaces, users } from "./schema";

/**
 * Application coworking · favoris d'un compte (confort d'affichage uniquement).
 * Un favori ne bloque aucun créneau et ne crée aucune demande. Un espace désactivé reste en favori sans être proposé.
 */
export const coworkingFavorites = pgTable("coworking_favorites", {
  userId: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  spaceId: integer("space_id").notNull().references(() => spaces.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, t => [primaryKey({ columns: [t.userId, t.spaceId] }), index("coworking_favorites_user").on(t.userId)]);
