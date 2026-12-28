// Régime de taxe des tarifs horaires des espaces : source unique (serveur) lue par le site, l'application et le calcul des montants.
// Aucune valeur supposée : tant que la direction n'a pas confirmé la base « HT » ET un taux, les tarifs restent TTC comme aujourd'hui
// (grille du 07/12/2026 : « Tous les tarifs sont TTC »), et les montants encaissés sont inchangés.

/** Base des tarifs horaires du catalogue (spaces.hourly_price) : « ttc » (défaut, comportement historique) ou « ht ». */
export type TaxBasis = "ttc" | "ht";

/**
 * Configuration servie par le serveur.
 * - hourlyBasis : base demandée par la direction (« ht » n'a d'effet qu'avec un taux confirmé) ;
 * - vatRateBp : taux de TVA confirmé, en points de base (2000 = 20 %), ou null tant qu'il n'est pas confirmé ;
 * - hourlyHt : vrai seulement si les deux sont réunis : le tarif horaire est alors HT, et la TVA s'ajoute une seule fois au devis.
 * Demi-journée, journée, packs et formations restent TTC (régime non confirmé : jamais converti automatiquement).
 */
export type TaxConfig = { hourlyBasis: TaxBasis; vatRateBp: number | null; hourlyHt: boolean };
export const defaultTaxConfig: TaxConfig = { hourlyBasis: "ttc", vatRateBp: null, hourlyHt: false };

/** Taux acceptés (points de base) : taux français en vigueur ; tout autre taux est refusé. */
export const vatRates = { 2000: "20 %", 1000: "10 %", 550: "5,5 %", 210: "2,1 %" } as const;
export type VatRateBp = keyof typeof vatRates;
export const isVatRate = (bp: number): bp is VatRateBp => Object.prototype.hasOwnProperty.call(vatRates, bp);
export const rateLabel = (bp: number) => isVatRate(bp) ? vatRates[bp] : `${(bp / 100).toLocaleString("fr-FR")} %`;

export function resolveTax(hourlyBasis: TaxBasis, vatRateBp: number | null): TaxConfig {
  const rate = vatRateBp != null && isVatRate(vatRateBp) ? vatRateBp : null;
  return { hourlyBasis, vatRateBp: rate, hourlyHt: hourlyBasis === "ht" && rate != null };
}

/** Montant décimal exact (« 20.00 ») → centimes, sans flottant. */
export function toCents(decimal: string): number {
  const m = /^(\d+)(?:\.(\d{1,2}))?$/.exec(decimal.trim());
  if (!m) throw new Error(`Montant invalide : ${decimal}`);
  return Number(m[1]) * 100 + Number((m[2] ?? "0").padEnd(2, "0"));
}
export const fromCents = (cents: number) => `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, "0")}`;

/**
 * Décomposition d'un montant HT : TVA arrondie au centime (demi-centime supérieur), TTC = HT + TVA.
 * Exemple : 2000 c HT à 20 % → TVA 400 c, TTC 2400 c ; 1800 c × 2 postes → 3600 c HT, 720 c TVA, 4320 c TTC.
 */
export function vatFromHt(htCents: number, rateBp: number) {
  if (!Number.isInteger(htCents) || htCents < 0) throw new Error("Montant HT invalide.");
  const vatCents = Math.floor((htCents * rateBp + 5000) / 10000);
  return { htCents, vatCents, ttcCents: htCents + vatCents, rateBp };
}
export type TaxBreakdown = ReturnType<typeof vatFromHt> & { basis: "HT" };

/** Mention de taxe d'un tarif horaire affiché. */
export const hourlyTaxLabel = (tax: TaxConfig) => tax.hourlyHt ? "HT" : "TTC";

/** Unité tarifaire : « / heure » ou « / heure / poste » (poste individuel d'un espace partagé). */
export const hourlyUnitLabel = (perSeat: boolean) => perSeat ? "/ heure / poste" : "/ heure";

const euros = (cents: number) => (cents / 100).toLocaleString("fr-FR", { minimumFractionDigits: cents % 100 ? 2 : 0, maximumFractionDigits: 2 });
/** Libellé complet d'un tarif horaire : « 20 € HT / heure », « 18 € TTC / heure / poste ». */
export function hourlyPriceLabel(price: string, tax: TaxConfig, perSeat = false) {
  return `${euros(toCents(price))} € ${hourlyTaxLabel(tax)} ${hourlyUnitLabel(perSeat)}`;
}
/** Équivalent TTC d'un tarif horaire HT (« soit 24 € TTC »), ou null en base TTC. */
export function hourlyTtcHint(price: string, tax: TaxConfig) {
  if (!tax.hourlyHt || tax.vatRateBp == null) return null;
  return `soit ${euros(vatFromHt(toCents(price), tax.vatRateBp).ttcCents)} € TTC`;
}

const eurosExact = (cents: number) => `${(cents / 100).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
/**
 * Lignes de montant d'un récapitulatif (site, application, administration, e-mails) :
 * - tarif HT : « Montant HT 20,00 € », « TVA (20 %) 4,00 € », « Total TTC 24,00 € » ;
 * - sinon : « Total TTC 20,00 € » (montant du catalogue, déjà TTC) ; null si le montant reste à confirmer.
 */
export function amountLines(quote: { price: string | null; tax?: TaxBreakdown | null; seats?: number; wholeRoom?: boolean }) {
  if (quote.price == null) return null;
  const lines: { key: string; label: string; value: string }[] = [];
  if (quote.seats != null) lines.push({ key: "seats", label: "Postes", value: `${quote.seats} poste${quote.seats > 1 ? "s" : ""}` });
  else if (quote.wholeRoom) lines.push({ key: "seats", label: "Réservation", value: "Salle entière" });
  if (quote.tax) {
    lines.push({ key: "ht", label: "Montant HT", value: eurosExact(quote.tax.htCents) });
    lines.push({ key: "vat", label: `TVA (${rateLabel(quote.tax.rateBp)})`, value: eurosExact(quote.tax.vatCents) });
    lines.push({ key: "ttc", label: "Total TTC", value: eurosExact(quote.tax.ttcCents) });
  } else {
    let cents: number;
    try { cents = toCents(quote.price); } catch { return null; } // montant non décimal : affichage d'origine
    lines.push({ key: "ttc", label: "Total TTC", value: eurosExact(cents) });
  }
  return lines;
}
