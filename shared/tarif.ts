import type { Schedule } from "./agenda";
import type { TaxConfig } from "./vat";

/** Prix d'un espace dans une grille, en euros TTC, chaînes décimales exactes (2 décimales, type des colonnes de spaces). */
export type GridSpacePrices = {
  /** Identifiant stable de l'espace (slug) ; jamais le libellé « Salle » du document. */
  slug: string; label: string;
  hour: string; halfDay: string; day: string; pack10: string; pack30: string; pack60: string; pack90: string;
};
/** Formule de pack : volume et montant approuvés ; validité seulement proposée tant que validityStatus vaut "proposed". */
export type GridPack = { name: string; hours: 10 | 30 | 60 | 90; validityDays: number; validityStatus: "proposed" | "confirmed" };
/** Règles d'ouverture et de durée posées par la grille ; capacité, délai, pas et marges restent ceux de chaque espace. */
export type GridRules = {
  openings: Schedule["openings"]; appointmentDays: number[]; edgeMargins: boolean; hourlyOffer: boolean;
  halfDayMinutes: number; dayMinutes: number;
};
export type TarifGridData = {
  currency: "EUR"; taxes: "TTC"; weekendSurcharge: false;
  spaces: GridSpacePrices[]; packs: GridPack[]; rules: GridRules;
  /** Contenus éditoriaux alignés à la bascule (clés de site_content). */
  content: { section: string; key: string; value: string }[];
};
/** État remplacé par une activation (pour le retour arrière). */
export type TarifSnapshot = {
  /** Grille active remplacée (réactivée en cas de retour arrière). */
  grid: { id: number; version: string } | null;
  spaces: { id: number; slug: string; prices: Record<PriceField, string | null> }[];
  policies: { spaceId: number; data: Schedule | null }[];
  content: { section: string; key: string; value: string | null }[];
};

export const PRICE_FIELDS = ["hourlyPrice", "halfDayPrice", "dayPrice", "price10h", "price30h", "price60h", "price90h"] as const;
export type PriceField = typeof PRICE_FIELDS[number];
export const priceFieldOf: Record<Exclude<keyof GridSpacePrices, "slug" | "label">, PriceField> = {
  hour: "hourlyPrice", halfDay: "halfDayPrice", day: "dayPrice", pack10: "price10h", pack30: "price30h", pack60: "price60h", pack90: "price90h",
};
export const priceFieldLabels: Record<PriceField, string> = {
  hourlyPrice: "1 heure", halfDayPrice: "Demi-journée", dayPrice: "Journée",
  price10h: "Pack 10 h", price30h: "Pack 30 h", price60h: "Pack 60 h", price90h: "Pack 90 h",
};

const row = (slug: string, label: string, [hour, halfDay, day]: number[], [pack10, pack30, pack60, pack90]: number[]): GridSpacePrices => {
  const eur = (n: number) => n.toFixed(2);
  return { slug, label, hour: eur(hour), halfDay: eur(halfDay), day: eur(day), pack10: eur(pack10), pack30: eur(pack30), pack60: eur(pack60), pack90: eur(pack90) };
};

/**
 * Grille du document MBL_Grille_tarifaire.pdf (version du 7 décembre 2026), transcrite dans le cadrage.
 * Montants approuvés : 1 h, demi-journée 4 h, journée 7 h, packs 10/30/60/90 h ; TTC ; aucun supplément le week-end.
 * Validités des packs : « proposées », « à confirmer » ; enregistrées sans être appliquées.
 */
