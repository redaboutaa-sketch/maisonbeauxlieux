// /llms.txt (proposition de format https://llmstxt.org/) : présentation du site et sélection de pages publiques.
// Complément documentaire : ni facteur de classement, ni garantie de citation. Sources et entretien : seo/llms/.
//
// Le texte est éditorial et fixe. Seule la liste des fiches espaces vient de la base, par la même lecture que le
// sitemap (espaces actifs) : les noms affichés et les slugs sont gérés dans l'administration et ne se déduisent pas
// l'un de l'autre. Aucun prix, horaire, capacité, session ni coordonnée n'est recopié.
import { SITE_URL } from "../shared/seo";
import { shortSpaceName } from "../shared/agenda";
import { trainingCategories } from "../shared/training-categories";

type SpaceRef = { name: string; slug: string };

const link = (title: string, path: string, description: string) => `- [${title}](${SITE_URL}${path}): ${description}`;
// Un nom saisi dans l'administration ne doit pas pouvoir casser la syntaxe d'un lien Markdown.
const plain = (value: string) => value.replace(/[\[\]()\r\n]+/g, " ").replace(/\s+/g, " ").trim();

export function buildLlmsTxt(spaces: SpaceRef[]): string {
  const fiches = spaces
    .filter(space => /^[a-z0-9-]{1,100}$/.test(space.slug) && plain(shortSpaceName(space.name)))
    .map(space => ({ title: plain(shortSpaceName(space.name)), slug: space.slug }))
    .sort((a, b) => a.title.localeCompare(b.title, "fr"));
  return [
    "# Maison Beaux Lieux",
    "",
    "> Maison Beaux Lieux est un lieu situé à Vendeville, près de Lille, qui loue des espaces équipés aux professionnels de la beauté et du bien-être et propose des formations esthétiques.",
    "",
    "La location d’espaces et les formations sont deux offres distinctes. Les tarifs, équipements, usages, programmes, sessions et horaires sont publiés sur les pages liées et ne sont pas recopiés ici. Une demande de location ou d’inscription est soumise à la confirmation de l’équipe.",
    "",
    "Pour les formations, le site indique que le certificat Qualiopi affiché a pour titulaire TECH FORMATION NORD, au titre des actions de formation. Un financement n’est pas automatique : il se confirme avec l’équipe pour la formation et la situation concernées.",
    "",
    "## Ressources principales",
    "",
    link("Accueil", "/", "présentation du lieu, de la location d’espaces et des formations."),
    link("À propos", "/a-propos", "histoire, mission et valeurs de Maison Beaux Lieux."),
    link("Témoignages", "/temoignages", "avis publiés après une formation ou une location d’espace."),
    "",
    "## Location d’espaces",
    "",
    link("Espaces", "/espaces", "liste des espaces à louer, avec leur surface et l’accès à chaque fiche."),
    ...fiches.map(fiche => link(fiche.title, `/espaces/${fiche.slug}`, "fiche de l’espace : surface, équipements, usages et tarifs.")),
    link("Tarifs", "/tarifs", "grille tarifaire en vigueur des espaces et prix des formations. Les tarifs horaires des espaces sont affichés hors taxes avec leur équivalent TTC ; demi-journées, journées et forfaits d’heures sont affichés TTC."),
    "",
    "## Formations",
    "",
    link("Formations", "/formations", `catalogue des formations esthétiques, avec l’accès au programme de chacune. Catégories : ${Object.values(trainingCategories).join(", ")}.`),
    link("Calendrier des formations", "/calendrier", "prochaines sessions publiées et leur disponibilité."),
    link("Reconversion esthétique", "/reconversion-esthetique-lille", "étapes d’une reconversion : spécialité, obligations, financement, formation et installation."),
    "",
    "## Informations pratiques",
    "",
    link("Lancez votre activité beauté", "/lancez-votre-activite-beaute", "accompagnement au développement de l’entreprise : coworking, formation et marketing digital."),
    link("Contact", "/contact", "coordonnées, demande de visite et questions sur une location ou une formation."),
    "",
    "## Informations légales",
    "",
    link("Confidentialité", "/confidentialite", "traitement des demandes et des messages, et exercice des droits."),
    "",
  ].join("\n");
}

// Une lecture de la base par heure au plus, jamais à chaque requête. En cas d'échec, la dernière version valide
// est conservée ; sans version antérieure, le fichier est servi sans les fiches (jamais vide, jamais en erreur).
const TTL_MS = 60 * 60 * 1000;
let cached: { text: string; at: number } | undefined;
let pending: Promise<string> | undefined;

export function llmsTxt(loadSpaces: () => Promise<SpaceRef[]>, now = Date.now()): Promise<string> {
  if (cached && now - cached.at < TTL_MS) return Promise.resolve(cached.text);
  pending ??= loadSpaces()
    .then(spaces => {
      cached = { text: buildLlmsTxt(spaces), at: now };
      return cached.text;
    })
    .catch(error => {
      console.error("[llms.txt] espaces illisibles, dernière version conservée", error instanceof Error ? error.message : error);
      return cached?.text ?? buildLlmsTxt([]);
    })
    .finally(() => { pending = undefined; });
  return pending;
}
