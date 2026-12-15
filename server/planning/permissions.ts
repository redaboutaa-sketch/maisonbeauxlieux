import { and, eq, inArray, sql } from "drizzle-orm";
import { planningSettings } from "@shared/schema";
import { db } from "../db";
import { SupportError, type Actor, type TeamRole, type Tx } from "../support/service";

/**
 * Décisions de la direction (29/11/2026) :
 * D3 validée : direction et responsable planning appliquent un montant différent du tarif catalogue, avec motif interne,
 *    accord daté du client et canal ; activée par défaut (une ligne explicite « désactivée » la suspend, motif à l'appui).
 * D5 refusée : l'accueil ne confirme jamais directement une réservation (aucun réglage ne le permet).
 * Dérogation aux règles (créneau hors plages, ou espace aux règles incomplètes, confirmé sur simple motif) : non validée,
 *    désactivée par défaut. Tant qu'elle l'est, aucune confirmation ni proposition n'est possible sans règles complètes.
 */
export const settingKeys = {
  priceExceptionAgreement: "price_exception_agreement",
  rulesDerogation: "rules_derogation",
  packOnlineSales: "pack_online_sales",
  confirmedOnlinePayment: "confirmed_online_payment",
  packSale10: "pack_sale_10h",
  packSale30: "pack_sale_30h",
  packSale60: "pack_sale_60h",
  packSale90: "pack_sale_90h",
  trainingOnlinePayment: "training_online_payment",
  retroManagement: "retro_management",
  pastOnlinePayment: "past_online_payment",
  hourlyPricesHt: "hourly_prices_ht",
  seatBooking: "seat_booking",
} as const;
/** Vente en ligne d'un pack donné (en plus du réglage général des packs) : ouverte par défaut, coupée pack par pack. */
export const packSaleKey = (hours: number) => (({ 10: settingKeys.packSale10, 30: settingKeys.packSale30, 60: settingKeys.packSale60, 90: settingKeys.packSale90 }) as Record<number, SettingKey>)[hours];
export type SettingKey = typeof settingKeys[keyof typeof settingKeys];
export const settingDefaults: Record<SettingKey, boolean> = { price_exception_agreement: true, rules_derogation: false, pack_online_sales: false, confirmed_online_payment: false,
  training_online_payment: false, pack_sale_10h: true, pack_sale_30h: true, pack_sale_60h: true, pack_sale_90h: true,
  retro_management: false, past_online_payment: false, hourly_prices_ht: false, seat_booking: false };
export const settingLabels: Record<SettingKey, string> = {
  price_exception_agreement: "D3 (validée) · Direction et responsable planning peuvent appliquer un montant différent du catalogue, avec motif interne et accord daté du client",
  rules_derogation: "Dérogation (non validée, désactivée) · Confirmer ou proposer sur simple motif un créneau hors des plages d’ouverture ou dans un espace aux règles incomplètes (direction et responsable planning)",
  confirmed_online_payment: "Paiement en ligne des réservations confirmées (désactivé par défaut) · Le client peut régler en ligne une réservation déjà confirmée (bouton « Payer ma réservation »). Les réservations confirmées avant l’activation restent « à vérifier » : l’équipe les ouvre au paiement une par une ou enregistre le règlement reçu",
  pack_sale_10h: "Pack 10 h (Découverte) · Vente en ligne de ce pack, si la vente des packs est ouverte (ouvert par défaut)",
  pack_sale_30h: "Pack 30 h (Business) · Vente en ligne de ce pack, si la vente des packs est ouverte (ouvert par défaut)",
  pack_sale_60h: "Pack 60 h (Expert) · Vente en ligne de ce pack, si la vente des packs est ouverte (ouvert par défaut)",
  pack_sale_90h: "Pack 90 h (Premium) · Vente en ligne de ce pack, si la vente des packs est ouverte (ouvert par défaut)",
  training_online_payment: "Paiement en ligne des formations confirmées (non validé, désactivé) · Après confirmation de l’inscription par l’équipe, le client peut régler le montant validé en ligne. Aucun paiement avant confirmation (pas de « sous réserve du paiement » pour les formations)",
  retro_management: "Gestion rétroactive des réservations (non validée, désactivée) · Autorise les utilisateurs habilités à confirmer, créer et régulariser des réservations concernant des créneaux antérieurs. Chaque opération est motivée et tracée. Direction : habilitée dès l’activation ; responsable planning : sur permission nominative accordée par la direction ; jamais l’accueil",
  past_online_payment: "Règlement en ligne d’une prestation passée (non validé, désactivé) · Le client peut régler en ligne, depuis son espace, une location passée confirmée et non réglée. Sans effet tant que le paiement en ligne des réservations confirmées est fermé ; jamais de paiement déclenché automatiquement",
  hourly_prices_ht: "Tarifs horaires HT (non validé, désactivé) · Les tarifs horaires des espaces sont des montants hors taxes : le site et l’application affichent « HT / heure », et chaque devis à l’heure ajoute une fois la TVA au taux confirmé ci-dessous (montant TTC réglé, y compris en ligne). Sans effet tant qu’aucun taux de TVA n’est confirmé. Demi-journées, journées, packs et formations restent TTC. Les demandes déjà reçues gardent leur montant ; tout écart à la confirmation exige l’accord daté du client (D3)",
  seat_booking: "Réservation par poste (non validée, désactivée) · Dans les espaces à postes individuels dont le nombre réel de postes est renseigné et la réservation par poste ouverte (règles de l’espace), le client choisit le nombre de postes : montant = tarif × postes × durée, plusieurs locations simultanées dans la limite des postes, jamais de surréservation. Désactivée : une location privatise la salle",
  pack_online_sales: "Packs d’heures (non validée, désactivée) · Vente en ligne des packs avec paiement Stripe. À activer seulement quand la validité des packs est confirmée : la validité appliquée est celle de la grille si elle est confirmée, sinon la règle de 12 mois en vigueur",
};
/** Décisions arrêtées, affichées en lecture seule. */
export const fixedDecisions = [
  { key: "D5", label: "D5 (décidée) · L’accueil ne confirme pas directement une réservation : il prépare la demande et propose un créneau ; la confirmation revient au responsable planning, à la direction ou au client par le parcours du site." },
] as const;

