import { index, integer, jsonb, pgTable, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import { bookings, forfaitSlots, users } from "./schema";

const instant = (name: string) => timestamp(name, { withTimezone: true });

// D7 · Registre des mouvements de crédit des forfaits (heures). Additif : les soldes historiques ne sont pas recalculés,
// le solde affiché reste calculé comme avant (créneaux confirmés). Un débit et au plus une restitution par créneau.
export const creditMovements = pgTable("credit_movements", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  bookingId: integer("booking_id").notNull().references(() => bookings.id),
  slotId: integer("slot_id").notNull().references(() => forfaitSlots.id),
  kind: text("kind").$type<"debit" | "restitution">().notNull(),
  hours: integer("hours").notNull(),
  /** reservation : débit enregistré à la réservation ; constat : débit antérieur au registre, constaté au moment de la restitution. */
  source: text("source").$type<"reservation" | "constat" | "annulation">().notNull(),
  actorId: integer("actor_id").references(() => users.id),
  reason: text("reason"),
  data: jsonb("data").$type<Record<string, unknown>>(),
  at: instant("at").notNull().defaultNow(),
}, t => [uniqueIndex("credit_movements_slot_kind").on(t.slotId, t.kind), index("credit_movements_booking").on(t.bookingId, t.id)]);
