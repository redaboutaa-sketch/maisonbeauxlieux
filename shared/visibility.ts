import { z } from "zod";

/** Réglages publics du référencement, servis avec chaque page (aucune donnée d'administration). */
export type PublicSeo = {
  pages: { path: string; title: string; description: string; intro: string; indexable: boolean }[];
  articles: ArticleCard[];
};
export type ArticleCard = { slug: string; title: string; excerpt: string; imageUrl: string; imageAlt: string; publishedAt: string | null; updatedAt: string };
export type PublicArticle = ArticleCard & { body: string; seoTitle: string };
export type PublicTrainingDetails = {
  heading: string; objectives: string; prerequisites: string; methods: string; evaluation: string; access: string; accessibility: string; materials: string; trainer: string;
  faq: { question: string; answer: string }[]; programUrl: string | null;
};

/** Noms de recherche des formations : titres courts pour Google, sans changer les intitulés du catalogue. */
export const trainingSearchNames: Record<string, string> = {
  "extensions-de-cils": "extensions de cils", "rehaussement-cils-browlift": "rehaussement de cils et browlift",
  "hydra-face-peeling-nano": "Hydra Face, peeling et nano needling", "lissage-bresilien-botox-capillaire": "lissage brésilien et botox capillaire",
  "blanchiment-dentaire": "blanchiment dentaire cosmétique", "maderotherapie-visage-corps": "madérothérapie visage et corps",
  "pose-gel-capsules": "onglerie : pose de gel et capsules", "maquillage-permanent": "maquillage permanent", "head-spa": "Head Spa",
  "drainage-lymphatique": "drainage lymphatique", "pack-signature-corps": "madérothérapie et drainage lymphatique",
  "lash-lift-coreen": "Lash Lift coréen", "epilation-au-fil": "épilation au fil", "restructuration-sourcils-henne": "restructuration des sourcils au henné",
  "perfectionnement-maquillage-permanent": "perfectionnement maquillage permanent", "nail-art": "Nail Art",
};
/** Adresses courtes : 301 vers la fiche existante, déjà connue de Google. Jamais une seconde page pour la même formation. */
export const trainingAliases: Record<string, string> = {
  onglerie: "pose-gel-capsules", maderotherapie: "maderotherapie-visage-corps", "lissage-bresilien": "lissage-bresilien-botox-capillaire",
  "botox-capillaire": "lissage-bresilien-botox-capillaire", browlift: "rehaussement-cils-browlift", "rehaussement-de-cils": "rehaussement-cils-browlift",
  "hydra-face": "hydra-face-peeling-nano", "nano-needling": "hydra-face-peeling-nano", "peeling-doux": "hydra-face-peeling-nano",
};

export const servedTowns = ["Vendeville", "Lille", "Seclin", "Lesquin", "Faches-Thumesnil", "Villeneuve-d’Ascq", "Roubaix", "Tourcoing", "Marcq-en-Barœul", "Bondues"];
export const socialProfiles = [
  "https://www.instagram.com/maison.beauxlieux", "https://www.tiktok.com/@maison.beaux.lieux",
  "https://www.snapchat.com/@m.beauxlieux", "https://www.facebook.com/profile.php?id=61573632094213",
];
export const APP_URL = "https://app.maisonbeauxlieux.com";
/** Numéro WhatsApp saisi dans l'administration (contact.whatsapp), au format international ; vide = aucun bouton. */
export function whatsappHref(value: string) {
  const digits = value.replace(/[^\d+]/g, "").replace(/^\+/, "").replace(/^00/, "").replace(/^0(?=[67]\d{8}$)/, "33");
  return /^[1-9]\d{9,14}$/.test(digits) ? `https://wa.me/${digits}` : null;
}
export const googleProfileHref = (value: string) => /^https:\/\/(?:maps\.app\.goo\.gl|g\.page|share\.google|(?:www\.|maps\.)?google\.(?:com|fr))\//.test(value.trim()) ? value.trim() : null;

/** Objectifs commerciaux de départ (clics organiques par mois) ; modifiables dans l'administration. Ce ne sont pas des résultats. */
export const defaultGoals: Record<string, number> = { "2027-01": 120, "2027-02": 200, "2027-03": 350, "2027-04": 500, "2027-05": 650, "2027-06": 800 };

export type Pole = "formation" | "coworking" | "commun";
export function pagePole(path: string): Pole {
  if (/^\/(formations|calendrier|inscription-formation|formation-prothesiste-ongulaire-lille|reconversion-esthetique-lille)(\/|$)/.test(path)) return "formation";
  if (/^\/(espaces|coworking-|location-|reservation-espace|offre-lancement)/.test(path)) return "coworking";
  return "commun";
}

const line = (max: number) => z.string().trim().max(max).refine(v => !/[\r\n]/.test(v), "Une seule ligne.");
const prose = (max: number) => z.string().trim().max(max);
export const sitePath = z.string().trim().max(200).regex(/^\/(?:[a-z0-9-]+(?:\/[a-z0-9-]+)*)?$/, "Adresse attendue : /exemple-de-page (minuscules, chiffres et tirets).");
export const slugField = z.string().trim().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Adresse courte attendue : lettres minuscules, chiffres et tirets.").max(100);
const localImage = z.string().trim().max(300).regex(/^(?:|\/(?:media\/(?:site|espaces)|images)\/[A-Za-z0-9._-]+)$/, "Choisissez une image du site.");