export type Permissions = {
  role: TeamRole;
  board: boolean; fullNames: boolean; amounts: boolean; allThreads: boolean;
  confirm: "always" | "catalog" | "never"; propose: boolean; refuse: boolean;
  moveNow: boolean; proposeMove: boolean; cancelConfirmed: boolean; manualPrice: boolean; priceException: boolean;
  rules: boolean; assign: boolean; take: boolean; createRequest: boolean; retroactive: boolean; convert: boolean; attach: boolean;
  /** Gestion rétroactive sans limite d'ancienneté : réglage de la direction activé, et direction ou responsable planning habilité nommément. */
  retroManage: boolean;
  legacy: boolean; teamAccess: boolean; siteContent: boolean;
};

export async function readSettings(store: typeof db | Tx = db) {
  const rows = await store.select().from(planningSettings).where(inArray(planningSettings.key, Object.values(settingKeys)));
  const enabled = (key: SettingKey) => rows.find(row => row.key === key)?.enabled ?? settingDefaults[key];
  return { priceExceptionAgreement: enabled(settingKeys.priceExceptionAgreement), rulesDerogation: enabled(settingKeys.rulesDerogation), packOnlineSales: enabled(settingKeys.packOnlineSales),
    confirmedOnlinePayment: enabled(settingKeys.confirmedOnlinePayment), retroManagement: enabled(settingKeys.retroManagement), pastOnlinePayment: enabled(settingKeys.pastOnlinePayment),
    hourlyPricesHt: enabled(settingKeys.hourlyPricesHt), seatBooking: enabled(settingKeys.seatBooking),
    packSale: (hours: number) => { const key = packSaleKey(hours); return key ? enabled(key) : false; }, rows };
}

/** Permission nominative de gestion rétroactive (responsable planning), accordée par la direction : même table que les réglages, motif et auteur. */
export const retroGrantKey = (userId: number) => `retro_grant:${userId}`;
export async function retroGranted(userId: number, store: typeof db | Tx = db) {
  const [row] = await store.select({ enabled: planningSettings.enabled }).from(planningSettings).where(and(eq(planningSettings.key, retroGrantKey(userId))));
  return Boolean(row?.enabled);
}

export function permissionsOf(actor: Actor, settings: { priceExceptionAgreement: boolean; retroManagement?: boolean; retroGranted?: boolean }): Permissions {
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
    // D5 : l'accueil ne confirme jamais ; l'ancien périmètre « agent » (fils attribués) est conservé tel quel.
    confirm: lead || legacyAgent ? "always" : "never",
    propose: true, refuse: true,
    moveNow: lead, proposeMove: role !== "agent", cancelConfirmed: lead || legacyAgent,
    manualPrice: lead || legacyAgent, priceException: lead && settings.priceExceptionAgreement,
    rules: lead, assign: lead, take: role === "accueil" || lead, createRequest: role !== "agent", retroactive: lead,
    convert: role !== "agent", attach: role !== "agent",
    // Jamais l'accueil ni l'ancien périmètre « agent » : direction, ou responsable planning habilité nommément.
    retroManage: Boolean(settings.retroManagement) && (role === "direction" || (role === "planning" && Boolean(settings.retroGranted))),
    legacy: role !== "agent", teamAccess: role === "direction", siteContent: role === "direction",
  };
}

export async function permissionsFor(actor: Actor, store: typeof db | Tx = db) {
  const settings = await readSettings(store);
  const role = actor.role ?? (actor.mode === "admin" ? "direction" : "agent");
  return permissionsOf(actor, { ...settings, retroGranted: role === "planning" && settings.retroManagement ? await retroGranted(actor.id, store) : false });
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
    .onConflictDoUpdate({ target: planningSettings.key, set: { enabled, reason, updatedBy: actorId,
      // Paiement des réservations confirmées : la date d'activation sert de borne (réservations antérieures « à vérifier ») ;
      // elle ne change que lorsque l'état change, pas sur une simple modification du motif.
      updatedAt: key === settingKeys.confirmedOnlinePayment ? sql`case when ${planningSettings.enabled} = ${enabled} then ${planningSettings.updatedAt} else now() end` : new Date() } });
}
export const isSettingKey = (value: string): value is SettingKey => Object.values(settingKeys).includes(value as SettingKey);
