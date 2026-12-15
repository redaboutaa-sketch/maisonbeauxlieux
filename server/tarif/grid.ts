import { taxConfig } from "./tax";
import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { and, eq, inArray, ne, sql } from "drizzle-orm";
import { agendaEvents, agendaPolicies, siteContent, spaces, tarifGrids } from "@shared/schema";
import { dateKey, parisLocal, scheduleInput, type Schedule } from "@shared/agenda";
import { GRID_2026_12, PRICE_FIELDS, openingSummary, priceFieldLabels, priceFieldOf, type PriceField, type PublicTarifs, type TarifGridData, type TarifSnapshot } from "@shared/tarif";
import { db } from "../db";
import { lockRooms } from "../agenda/rooms";
import { catalog } from "../coworking/routes";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Store = typeof db | Tx;
export const GRIDS = { [GRID_2026_12.version]: GRID_2026_12 } as const;

/** Montant décimal normalisé à 2 décimales (comparaison exacte, sans flottant). */
const money = (value: string | null | undefined) => {
  if (value == null || value === "") return null;
  const [int, dec = ""] = String(value).split(".");
  return `${BigInt(int)}.${dec.padEnd(2, "0").slice(0, 2)}`;
};
const today = () => parisLocal(new Date()).slice(0, 10);
/** Égalité de contenu JSON, indépendante de l'ordre des clés (jsonb le réordonne) et des champs indéfinis. */
const sameJson = (a: unknown, b: unknown) => isDeepStrictEqual(JSON.parse(JSON.stringify(a ?? null)), JSON.parse(JSON.stringify(b ?? null)));

/** Règles d'un espace après application de la grille : horaires, jours, marges aux bornes, offre horaire, durées 4 h / 7 h. */
export function policyWith(policy: Schedule, data: TarifGridData, reason: string): Schedule {
  const { rules } = data;
  const next: Schedule = {
    ...policy, openings: rules.openings, appointmentDays: rules.appointmentDays, edgeMargins: rules.edgeMargins, hourlyOffer: rules.hourlyOffer,
    rates: policy.rates.map(rate => rate.formula === "half_day" ? { formula: rate.formula, min: rules.halfDayMinutes, max: rules.halfDayMinutes }
      : rate.formula === "full_day" ? { formula: rate.formula, min: rules.dayMinutes, max: rules.dayMinutes } : rate),
    reason,
  };
  return scheduleInput.parse(next);
}
const withoutReason = (policy: Schedule | null) => policy && { ...policy, reason: "" };

async function liveState(store: Store, data: TarifGridData) {
  const rows = await store.select().from(spaces).where(inArray(spaces.slug, data.spaces.map(s => s.slug)));
  const policies = rows.length ? await store.select().from(agendaPolicies).where(inArray(agendaPolicies.spaceId, rows.map(r => r.id))) : [];
  const content = await store.select().from(siteContent);
  return {
    rooms: data.spaces.map(grid => ({ grid, room: rows.find(r => r.slug === grid.slug) ?? null })),
    policyOf: (id: number) => (policies.find(p => p.spaceId === id)?.data as Schedule | undefined) ?? null,
    contentOf: (section: string, key: string) => content.find(c => c.section === section && c.key === key)?.value ?? null,
  };
}

