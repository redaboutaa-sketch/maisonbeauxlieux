import { ONLINE_PAYMENTS_ENABLED } from "./payment-policy";
import { trainingPriceLabel, trainingPriceOptions } from "./training-pricing";
import type { SiteContent, Space, Training } from "./schema";
import { optimizedImageSource, placeImage, placeNames, trainingPhoto } from "./images";
import { shortSpaceName } from "./agenda";
import { landingPage, landingSpaces } from "./landing-pages";
import { PARCOURS_PATH } from "./parcours";
import { LEARNING_PATH } from "./elearning";
import { MODELES_PATH, RENDEZVOUS_PATH } from "./modeles";
import { APP_URL, servedTowns, socialProfiles, trainingSearchNames, type PublicArticle, type PublicSeo, type PublicTrainingDetails } from "./visibility";
import { durationText, taxNotice, type PublicTarifs, type TarifFormat } from "./tarif";

export const SITE_URL = "https://maisonbeauxlieux.com";
export const PUBLIC_PAGES = {
  "/": {
    title: "Formation esthétique et coworking beauté près de Lille | Maison Beaux Lieux",
    description: "Formez-vous et développez votre activité à Vendeville, près de Lille : formations esthétiques en petits groupes et location de cabines esthétiques équipées pour les professionnels de la beauté.",
    label: "Accueil",
    image: "/images/lieu-accueil.webp",
  },
  "/espaces": {
    title: "Location de cabine esthétique près de Lille | Maison Beaux Lieux",
    description: "Cabines et espaces beauté équipés à louer à Vendeville, près de Lille : soins, modelage, onglerie, coiffure, Head Spa. Prix à l’heure, à la journée et visite.",
    label: "Espaces",
    image: "/images/lieu-equilibre.webp",
  },
  "/formations": {
    title: "Formation esthétique près de Lille : cils, ongles, Head Spa | Maison Beaux Lieux",
    description: "Formations esthétiques en petits groupes à Vendeville, près de Lille : cils, onglerie, Head Spa, soins, capillaire. Programmes, tarifs, dates 2027 et inscription.",
    label: "Formations",
    image: "/images/lieu-signature.webp",
  },
  "/tarifs": {
    title: "Tarifs des espaces beauté et formations | Maison Beaux Lieux",
    description: "Consultez les tarifs des espaces professionnels de Maison Beaux Lieux à Vendeville : location à l’heure, à la demi-journée ou à la journée, packs d’heures et prix des formations esthétiques.",
    label: "Tarifs",
    image: "/images/lieu-elegance.webp",
  },
  "/a-propos": {
    title: "Coworking beauté à Vendeville : notre lieu | Maison Beaux Lieux",
    description: "Découvrez Maison Beaux Lieux, un lieu dédié aux professionnels de la beauté et du bien-être à Vendeville, près de Lille : coworking, cabines et formations.",
    label: "À propos",
    image: "/images/lieu-prestige.webp",
  },
  "/contact": {
    title: "Contact et visite à Vendeville, près de Lille | Maison Beaux Lieux",
    description: "Contactez Maison Beaux Lieux pour visiter les espaces à Vendeville, vous renseigner sur une location de cabine ou obtenir des informations sur une formation esthétique.",
    label: "Contact",
    image: "/images/lieu-accueil.webp",
  },
  "/confidentialite": {
    title: "Confidentialité des demandes | Maison Beaux Lieux",
    description: "Comment Maison Beaux Lieux traite vos demandes et messages, qui peut y accéder et comment exercer vos droits.",
    label: "Confidentialité",
    image: "/images/lieu-accueil.webp",
  },
  "/calendrier": {
    title: "Calendrier des formations esthétiques 2027 près de Lille | Maison Beaux Lieux",
    description: "Découvrez les formations esthétiques de Maison Beaux Lieux à Vendeville, près de Lille. Consultez les prochaines sessions, les tarifs et les disponibilités.",
    label: "Calendrier",
    image: "/images/lieu-signature.webp",
  },
  "/temoignages": {
    title: "Témoignages vérifiés | Maison Beaux Lieux",
    description: "Lisez les témoignages autorisés après une formation esthétique ou une location d’espace chez Maison Beaux Lieux, à Vendeville.",
    label: "Témoignages",
    image: "/images/lieu-accueil.webp",
  },
  "/lancez-votre-activite-beaute": {
    title: "Lancer son activité beauté près de Lille | Maison Beaux Lieux",
    description: "Coworking, formation et marketing digital : un accompagnement pour lancer et développer votre activité beauté près de Lille. Demandez un entretien.",
    label: "Lancer son activité",
    image: "/images/lieu-prestige.webp",
  },
  "/formation-prothesiste-ongulaire-lille": {
    title: "Formation prothésiste ongulaire près de Lille | Maison Beaux Lieux",
    description: "Comparez les trois niveaux du parcours onglerie à Vendeville, près de Lille : durée, tarif, compétences, kit et prérequis, de l’initiation à l’expertise.",
    label: "Parcours onglerie",
    image: "/images/lieu-elegance.webp",
  },
  "/reconversion-esthetique-lille": {
    title: "Reconversion esthétique près de Lille | Maison Beaux Lieux",
    description: "Se reconvertir dans l’esthétique près de Lille : choisir une spécialité, vérifier les obligations, étudier le financement, se former et installer son activité.",
    label: "Reconversion",
    image: "/images/lieu-signature.webp",
  },
  [MODELES_PATH]: {
    title: "Devenir modèle beauté près de Lille | Maison Beaux Lieux",
    description: "Devenez modèle beauté à Vendeville, près de Lille : des prestations à tarif modèle, réalisées par nos stagiaires sous la supervision des formatrices.",
    label: "Devenir modèle",
    image: "/images/lieu-equilibre.webp",
  },
  "/offre-lancement": {
    title: "Offre de lancement des espaces beauté | Maison Beaux Lieux",
    description: "Découvrez l’offre de lancement de Maison Beaux Lieux et ses conditions pour louer un espace professionnel beauté à Vendeville, près de Lille.",
    label: "Offre de lancement",
    image: "/images/lieu-eclat.webp",
  },
} as const;