export const GRID_2026_12: { version: string; source: string; data: TarifGridData } = {
  version: "2026-12-grille-pdf",
  source: "MBL_Grille_tarifaire.pdf (2 pages) — transcription du cadrage du 07/12/2026",
  data: {
    currency: "EUR", taxes: "TTC", weekendSurcharge: false,
    spaces: [
      // Grille 1 (1 h, demi-journée 4 h, journée 7 h) puis grille 2 (packs 10, 30, 60, 90 h, « sans remise supplémentaire »).
      row("espace-equilibre", "Équilibre", [12, 39, 69], [120, 360, 720, 1080]),
      row("espace-essentiel", "Essentiel", [12, 39, 69], [120, 360, 720, 1080]),
      row("espace-eclat", "Éclat", [14, 45, 79], [140, 420, 840, 1260]),
      row("espace-signature", "Signature", [16, 49, 89], [160, 480, 960, 1440]),
      row("espace-elegance", "Élégance", [18, 59, 99], [180, 540, 1080, 1620]),
      row("espace-prestige", "Prestige", [20, 69, 119], [200, 600, 1200, 1800]),
    ],
    packs: [
      { name: "Découverte", hours: 10, validityDays: 30, validityStatus: "proposed" },
      { name: "Business", hours: 30, validityDays: 60, validityStatus: "proposed" },
      { name: "Expert", hours: 60, validityDays: 90, validityStatus: "proposed" },
      { name: "Premium", hours: 90, validityDays: 120, validityStatus: "proposed" },
    ],
    rules: {
      openings: [...[1, 2, 3, 4, 5, 6].map(day => ({ day, start: "08:00", end: "20:00" })), { day: 0, start: "09:00", end: "18:00" }],
      appointmentDays: [], edgeMargins: false, hourlyOffer: true, halfDayMinutes: 240, dayMinutes: 420,
    },
    content: [
      { section: "contact", key: "hours_weekday", value: "Lun - Sam : 8h - 20h" },
      { section: "contact", key: "hours_weekend", value: "Dim : 9h - 18h" },
      { section: "navigation", key: "offre_lancement", value: "masquee" },
    ],
  },
};

/** Libellé d'horaires à partir des plages validées : « Lundi au samedi : 8 h – 20 h · Dimanche : 9 h – 18 h ». */
const dayNames = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
const hourLabel = (hm: string) => `${Number(hm.slice(0, 2))} h${hm.slice(3) === "00" ? "" : ` ${hm.slice(3)}`}`;
export function openingSummary(openings: Schedule["openings"], appointmentDays: number[] = []) {
  const order = [1, 2, 3, 4, 5, 6, 0];
  const key = (day: number) => openings.filter(o => o.day === day).sort((a, b) => a.start.localeCompare(b.start)).map(o => `${hourLabel(o.start)} – ${hourLabel(o.end)}`).join(", ")
    || (appointmentDays.includes(day) ? "sur rendez-vous" : "");
  const groups: { from: number; to: number; text: string }[] = [];
  for (const day of order) {
    const text = key(day);
    const last = groups[groups.length - 1];
    if (last && last.text === text && order.indexOf(last.to) === order.indexOf(day) - 1) last.to = day;
    else groups.push({ from: day, to: day, text });
  }
  return groups.filter(g => g.text).map(g => {
    const days = g.from === g.to ? dayNames[g.from] : order.indexOf(g.to) - order.indexOf(g.from) === 1 ? `${dayNames[g.from]} et ${dayNames[g.to]}` : `${dayNames[g.from]} au ${dayNames[g.to]}`;
    return `${days[0].toUpperCase()}${days.slice(1)} : ${g.text}`;
  }).join(" · ");
}

/** Grille publique servie par /api/tarifs : mêmes formats et prix que le catalogue de l'application. */
export type TarifFormat = {
  formula: "hour" | "half_day" | "full_day"; label: string; min: number; max: number; step: number | null; price: string | null;
  /** Régime du prix affiché : « HT » pour le tarif horaire seulement quand la direction l'a confirmé (avec un taux), sinon « TTC ». */
  taxes: "HT" | "TTC";
  /** Équivalent TTC d'un prix HT (calculé par le serveur) ; égal à price pour un prix TTC. */
  priceTtc: string | null;
};
/** Postes individuels d'un espace partagé : tarif « par poste » ; réservation de plusieurs postes ouverte ou non. */
export type SpaceSeats = { perSeat: true; count: number | null; booking: boolean };
/**
 * Ce que couvre un prix dans un espace à postes individuels (décision du 28/12/2026) : un poste à l'heure,
 * la salle entière pour la demi-journée, la journée et les packs. Null pour les autres espaces, toujours loués entiers.
 */