/** Simulation : ancienne → nouvelle valeur par espace, offre et durée (42 prix), règles et contenus. Aucune écriture. */
export async function planGrid(store: Store, data: TarifGridData) {
  const live = await liveState(store, data);
  const missing = live.rooms.filter(r => !r.room).map(r => r.grid.slug);
  const prices = live.rooms.flatMap(({ grid, room }) => (Object.keys(priceFieldOf) as (keyof typeof priceFieldOf)[]).map(key => {
    const field = priceFieldOf[key];
    const from = room ? money(room[field]) : null, to = money(grid[key]);
    return { slug: grid.slug, space: grid.label, spaceId: room?.id ?? null, field, offer: priceFieldLabels[field], from, to, changed: from !== to };
  }));
  const rules = live.rooms.filter(r => r.room).map(({ room }) => {
    const before = live.policyOf(room!.id);
    const after = before ? policyWith(before, data, before.reason) : null;
    const rate = (p: Schedule | null, f: string) => p?.rates.find(r => r.formula === f);
    return {
      spaceId: room!.id, slug: room!.slug, missingRules: !before,
      openings: [before ? openingSummary(before.openings, before.appointmentDays) : null, after ? openingSummary(after.openings, after.appointmentDays) : null],
      edgeMargins: [before?.edgeMargins !== false, after?.edgeMargins !== false],
      hourlyOffer: [Boolean(before?.hourlyOffer), Boolean(after?.hourlyOffer)],
      halfDay: [rate(before, "half_day")?.min ?? null, rate(after, "half_day")?.min ?? null],
      day: [rate(before, "full_day")?.min ?? null, rate(after, "full_day")?.min ?? null],
      kept: before ? { capacity: before.capacity, before: before.before, after: before.after, lead: before.lead, startStep: before.startStep ?? null, hour: rate(before, "hour") ?? null } : null,
    };
  });
  const content = data.content.map(c => ({ ...c, from: live.contentOf(c.section, c.key), changed: live.contentOf(c.section, c.key) !== c.value }));
  return { missing, prices, rules, content, packs: data.packs };
}

export class TarifError extends Error {}

/** Enregistre une grille en brouillon (rejouable : même version et mêmes données = aucun changement). */
export async function stageGrid(version: string) {
  const grid = GRIDS[version];
  if (!grid) throw new TarifError(`Grille inconnue : ${version}.`);
  return db.transaction(async tx => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('maison-tarif-grid'))`);
    const [existing] = await tx.select().from(tarifGrids).where(eq(tarifGrids.version, version));
    if (existing) {
      if (!sameJson(existing.data, grid.data)) {
        if (existing.status !== "draft") throw new TarifError(`La version ${version} est ${existing.status === "active" ? "active" : "archivée"} avec d’autres données : créez une nouvelle version.`);
        await tx.update(tarifGrids).set({ data: grid.data, source: grid.source }).where(eq(tarifGrids.id, existing.id));
        return { id: existing.id, status: existing.status, updated: true };
      }
      return { id: existing.id, status: existing.status, updated: false };
    }
    const [row] = await tx.insert(tarifGrids).values({ version, source: grid.source, data: grid.data, status: "draft" }).returning();
    return { id: row.id, status: row.status, updated: true };
  });
}

/**
 * Activation coordonnée : une transaction, verrous des six espaces (aucune décision de réservation en parallèle), puis
 * prix du catalogue, règles des espaces, contenus et statut de la grille. Rejouer une activation déjà faite ne modifie rien.
 */
export async function activateGrid(version: string, effectiveFrom: string, note?: string) {
  if (!dateKey.safeParse(effectiveFrom).success) throw new TarifError("Date d’effet invalide (AAAA-MM-JJ).");
  if (effectiveFrom > today()) throw new TarifError(`Date d’effet ${effectiveFrom} future : activez la grille ce jour-là (aucune activation anticipée).`);
  return db.transaction(async tx => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('maison-tarif-grid'))`);
    const [row] = await tx.select().from(tarifGrids).where(eq(tarifGrids.version, version)).for("update");
    if (!row) throw new TarifError(`Grille ${version} absente : enregistrez-la d’abord en brouillon.`);
    if (row.status === "archived") throw new TarifError(`La grille ${version} est archivée : créez une nouvelle version.`);
    const plan = await planGrid(tx, row.data);
    if (plan.missing.length) throw new TarifError(`Espaces absents du catalogue : ${plan.missing.join(", ")}. Aucun prix n’est attribué à un autre espace.`);
    const noRules = plan.rules.filter(r => r.missingRules);
    if (noRules.length) throw new TarifError(`Règles absentes pour : ${noRules.map(r => r.slug).join(", ")}.`);
    if (row.status === "active") {
      const pending = plan.prices.filter(p => p.changed).length + plan.content.filter(c => c.changed).length;
      return { version, replayed: true, pending };
    }
    const live = await liveState(tx, row.data);
    const ids = live.rooms.map(r => r.room!.id);
    await lockRooms(tx, ids);
    const [active] = await tx.select().from(tarifGrids).where(eq(tarifGrids.status, "active"));
    const previous: TarifSnapshot = {
      grid: active ? { id: active.id, version: active.version } : null,
      spaces: live.rooms.map(({ room }) => ({ id: room!.id, slug: room!.slug, prices: Object.fromEntries(PRICE_FIELDS.map(f => [f, money(room![f])])) as Record<PriceField, string | null> })),
      policies: ids.map(id => ({ spaceId: id, data: live.policyOf(id) })),
      content: row.data.content.map(c => ({ section: c.section, key: c.key, value: live.contentOf(c.section, c.key) })),
    };
    const reason = `Grille ${version}, effet le ${effectiveFrom} : horaires ${openingSummary(row.data.rules.openings, row.data.rules.appointmentDays)}, demi-journée ${row.data.rules.halfDayMinutes / 60} h, journée ${row.data.rules.dayMinutes / 60} h, prix TTC.`;
    for (const { grid, room } of live.rooms) {
      await tx.update(spaces).set(Object.fromEntries((Object.keys(priceFieldOf) as (keyof typeof priceFieldOf)[]).map(k => [priceFieldOf[k], grid[k]]))).where(eq(spaces.id, room!.id));
      const before = live.policyOf(room!.id)!;
      const after = policyWith(before, row.data, reason.slice(0, 400));
      await tx.update(agendaPolicies).set({ data: after, updatedAt: new Date() }).where(eq(agendaPolicies.spaceId, room!.id));
      await tx.insert(agendaEvents).values({ spaceId: room!.id, field: "policy", reason: after.reason, data: { previous: before, current: after, tarifGrid: version } });
    }
    for (const c of row.data.content) {
      await tx.insert(siteContent).values({ section: c.section, key: c.key, value: c.value, label: c.key })
        .onConflictDoUpdate({ target: [siteContent.section, siteContent.key], set: { value: c.value, updatedAt: new Date() } });
    }
    if (active) await tx.update(tarifGrids).set({ status: "archived", archivedAt: new Date() }).where(eq(tarifGrids.id, active.id));
    await tx.update(tarifGrids).set({ status: "active", effectiveFrom, previous, activatedAt: new Date(), note: note ?? null }).where(eq(tarifGrids.id, row.id));
    return { version, replayed: false, changedPrices: plan.prices.filter(p => p.changed).length, content: plan.content.filter(c => c.changed).length };
  });
}

