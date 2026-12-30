// Contrôle hors ligne de /llms.txt : format llmstxt.org, périmètre et repli en cas de base indisponible.
// Aucune base, aucun réseau : `npm run llms:check`. La validité des liens publiés est contrôlée par le serveur (seo/llms/README.md).
import { buildLlmsTxt, llmsTxt } from "../server/llms";
import { PRIVATE_PAGES, SITE_URL } from "../shared/seo";

let failed = 0;
const check = (ok: boolean, label: string) => { console.log(`${ok ? "✓" : "✗"} ${label}`); if (!ok) failed++; };

const spaces = [
  { name: "Espace Signature - Pour les professionnel(le)s", slug: "espace-prestige" },
  { name: "Espace [Test] (essai)\nligne", slug: "espace-eclat" },
  { name: "Slug refusé", slug: "../admin" },
];
const text = buildLlmsTxt(spaces);
const lines = text.split("\n");
const links = lines.filter(line => line.startsWith("- "));

check(lines[0] === "# Maison Beaux Lieux" && lines.filter(line => line.startsWith("# ")).length === 1, "Un seul H1, en première ligne");
check(lines.filter(line => line.startsWith("> ")).length === 1, "Une présentation en citation");
check(lines.filter(line => line.startsWith("## ")).length === 5, "Cinq sections H2");
check(links.every(line => /^- \[[^\[\]()]+\]\(https:\/\/maisonbeauxlieux\.com(\/[a-z0-9/-]*)?\): \S.+$/.test(line)), "Liens absolus bien formés sur le domaine canonique");
check(links.length === 13 && new Set(links).size === links.length, "Nombre de liens attendu, sans doublon");
check(text.includes(`[Espace Signature](${SITE_URL}/espaces/espace-prestige)`), "Nom affiché de l’espace associé à son slug réel");
check(text.includes(`[Espace Test essai ligne](${SITE_URL}/espaces/espace-eclat)`) && !text.includes("admin"), "Nom assaini, slug invalide écarté");
check(Object.keys(PRIVATE_PAGES).every(path => !text.includes(`${SITE_URL}${path}`)) && !text.includes("/api/") && !text.includes("offre-lancement"), "Aucun écran privé, API ni offre temporaire");
check(!/€|\beuros?\b|\d{2}[ .]\d{2}[ .]\d{2}|@|<[a-z!]|utm_|\d+ ?h\b/i.test(text), "Aucun montant, téléphone, e-mail, horaire ni HTML");
check(text.split(/\s+/).length <= 1200 && text.endsWith("\n"), "Taille contenue, fin de ligne finale");
check(buildLlmsTxt([]).split("\n").filter(line => line.startsWith("- ")).length === 11, "Sans fiche : fichier complet et valide");

// Cache et repli : une lecture par heure au plus, dernière version valide conservée en cas d'échec.
let calls = 0;
const ok = async () => { calls++; return [spaces[0]]; };
const ko = async () => { calls++; throw new Error("base indisponible"); };
const first = await llmsTxt(ok, 1_000);
await llmsTxt(ok, 2_000);
check(calls === 1, "Seconde lecture servie par le cache");
const error = console.error;
console.error = () => {};
const stale = await llmsTxt(ko, 1_000 + 3_600_001);
console.error = error;
check(calls === 2 && stale === first, "Base indisponible : dernière version valide conservée");

if (failed) { console.error(`${failed} contrôle(s) en échec`); process.exit(1); }
console.log("llms.txt : contrôles réussis");
