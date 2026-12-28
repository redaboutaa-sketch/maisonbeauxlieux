// Application coworking (web, PWA, Capacitor) · API commune. Aucune seconde base : demandes = agenda_dossiers/support_threads,
// disponibilités = mêmes règles que le dépôt et la confirmation (server/agenda), forfaits = solde unique (server/planning/balance).
import type { Express, Request, RequestHandler } from "express";
import { createHash } from "node:crypto";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { agendaDossiers, agendaPolicies, bookings, coworkingFavorites, creditUses, FORFAIT_TYPES, spaces, supportNotifications, supportThreads, users } from "@shared/schema";
import { agendaId, formulas, rentalForm, scheduleGaps, shortSpaceName } from "@shared/agenda";
import { clientPaymentSummaries, settlementModes } from "../payment/settlement-state";
import { appRequestInput, availabilityQuery, COWORKING_API_VERSION, deletionRequestInput, type AppReservation } from "@shared/coworking";
import { contentValue, spaceImage, spaceImageAlt } from "@shared/seo";
import { storage } from "../storage";
import { db } from "../db";
import { dossierDetail, submitAgenda } from "../agenda/dossiers";
import { createSupportThread, getActor, limit, SupportError } from "../support/service";
import { forfaitBalances, hoursText } from "../planning/balance";
import { forfaitDurationOk } from "../planning/credit";
import { paymentOrders } from "@shared/schema";
import { searchAvailability } from "./availability";
import { taxConfig } from "../tarif/tax";
import { readSettings } from "../planning/permissions";
import { fromCents, toCents, vatFromHt } from "@shared/vat";

const uuid = z.string().uuid();
const spaceParam = z.coerce.number().pipe(agendaId);