/**
 * Retour arrière ciblé : remet les valeurs d'avant l'activation seulement là où la grille est encore en place (une valeur
 * modifiée depuis dans l'administration est conservée et signalée). Réservations, demandes, forfaits et paiements ne sont
 * jamais modifiés : ils gardent leur instantané de prix.
 */
export async function rollbackGrid(version: string, reason: string) {
  if (!reason || reason.trim().length < 4) throw new TarifError("Indiquez le motif du retour arrière.");
  return db.transaction(async tx => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('maison-tarif-grid'))`);
    const [row] = await tx.select().from(tarifGrids).where(and(eq(tarifGrids.version, version), eq(tarifGrids.status, "active"))).for("update");
    if (!row?.previous) throw new TarifError(`La grille ${version} n’est pas active : rien à annuler.`);
    const previous = row.previous;
    await lockRooms(tx, previous.spaces.map(s => s.id));
    const live = await liveState(tx, row.data);
    const kept: string[] = [];
    let restored = 0;
    for (const snap of previous.spaces) {
      const entry = live.rooms.find(r => r.room?.id === snap.id);
      if (!entry?.room) { kept.push(`${snap.slug} : espace introuvable`); continue; }
      const set: Partial<Record<PriceField, string | null>> = {};
      for (const key of Object.keys(priceFieldOf) as (keyof typeof priceFieldOf)[]) {
        const field = priceFieldOf[key];
        if (money(entry.room[field]) === money(entry.grid[key])) { set[field] = snap.prices[field]; restored++; }
        else kept.push(`${snap.slug} · ${priceFieldLabels[field]} : modifié depuis l’activation (${money(entry.room[field])} €), conservé`);
      }
      // Colonnes obligatoires : une valeur d'origine absente n'est jamais remplacée par null.
      for (const f of ["hourlyPrice", "halfDayPrice", "dayPrice"] as const) if (set[f] == null) delete set[f];
      if (Object.keys(set).length) await tx.update(spaces).set(set as Partial<typeof spaces.$inferInsert>).where(eq(spaces.id, snap.id));
    }
    for (const snap of previous.policies) {
      const current = live.policyOf(snap.spaceId);
      const applied = snap.data && policyWith(snap.data, row.data, "comparaison");
      if (snap.data && current && sameJson(withoutReason(current), withoutReason(applied))) {
        const back = { ...snap.data, reason: `Retour arrière de la grille ${version} : ${reason}`.slice(0, 400) };
        await tx.update(agendaPolicies).set({ data: back, updatedAt: new Date() }).where(eq(agendaPolicies.spaceId, snap.spaceId));
        await tx.insert(agendaEvents).values({ spaceId: snap.spaceId, field: "policy", reason: back.reason, data: { previous: current, current: back, tarifGridRollback: version } });
      } else kept.push(`Règles de l’espace ${snap.spaceId} : modifiées depuis l’activation, conservées`);
    }
    for (const snap of previous.content) {
      const target = row.data.content.find(c => c.section === snap.section && c.key === snap.key);
      if (target && live.contentOf(snap.section, snap.key) === target.value) {
        if (snap.value == null) await tx.delete(siteContent).where(and(eq(siteContent.section, snap.section), eq(siteContent.key, snap.key)));
        else await tx.update(siteContent).set({ value: snap.value, updatedAt: new Date() }).where(and(eq(siteContent.section, snap.section), eq(siteContent.key, snap.key)));
      } else kept.push(`Contenu ${snap.section}.${snap.key} : modifié depuis l’activation, conservé`);
    }
    await tx.update(tarifGrids).set({ status: "archived", archivedAt: new Date(), note: `Retour arrière : ${reason}` }).where(eq(tarifGrids.id, row.id));
    if (previous.grid) await tx.update(tarifGrids).set({ status: "active", archivedAt: null }).where(and(eq(tarifGrids.id, previous.grid.id), ne(tarifGrids.id, row.id)));
    return { version, restored, kept };
  });
}

/**
 * Version servie : grille active (s'il y en a une) et empreinte des prix et règles réellement lus par les deux supports.
 * L'empreinte change aussi après une modification dans l'administration.
 */
export async function currentTarif(store: Store = db) {
  const [active] = await store.select({ version: tarifGrids.version, effectiveFrom: tarifGrids.effectiveFrom }).from(tarifGrids).where(eq(tarifGrids.status, "active"));
  const rooms = await store.select({ room: spaces, policy: agendaPolicies.data }).from(spaces).leftJoin(agendaPolicies, eq(agendaPolicies.spaceId, spaces.id))
    .where(eq(spaces.isActive, true)).orderBy(spaces.id);
  const material = rooms.map(({ room, policy }) => [room.id, PRICE_FIELDS.map(f => money(room[f])),
    policy && { openings: policy.openings, appointmentDays: policy.appointmentDays ?? [], edgeMargins: policy.edgeMargins !== false, hourlyOffer: Boolean(policy.hourlyOffer), rates: policy.rates }]);
  return { version: active?.version ?? null, effectiveFrom: active?.effectiveFrom ?? null,
    fingerprint: createHash("sha256").update(JSON.stringify(material)).digest("hex").slice(0, 12) };
}

/** Grille publique commune au site (page Tarifs, fiches) et à l'application : mêmes données que le catalogue de l'app. */
export async function publicTarifs(): Promise<PublicTarifs> {
  const [rooms, version] = await Promise.all([catalog(), currentTarif()]);
  const summaries = Array.from(new Set(rooms.filter(r => r.openings.length || r.appointmentDays.length).map(r => openingSummary(r.openings, r.appointmentDays))));
  return {
    ...version, currency: "EUR" as const, taxes: "TTC" as const,
    hours: summaries.length === 1 ? summaries[0] : null,
    tax: await taxConfig(),
    spaces: rooms.map(r => ({ id: r.id, slug: r.slug, name: r.name, surface: r.surface, formats: r.formats, packs: r.forfaits, seats: r.seats })),
  };
}
