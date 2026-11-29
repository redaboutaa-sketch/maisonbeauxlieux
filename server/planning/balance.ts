// Forfaits · source unique du solde (Mon compte, réservation suivante, planning, registre).
// Solde = crédit de l'offre − heures des anciens créneaux confirmés − minutes des réservations du planning actives.
// Le registre des mouvements trace mais n'est jamais additionné : une restitution résulte de la sortie du calcul.
import { and, eq, inArray, sql } from "drizzle-orm";
import { FORFAIT_HOURS, bookings, creditUses, creditValidity, forfaitSlots, isForfait } from "@shared/schema";
import { parisLocal } from "@shared/agenda";
import { db } from "../db";
import type { Tx } from "../support/service";

type Store = typeof db | Tx;

/** 12 mois calendaires : même jour l'année suivante (29 février → 28 février). Renvoie le premier jour sans validité. */
export function validityEnd(purchasedOn: string) {
  const [y, m, d] = purchasedOn.split("-").map(Number);
  const last = new Date(Date.UTC(y + 1, m, 0)).getUTCDate();
  return `${y + 1}-${String(m).padStart(2, "0")}-${String(Math.min(d, last)).padStart(2, "0")}`;
}
export const lastValidDay = (expiresOn: string) => new Date(Date.parse(`${expiresOn}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
export const today = (now = new Date()) => parisLocal(now).slice(0, 10);

export type Validity =
  | { status: "unknown"; note: string }
  | { status: "valid" | "expired"; purchasedOn: string; expiresOn: string; validUntil: string; daysLeft: number };

export function validityOf(row: typeof creditValidity.$inferSelect | undefined, now = new Date()): Validity {
  if (!row) return { status: "unknown", note: "Date d’achat validée non enregistrée : aucune échéance appliquée." };
  const daysLeft = Math.round((Date.parse(`${row.expiresOn}T12:00:00Z`) - Date.parse(`${today(now)}T12:00:00Z`)) / 86_400_000);
  return { status: daysLeft <= 0 ? "expired" : "valid", purchasedOn: row.purchasedOn, expiresOn: row.expiresOn, validUntil: lastValidDay(row.expiresOn), daysLeft };
}

export async function forfaitBalances(store: Store, bookingIds: number[], now = new Date()) {
  if (!bookingIds.length) return new Map<number, Balance>();
  const rows = await store.select().from(bookings).where(inArray(bookings.id, bookingIds));
  const legacy = await store.select({ bookingId: forfaitSlots.bookingId, hours: sql<number>`coalesce(sum(${forfaitSlots.hours}), 0)::int` }).from(forfaitSlots)
    .where(and(inArray(forfaitSlots.bookingId, bookingIds), eq(forfaitSlots.status, "confirmed"))).groupBy(forfaitSlots.bookingId);
  const uses = await store.select({ bookingId: creditUses.bookingId, minutes: sql<number>`coalesce(sum(${creditUses.minutes}), 0)::int` }).from(creditUses)
    .where(and(inArray(creditUses.bookingId, bookingIds), eq(creditUses.status, "active"))).groupBy(creditUses.bookingId);
  const validity = await store.select().from(creditValidity).where(inArray(creditValidity.bookingId, bookingIds));
  const result = new Map<number, Balance>();
  for (const b of rows) {
    if (!isForfait(b.bookingType)) continue;
    const totalMinutes = FORFAIT_HOURS[b.bookingType] * 60;
    const usedMinutes = (legacy.find(l => l.bookingId === b.id)?.hours ?? 0) * 60 + (uses.find(u => u.bookingId === b.id)?.minutes ?? 0);
    const v = validityOf(validity.find(x => x.bookingId === b.id), now);
    const remainingMinutes = totalMinutes - usedMinutes;
    // Échéance : heures restantes visibles, indisponibles pour une nouvelle réservation. Forfait non actif : rien de disponible.
    const active = b.status === "confirmed" && b.paymentStatus === "paid";
    result.set(b.id, { bookingId: b.id, userId: b.userId, type: b.bookingType, totalMinutes, usedMinutes, remainingMinutes,
      availableMinutes: active && v.status !== "expired" ? Math.max(remainingMinutes, 0) : 0, active, validity: v });
  }
  return result;
}

export type Balance = {
  bookingId: number; userId: number; type: string; totalMinutes: number; usedMinutes: number; remainingMinutes: number;
  availableMinutes: number; active: boolean; validity: Validity;
};

export async function forfaitBalance(store: Store, bookingId: number, now = new Date()) {
  return (await forfaitBalances(store, [bookingId], now)).get(bookingId) ?? null;
}

export const hoursText = (minutes: number) => `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${String(minutes % 60).padStart(2, "0")}` : ""}`;