export const pageInput = z.object({ path: sitePath, title: line(120), description: line(320), intro: prose(1500), indexable: z.boolean(), keywords: z.array(line(100)).max(20) }).strict();
export const redirectInput = z.object({ fromPath: sitePath, toPath: sitePath }).strict().refine(v => v.fromPath !== v.toPath, "Les deux adresses sont identiques.");
export const articleInput = z.object({ slug: slugField, title: line(160).pipe(z.string().min(5)), excerpt: prose(400), body: prose(40_000), seoTitle: line(120), imageUrl: localImage, imageAlt: line(300), status: z.enum(["draft", "published"]) }).strict()
  .refine(v => v.status === "draft" || (v.excerpt.length >= 40 && v.body.length >= 300), "Pour publier : un résumé d’au moins 40 caractères et un texte d’au moins 300 caractères.");
export const detailsInput = z.object({ heading: line(140), objectives: prose(4000), prerequisites: prose(2000), methods: prose(3000), evaluation: prose(3000), access: prose(2000), accessibility: prose(2000), materials: prose(2000).default(""), trainer: prose(2000).default(""),
  faq: z.array(z.object({ question: line(200).pipe(z.string().min(5)), answer: prose(1200).pipe(z.string().min(5)) }).strict()).max(10), published: z.boolean() }).strict();
export const goalInput = z.object({ month: z.string().regex(/^20\d{2}-(0[1-9]|1[0-2])$/), clicks: z.number().int().min(0).max(1_000_000) }).strict();
export const periodInput = z.coerce.number().refine((v): v is 7 | 28 | 90 => [7, 28, 90].includes(v), "Période : 7, 28 ou 90 jours.");

export type Totals = { clicks: number; impressions: number; ctr: number | null; position: number | null; days: number };
export type MetricRow = { key: string; clicks: number; impressions: number; position: number | null };
export type Performance = {
  period: number; start: string | null; end: string | null; current: Totals | null; previous: Totals | null; daily: MetricRow[];
  breakdown: { start: string; end: string; source: "api" | "import"; exact: boolean } | null;
  previousBreakdown: { start: string; end: string } | null;
  queries: MetricRow[]; pages: MetricRow[]; previousPages: MetricRow[]; devices: MetricRow[]; poles: ({ pole: Pole } & Totals)[];
  months: { month: string; goal: number | null; clicks: number | null; days: number; daysInMonth: number }[];
  requests: { training: number; rental: number; visit: number; funding: number; start: string; end: string } | null;
  apiConfigured: boolean;
  /** Écarts de clics par page entre deux relevés de même durée ; null tant que le second n'existe pas. */
  movement: { rising: PageMove[]; falling: PageMove[] } | null;
  /** Pages publiées et indexables sans aucun clic dans le relevé ; null sans détail par page. */
  silent: { path: string; impressions: number }[] | null;
};
export type PageMove = { path: string; now: number; before: number };
export const assistants = { chatgpt: "ChatGPT", perplexity: "Perplexity", claude: "Claude", gemini: "Gemini", copilot: "Copilot", mistral: "Le Chat (Mistral)" } as const;
export type Assistant = keyof typeof assistants;
const assistantHosts: [RegExp, Assistant][] = [[/(^|\.)(chatgpt\.com|chat\.openai\.com)$/, "chatgpt"], [/(^|\.)perplexity\.ai$/, "perplexity"], [/(^|\.)claude\.ai$/, "claude"], [/^gemini\.google\.com$/, "gemini"], [/^copilot\.microsoft\.com$/, "copilot"], [/^chat\.mistral\.ai$/, "mistral"]];
/** Assistant d'origine d'une visite, d'après le site de provenance ou l'étiquette ajoutée par ChatGPT ; undefined si non identifiable. */
export function assistantOf(referer: string | undefined, source: string | null): Assistant | undefined {
  const hosts = [source ?? ""];
  try { hosts.push(new URL(referer ?? "").hostname); } catch { /* provenance absente */ }
  return hosts.flatMap(h => assistantHosts.find(([pattern]) => pattern.test(h.toLowerCase()))?.[1] ?? [])[0];
}
export const citationInput = z.object({ observedOn: z.string().date(), assistant: z.enum(Object.keys(assistants) as [Assistant, ...Assistant[]]), question: line(300).pipe(z.string().min(5)), result: z.enum(["cited", "mentioned", "absent"]), note: prose(600) }).strict();
export type FollowUp = {
  metadata: { path: string; issues: string[] }[];
  articles: { path: string; title: string; clicks: number | null; impressions: number | null }[]; drafts: number;
  visits: { start: string; end: string; rows: { assistant: string; visits: number }[]; pages: { path: string; visits: number }[] };
  citations: { id: string; observedOn: string; assistant: string; question: string; result: "cited" | "mentioned" | "absent"; note: string }[];
};
export type LinkReport = { pages: number; links: number; broken: { path: string; status: number; from: string[] }[]; redirected: { path: string; to: string; from: string[] }[] };
