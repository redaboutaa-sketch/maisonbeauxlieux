// Administration › Packs d'heures : catalogue (grille en vigueur, prix par espace, validité appliquée, vente par pack),
// packs détenus par les clients (solde, consommations, paiement en ligne, remboursement) et ajustements tracés.
// Aucune donnée tarifaire n'est saisie ici : les prix viennent des espaces, les durées de la grille ou de la règle en vigueur.
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { FORFAIT_HOURS, FORFAIT_TYPES, bookings, creditMovements, creditUses, paymentOrders, spaces, users } from "@shared/schema";
import { shortSpaceName } from "@shared/agenda";
import { db } from "../db";
import { SupportError, type Actor } from "../support/service";
import { permissionsFor, readSettings } from "./permissions";
import { forfaitBalances } from "./balance";
import { validityRuleFrom } from "./credit";
import { packSales } from "../payment/service";

async function lead(actor: Actor) {
  const perms = await permissionsFor(actor);
  if (!perms.amounts || !["direction", "planning"].includes(perms.role)) throw new SupportError(403, "Réservé au responsable planning et à la direction.");
  return perms;
}

export async function packAdmin(actor: Actor) {
  const perms = await lead(actor);
  const sales = await packSales();
  const settings = await readSettings();
  const rooms = await db.select().from(spaces).where(eq(spaces.isActive, true)).orderBy(asc(spaces.id));
  const price = (room: typeof rooms[number], hours: number) => ({ 10: room.price10h, 30: room.price30h, 60: room.price60h, 90: room.price90h } as Record<number, string | null>)[hours];
  const catalog = sales.catalog.map(c => ({
    ...c, saleSetting: settings.packSale(c.hours),
    prices: rooms.map(r => { const p = price(r, c.hours); return { spaceId: r.id, space: shortSpaceName(r.name), price: p, hourly: p ? (Number(p) / c.hours).toFixed(2) : null }; }),
  }));
  const owned = await db.select({ b: bookings, first: users.firstName, last: users.lastName, email: users.email, space: spaces.name }).from(bookings)
    .innerJoin(users, eq(users.id, bookings.userId)).leftJoin(spaces, eq(spaces.id, bookings.spaceId))
    .where(inArray(bookings.bookingType, [...FORFAIT_TYPES])).orderBy(desc(bookings.createdAt)).limit(300);
  const ids = owned.map(o => o.b.id);
  const balances = await forfaitBalances(db, ids);
  const orders = ids.length ? await db.select().from(paymentOrders).where(inArray(paymentOrders.bookingId, ids)) : [];
  const uses = ids.length ? await db.select({ u: creditUses, space: spaces.name }).from(creditUses).leftJoin(spaces, eq(spaces.id, creditUses.spaceId))
    .where(inArray(creditUses.bookingId, ids)).orderBy(desc(creditUses.startsAt)) : [];
  const movements = ids.length ? await db.select().from(creditMovements).where(inArray(creditMovements.bookingId, ids)).orderBy(asc(creditMovements.id)) : [];
  return {
    globalSales: { enabled: sales.enabled, reason: sales.reason, setting: settings.packOnlineSales }, gridValidities: sales.gridValidities, validityFrom: validityRuleFrom(),
    canAdjust: perms.role === "direction", catalog,
    packs: owned.map(({ b, first, last, email, space }) => {
      const bal = balances.get(b.id);
      const order = orders.find(o => o.bookingId === b.id);
      return {
        id: b.id, hours: FORFAIT_HOURS[b.bookingType as keyof typeof FORFAIT_HOURS], client: { name: `${first} ${last}`.trim(), email }, space: space ? shortSpaceName(space) : null,
        status: b.status, paymentStatus: b.paymentStatus, amount: b.amount, createdAt: b.createdAt.toISOString(),
        balance: bal ? { totalMinutes: bal.totalMinutes, usedMinutes: bal.usedMinutes, remainingMinutes: bal.remainingMinutes, availableMinutes: bal.availableMinutes, active: bal.active, validity: bal.validity } : null,
        order: order ? { reference: order.reference, payment: order.payment, paidAt: order.paidAt?.toISOString() ?? null, amountCents: order.amountCents, refund: order.refund, refundedCents: order.refundedCents, livemode: order.livemode } : null,
        uses: uses.filter(x => x.u.bookingId === b.id).map(x => ({ threadId: x.u.threadId, minutes: x.u.minutes, startsAt: x.u.startsAt.toISOString(), status: x.u.status, space: x.space ? shortSpaceName(x.space) : null })),
        movements: movements.filter(m => m.bookingId === b.id).map(m => ({ kind: m.kind, minutes: m.minutes, source: m.source, reason: m.reason, at: m.at.toISOString() })),
      };
    }),
  };
}

/**
 * Désactivation (remboursement, anomalie) ou réactivation d'un pack par la direction, motivée et tracée. Les heures déjà
 * consommées restent consommées ; un pack inactif n'offre plus aucune heure. Aucun remboursement n'est déclenché ici.
 */
export async function setPackStatus(actor: Actor, bookingId: number, input: { status: "confirmed" | "cancelled" | "refunded"; reason: string }) {
  const perms = await lead(actor);
  if (perms.role !== "direction") throw new SupportError(403, "Réservé à la direction.");
  return db.transaction(async tx => {
    const [pack] = await tx.select().from(bookings).where(and(eq(bookings.id, bookingId), inArray(bookings.bookingType, [...FORFAIT_TYPES]))).for("update");
    if (!pack) throw new SupportError(404, "Pack introuvable.");
    if (pack.status === input.status) return { ok: true, unchanged: true };
    if (input.status === "confirmed" && pack.paymentStatus !== "paid") throw new SupportError(409, "Pack non payé : il ne peut pas être réactivé.");
    if (input.status === "confirmed" && pack.status === "refunded") throw new SupportError(409, "Pack remboursé : il ne peut pas être réactivé.");
    await tx.update(bookings).set({ status: input.status }).where(eq(bookings.id, bookingId));
    await tx.insert(creditMovements).values({ bookingId, kind: "correction", minutes: 0, source: "direction", actorId: actor.id, reason: input.reason,
      eventKey: `pack-status:${bookingId}:${pack.status}->${input.status}:${Date.now()}`, data: { from: pack.status, to: input.status } });
    return { ok: true };
  });
}