/** Page du parcours ongulaire : absente du site tant que la direction n’a pas publié le comparatif. */
export const publicPaths = (hidden: { launch: boolean; parcours: boolean; models: boolean }) => Object.keys(PUBLIC_PAGES).filter(p => !(hidden.launch && p === "/offre-lancement") && !(hidden.parcours && p === PARCOURS_PATH) && !(hidden.models && p === MODELES_PATH));

export const PRIVATE_PAGES: Record<string, string> = {
  "/connexion": "Connexion",
  "/reservation": "Réservation",
  "/inscription-formation": "Demande d’inscription",
  "/reservation-espace": "Demande de location",
  [RENDEZVOUS_PATH]: "Mon rendez-vous modèle",
  "/donner-un-avis": "Donner votre avis",
  "/paiement": "Paiement",
  "/paiement-succes": "Confirmation du paiement",
  "/paiement/retour": "Paiement",
  "/reinitialiser-mot-de-passe": "Réinitialisation du mot de passe",
  "/mon-compte": "Mon compte",
  [LEARNING_PATH]: "Mon espace formation",
  "/admin": "Administration",
};

export const TRAINING_SESSION_DISPLAY_LIMIT = 4;
export interface SeoData {
  content?: Pick<SiteContent, "section" | "key" | "value">[];
  space?: Space | null;
  /** Grille publique servie (/api/tarifs) : prix (régime HT/TTC servi) et durées réelles des formules. */
  tarifs?: PublicTarifs | null;
  training?: Training | null;
  trainings?: Training[];
  sessions?: import("./agenda").PublicSession[];
  /** Espaces publiés : seulement pour les pages de location par activité. */
  spaces?: Space[];
  /** Réglages de référencement saisis dans l’administration et articles publiés. */
  seo?: PublicSeo | null;
  article?: PublicArticle | null;
  details?: PublicTrainingDetails | null;
  /** Fiche Google Maps officielle de l’établissement (hasMap). Aucune note ni aucun avis n’est balisé. */
  mapUrl?: string;
}

