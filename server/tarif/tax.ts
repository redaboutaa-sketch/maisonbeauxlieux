import { and, eq, like, ne } from "drizzle-orm";
import { agendaEvents } from "@shared/schema";
import { planningSettings } from "@shared/planning-db";
import { isVatRate, rateLabel, resolveTax, type TaxConfig } from "@shared/vat";
import { db } from "../db";
import { permissionsFor, settingKeys } from "../planning/permissions";
import { SupportError, type Actor } from "../support/service";

type Store = Pick<typeof db, "select">;

/**
 * Taux de TVA confirmé par la direction : une ligne de planning_settings « vat_rate:<points de base> » active (au plus une).
 * Aucune ligne active : taux non confirmé, les tarifs restent TTC.
 */
const vatKey = (bp: number) => `vat_rate:${bp}`;

/** Configuration de taxe en vigueur (source unique : site, application, devis, paiements). */
export async function taxConfig(store: Store = db): Promise<TaxConfig> {
  const rows = await store.select({ key: planningSettings.key, enabled: planningSettings.enabled }).from(planningSettings)
    .where(eq(planningSettings.enabled, true));
  const ht = rows.some(r => r.key === settingKeys.hourlyPricesHt);
  const rate = rows.find(r => r.key.startsWith("vat_rate:"));
  return resolveTax(ht ? "ht" : "ttc", rate ? Number(rate.key.slice("vat_rate:".length)) : null);
}

/**
 * Confirme (ou retire) le taux de TVA applicable : direction uniquement, motif obligatoire, confirmation explicite.
 * Ne modifie aucun montant existant : seuls les devis calculés ensuite l'utilisent, et seulement si « Tarifs horaires HT » est activé.
 */
export async function setVatRate(actor: Actor, rateBp: number | null, reason: string) {
  if (!(await permissionsFor(actor)).teamAccess) throw new SupportError(403, "Réservé à la direction.");
  if (rateBp != null && !isVatRate(rateBp)) throw new SupportError(400, "Taux de TVA non reconnu.");
  return db.transaction(async tx => {
    const [previous] = await tx.select().from(planningSettings).where(and(like(planningSettings.key, "vat_rate:%"), eq(planningSettings.enabled, true)));
    const before = previous ? Number(previous.key.slice("vat_rate:".length)) : null;
    if (before === rateBp) return { ok: true, changed: false };
    await tx.update(planningSettings).set({ enabled: false, reason, updatedBy: actor.id, updatedAt: new Date() })
      .where(and(like(planningSettings.key, "vat_rate:%"), eq(planningSettings.enabled, true), rateBp == null ? undefined : ne(planningSettings.key, vatKey(rateBp))));
    if (rateBp != null) {
      await tx.insert(planningSettings).values({ key: vatKey(rateBp), enabled: true, reason, updatedBy: actor.id })
        .onConflictDoUpdate({ target: planningSettings.key, set: { enabled: true, reason, updatedBy: actor.id, updatedAt: new Date() } });
    }
    const label = (bp: number | null) => bp == null ? "TVA non confirmée" : `TVA ${rateLabel(bp)}`;
    await tx.insert(agendaEvents).values({ actorId: actor.id, field: "setting", from: label(before), to: label(rateBp), reason, data: { key: "vat_rate" } });
    return { ok: true, changed: true };
  });
}
