// Recette « Visibilité et référencement » : PostgreSQL jetable, données synthétiques, aucun appel à Google.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { deflateRawSync } from "node:zlib";
import express from "express";
import { createServer } from "node:http";
import { eq } from "drizzle-orm";

if (!/^postgresql:\/\/maison_fixture@127\.0\.0\.1:\d+\/maison_support_fixture$/.test(process.env.DATABASE_URL ?? "") || process.env.NODE_ENV !== "test") throw new Error("Utiliser uniquement la base de test locale isolée.");
const { registerRoutes } = await import("../server/routes");
const { registerSeoRoutes, respondWithPage } = await import("../server/seo");
const { db } = await import("../server/db");
const S = await import("../shared/schema");
const { landingPages, landingSpaces, landingForTraining, landingPage } = await import("../shared/landing-pages");
const V = await import("../shared/visibility");
const { openingHours, pageSeo, PUBLIC_PAGES } = await import("../shared/seo");
const { readExport, unzip } = await import("../server/visibility/search-console");
const { measureRequest, measureRoutes } = await import("../shared/measurement");
const { preparedArticles } = await import("./seed-articles");
const app = express();
app.use(express.json({ limit: "10mb" }));
const server = createServer(app);
await registerRoutes(server, app);
registerSeoRoutes(app);
app.use("/{*path}", (req, res, next) => { respondWithPage(req, res, "<head><!--page-head--></head><!--page-body--><!--page-state-->", async () => ({ renderPage: (_url, queries) => ({ html: "corps", state: queries }) })).catch(next); });
await new Promise<void>(r => server.listen(0, "127.0.0.1", r));
const address = server.address(); assert.ok(address && typeof address === "object");
const origin = `http://127.0.0.1:${address.port}`;
const ok = (label: string) => console.log(`OK  ${label}`);
let cookie = "";
const call = async (path: string, method = "GET", body?: unknown, status = 200, auth = true) => {
  const r = await fetch(origin + path, { method, redirect: "manual", headers: { ...(auth && { cookie }), "Content-Type": "application/json", "X-Site-Request": "1" }, body: method === "GET" ? undefined : JSON.stringify(body ?? {}) });
  if (auth && r.headers.has("set-cookie")) cookie = r.headers.get("set-cookie")!.split(";")[0];
  const text = await r.text(); let data: any = text; try { data = JSON.parse(text); } catch { /* html */ }
  assert.equal(r.status, status, `${method} ${path}: ${data?.message ?? ""}`);
  return { data, text, headers: r.headers };
};
const A = "/api/admin/visibilite";

function zip(files: Record<string, string>) {
  const parts: Buffer[] = [], central: Buffer[] = []; let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const n = Buffer.from(name), raw = Buffer.from(text), data = deflateRawSync(raw);
    const l = Buffer.alloc(30); l.writeUInt32LE(0x04034b50, 0); l.writeUInt16LE(8, 8); l.writeUInt32LE(data.length, 18); l.writeUInt32LE(raw.length, 22); l.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(8, 10); c.writeUInt32LE(data.length, 20); c.writeUInt32LE(raw.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(offset, 42);
    parts.push(l, n, data); central.push(c, n); offset += 30 + n.length + data.length;
  }
  const dir = Buffer.concat(central), e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(Object.keys(files).length, 10); e.writeUInt32LE(dir.length, 12); e.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, dir, e]);
}