const eur = (v: string) => `${Number(v).toLocaleString("fr-FR")} €`;
const offerName = (f: TarifFormat) => f.formula === "hour" ? (f.min === 60 ? "1 heure" : "À l’heure") : `${f.formula === "half_day" ? "Demi-journée" : "Journée"} (${durationText(f.min)})`;
/** Formules publiées d'un espace (grille servie) ; à défaut, demi-journée et journée du catalogue sans durée supposée. ht : prix hors taxes (tarif horaire, régime confirmé). */
function spaceOffers(space: Space, tarifs?: PublicTarifs | null): [string, string, boolean][] {
  const published = tarifs?.spaces.find(t => t.id === space.id);
  if (published) return [
    ...published.formats.filter(f => f.price != null).map(f => [offerName(f) + (f.formula === "hour" && published.seats ? " par poste" : published.seats ? " (salle entière)" : ""), f.price!, f.taxes === "HT"] as [string, string, boolean]),
    ...published.packs.map(p => [`Pack ${p.hours} h${published.seats ? " (salle entière)" : ""}`, p.price, false] as [string, string, boolean]),
  ];
  return ([["Demi-journée", space.halfDayPrice], ["Journée", space.dayPrice], ["Forfait 10 h", space.price10h], ["Forfait 30 h", space.price30h],
    ["Forfait 60 h", space.price60h], ["Forfait 90 h", space.price90h]] as [string, string | null][]).filter((o): o is [string, string] => o[1] != null).map(([n, p]) => [n, p, false]);
}
function spacePriceSentence(space: Space, tarifs?: PublicTarifs | null) {
  const formats = spaceOffers(space, tarifs).filter(([name]) => !/^(Pack|Forfait) /.test(name));
  if (!formats.length) return "Les tarifs sont confirmés par l’équipe.";
  // Régime servi par la grille : « HT » seulement pour un tarif horaire confirmé hors taxes, le reste TTC.
  return formats.some(([, , ht]) => ht)
    ? `Tarifs sans supplément le week-end : ${formats.map(([name, price, ht]) => `${name.toLowerCase()} ${eur(price)} ${ht ? "HT" : "TTC"}`).join(", ")}.`
    : `Tarifs TTC, sans supplément le week-end : ${formats.map(([name, price]) => `${name.toLowerCase()} ${eur(price)}`).join(", ")}.`;
}

export interface FaqAnswer {
  question: string;
  answer: string;
}

export function normalizePath(path: string) {
  return path.split("?")[0].replace(/\/+$/, "") || "/";
}

export function contentValue(data: SeoData, section: string, key: string, fallback: string) {
  return data.content?.find(item => item.section === section && item.key === key)?.value || fallback;
}

export function absoluteUrl(url: string) {
  // Sharing metadata must use a fetchable image, not a CMS data URI.
  return url.startsWith("data:") ? `${SITE_URL}/images/lieu-accueil.webp` : new URL(optimizedImageSource(url), SITE_URL).href;
}

/**
 * Photo d'un espace, règle commune au site, au référencement et à l'application :
 * 1. photo individuelle de l'espace (spaces.image_url, administrée dans « Contenu du site ») ;
 * 2. sinon, photo réelle du même espace fournie avec le site ; à défaut, l’accueil de la Maison.
 */
export function spaceImage(space: Pick<Space, "imageUrl" | "slug">) {
  const own = placeNames.find(name => name !== "accueil" && space.slug.endsWith(name === "essentiel" ? "essentielle" : name)) ?? placeNames.find(name => name !== "accueil" && space.slug.endsWith(name));
  return space.imageUrl || placeImage(own ?? "accueil");
}
/** Texte alternatif : celui saisi pour la photo de l'espace, sinon un texte qui nomme cet espace. */
export const spaceImageAlt = (space: Pick<Space, "imageAlt" | "imageUrl" | "name">, fallback: string) =>
  (space.imageUrl && space.imageAlt?.trim()) || fallback;

/** Prix d’appel réel, formulé avec l’espace et l’unité auxquels il s’applique. */
function lowestHourSentence(tarifs: PublicTarifs | null | undefined) {
  const hours = (tarifs?.spaces ?? []).flatMap(space => space.formats.filter(f => f.formula === "hour" && f.price != null).map(f => ({ space, f }))).sort((a, b) => Number(a.f.price) - Number(b.f.price));
  if (!hours.length) return null;
  const amount = (v: string) => `${Number(v).toLocaleString("fr-FR", { minimumFractionDigits: Number(v) % 1 ? 2 : 0 })} €`;
  const text = ({ space, f }: typeof hours[number]) => `${amount(f.price!)} ${f.taxes ?? "TTC"} l’heure${f.taxes === "HT" && f.priceTtc ? ` (${amount(f.priceTtc)} TTC)` : ""}${space.seats ? " par poste" : ""} pour ${shortSpaceName(space.name)}`;
  const last = hours[hours.length - 1];
  return `Chez Maison Beaux Lieux, à Vendeville, le tarif à l’heure commence à ${text(hours[0])}${last !== hours[0] ? ` et va jusqu’à ${text(last)}` : ""}. Des demi-journées, des journées et des packs d’heures sont aussi proposés.`;
}