function api(run: (req: Request) => Promise<unknown>, cache: "public" | "private" = "private"): RequestHandler {
  return async (req, res) => {
    res.set(cache === "public" ? { "Cache-Control": "no-cache", "X-Robots-Tag": "noindex" }
      : { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex", "Referrer-Policy": "no-referrer" });
    res.set("X-Coworking-Api", String(COWORKING_API_VERSION));
    try {
      // Même protection que le reste du site : JSON + en-tête X-Site-Request sur toute écriture (CSRF), cookie SameSite=Lax.
      if (req.method !== "GET" && (!req.is("application/json") || req.get("x-site-request") !== "1")) {
        throw new SupportError(403, "Action refusée. Actualisez la page et réessayez.");
      }
      res.json(await run(req));
    } catch (error) {
      if (error instanceof SupportError) res.status(error.status).json({ message: error.message });
      else if (error instanceof z.ZodError) res.status(400).json({ message: "Vérifiez les informations saisies." });
      else { console.error("Coworking : opération indisponible"); res.status(503).json({ message: "Service momentanément indisponible. Réessayez dans quelques instants." }); }
    }
  };
}

async function account(req: Request) {
  if (!req.session.userId) throw new SupportError(401, "Connectez-vous pour continuer.");
  const [user] = await db.select({ id: users.id, firstName: users.firstName, lastName: users.lastName, email: users.email, phone: users.phone })
    .from(users).where(eq(users.id, req.session.userId));
  if (!user) throw new SupportError(401, "Session expirée. Connectez-vous de nouveau.");
  return user;
}

export async function catalog() {
  const rows = await db.select({ room: spaces, policy: agendaPolicies.data }).from(spaces)
    .leftJoin(agendaPolicies, eq(agendaPolicies.spaceId, spaces.id)).where(eq(spaces.isActive, true)).orderBy(spaces.id);
  // Source unique du régime de taxe : tarif horaire HT seulement si la direction l'a confirmé avec un taux ; le reste TTC.
  const tax = await taxConfig();
  const seatBooking = (await readSettings()).seatBooking;
  const taxed = (formula: keyof typeof formulas, price: string | null) => {
    const ht = formula === "hour" && tax.hourlyHt && tax.vatRateBp != null;
    return { taxes: ht ? "HT" as const : "TTC" as const, priceTtc: price == null ? null : ht ? fromCents(vatFromHt(toCents(price), tax.vatRateBp!).ttcCents) : price };
  };
  return rows.map(({ room, policy }) => {
    const complete = Boolean(policy) && scheduleGaps(policy).length === 0;
    const price = (formula: keyof typeof formulas) => formula === "half_day" ? room.halfDayPrice : formula === "full_day" ? room.dayPrice
      : policy?.hourlyOffer ? room.hourlyPrice : null;
    return {
      id: room.id, slug: room.slug, name: shortSpaceName(room.name), description: room.description, surface: room.surface,
      equipment: room.equipment, uses: room.usageTypes, image: spaceImage(room), imageAlt: spaceImageAlt(room, `${shortSpaceName(room.name)} : photographie de l’espace`),
      // Formats publiés : règles de l'espace (durées) et prix catalogue ; « à l'heure » sans prix tant qu'aucune offre horaire n'est publiée.
      formats: (policy?.rates ?? []).map(rate => ({ formula: rate.formula, label: formulas[rate.formula], min: rate.min, max: rate.max, step: rate.step ?? null, price: price(rate.formula),
        ...taxed(rate.formula, price(rate.formula)) })),
      // Postes individuels : tarif « par poste » ; réservation de plusieurs postes seulement si nombre réel confirmé et décision activée.
      seats: policy?.seats ? { perSeat: true as const, count: policy.seats.count, booking: seatBooking && policy.seats.open && policy.seats.count != null } : null,
      forfaits: [[10, room.price10h], [30, room.price30h], [60, room.price60h], [90, room.price90h]].filter(([, p]) => p != null).map(([hours, p]) => ({ hours: hours as number, price: p as string })),
      rulesComplete: complete, startStep: policy?.startStep ?? null, appointmentDays: policy?.appointmentDays ?? [],
      openings: policy?.openings ?? [], margins: { before: policy?.before ?? null, after: policy?.after ?? null }, leadMinutes: policy?.lead ?? null,
      capacity: policy?.capacity ?? null,
    };
  });
}

export async function ownReservations(userId: number): Promise<AppReservation[]> {
  const rows = await db.select({ d: agendaDossiers, t: supportThreads, space: spaces.name,
    unread: sql<number>`(select count(*)::int from ${supportNotifications} n where n.thread_id = ${supportThreads.id} and n.audience = 'client' and n.read_at is null)` })
    .from(agendaDossiers).innerJoin(supportThreads, eq(supportThreads.id, agendaDossiers.threadId)).leftJoin(spaces, eq(spaces.id, agendaDossiers.spaceId))
    .where(and(eq(supportThreads.clientId, userId), eq(agendaDossiers.kind, "rental"))).orderBy(desc(agendaDossiers.updatedAt)).limit(200);
  const payments = await clientPaymentSummaries(rows.map(r => r.d.threadId));
  return rows.map(({ d, t, space, unread }) => ({
    threadId: d.threadId, reference: t.reference, status: d.status, spaceId: d.spaceId, spaceName: space ? shortSpaceName(space) : d.snapshot?.title ?? null,
    formula: (d.form?.formula as string) ?? null, slot: d.current ?? null, price: d.validatedPrice ?? d.snapshot?.price ?? null,
    proposal: d.status === "proposed" || d.status === "confirmed" ? d.proposal ?? null : null, createdAt: t.createdAt.toISOString(), updatedAt: d.updatedAt.toISOString(), unread,
    payment: payments.get(d.threadId) ?? null,
  }));
}

const icsText = (value: string) => value.replace(/\\/g, "\\\\").replace(/;/g, "\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
const icsDate = (iso: string) => iso.replace(/[-:]/g, "").replace(/\.\d{3}/, "");

export function registerCoworkingRoutes(app: Express) {
  const base = "/api/coworking";
  app.get(`${base}/meta`, api(async () => {
    const data = { content: await storage.getSiteContent() };
    const { currentTarif } = await import("../tarif/grid");
    return { version: COWORKING_API_VERSION, minClientVersion: 1,
      // Version de grille servie (même valeur que /api/tarifs sur le site) : contrôle après publication.
      tarif: await currentTarif(),
      // Réservation immédiate : non activée (validation par l'équipe). Paiement en ligne : après confirmation, selon le réglage
      // de la direction (même source que /api/payments/config).
      instantBooking: false, onlinePayment: (await settlementModes()).rental === "open", timezone: "Europe/Paris",
      contact: { address: contentValue(data, "contact", "address", "21 Bis Rue de Faches, 59175 Vendeville"),
        phone: contentValue(data, "contact", "phone", "03.20.16.09.15"), email: contentValue(data, "contact", "email", "maison.beauxlieux@gmail.com") } };
  }, "public"));
  app.get(`${base}/catalog`, api(async () => catalog(), "public"));
  app.get(`${base}/availability`, api(async req => {
    await limit(db, "coworking-availability", req.ip ?? "unknown", 240, 15 * 60_000);
    return { results: await searchAvailability(db, availabilityQuery.parse(req.query)), checkedAt: new Date().toISOString() };
  }));
  app.get(`${base}/me`, api(async req => {
    if (!req.session.userId) return { user: null };
    const user = await account(req).catch(() => null);
    return { user: user && { id: user.id, firstName: user.firstName, lastName: user.lastName, email: user.email, hasPhone: Boolean(user.phone) } };
  }));

  app.post(`${base}/requests`, api(async req => {
    const user = await account(req);
    const input = appRequestInput.parse(req.body);
    const phone = user.phone?.trim() || input.phone;
    if (!phone) throw new SupportError(400, "Indiquez un numéro de téléphone pour que l’équipe puisse vous joindre.");
    // Pack choisi : contrôlé dès le dépôt (propriétaire, actif, non échu, même espace, solde suffisant, durée par pas de 30 min).
    // Aucune heure n'est débitée ici : le débit a lieu à la confirmation par l'équipe, sous verrou (solde relu).
    if (typeof input.forfait === "number") {
      const [pack] = await db.select().from(bookings).where(and(eq(bookings.id, input.forfait), eq(bookings.userId, user.id), inArray(bookings.bookingType, [...FORFAIT_TYPES])));
      if (!pack) throw new SupportError(404, "Pack introuvable.");
      const balance = (await forfaitBalances(db, [pack.id])).get(pack.id);
      const minutes = (Date.parse(`${input.slot.end}:00Z`) - Date.parse(`${input.slot.start}:00Z`)) / 60_000;
      if (!balance?.active) throw new SupportError(409, "Ce pack n’est pas actif.");
      if (balance.validity.status === "expired") throw new SupportError(409, "Ce pack a expiré : ses heures ne sont plus utilisables.");
      if (pack.spaceId != null && pack.spaceId !== input.spaceId) throw new SupportError(409, "Ce pack est valable dans un autre espace.");
      // (Côté client, un pack est toujours proposé dans son espace ; l'équipe peut confirmer un ancien pack ailleurs, comme auparavant.)
      if (!forfaitDurationOk(minutes)) throw new SupportError(400, "Un pack se consomme par 60 minutes au minimum, puis par pas de 30 minutes.");
      if (balance.availableMinutes < minutes) throw new SupportError(409, `Solde insuffisant : ${hoursText(balance.availableMinutes)} disponibles, ${hoursText(minutes)} nécessaires.`);
    }
    // Identité reprise du compte (jamais saisie librement) ; mêmes contrôles que le formulaire du site (rentalForm + submitAgenda).
    const form = rentalForm.parse({ key: input.key, firstName: user.firstName.padEnd(2, "."), lastName: user.lastName.padEnd(2, "."), email: user.email, phone,
      spaceId: input.spaceId, slot: input.slot, formula: input.formula, guests: input.guests, ...(input.seats != null && { seats: input.seats }), use: input.use, needs: input.needs || undefined, ...(input.forfait && { pack: true }),
      message: input.forfait ? "Demande envoyée depuis l’espace client. Souhaite régler avec son pack d’heures." : undefined, quote: input.quote });
    const receipt = await submitAgenda("rental", form, req.ip ?? "unknown", { clientId: user.id, channel: "app",
      extra: { forfaitWish: input.forfait ? 1 : null, forfaitPack: typeof input.forfait === "number" ? input.forfait : null } });
    return { reference: receipt.reference, threadId: receipt.threadId, created: receipt.created, emailEnabled: receipt.emailEnabled, status: "received" };
  }));
  app.get(`${base}/reservations`, api(async req => ({ rows: await ownReservations((await account(req)).id) })));
  app.get(`${base}/reservations/:id`, api(async req => {
    const user = await account(req);
    const detail = await dossierDetail(uuid.parse(req.params.id), { id: user.id, mode: "client" });
    if (detail.kind !== "rental") throw new SupportError(404, "Réservation introuvable.");
    const [space] = detail.spaceId ? await db.select({ room: spaces }).from(spaces).where(eq(spaces.id, detail.spaceId)) : [];
    return { ...detail, space: space && { id: space.room.id, slug: space.room.slug, name: shortSpaceName(space.room.name), image: spaceImage(space.room), active: space.room.isActive } };
  }));
  app.get(`${base}/reservations/:id/calendar.ics`, async (req, res) => {
    res.set({ "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" });
    try {
      const user = await account(req);
      const id = uuid.parse(req.params.id);
      const detail = await dossierDetail(id, { id: user.id, mode: "client" });
      if (detail.kind !== "rental" || detail.status !== "confirmed" || !detail.current) throw new SupportError(409, "Seule une réservation confirmée peut être ajoutée à l’agenda.");
      const title = `Maison Beaux Lieux · ${detail.snapshot?.title ?? "Location d’espace"}`;
      const body = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Maison Beaux Lieux//Coworking//FR", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", "BEGIN:VEVENT",
        // Identifiant stable : un nouvel ajout met à jour le même événement dans les agendas qui le gèrent (ajout ponctuel, pas de synchronisation).
        `UID:${id}@maisonbeauxlieux.com`, `DTSTAMP:${icsDate(new Date().toISOString())}`, `SEQUENCE:${Math.floor(Date.parse(detail.updatedAt as unknown as string) / 1000) || 0}`,
        `DTSTART:${icsDate(detail.current.start)}`, `DTEND:${icsDate(detail.current.end)}`, `SUMMARY:${icsText(title)}`,
        `LOCATION:${icsText("Maison Beaux Lieux, 21 Bis Rue de Faches, 59175 Vendeville")}`, `DESCRIPTION:${icsText(`Référence ${detail.reference}`)}`,
        "END:VEVENT", "END:VCALENDAR", ""].join("\r\n");
      res.type("text/calendar; charset=utf-8").set("Content-Disposition", `attachment; filename="reservation-${detail.reference}.ics"`).send(body);
    } catch (error) {
      if (error instanceof SupportError) res.status(error.status).json({ message: error.message });
      else if (error instanceof z.ZodError) res.status(404).json({ message: "Réservation introuvable." });
      else res.status(503).json({ message: "Service momentanément indisponible." });
    }
  });

  app.get(`${base}/favorites`, api(async req => {
    const user = await account(req);
    return { ids: (await db.select({ id: coworkingFavorites.spaceId }).from(coworkingFavorites).where(eq(coworkingFavorites.userId, user.id))).map(r => r.id) };
  }));
  app.put(`${base}/favorites/:space`, api(async req => {
    const user = await account(req);
    const id = spaceParam.parse(req.params.space);
    const [room] = await db.select({ id: spaces.id }).from(spaces).where(and(eq(spaces.id, id), eq(spaces.isActive, true)));
    if (!room) throw new SupportError(404, "Espace introuvable.");
    await limit(db, "coworking-favorite", String(user.id), 120, 15 * 60_000);
    await db.insert(coworkingFavorites).values({ userId: user.id, spaceId: id }).onConflictDoNothing();
    return { ok: true };
  }));
  app.delete(`${base}/favorites/:space`, api(async req => {
    const user = await account(req);
    await db.delete(coworkingFavorites).where(and(eq(coworkingFavorites.userId, user.id), eq(coworkingFavorites.spaceId, spaceParam.parse(req.params.space))));
    return { ok: true };
  }));

  app.get(`${base}/forfaits`, api(async req => {
    const user = await account(req);
    const owned = await db.select({ id: bookings.id, spaceId: bookings.spaceId, createdAt: bookings.createdAt, space: spaces.name }).from(bookings)
      .leftJoin(spaces, eq(spaces.id, bookings.spaceId))
      .where(and(eq(bookings.userId, user.id), inArray(bookings.bookingType, [...FORFAIT_TYPES]))).orderBy(desc(bookings.createdAt));
    const balances = await forfaitBalances(db, owned.map(o => o.id));
    // Justificatif : référence et date du paiement en ligne (aucun identifiant Stripe exposé).
    const orders = owned.length ? await db.select({ bookingId: paymentOrders.bookingId, reference: paymentOrders.reference, paidAt: paymentOrders.paidAt, amountCents: paymentOrders.amountCents,
      refund: paymentOrders.refund, refundedCents: paymentOrders.refundedCents }).from(paymentOrders).where(inArray(paymentOrders.bookingId, owned.map(o => o.id))) : [];
    const statusRows = owned.length ? await db.select({ id: bookings.id, status: bookings.status, paymentStatus: bookings.paymentStatus }).from(bookings).where(inArray(bookings.id, owned.map(o => o.id))) : [];
    const uses = owned.length ? await db.select({ bookingId: creditUses.bookingId, threadId: creditUses.threadId, minutes: creditUses.minutes, startsAt: creditUses.startsAt, status: creditUses.status, space: spaces.name })
      .from(creditUses).leftJoin(spaces, eq(spaces.id, creditUses.spaceId)).where(inArray(creditUses.bookingId, owned.map(o => o.id))).orderBy(desc(creditUses.startsAt)) : [];
    return { rows: owned.flatMap(o => {
      const b = balances.get(o.id);
      if (!b) return [];
      const order = orders.find(x => x.bookingId === o.id);
      const st = statusRows.find(x => x.id === o.id);
      const state = st?.status === "refunded" || order?.refund === "succeeded" ? "Remboursé" : !b.active ? "Inactif" : b.validity.status === "expired" ? "Expiré"
        : b.availableMinutes <= 0 ? "Épuisé" : "Actif";
      return [{ id: o.id, type: b.type, hours: b.totalMinutes / 60, space: o.space ? shortSpaceName(o.space) : null, spaceId: o.spaceId, state, createdAt: o.createdAt.toISOString(),
        payment: order ? { reference: order.reference, paidAt: order.paidAt?.toISOString() ?? null, amountCents: order.amountCents, refund: order.refund, refundedCents: order.refundedCents } : null,
        active: b.active, totalMinutes: b.totalMinutes, usedMinutes: b.usedMinutes, remainingMinutes: b.remainingMinutes, availableMinutes: b.availableMinutes,
        validity: b.validity, uses: uses.filter(u => u.bookingId === o.id).map(u => ({ threadId: u.threadId, minutes: u.minutes, startsAt: u.startsAt.toISOString(), status: u.status, space: u.space ? shortSpaceName(u.space) : null })) }];
    }) };
  }));

  // Suppression effective du compte (App Store 5.1.1(v)) : contrôle préalable, puis suppression confirmée par le mot de passe.
  app.get(`${base}/account/deletion-check`, api(async req => {
    const user = await account(req);
    const { deletionBlockers } = await import("../account/deletion");
    return { blockers: await deletionBlockers(user.id) };
  }));
  app.post(`${base}/account/delete`, api(async req => {
    const user = await account(req);
    const input = z.object({ password: z.string().min(1).max(200), confirm: z.literal(true) }).strict().parse(req.body);
    await limit(db, "coworking-account-delete", String(user.id), 5, 3600_000);
    const { deleteOwnAccount } = await import("../account/deletion");
    const result = await deleteOwnAccount(user.id, input.password);
    await new Promise<void>(resolve => req.session.destroy(() => resolve()));
    return result;
  }));

  app.post(`${base}/account/deletion-request`, api(async req => {
    const user = await account(req);
    const input = deletionRequestInput.parse(req.body);
    await limit(db, "coworking-deletion", String(user.id), 3, 24 * 3600_000);
    // Demande traitée par l'équipe (aucun effacement automatique : réservations, factures et traces légales peuvent devoir être conservées).
    const result = await db.transaction(async tx => createSupportThread(tx, {
      key: input.key, fingerprint: createHash("sha256").update(JSON.stringify(["deletion", user.id])).digest("hex"), kind: "question", category: "autre",
      subject: "Demande de suppression de compte", name: `${user.firstName} ${user.lastName}`, email: user.email, phone: user.phone,
      message: `Demande de suppression du compte envoyée depuis l’application.${input.reason ? `\n\nPrécision : ${input.reason}` : ""}`,
      context: { label: "Compte client" }, clientId: user.id,
    }));
    return { reference: result.thread.reference, created: result.created };
  }));
}
