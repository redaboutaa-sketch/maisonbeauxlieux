import { inArray } from "drizzle-orm";
import { planningSettings } from "@shared/schema";
import { db } from "../db";
import { SupportError, type Actor, type TeamRole, type Tx } from "../support/service";

/**
 * Autorisations métier soumises à validation de la direction. Absentes ou désactivées = comportement restrictif.
 * D5 : l'accueil confirme une location conforme aux règles et au prix catalogue.
 * D3 : direction et responsable planning confirment un montant différent avec un accord client daté et tracé.
 */
export const settingKeys = {
  accueilConfirmCatalog: "accueil_confirm_catalog",
  priceExceptionAgreement: "price_exception_agreement",
} as const;
export type SettingKey = typeof settingKeys[keyof typeof settingKeys];
export const settingLabels: Record<SettingKey, string> = {
  accueil_confirm_catalog: "D5 · L’accueil peut confirmer une location conforme aux règles, au prix catalogue",
  price_exception_agreement: "D3 · Direction et responsable planning peuvent confirmer un montant différent avec l’accord daté du client",
};

export type Permissions = {
  role: TeamRole;
  board: boolean; fullNames: boolean; amounts: boolean; allThreads: boolean;
  confirm: "always" | "catalog" | "never"; propose: boolean; refuse: boolean;
  moveNow: boolean; proposeMove: boolean; cancelConfirmed: boolean; manualPrice: boolean; priceException: boolean;
  rules: boolean; assign: boolean; take: boolean; createRequest: boolean; convert: boolean; attach: boolean;
  legacy: boolean; teamAccess: boolean; siteContent: boolean;
};

export async function readSettings(store: typeof db | Tx = db) {
  const rows = await store.select().from(planningSettings).where(inArray(planningSettings.key, Object.values(settingKeys)));
  const enabled = (key: SettingKey) => rows.some(row => row.key === key && row.enabled);
  return { accueilConfirmCatalog: enabled(settingKeys.accueilConfirmCatalog), priceExceptionAgreement: enabled(settingKeys.priceExceptionAgreement), rows };
}

export function permissionsOf(actor: Actor, settings: { accueilConfirmCatalog: boolean; priceExceptionAgreement: boolean }): Permissions {
  const role: TeamRole = actor.role ?? (actor.mode === "admin" ? "direction" : "agent");
  const lead = role === "direction" || role === "planning";
  // « agent » : ancien périmètre conservé (fils attribués, décisions sur ces fils, pas de planning).
  const legacyAgent = role === "agent";
  return {
    role,
    board: role !== "agent",
    fullNames: lead || legacyAgent,
    amounts: lead || legacyAgent,
    allThreads: role !== "agent",
    confirm: lead || legacyAgent ? "always" : settings.accueilConfirmCatalog ? "catalog" : "never",
    propose: true, refuse: true,
    moveNow: lead, proposeMove: role !== "agent", cancelConfirmed: lead || legacyAgent,
    manualPrice: lead || legacyAgent, priceException: lead && settings.priceExceptionAgreement,
    rules: lead, assign: lead, take: role === "accueil" || lead, createRequest: role !== "agent",
    convert: role !== "agent", attach: role !== "agent",
    legacy: role !== "agent", teamAccess: role === "direction", siteContent: role === "direction",
  };
}

export async function permissionsFor(actor: Actor, store: typeof db | Tx = db) {
  return permissionsOf(actor, await readSettings(store));
}

export function require(allowed: boolean, message: string) {
  if (!allowed) throw new SupportError(403, message);
}

/** Prénom + initiale pour l'accueil ; nom complet pour la direction et le planning. */
export function displayName(name: string, full: boolean) {
  if (full) return name;
  const [first, ...rest] = name.trim().split(/\s+/);
  const last = rest.at(-1);
  return last ? `${first} ${last[0].toUpperCase()}.` : first;
}

export async function saveSetting(key: SettingKey, enabled: boolean, reason: string, actorId: number) {
  await db.insert(planningSettings).values({ key, enabled, reason, updatedBy: actorId })
    .onConflictDoUpdate({ target: planningSettings.key, set: { enabled, reason, updatedBy: actorId, updatedAt: new Date() } });
}
export const isSettingKey = (value: string): value is SettingKey => Object.values(settingKeys).includes(value as SettingKey);