try {
  // ——— Contenus fixes ———
  const paths = landingPages.map(p => p.path);
  assert.equal(new Set(paths).size, 10);
  for (const key of ["title", "description", "h1", "intro"] as const) assert.equal(new Set(landingPages.map(p => p[key])).size, 10, `${key} distinct`);
  for (const p of landingPages) {
    assert.ok(p.title.length <= 70 && p.description.length >= 110 && p.description.length <= 170, `${p.path} longueurs ${p.title.length}/${p.description.length}`);
    assert.ok(p.related.every(r => paths.includes(r)) && !/\d+ ?€/.test(JSON.stringify(p)), `${p.path} : liens valides, aucun prix recopié`);
  }
  for (const slug of [...Object.keys(V.trainingSearchNames), "inconnue"]) assert.ok(landingPage(landingForTraining(slug)), slug);
  assert.deepEqual(openingHours(["Lun - Sam : 8h - 20h", "Dim : 9h - 18h", "Dim : sur RDV"]).map(h => [h.dayOfWeek.length, h.opens, h.closes]), [[6, "08:00", "20:00"], [1, "09:00", "18:00"]]);
  assert.equal(V.whatsappHref("06 12 34 56 78"), "https://wa.me/33612345678"); assert.equal(V.whatsappHref(""), null); assert.equal(V.whatsappHref("03.20.16.09.15"), null);
  assert.equal(V.googleProfileHref("javascript:alert(1)"), null);
  const articles = await preparedArticles();
  assert.equal(articles.length, 12);
  ok("Textes : 10 pages distinctes, longueurs, liens, horaires, WhatsApp, 12 brouillons valides");

  // ——— Jeu de données ———
  const room = async (name: string, slug: string, usageTypes: string[], equipment: string[]) => (await db.insert(S.spaces).values({ name, slug, description: "Espace de test.", surface: 12, capacity: "5", hourlyPrice: "12", halfDayPrice: "39", dayPrice: "69", equipment, usageTypes }).returning())[0];
  await room("Espace Ongles - test", "ongles", ["Onglerie"], ["Point d'eau"]);
  await room("Espace Soins - test", "soins", ["Soins du corps", "Soins visages"], ["Banc de massage", "Head Spa"]);
  const [training] = await db.insert(S.trainings).values({ title: "Pose gel + capsules", slug: "pose-gel-capsules", description: "Formation de test.", duration: "21 heures", audience: "Tout public", price: "750", program: ["Hygiène"] }).returning();
  await db.insert(S.siteContent).values([{ section: "images", key: "section-cabin", value: "data:image/jpeg;base64,AAAA" }, { section: "contact", key: "hours_weekday", value: "Lun - Sam : 8h - 20h" }]);
  const mail = `direction-${randomUUID()}@example.test`;
  await call("/api/auth/register", "POST", { firstName: "Dir", lastName: "Test", email: mail, password: "motdepasse-test" }, 200).catch(() => call("/api/auth/login", "POST", { email: mail, password: "motdepasse-test" }));
  await call(`${A}/pages`, "GET", undefined, 403);
  await call(`${A}/pages`, "GET", undefined, 401, false);
  await db.update(S.users).set({ role: "admin" }).where(eq(S.users.email, mail));
  ok("Accès : anonyme 401, client 403");

  // ——— Rendu, sitemap, indexabilité ———
  const spaces = await db.select().from(S.spaces);
  const matching = landingPages.filter(p => landingSpaces(p, spaces).length);
  let sitemap = (await call("/sitemap.xml")).text;
  for (const p of landingPages) {
    const html = (await call(p.path)).text, has = matching.includes(p);
    assert.equal(sitemap.includes(`${p.path}<`), has, p.path);
    assert.ok(html.includes(`content="${has ? "index, follow" : "noindex, nofollow"}"`), p.path);
  }
  assert.ok(matching.length > 0 && matching.length < 10 && !sitemap.includes("/conseils"));
  const home = (await call("/")).text;
  assert.ok(!home.includes("data:image") && home.includes('"openingHoursSpecification"') && home.includes("Faches-Thumesnil"));
  assert.ok((await call("/conseils")).text.includes("noindex"));
  await call("/conseils/inexistant", "GET", undefined, 404);
  const alias = await call("/formations/onglerie?x=1", "GET", undefined, 301);
  assert.equal(alias.headers.get("location"), "/formations/pose-gel-capsules?x=1");
  await call("/formations/maderotherapie", "GET", undefined, 404);
  assert.ok((await fetch(origin + "/", { headers: { "accept-encoding": "br" } })).headers.get("content-encoding") === "br");
  await call("/offre-lancement");
  await db.insert(S.siteContent).values({ section: "navigation", key: "offre_lancement", value: "masquee" });
  assert.equal((await call("/offre-lancement", "GET", undefined, 302)).headers.get("location"), "/tarifs");
  ok("Rendu : sitemap, noindex sans espace adapté, 404, adresses courtes 301, compression, base64 retiré, offre masquée");

  // ——— Offre 2027 : jamais visible en préparation ———
  const O = "/api/admin/offer", offerText = async (path: string) => (await call(path)).text;
  const { defaultOffer, publicOffer } = await import("../shared/offer");
  await call(O, "GET", undefined, 401, false);
  assert.equal((await call(O)).data.settings.enabled, false); assert.equal((await call("/api/offer", "GET", undefined, 200, false)).data, null);
  const draft = { ...defaultOffer, conditions: "Condition confidentielle en préparation", trainings: ["pose-gel-capsules"] };
  await call(O, "PUT", draft);
  assert.ok(!(await offerText("/")).includes("Condition confidentielle") && !JSON.stringify((await call("/api/content", "GET", undefined, 200, false)).data).includes("confidentielle"));
  await call(O, "PUT", { ...draft, enabled: true }, 400);
  const day = (n: number) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
  const full = { ...draft, startDate: day(-2), endDate: day(30), scope: "poste" as const, enabled: true };
  await call(O, "PUT", { ...full, trainings: ["inconnue"] }, 400);
  await call(O, "PUT", { ...full, endDate: day(-5) }, 400);
  await call(O, "PUT", { ...full, startDate: "2027-02-31" }, 400);
  await call(O, "PUT", full);
  const live = (await call("/api/offer", "GET", undefined, 200, false)).data;
  assert.equal(live.hours, 20); assert.ok(live.conditions.some((c: string) => c.includes("CPF ne sont pas")) && live.conditions.some((c: string) => c.includes("un poste")));
  // Le rendu est simulé ici : seules les données transmises à la page sont contrôlées (affichage : navigateur).
  assert.ok((await offerText("/")).includes('"hours":20'));
  await call(O, "PUT", { ...full, hours: 12, cpf: true });
  assert.ok((await offerText("/")).includes('"hours":12'));
  assert.equal(publicOffer(full, day(40), [{ slug: "pose-gel-capsules", title: "x" }]), null, "Offre terminée : masquée sans intervention");
  await call("/api/admin/content", "PUT", { section: "offre", key: "formation_2027", value: "{}" }, 400);
  const F = "/api/offer/fenetre", site = { "Content-Type": "application/json", "X-Site-Request": "1" }, hit = (action: string, headers: Record<string, string> = site) => fetch(origin + F, { method: "POST", headers, body: JSON.stringify({ action }) }).then(r => r.status);
  await call(O, "PUT", full); const popup = (await call("/api/offer")).data.popupContent;
  assert.deepEqual([popup.href, popup.image, popup.note], ["/formations", "/images/lieu-equilibre.webp", "20 h à utiliser dans un délai d’un mois."]);
  assert.deepEqual(await Promise.all(["views", "views", "views", "clicks", "autre"].map(a => hit(a))), [204, 204, 204, 204, 400]); assert.equal(await hit("views", { "Content-Type": "application/json" }), 400);
  assert.deepEqual([(await call(O)).data.counts.views, (await call(O)).data.counts.clicks], [3, 1]);
  for (let i = 0; i < 17; i++) assert.equal(await hit("views"), 204); assert.equal(await hit("views"), 429);
  assert.ok(!JSON.stringify((await call("/api/content", "GET", undefined, 200, false)).data).includes("fenetre_compteurs"));
  for (const patch of [{ href: "https://site.test" }, { href: "//site.test" }, { image: "https://site.test/a.jpg" }, { button: "" }]) await call(O, "PUT", { ...full, popupContent: { ...popup, ...patch } }, 400);
  await call(`${O}/photo`, "POST", { imageData: "data:image/png;base64,iVBORw0KGgo=" }, 401, false); await call(`${O}/photo`, "POST", { imageData: "data:image/png;base64,PHN2Zz4=" }, 415);
  const { image } = (await call(`${O}/photo`, "POST", { imageData: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==" })).data;
  await call(O, "PUT", { ...full, popupContent: { ...popup, image } }); assert.equal((await call("/api/offer")).data.popupContent.image, image); assert.equal((await fetch(origin + image)).status, 200);
  assert.equal((await import("../shared/offer")).readOffer('{"hours":20}').popupContent.href, "/formations", "réglages déjà enregistrés : fenêtre par défaut");
  await call(O, "PUT", { ...full, enabled: false });
  assert.equal((await call("/api/offer", "GET", undefined, 200, false)).data, null); assert.ok(!(await offerText("/")).includes("Offre exclusive 2027"));
  assert.ok((await offerText("/lancez-votre-activite-beaute")).includes("index, follow") && (await call("/sitemap.xml")).text.includes("/lancez-votre-activite-beaute<"));
  ok("Offre 2027 : préparation invisible, activation refusée sans formation, dates ni étendue, bandeau et accueil, heures modifiables, fin automatique, réservée à la direction");

  // ——— Lot 2 : brouillons de formations et parcours ongulaire ———
  const T = "/api/admin/trainings", P = "/api/admin/parcours", page = "/formation-prothesiste-ongulaire-lille";
  await call(T, "GET", undefined, 401, false); await call(T, "POST", { title: "Test", slug: "test" }, 401, false); await call(P, "GET", undefined, 401, false);
  const draftTraining = (await call(T, "POST", { title: "Lash Lift coréen", slug: "lash-lift-coreen" }, 201)).data;
  assert.equal(draftTraining.isActive, false);
  await call(T, "POST", { title: "Doublon", slug: "lash-lift-coreen" }, 409); await call(T, "POST", { title: "Alias", slug: "onglerie" }, 409);
  const fiche = { heading: "", objectives: "Objectif confidentiel", prerequisites: "", methods: "", evaluation: "", access: "", accessibility: "", materials: "Mallette", trainer: "Présentation", faq: [], published: true };
  await call(`${A}/formations/${draftTraining.id}`, "PUT", fiche);
  await call(`${A}/formations/${draftTraining.id}/programme`, "POST", { name: "p.pdf", data: Buffer.from("%PDF-1.4 test").toString("base64") });
  const pdf = (await call(`${A}/formations`)).data.find((t: any) => t.id === draftTraining.id).program.id;
  assert.equal((await call(`/api/seo/formations/${draftTraining.id}`)).data, null); await call(`/media/programmes/${pdf}.pdf`, "GET", undefined, 404);
  await call("/formations/lash-lift-coreen", "GET", undefined, 404); await call("/api/trainings/lash-lift-coreen", "GET", undefined, 404);
  for (const path of ["/sitemap.xml", "/api/trainings", "/api/navigation", "/mcp-context.json", "/formations"]) assert.ok(!(await call(path)).text.includes("lash-lift-coreen"), path);
  await call(`${T}/${draftTraining.id}/publication`, "PUT", { active: true }, 400);
  await call(`${T}/${draftTraining.id}`, "PUT", { title: "Lash Lift coréen", description: "Description de test suffisamment longue pour être publiée.", duration: "7 heures", audience: "Tout public", price: "100", program: ["Hygiène"] });
  await call(`${T}/${draftTraining.id}/publication`, "PUT", { active: true });
  assert.equal((await call(`/api/seo/formations/${draftTraining.id}`)).data.materials, "Mallette"); await call(`/media/programmes/${pdf}.pdf`);
  assert.ok((await call("/sitemap.xml")).text.includes("/formations/lash-lift-coreen<"));
  const start = new Date(Date.now() + 9 * 864e5);
  const [session] = await db.insert(S.agendaSessions).values({ id: randomUUID(), trainingId: draftTraining.id, capacity: 4, slots: [], firstAt: start, lastAt: start, location: "Test", status: "published" } as any).returning();
  await call(`${T}/${draftTraining.id}/publication`, "PUT", { active: false }, 409);
  await db.delete(S.agendaSessions).where(eq(S.agendaSessions.id, session.id));
  await call(`${T}/${draftTraining.id}/publication`, "PUT", { active: false }); await call("/formations/lash-lift-coreen", "GET", undefined, 404);
  const parcours = (await call(P)).data; assert.equal(parcours.levels[2].name, "Expertise"); assert.equal(parcours.published, false);
  assert.equal((await call(page, "GET", undefined, 302)).headers.get("location"), "/formations?categorie=onglerie"); assert.ok(!(await call("/sitemap.xml")).text.includes(page));
  await call(P, "PUT", { ...parcours, note: "Note confidentielle" }); assert.ok(!(await call("/")).text.includes("Note confidentielle") && !(await call("/api/content")).text.includes("confidentielle")); assert.equal((await call("/api/parcours")).data, null);
  await call(P, "PUT", { ...parcours, published: true }, 400);
  const full3 = { ...parcours, published: true, levels: parcours.levels.map((l: any, i: number) => ({ ...l, duration: "7 heures", price: "100", skills: ["Hygiène"], kit: "Non compris", prerequisites: "Aucun", training: i ? "" : "pose-gel-capsules" })) };
  await call(P, "PUT", { ...full3, levels: full3.levels.map((l: any) => ({ ...l, training: "lash-lift-coreen" })) }, 400);
  await call(P, "PUT", full3);
  const shown3 = (await call("/api/parcours", "GET", undefined, 200, false)).data.levels;
  assert.deepEqual([shown3[0].duration, shown3[0].prices, shown3[1].prices], ["21 heures", ["750.00"], ["100"]], "le catalogue fait foi pour une formation liée");
  assert.ok((await call(page)).text.includes("index, follow") && (await call("/sitemap.xml")).text.includes(`${page}<`));
  await call("/api/admin/content", "PUT", { section: "parcours", key: "onglerie", value: "{}" }, 400);
  await call(P, "PUT", { ...full3, published: false }); assert.ok((await call("/reconversion-esthetique-lille")).text.includes("index, follow"));
  await db.delete(S.seoTrainingDetails).where(eq(S.seoTrainingDetails.trainingId, draftTraining.id)); await db.delete(S.seoFiles).where(eq(S.seoFiles.trainingId, draftTraining.id)); await db.delete(S.trainings).where(eq(S.trainings.id, draftTraining.id));
  ok("Formations : brouillons, fiches et PDF invisibles avant publication, retrait refusé si une session est publiée ; parcours complet exigé, prix du catalogue");

  // ——— Pages et redirections ———
  const edit = { path: "/espaces", title: "Titre <choisi> & testé", description: "Description choisie par la direction pour ce test.", intro: "", indexable: true, keywords: ["cabine lille"] };
  await call(`${A}/pages`, "PUT", edit);
  assert.ok((await call("/espaces")).text.includes("<title>Titre &lt;choisi&gt; &amp; testé</title>"));
  await call(`${A}/pages`, "PUT", { ...edit, indexable: false });
  assert.ok((await call("/espaces")).text.includes("noindex") && !(await call("/sitemap.xml")).text.includes("com/espaces<"));
  await call(`${A}/pages`, "PUT", { ...edit, path: "/", indexable: false }, 400);
  await call(`${A}/pages`, "PUT", { ...edit, path: "/inexistante" }, 404);
  await call(`${A}/redirections`, "POST", { fromPath: "/ancienne", toPath: "/tarifs" });
  assert.equal((await call("/ancienne", "GET", undefined, 301)).headers.get("location"), "/tarifs");
  await call(`${A}/redirections`, "POST", { fromPath: "/ancienne", toPath: "/contact" }, 409);
  for (const [fromPath, toPath] of [["/tarifs", "/contact"], ["/admin", "/tarifs"], ["/x", "/inexistante"], ["/x", "/ancienne"], ["/x", "//site.test"], ["/api/content", "/tarifs"]]) await call(`${A}/redirections`, "POST", { fromPath, toPath }, 400);
  ok("Pages et redirections : textes échappés, indexabilité, boucles et cibles externes refusées");

  // ——— Articles ———
  const { id } = (await call(`${A}/articles`, "POST", articles[0])).data;
  await call(`/conseils/${articles[0].slug}`, "GET", undefined, 404);
  await call(`/api/seo/articles/${articles[0].slug}`, "GET", undefined, 404, false);
  await call(`${A}/articles`, "POST", { ...articles[1], body: "court", status: "published" }, 400);
  await call(`${A}/articles/${id}`, "PUT", { ...articles[0], status: "published" });
  assert.ok((await call(`/conseils/${articles[0].slug}`)).text.includes('"Article"') && (await call("/sitemap.xml")).text.includes(`/conseils/${articles[0].slug}<`));
  await call(`${A}/articles/${id}`, "DELETE", undefined, 400);
  await call(`${A}/articles/${id}`, "PUT", { ...articles[0], slug: "nouvelle-adresse", status: "published" });
  assert.equal((await call(`/conseils/${articles[0].slug}`, "GET", undefined, 301)).headers.get("location"), "/conseils/nouvelle-adresse");
  ok("Articles : brouillon invisible, publication, changement d’adresse redirigé");

  // ——— Fiches formation ———
  const details = { heading: "", objectives: "Objectif validé.", prerequisites: "", methods: "", evaluation: "", access: "", accessibility: "", faq: [{ question: "Question de test ?", answer: "Réponse de test." }], published: false };
  await call(`${A}/formations/${training.id}/programme`, "POST", { name: "faux.pdf", data: Buffer.from("<html>").toString("base64") }, 415);
  await call(`${A}/formations/${training.id}/programme`, "POST", { name: "programme.pdf", data: Buffer.from("%PDF-1.4 test").toString("base64") });
  await call(`${A}/formations/${training.id}`, "PUT", details);
  const [row] = await db.select().from(S.seoTrainingDetails);
  assert.equal((await call(`/api/seo/formations/${training.id}`)).data, null);
  await call(`/media/programmes/${row.programFileId}.pdf`, "GET", undefined, 404);
  await call(`${A}/formations/${training.id}`, "PUT", { ...details, published: true });
  assert.equal((await call(`/api/seo/formations/${training.id}`)).data.programUrl, `/media/programmes/${row.programFileId}.pdf`);
  assert.equal((await call(`/media/programmes/${row.programFileId}.pdf`)).headers.get("content-type"), "application/pdf");
  assert.ok((await call(`/formations/pose-gel-capsules`)).text.includes("Question de test ?"));
  await call(`${A}/formations/999999`, "PUT", details, 404);
  ok("Fiches formation : invisibles avant validation, PDF contrôlé par son contenu");

  // ——— Search Console ———
  const none = (await call(`${A}/performances?periode=28`)).data;
  assert.ok(none.current === null && none.breakdown === null && none.poles.length === 0 && none.months[0].goal === 120 && none.months[0].clicks === null);
  const days = Array.from({ length: 14 }, (_, i) => new Date(Date.UTC(2027, 0, 1 + i)).toISOString().slice(0, 10));
  const file = zip({
    "Graphique.csv": "\uFEFFDate,Clics,Impressions,CTR,Position\n" + days.map((d, i) => `${d},${i < 7 ? 1 : 3},10,"10 %",${i < 7 ? 20 : 10}`).join("\n"),
    "Requêtes.csv": 'Requêtes les plus fréquentes,Clics,Impressions,CTR,Position\n"cabine, lille",0,"1,806",0%,"10,89"\n',
    "Pages.csv": "Pages les plus populaires,Clics,Impressions,CTR,Position\nhttps://maisonbeauxlieux.com/formations/head-spa,4,20,20%,5\nhttps://maisonbeauxlieux.com/coworking-beaute-lille,6,30,20%,8\n",
    "Appareils.csv": "Appareil,Clics,Impressions,CTR,Position\nMobile,18,90,20%,9\nOrdinateur,10,50,20%,11\n", "Pays.csv": "Pays,Clics,Impressions,CTR,Position\nFrance,28,140,20%,10\n",
  });
  const sent = (await call(`${A}/releves`, "POST", { name: "export.zip", data: file.toString("base64") })).data;
  assert.deepEqual(sent, { start: "2027-01-01", end: "2027-01-14", rows: 19 });
  const p7 = (await call(`${A}/performances?periode=7`)).data;
  assert.deepEqual([p7.current.clicks, p7.previous.clicks, p7.current.position, p7.previous.position, p7.breakdown.exact], [21, 7, 10, 20, false]);
  assert.deepEqual(p7.queries[0], { key: "cabine, lille", clicks: 0, impressions: 1806, position: 10.89 });
  assert.deepEqual(p7.poles.map((p: any) => p.clicks), [4, 6, 0]);
  assert.deepEqual(p7.months.find((m: any) => m.month === "2027-01"), { month: "2027-01", goal: 120, clicks: 28, days: 14, daysInMonth: 31 });
  await call(`${A}/releves`, "POST", { name: "export.zip", data: file.toString("base64") });
  assert.equal((await call(`${A}/performances?periode=7`)).data.current.clicks, 21, "un second import n’additionne pas");
  await call(`${A}/objectifs`, "PUT", { month: "2027-01", clicks: 150 });
  assert.equal((await call(`${A}/performances?periode=90`)).data.months[0].goal, 150);
  await call(`${A}/releves`, "POST", { name: "x.csv", data: Buffer.from("a,b\n1,2").toString("base64") }, 400);
  await call(`${A}/releves`, "POST", { name: "p.csv", data: Buffer.from("Pages,Clics,Impressions\nhttps://a.test/,1,2").toString("base64") }, 400);
  await call(`${A}/synchroniser`, "POST", {}, 409);
  await call(`${A}/performances?periode=12`, "GET", undefined, 400);
  // ——— Suivi, liens, assistants IA ———
  assert.equal(p7.movement, null); assert.ok(p7.silent.length > 0 && !p7.silent.some((p: any) => p.path === "/coworking-beaute-lille"));
  assert.equal(V.assistantOf("https://chatgpt.com/c/1", null), "chatgpt"); assert.equal(V.assistantOf(undefined, "chatgpt.com"), "chatgpt");
  assert.equal(V.assistantOf("https://www.google.com/", null), undefined); assert.equal(V.assistantOf("https://chatgpt.com.exemple.test/", null), undefined);
  for (const agent of ["Mozilla/5.0", "Mozilla/5.0", "Googlebot"]) await fetch(origin + "/tarifs?x=1", { headers: { referer: "https://www.perplexity.ai/search", "user-agent": agent } });
  await new Promise(r => setTimeout(r, 200));
  await call(`${A}/citations`, "POST", { observedOn: "2027-01-10", assistant: "claude", question: "Où louer une cabine près de Lille ?", result: "cited", note: "" });
  await call(`${A}/citations`, "POST", { observedOn: "2027-01-10", assistant: "inconnu", question: "Question de test", result: "cited", note: "" }, 400);
  let follow = (await call(`${A}/suivi?periode=7`)).data;
  assert.deepEqual([follow.visits.rows, follow.visits.pages], [[{ assistant: "perplexity", visits: 2 }], [{ path: "/tarifs", visits: 2 }]]);
  assert.deepEqual([follow.citations.length, follow.citations[0].result, follow.articles.length], [1, "cited", 1]);
  await call(`${A}/citations/${follow.citations[0].id}`, "DELETE");
  assert.equal((await call(`${A}/suivi?periode=7`)).data.citations.length, 0);
  const report = (await call(`${A}/liens`, "POST")).data; assert.ok(report.pages > 10 && report.links > 5);
  await call(`${A}/suivi?periode=7`, "GET", undefined, 401, false); await call(`${A}/liens`, "POST", {}, 401, false);
  const menu = (await call("/api/navigation")).data; assert.deepEqual([menu.spaces.length, menu.trainings.length], [2, 1]);
  for (const route of Object.keys(measureRoutes)) assert.ok(measureRequest.safeParse({ name: "page_view", route, session: 1_800_000_000 }).success, `Mesure acceptée : ${route}`);
  ok("Suivi : pages sans clic, liens, visites d’assistants sans robot, relevés manuels séparés, menu, mesure de toutes les pages");
  assert.throws(() => unzip(Buffer.from("PK\u0003\u0004pas un zip")));
  assert.throws(() => readExport("bombe.zip", zip({ "Pages.csv": "a".repeat(21 * 1024 * 1024) })));
  const list = (await call(`${A}/releves`)).data;
  for (const i of list) await call(`${A}/releves/${i.id}`, "DELETE");
  assert.equal((await db.select().from(S.seoMetrics)).length, 0);
  ok("Search Console : ZIP français, période, comparaison, pôles, objectifs, aucune donnée inventée");
  assert.ok(Object.keys(PUBLIC_PAGES).every(p => pageSeo(p).exists));
  console.log("Visibilité : tous les contrôles sont passés.");
} finally { server.close(); await db.$client.end(); }
process.exit(0);