export function pageFaq(path: string, data: SeoData): FaqAnswer[] {
  const address = contentValue(data, "contact", "address", "21 Bis Rue de Faches, 59175 Vendeville");
  if (path === "/tarifs") {
    const answer = lowestHourSentence(data.tarifs);
    return [
      ...(answer ? [{ question: "Combien coûte la location d’une cabine esthétique près de Lille ?", answer }] : []),
      { question: "Vaut-il mieux louer à l’heure, à la demi-journée ou avec un pack ?", answer: "Cela dépend de la durée de vos rendez-vous et de leur fréquence. L’heure convient à un rendez-vous isolé, la demi-journée et la journée à plusieurs rendez-vous le même jour, un pack à un usage régulier du même espace. Le simulateur de cette page compare les formules pour votre rythme." },
      { question: "Les prix sont-ils HT ou TTC ?", answer: `${taxNotice(data.tarifs?.tax)}. Aucun supplément n’est appliqué le week-end.` },
      { question: "Quand faut-il payer ?", answer: "Après la confirmation de votre créneau par l’équipe. Aucun paiement n’est demandé à l’envoi de la demande." },
    ];
  }
  if (path === MODELES_PATH) return [
    { question: "Qui réalise la prestation ?", answer: "Une personne en formation chez Maison Beaux Lieux, sous la supervision de la formatrice. Le rendez-vous peut donc durer plus longtemps qu’en institut." },
    { question: "Pourquoi un questionnaire avant le rendez-vous ?", answer: "Pour vérifier que la prestation vous convient. Selon vos réponses, la formatrice les relit avant de confirmer votre rendez-vous." },
    { question: "Que se passe-t-il si le rendez-vous est complet ?", answer: "Vous pouvez rejoindre la liste d’attente. Si une place se libère, vous recevez un e-mail pour l’accepter." },
    { question: "Comment annuler mon rendez-vous ?", answer: "Avec le lien personnel reçu par e-mail, sans créer de compte." },
  ];
  if (path === "/" || path === "/espaces") {
    const price = lowestHourSentence(data.tarifs);
    return [
      { question: "Où louer une cabine beauté près de Lille ?", answer: `Maison Beaux Lieux propose des espaces professionnels au ${address}, à Vendeville, près de Lille. Les fiches des espaces présentent leurs usages, équipements et tarifs.` },
      ...(price ? [{ question: "Combien coûte la location d’une cabine esthétique ?", answer: price }] : []),
      { question: "Qu’est-ce que le coworking beauté ?", answer: "C’est la location d’un espace professionnel déjà équipé, partagé entre plusieurs indépendants de la beauté, chacun sur ses créneaux. Vous payez le temps réservé, sans bail commercial ni abonnement mensuel." },
      ...(path === "/" ? [{ question: "Peut-on se former puis louer un espace au même endroit ?", answer: "Oui. Les formations ont lieu en présentiel à Vendeville, et les espaces du même lieu se louent ensuite à l’heure, à la demi-journée, à la journée ou avec un pack d’heures." },
        { question: "Qui est titulaire de la certification Qualiopi ?", answer: "Tech Formation Nord, organisme de formation, au titre de la catégorie « Actions de formation ». Cette certification porte sur la qualité du processus de l’organisme : elle ne garantit pas le financement d’une formation." }] : []),
      { question: "À qui s’adresse le coworking beauté ?", answer: "Le coworking s’adresse aux professionnels de l’esthétique, de l’onglerie et du bien-être, ainsi qu’aux formateurs. Choisissez un espace adapté à votre activité en consultant ses usages et ses équipements." },
      { question: "Comment réserver un espace ?", answer: "Depuis la fiche d’un espace, choisissez « Demander ce créneau ». L’équipe vérifie votre demande puis confirme le créneau et le tarif. Aucun paiement n’est demandé à l’envoi : le règlement intervient après la confirmation." },
      { question: "Quels équipements sont inclus ?", answer: "Les équipements varient selon l’espace. Consultez la liste publiée sur chaque fiche avant de réserver et contactez l’équipe pour tout besoin de matériel complémentaire." },
    ];
  }
  if (path === "/lancez-votre-activite-beaute") {
    return [
      { question: "Faut-il un local pour commencer une activité beauté ?", answer: "Pas nécessairement. À Vendeville, près de Lille, les espaces de Maison Beaux Lieux se louent à l’heure, à la demi-journée, à la journée ou avec un pack d’heures, sans bail commercial." },
      { question: "Quel accompagnement proposez-vous ?", answer: "L’accompagnement au développement de votre entreprise réunit le coworking, la formation et le marketing digital. Un entretien permet de définir ce qui vous est utile, le contenu et les conditions." },
      { question: "Comment fixer le prix d’une prestation ?", answer: "Partez de votre coût de revient : temps passé, produits consommés, location de l’espace, charges et déplacements. Ajoutez votre marge, puis comparez avec les prix pratiqués autour de vous." },
      { question: "Dois-je avoir suivi une formation chez vous ?", answer: "Non. Vous pouvez louer un espace ou demander un entretien sans avoir été stagiaire. Pour certaines prestations, un diplôme ou une qualification est exigé par la loi : vérifiez ce qui s’applique à la vôtre avant de commencer." },
    ];
  }
  if (path === "/formation-prothesiste-ongulaire-lille") {
    return [
      { question: "Par quel niveau commencer ?", answer: "Comparez les prérequis indiqués pour chaque niveau. En cas de doute, décrivez votre expérience à l’équipe : elle vous oriente avant toute inscription." },
      { question: "Le niveau Expertise délivre-t-il une certification ?", answer: "Non. « Expertise » désigne un niveau de perfectionnement, pas un titre ni une certification professionnelle." },
      { question: "Le parcours est-il finançable ?", answer: "Rien n’est automatique. L’éligibilité au CPF, à un OPCO, au FAFCEA ou à l’AIF dépend de la formation choisie et de votre situation : demandez une confirmation avant de vous inscrire." },
    ];
  }
  if (path === "/reconversion-esthetique-lille") {
    return [
      { question: "Une formation courte suffit-elle pour exercer ?", answer: "Cela dépend de la prestation. Les soins esthétiques à la personne et la coiffure sont soumis à une obligation de qualification professionnelle, par un diplôme ou une expérience reconnue. Une formation courte enseigne une technique : elle ne remplace pas cette qualification. Renseignez-vous auprès de la chambre de métiers et de l’artisanat avant de vous installer." },
      { question: "Puis-je me former en gardant mon emploi ?", answer: "Les sessions ont lieu en présentiel à Vendeville, sur une ou plusieurs journées. Consultez les dates au calendrier et la durée sur chaque fiche pour vous organiser." },
      { question: "Ma reconversion peut-elle être financée ?", answer: "Une prise en charge peut être étudiée selon votre situation et la formation choisie. Elle n’est jamais automatique : c’est l’organisme financeur qui décide." },
      { question: "Faut-il ouvrir un institut après la formation ?", answer: "Non. Vous pouvez recevoir vos clientes dans un espace équipé loué à l’heure, à la demi-journée ou à la journée, sans bail commercial." },
    ];
  }
  if (path === "/formations") {
    return [
      { question: "Quelles formations esthétiques sont disponibles près de Lille ?", answer: data.trainings?.length ? `Les formations actuellement proposées à Vendeville sont : ${data.trainings.map(t => t.title).join(" ; ")}. Chaque fiche présente le programme, le public, la durée et le tarif.` : "Le catalogue présente les formations actuellement proposées à Vendeville. Chaque fiche détaille le programme, le public concerné, la durée et le tarif." },
      { question: "Comment connaître les prérequis et s’inscrire ?", answer: "Consultez le public indiqué sur la fiche de la formation, puis contactez l’équipe pour confirmer les prérequis et les modalités d’inscription. Les sessions disponibles sont présentées dans le calendrier." },
      { question: "Une formation est-elle automatiquement finançable ?", answer: "Non. Une certification qualité de l’organisme ou un tarif affiché ne confirme pas l’éligibilité d’une formation au CPF, à un OPCO, au FAFCEA ou à l’AIF. Demandez une confirmation pour la formation choisie et votre situation avant toute inscription." },
    ];
  }
  if (data.space) {
    const s = data.space;
    return [
      { question: `À quels usages convient ${shortSpaceName(s.name)} ?`, answer: `Les usages indiqués pour cet espace sont : ${s.usageTypes.join(", ")}. Sa surface est de ${s.surface} m².` },
      { question: "Quel matériel est indiqué pour cet espace ?", answer: `Les équipements publiés sont : ${s.equipment.join(", ")}. Consultez l’équipe si votre activité nécessite d’autres équipements.` },
      { question: "Comment connaître le tarif et réserver ?", answer: `${spacePriceSentence(s, data.tarifs)} Les packs d’heures sont présentés sur cette fiche et sur la page Tarifs. Utilisez « Demander ce créneau » pour soumettre vos horaires à l’équipe. Aucun paiement n’est demandé à l’envoi : le règlement intervient après la confirmation.` },
    ];
  }
  const landing = landingPage(path);
  if (landing) return landing.faq;
  if (data.training) {
    const t = data.training;
    const duration = t.duration && t.duration !== "À définir" ? ` La durée publiée est de ${t.duration}.` : "";
    return [
      { question: `À qui s’adresse la formation ${t.title} ?`, answer: `Le public indiqué est : ${t.audience}.${duration} Contactez l’équipe pour confirmer les prérequis avant de vous inscrire.` },
      { question: "Quel est le tarif de cette formation ?", answer: `Le tarif en fonds propres publié est de ${trainingPriceLabel(t)}${t.priceOptions?.length ? " (deux forfaits possibles)" : ""}.${t.kitIncluded ? " Le kit de démarrage est offert." : ""} Consultez les sessions disponibles et demandez confirmation des conditions d’inscription et d’un éventuel financement.` },
      ...(data.details?.faq ?? []),
    ];
  }
  return [];
}