export const priceScope = (seats: SpaceSeats | null | undefined, formula: TarifFormat["formula"] | "pack") => !seats ? null : formula === "hour" ? "par poste" : "salle entière";
/** Explication unique, affichée sous les prix (site et application). */
export const seatNotice = (seats: SpaceSeats) => `À l’heure, le prix est celui d’un poste${seats.count ? ` (${seats.count} postes dans la salle)` : ""} : d’autres professionnels peuvent travailler à côté de vous. La demi-journée, la journée et les packs d’heures réservent la salle entière.${seats.booking ? "" : " La réservation par poste n’est pas encore ouverte : l’équipe confirme les conditions."}`;
export type PublicTarifs = {
  version: string | null; effectiveFrom: string | null; fingerprint: string; currency: "EUR"; taxes: "TTC"; hours: string | null;
  /** Régime de taxe en vigueur (source unique) : tarifs horaires HT seulement si confirmé par la direction avec un taux. */
  tax: TaxConfig;
  spaces: { id: number; slug: string; name: string; surface: number; formats: TarifFormat[]; packs: { hours: number; price: string }[]; seats: SpaceSeats | null }[];
};
/** « 4 h », « 7 h », « 1 h 30 ». */
export const durationText = (minutes: number) => `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${String(minutes % 60).padStart(2, "0")}` : ""}`;
/** Prix « à partir de » d'un espace : formule publiée la moins chère, avec son unité. */
export function fromPrice(formats: TarifFormat[]) {
  const priced = formats.filter(f => f.price != null).sort((a, b) => Number(a.price) - Number(b.price));
  const f = priced[0];
  return f ? { price: f.price!, unit: f.formula === "hour" ? "heure" : f.formula === "half_day" ? "demi-journée" : "journée", taxes: f.taxes ?? "TTC", priceTtc: f.priceTtc ?? f.price! } : null;
}

/** Offre de lancement (packs avec heures offertes) : retirée du menu, de la page et du plan du site à la bascule de grille. */
export const LAUNCH_OFFER_KEY = { section: "navigation", key: "offre_lancement" } as const;
export const launchOfferHidden = (value?: string | null) => value === "masquee";

const eurosText = (value: string) => `${Number(value).toLocaleString("fr-FR", { minimumFractionDigits: Number(value) % 1 ? 2 : 0, maximumFractionDigits: 2 })} €`;
/**
 * Libellés d'un prix publié, calculés depuis la grille servie (jamais codés en dur) :
 * - amount : « 20 € HT » ou « 20 € TTC » ;
 * - unit : « / heure », « / heure / poste » (postes individuels), « / demi-journée », « / journée » ;
 * - ttcHint : « soit 24 € TTC » pour un prix HT, sinon null.
 */
export function priceLabels(f: Pick<TarifFormat, "formula" | "price"> & { taxes?: "HT" | "TTC"; priceTtc?: string | null }, perSeat = false) {
  const taxes = f.taxes ?? "TTC";
  const unit = f.formula === "hour" ? (perSeat ? "/ heure / poste" : "/ heure") : `${f.formula === "half_day" ? "/ demi-journée" : "/ journée"}${perSeat ? ", salle entière" : ""}`;
  return {
    amount: f.price == null ? null : `${eurosText(f.price)} ${taxes}`, unit,
    ttcHint: f.price != null && taxes === "HT" && f.priceTtc ? `soit ${eurosText(f.priceTtc)} TTC` : null,
  };
}
/** Mention générale sous une grille : régime réel de chaque formule. */
export function taxNotice(tax: { hourlyHt: boolean; vatRateBp: number | null } | undefined) {
  return tax?.hourlyHt && tax.vatRateBp != null
    ? `Tarifs horaires hors taxes (TVA ${(tax.vatRateBp / 100).toLocaleString("fr-FR")} % en sus, montant TTC indiqué) ; demi-journées, journées et packs TTC`
    : "Montants TTC";
}
