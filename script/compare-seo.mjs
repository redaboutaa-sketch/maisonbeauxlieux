// Compare deux versions du site sur les mêmes données : node script/compare-seo.mjs <avant> <après> <sortie.md>
import { writeFileSync } from "node:fs";
const [before, after, out] = process.argv.slice(2);
const pick = (html, re) => (re.exec(html)?.[1] ?? "").replace(/&#39;|&#x27;/g, "’").replace(/&amp;/g, "&").trim();
async function read(origin, path) {
  const r = await fetch(origin + path, { redirect: "manual" }), html = await r.text(), body = html.split('<script id="page-state"')[0].replace(/^[\s\S]*<body[^>]*>/, "");
  const graph = JSON.parse(pick(html, /<script id="page-schema"[^>]*>([\s\S]*?)<\/script>/) || '{"@graph":[]}')["@graph"];
  return { statut: r.status, titre: pick(html, /<title>([\s\S]*?)<\/title>/), description: pick(html, /name="description" content="([^"]*)"/), canonique: pick(html, /rel="canonical" href="([^"]*)"/), robots: pick(html, /name="robots" content="([^"]*)"/),
    h1: pick(body, /<h1[^>]*>([\s\S]*?)<\/h1>/).replace(/<[^>]+>/g, ""), h1s: (body.match(/<h1/g) ?? []).length, mots: body.replace(/<(script|style|svg)[\s\S]*?<\/\1>/g, " ").replace(/<[^>]+>/g, " ").split(/\s+/).length,
    liens: new Set([...body.matchAll(/href="(\/[^"#?]*)/g)].map(m => m[1])).size, faq: graph.find(g => g["@type"] === "FAQPage")?.mainEntity.length ?? 0, schema: graph.flatMap(g => g["@type"]).sort() };
}
const locs = async o => [...(await (await fetch(o + "/sitemap.xml")).text()).matchAll(/<loc>https?:\/\/[^/]+([^<]*)<\/loc>/g)].map(m => m[1] || "/");
const [a, b] = await Promise.all([locs(before), locs(after)]);
const rows = [], changes = [];
for (const path of new Set([...a, ...b])) {
  const [x, y] = await Promise.all([read(before, path), read(after, path)]);
  for (const k of ["statut", "titre", "description", "canonique", "robots", "h1"]) if (x[k] !== y[k]) changes.push(`${path} · ${k} : « ${x[k]} » → « ${y[k]} »`);
  if (y.h1s !== 1) changes.push(`${path} · ${y.h1s} titres principaux`);
  const added = y.schema.filter(t => !x.schema.includes(t)), lost = x.schema.filter(t => !y.schema.includes(t));
  if (lost.length) changes.push(`${path} · données structurées retirées : ${lost}`);
  rows.push(`| ${path} | ${x.mots} → ${y.mots} | ${x.liens} → ${y.liens} | ${x.faq} → ${y.faq} | ${[...new Set(added)].join(", ") || "—"} |`);
}
const missing = a.filter(p => !b.includes(p));
writeFileSync(out, `# Référencement avant / après\n\nMême base de données des deux côtés. ${b.length} adresses dans le plan du site (${a.length} avant), ${missing.length} disparue(s).\n\n## Changements de titre, description, adresse canonique, indexation ou titre principal\n\n${changes.length ? changes.map(c => `- ${c}`).join("\n") : "Aucun."}\n\n## Contenu par page\n\n| Page | Mots | Pages liées | Questions-réponses | Données structurées ajoutées |\n|---|---|---|---|---|\n${rows.join("\n")}\n`);
console.log(`${rows.length} pages, ${missing.length} disparue(s), ${changes.length} changement(s)`); for (const c of changes) console.log(" -", c.slice(0, 260));