/** Horaires publiés (« Lun - Sam : 8h - 20h ») → Schema.org ; un texte non reconnu n’est pas interprété. */
export function openingHours(texts: string[]) {
  const names = ["lun", "mar", "mer", "jeu", "ven", "sam", "dim"];
  const days = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
  return texts.flatMap(text => {
    const m = /^\s*(lun|mar|mer|jeu|ven|sam|dim)[a-zé.]*(?:\s*(?:-|–|au)\s*(lun|mar|mer|jeu|ven|sam|dim)[a-zé.]*)?\s*:?\s*(\d{1,2})\s*h\s*(\d{2})?\s*(?:-|–|à)\s*(\d{1,2})\s*h\s*(\d{2})?\s*$/i.exec(text);
    if (!m) return [];
    const first = names.indexOf(m[1].toLowerCase()), last = m[2] ? names.indexOf(m[2].toLowerCase()) : first;
    if (last < first) return [];
    return [{ "@type": "OpeningHoursSpecification", dayOfWeek: days.slice(first, last + 1), opens: `${m[3].padStart(2, "0")}:${m[4] ?? "00"}`, closes: `${m[5].padStart(2, "0")}:${m[6] ?? "00"}` }];
  });
}

export function pageSeo(pathname: string, data: SeoData = {}) {
  const path = normalizePath(pathname);
  const fixed = PUBLIC_PAGES[path as keyof typeof PUBLIC_PAGES];
  const space = path.startsWith("/espaces/") ? data.space : undefined;
  const training = path.startsWith("/formations/") ? data.training : undefined;
  const landing = landingPage(path);
  const landingRooms = landing && data.spaces ? landingSpaces(landing, data.spaces) : undefined;
  const article = /^\/conseils\/[^/]+$/.test(path) ? data.article : undefined;
  const blog = path === "/conseils";
  /** La page existe (réponse 200) ; « indexable » peut être retiré dans l’administration, ou faute de contenu réel à présenter. */
  const exists = !!(fixed || space?.isActive || training?.isActive || landing || article || blog);
  const override = data.seo?.pages.find(p => p.path === path);
  const indexable = exists && override?.indexable !== false && !(landing && landingRooms?.length === 0) && !(blog && data.seo && !data.seo.articles.length);
  const searchName = training ? trainingSearchNames[training.slug] ?? training.title : "";
  const brand = (text: string) => text.length > 52 ? text : `${text} | Maison Beaux Lieux`;
  const facts = training ? [training.duration && training.duration !== "À définir" ? training.duration : "", trainingPriceLabel(training)].filter(Boolean).join(", ") : "";
  const title = override?.title || fixed?.title || landing?.title
    || (blog ? "Conseils aux professionnels de la beauté | Maison Beaux Lieux" : undefined)
    || (article ? article.seoTitle || brand(article.title) : undefined)
    || (space?.isActive ? `Location ${shortSpaceName(space.name)} à Vendeville | Maison Beaux Lieux` : undefined)
    || (training?.isActive ? brand(`Formation ${searchName} près de Lille`) : undefined)
    || `${PRIVATE_PAGES[path] || "Page non trouvée"} | Maison Beaux Lieux`;
  const description = override?.description || fixed?.description || landing?.description
    || (blog ? "Conseils pratiques pour se former, s’installer et développer son activité dans les métiers de la beauté, par Maison Beaux Lieux à Vendeville, près de Lille." : undefined)
    || article?.excerpt
    || (space?.isActive ? `Louez ${shortSpaceName(space.name)} à Vendeville, près de Lille : ${space.surface} m². Consultez les équipements et tarifs et ${ONLINE_PAYMENTS_ENABLED ? "réservez votre espace beauté" : "contactez-nous pour les disponibilités"}.` : undefined)
    || (training?.isActive ? `Formation ${searchName} à Vendeville, près de Lille (${facts}). Programme, public, prochaines dates et demande d’inscription.` : undefined)
    || "Maison Beaux Lieux, coworking beauté et formations à Vendeville, près de Lille.";
  const canonical = `${SITE_URL}${path}`;
  const image = absoluteUrl(space ? spaceImage(space) : (training && trainingPhoto(training).src) || article?.imageUrl || landingRooms?.find(s => s.imageUrl)?.imageUrl || fixed?.image || placeImage("accueil"));
  const faq = pageFaq(path, data);
  const orgId = `${SITE_URL}/#organization`;
  const graph: Record<string, unknown>[] = [];
  const breadcrumbs = [{ name: "Accueil", url: `${SITE_URL}/` }];
  if (path !== "/") {
    if (space) breadcrumbs.push({ name: "Espaces", url: `${SITE_URL}/espaces` });
    if (path === PARCOURS_PATH || path === "/reconversion-esthetique-lille") breadcrumbs.push({ name: "Formations", url: `${SITE_URL}/formations` });
    if (training) breadcrumbs.push({ name: "Formations", url: `${SITE_URL}/formations` });
    if (landing) breadcrumbs.push({ name: "Espaces", url: `${SITE_URL}/espaces` });
    if (article) breadcrumbs.push({ name: "Conseils", url: `${SITE_URL}/conseils` });
    breadcrumbs.push({ name: fixed?.label || landing?.label || (blog && "Conseils") || article?.title || (space && shortSpaceName(space.name)) || training?.title || PRIVATE_PAGES[path] || "Page non trouvée", url: canonical });
  }
  if (exists) {
    const address = contentValue(data, "contact", "address", "21 Bis Rue de Faches, 59175 Vendeville");
    const parsedAddress = address.match(/^(.+?),\s*(\d{5})\s+(.+)$/);
    const hours = openingHours([contentValue(data, "contact", "hours_weekday", ""), contentValue(data, "contact", "hours_weekend", "")]);
    graph.push({
      "@type": ["Organization", "LocalBusiness"], "@id": orgId,
      name: "Maison Beaux Lieux", url: `${SITE_URL}/`,
      description: "Coworking beauté et formations esthétiques à Vendeville, près de Lille.",
      logo: `${SITE_URL}/favicon.png`, image: `${SITE_URL}/images/lieu-accueil.webp`,
      ...(data.mapUrl && { hasMap: data.mapUrl }),
      sameAs: socialProfiles, areaServed: servedTowns.map(name => ({ "@type": "City", name })),
      ...(hours.length && { openingHoursSpecification: hours }),
      telephone: contentValue(data, "contact", "phone", "03.20.16.09.15"),
      email: contentValue(data, "contact", "email", "maison.beauxlieux@gmail.com"),
      address: parsedAddress ? { "@type": "PostalAddress", streetAddress: parsedAddress[1], postalCode: parsedAddress[2], addressLocality: parsedAddress[3], addressCountry: "FR" } : address,
    }, {
      "@type": "WebSite", "@id": `${SITE_URL}/#website`, name: "Maison Beaux Lieux",
      url: `${SITE_URL}/`, inLanguage: "fr-FR", publisher: { "@id": orgId },
    }, {
      "@type": "WebPage", "@id": `${canonical}#webpage`, url: canonical,
      name: title, description, inLanguage: "fr-FR",
      isPartOf: { "@id": `${SITE_URL}/#website` }, about: { "@id": orgId },
      primaryImageOfPage: { "@type": "ImageObject", url: image, contentUrl: image },
    });
    // Titulaire du certificat publié sur le site : entité distincte, jamais confondue avec Maison Beaux Lieux.
    if (path === "/" || path === "/formations" || path === PARCOURS_PATH || path === "/reconversion-esthetique-lille" || training) graph.push({
      "@type": "EducationalOrganization", "@id": `${SITE_URL}/#tech-formation-nord`, name: "Tech Formation Nord",
      hasCredential: { "@type": "EducationalOccupationalCredential", name: "Certification Qualiopi", credentialCategory: "Actions de formation", url: `${SITE_URL}/qualiopi-certificat.pdf` },
    });
    if (path === "/") graph.push({
      "@type": ["WebApplication", "MobileApplication"], "@id": `${APP_URL}/#application`, name: "Maison Beaux Lieux", url: `${APP_URL}/`,
      applicationCategory: "BusinessApplication", operatingSystem: "Navigateur web", inLanguage: "fr-FR", publisher: { "@id": orgId },
      description: "Application web pour consulter les espaces, demander un créneau et suivre ses réservations.",
    });
    if (path !== "/") graph.push({
      "@type": "BreadcrumbList", "@id": `${canonical}#breadcrumbs`,
      itemListElement: breadcrumbs.map((item, index) => ({ "@type": "ListItem", position: index + 1, name: item.name, item: item.url })),
    });
    if (space) graph.push({
      "@type": "Service", "@id": `${canonical}#service`, name: shortSpaceName(space.name),
      description: space.description, url: canonical, image, provider: { "@id": orgId },
      serviceType: "Location d’espace professionnel beauté",
      offers: spaceOffers(space, data.tarifs).map(([name, price, ht]) => ({
        "@type": "Offer", name, price, priceCurrency: "EUR", url: canonical,
        priceSpecification: { "@type": "PriceSpecification", price, priceCurrency: "EUR", valueAddedTaxIncluded: !ht },
      })),
    });
    if (landing && landingRooms?.length) graph.push({
      "@type": "ItemList", "@id": `${canonical}#espaces`, name: landing.h1,
      itemListElement: landingRooms.map((s, i) => ({ "@type": "ListItem", position: i + 1, name: shortSpaceName(s.name), url: `${SITE_URL}/espaces/${s.slug}` })),
    });
    if (article) graph.push({
      "@type": "Article", "@id": `${canonical}#article`, headline: article.title, description, url: canonical, image, inLanguage: "fr-FR",
      ...(article.publishedAt && { datePublished: article.publishedAt }), dateModified: article.updatedAt, author: { "@id": orgId }, publisher: { "@id": orgId },
    });
    const taught = /^(\d{1,3})\s*(?:h|heures?)$/i.exec(training?.duration?.trim() ?? "")?.[1], workload = taught && `PT${taught}H`;
    const instances = training ? data.sessions?.slice(0, TRAINING_SESSION_DISPLAY_LIMIT)
      .filter(s => s.trainingId === training.id && s.availability !== "cancelled" && s.slots.length > 0 && s.location)
      .map(s => ({ "@type": "CourseInstance", "@id": `${canonical}#session-${s.id}`, courseMode: "Onsite", ...(workload && { courseWorkload: workload }),
        startDate: s.slots[0].start, endDate: s.slots[s.slots.length - 1].end, location: { "@type": "Place", name: s.location },
      })) : undefined;
    if (training) graph.push({
      "@type": "Course", "@id": `${canonical}#course`, name: training.title,
      description: training.description, url: canonical, image, inLanguage: "fr-FR",
      provider: { "@id": orgId },
      ...(instances?.length && { hasCourseInstance: instances }),
      audience: { "@type": "EducationalAudience", educationalRole: training.audience },
      ...(training.program?.length ? { teaches: training.program } : {}),
      offers: training.priceOptions?.length
        ? trainingPriceOptions(training).map(option => ({ "@type": "Offer", name: option.label, price: option.price, priceCurrency: "EUR", category: "Paid", url: canonical }))
        : { "@type": "Offer", name: "Fonds propres", price: training.price, priceCurrency: "EUR", category: "Paid", url: canonical },
    });
    // Calendrier : sessions publiées à venir (dates seules, sans horaire ; tarif TTC de la session ; lieu de la Maison).
    if (path === "/calendrier" && data.sessions?.length) graph.push({
      "@type": "ItemList", "@id": `${canonical}#sessions`, name: "Sessions de formation à venir",
      itemListElement: data.sessions.filter(s => s.availability !== "cancelled" && s.firstDay).slice(0, 40).map((s, i) => ({
        "@type": "ListItem", position: i + 1,
        item: { "@type": "CourseInstance", "@id": `${canonical}#session-${s.id}`, name: s.title, courseMode: "onsite",
          startDate: s.firstDay, endDate: s.lastDay, location: { "@type": "Place", name: s.location, address: parsedAddress ? { "@type": "PostalAddress", streetAddress: parsedAddress[1], postalCode: parsedAddress[2], addressLocality: parsedAddress[3], addressCountry: "FR" } : address },
          ...(s.price ? { offers: { "@type": "Offer", price: s.price, priceCurrency: "EUR", url: `${SITE_URL}/inscription-formation?formation=${s.trainingId}&session=${s.id}`,
            availability: s.availability === "open" ? "https://schema.org/InStock" : "https://schema.org/SoldOut" } } : {}),
          instanceOf: { "@type": "Course", name: s.title, url: `${SITE_URL}/formations/${s.slug}`, provider: { "@id": orgId } } },
      })),
    });
    if (faq.length) graph.push({
      "@type": "FAQPage", "@id": `${canonical}#faq`,
      mainEntity: faq.map(item => ({ "@type": "Question", name: item.question, acceptedAnswer: { "@type": "Answer", text: item.answer } })),
    });
  }
  return { path, title, description, canonical, image, exists, indexable, breadcrumbs, faq, schema: { "@context": "https://schema.org", "@graph": graph } };
}

export function safeJson(value: unknown) {
  return JSON.stringify(value).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
}
