// Recette « Avis Google » : PostgreSQL jetable, réponses de Google simulées, aucun appel réseau ni e-mail réel.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createServer } from "node:http";
import express from "express";
import { eq } from "drizzle-orm";
if (!/^postgresql:\/\/maison_fixture@127\.0\.0\.1:\d+\/maison_support_fixture$/.test(process.env.DATABASE_URL ?? "") || process.env.NODE_ENV !== "test" || process.env.SMTP_HOST || !process.env.MAISON_FIXTURE_DIR) throw new Error("Base de test isolée obligatoire.");
for (const k of ["GOOGLE_PLACES_API_KEY", "GOOGLE_REVIEWS_SOURCE", "GOOGLE_BUSINESS_CREDENTIALS_FILE", "GOOGLE_BUSINESS_LOCATION", "GOOGLE_REVIEW_REQUESTS_MODE", "GOOGLE_PLACES_MONTHLY_CAP"]) delete process.env[k];
const { registerRoutes } = await import("../server/routes");
const { respondWithPage } = await import("../server/seo");
const { db } = await import("../server/db");
const S = await import("../shared/schema");
const G = await import("../shared/google-reviews");
const sources = await import("../server/google-reviews/sources");
const service = await import("../server/google-reviews/service");
const requests = await import("../server/google-reviews/requests");
const app = express(); app.set("trust proxy", true); app.use(express.json());
const server = createServer(app); await registerRoutes(server, app);
app.use("/{*path}", (req, res, next) => { respondWithPage(req, res, "<head><!--page-head--></head><!--page-body--><!--page-state-->", async () => ({ renderPage: (_u, queries) => ({ html: "corps", state: queries }) })).catch(next); });
await new Promise<void>(r => server.listen(0, "127.0.0.1", r));
const address = server.address(); assert.ok(address && typeof address === "object");
const origin = `http://127.0.0.1:${address.port}`, A = "/api/admin/visibilite/avis-google";
let cookie = "", ip = 0;
const call = async (path: string, method = "GET", body?: unknown, status = 200, auth = true) => {
  const r = await fetch(origin + path, { method, redirect: "manual", headers: { ...(auth && { cookie }), "Content-Type": "application/json", "X-Forwarded-For": `10.0.${ip >> 8}.${ip++ % 255}`, "X-Site-Request": "1" }, body: method === "GET" ? undefined : JSON.stringify(body ?? {}) });
  if (auth && r.headers.has("set-cookie")) cookie = r.headers.get("set-cookie")!.split(";")[0];
  const bytes = Buffer.from(await r.arrayBuffer()), text = bytes.toString(); let data: any = text; try { data = JSON.parse(text); } catch { /* html */ }
  assert.equal(r.status, status, `${method} ${path}: ${data?.message ?? text.slice(0, 200)}`);
  return { data, text, bytes, headers: r.headers };
};
const ok = (label: string) => console.log(`OK  ${label}`);
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
let calls: { url: string; init: any }[] = [], answer: () => Response | Promise<Response> = () => { throw new Error("réseau interdit"); };
sources.useTestHttp((async (url: any, init: any) => { calls.push({ url: String(url), init }); return answer(); }) as typeof fetch);
const long = "Un très long commentaire. ".repeat(40).trim(), secret = "cle-secrete-de-test";
const place = (extra = {}) => ({ id: G.DEFAULT_PLACE_ID, rating: 4.6, userRatingCount: 137, googleMapsUri: "https://maps.google.com/?cid=1", googleMapsLinks: { writeAReviewUri: "https://search.google.com/local/writereview?placeid=x", reviewsUri: "https://www.google.com/maps/place//data=x", placeUri: "javascript:alert(1)" },
  reviews: [1, 2, 3, 4, 5].map(n => ({ name: `places/x/reviews/${n}`, rating: n, publishTime: `2026-12-0${n}T10:00:00Z`, ...(n < 5 && { originalText: { text: n === 1 ? long : `Original ${n}`, languageCode: "nl" }, text: { text: `Traduit ${n}` } }), authorAttribution: { displayName: `Synthétique ${n}`, uri: "https://www.google.com/maps/contrib/1", photoUri: n === 3 ? "https://evil.example/x.png" : "https://lh3.googleusercontent.com/a/x=s128" }, ...(n !== 4 && { visitDate: { year: 2026, month: 11 } }), googleMapsUri: "https://www.google.com/maps/reviews/x", flagContentUri: "https://www.google.com/local/review/rap/report?x" })), ...extra });
try {
  // ——— Sans connexion ———
  let config = (await call("/api/avis-google/config")).data as import("../shared/google-reviews").GoogleReviewsConfig;
  assert.equal(config.source, null); assert.ok(config.links.write.endsWith(`writereview?placeid=${G.DEFAULT_PLACE_ID}`) && config.links.profile.includes(G.DEFAULT_PLACE_ID));
  assert.deepEqual((await call("/api/avis-google")).data, { data: null }); assert.equal(calls.length, 0);
  const home = (await call("/")).text;
  assert.ok(home.includes('"hasMap":"https://www.google.com/maps/') && !/AggregateRating|"@type":"Review"/.test(home));
  ok("Sans accès Google : liens officiels, aucun avis, aucun appel ; hasMap présent, aucun balisage de note");

  // ——— Droits ———
  for (const [m, p] of [["GET", ""], ["POST", "/verifier"], ["PUT", ""], ["GET", "/qr?format=png"]] as const) await call(A + p, m, {}, 401, false);
  const mail = `direction-${randomUUID()}@example.test`;
  await call("/api/auth/register", "POST", { firstName: "Dir", lastName: "Test", email: mail, password: "motdepasse-test" });
  for (const [m, p] of [["GET", ""], ["POST", "/verifier"], ["PUT", ""], ["GET", "/qr?format=png"]] as const) await call(A + p, m, {}, 403);
  await db.update(S.users).set({ role: "admin" }).where(eq(S.users.email, mail));
  assert.equal((await call(A)).data.state, "missing");
  ok("Administration : anonyme 401, client 403, direction acceptée");

  // ——— QR code ———
  const png = await call(`${A}/qr?format=png`), svg = await call(`${A}/qr?format=svg`);
  assert.equal(png.bytes.subarray(1, 4).toString(), "PNG"); assert.match(svg.text, /<svg/); assert.match(png.headers.get("content-disposition")!, /avis-google-maison-beaux-lieux\.png/);
  await call(`${A}/qr?format=exe`, "GET", undefined, 400);
  await writeFile(join(process.env.MAISON_FIXTURE_DIR!, "qr.png"), png.bytes); if (process.env.QR_OUT) { await writeFile(`${process.env.QR_OUT}.png`, png.bytes); await writeFile(`${process.env.QR_OUT}.svg`, svg.bytes); }
  ok("QR code PNG et SVG");

  // ——— Places ———
  process.env.GOOGLE_PLACES_API_KEY = secret; answer = () => reply(place());
  await call(A); assert.equal(calls.length, 0, "ouvrir l'administration ne consomme rien");
  const found = (await call("/api/avis-google")), d = found.data.data as import("../shared/google-reviews").GoogleReviewsData;
  assert.equal(d.rating, 4.6); assert.equal(d.count, 137); assert.equal(d.reviews.length, 5); assert.equal(d.order, "relevance");
  assert.deepEqual(d.reviews.map(r => r.rating), [1, 2, 3, 4, 5], "aucun tri ni filtre par note");
  assert.equal(d.reviews[0].text, long); assert.equal(d.reviews[1].text, "Original 2"); assert.equal(d.reviews[4].text, ""); assert.equal(d.reviews[0].visit, "2026-11"); assert.equal(d.reviews[3].visit, null); assert.equal(d.reviews[2].photo, null);
  assert.ok(d.reviews[0].photo!.startsWith("/api/avis-google/photo?u=")); assert.match(found.headers.get("cache-control")!, /no-store/);
  assert.equal(found.data.links.all, "https://www.google.com/maps/place//data=x"); assert.ok(!found.text.includes(secret) && !found.text.includes("javascript:"));
  assert.equal(calls[0].init.headers["X-Goog-Api-Key"], secret); assert.ok(!calls[0].url.includes(secret));
  const page = (await call("/")).text; assert.equal(calls.length, 1, "le rendu ne déclenche aucun appel"); assert.ok(!page.includes("Synthétique") && !page.includes(secret));
  answer = () => reply(place({ userRatingCount: 500, reviews: place().reviews.slice(0, 2) }));
  const next = (await call("/api/avis-google")).data.data; assert.equal(next.count, 500); assert.equal(next.reviews.length, 2, "avis supprimés pris en compte aussitôt");
  const dump = JSON.stringify([await db.select().from(S.googleUsage), await db.select().from(S.googleSettings)]); assert.ok(!/Synthétique|Original/.test(dump), "aucun avis en base");
  await call("/api/avis-google/photo?u=https%3A%2F%2Flh3.googleusercontent.com%2Fa%2Fx&s=faux", "GET", undefined, 404);
  await call("/api/avis-google/photo?u=http%3A%2F%2F127.0.0.1%2F&s=x", "GET", undefined, 404);
  ok("Places : 5 avis, note, total, texte d'origine, visite, sans commentaire, liens filtrés, clé invisible, rien en base");

  // ——— Pannes et quotas ———
  for (const [make, text] of [[() => reply({}, 429), /Quota/], [() => reply({}, 403), /refusé/], [() => reply({}, 500), /inattendue/], [() => { throw new Error("coupure"); }, /répondu/], [() => new Response("<html>"), /illisible/]] as [() => Response, RegExp][]) {
    answer = make; assert.deepEqual((await call("/api/avis-google")).data, { data: null });
    const board = (await call(`${A}/verifier`, "POST")).data; assert.equal(board.state, "error"); assert.match(board.error, text);
  }
  await call("/"); answer = () => reply(place());
  assert.equal((await call(`${A}/verifier`, "POST")).data.state, "ok");
  const used = (await call(A)).data; assert.equal(used.usage.calls, 13); assert.equal(used.usage.cap, 900); assert.ok(used.lastSuccessAt); assert.equal(used.error, null);
  process.env.GOOGLE_PLACES_MONTHLY_CAP = "16"; calls = [];
  await Promise.all(Array.from({ length: 10 }, () => call("/api/avis-google"))); assert.equal(calls.length, 3, "plafond tenu même en parallèle");
  assert.match((await call(`${A}/verifier`, "POST")).data.error, /Plafond/);
  process.env.GOOGLE_PLACES_MONTHLY_CAP = "50000"; assert.equal(service.monthlyCap(), 1000, "jamais au-delà du gratuit"); process.env.GOOGLE_PLACES_MONTHLY_CAP = "0"; assert.equal(service.monthlyCap(), 0);
  assert.equal(G.placesCost(1000), 0); assert.equal(G.placesCost(5000), 100); assert.equal(service.usageMonth(new Date("2027-01-01T05:00:00Z")), "2026-12");
  const burst = await Promise.all(Array.from({ length: 20 }, () => fetch(`${origin}/api/avis-google`, { headers: { "X-Forwarded-For": "10.9.9.9" } }).then(r => r.status))); assert.ok(burst.every(s => s === 200));
  ok("Quota, refus, panne, réponse illisible : page intacte ; plafond mensuel jamais dépassé, même en parallèle");

  // ——— Business Profile ———
  const file = join(process.env.MAISON_FIXTURE_DIR!, "google.json"); await writeFile(file, JSON.stringify({ client_id: "a", client_secret: "secret-oauth", refresh_token: "jeton-oauth" }));
  Object.assign(process.env, { GOOGLE_BUSINESS_CREDENTIALS_FILE: file, GOOGLE_BUSINESS_LOCATION: "accounts/1/locations/2" }); calls = [];
  const business = (n: number) => ({ averageRating: 4.2, totalReviewCount: n, reviews: Array.from({ length: Math.min(n, 50) }, (_, i) => ({ reviewId: `r${i}`, starRating: i % 2 ? "FIVE" : "TWO", createTime: "2026-12-01T10:00:00Z", comment: i === 0 ? "(Translated by Google) Hello\n\n(Original)\nBonjour" : undefined, reviewer: i === 1 ? { isAnonymous: true, displayName: "Caché" } : { displayName: `Synthétique ${i}` } })) });
  answer = () => reply(calls[calls.length - 1].url.includes("oauth2") ? { access_token: "acces", expires_in: 3600 } : business(500));
  const all = (await call("/api/avis-google")).data.data; assert.equal(all.count, 500); assert.equal(all.reviews.length, 12); assert.equal(all.order, "recent"); assert.equal(all.reviews[0].text, "Bonjour"); assert.equal(all.reviews[0].rating, 2); assert.equal(all.reviews[1].author, "Utilisateur de Google");
  const before = calls.length; await call("/api/avis-google"); const rendered = (await call("/")).text; assert.equal(calls.length, before, "mémoire réutilisée"); assert.ok(rendered.includes("Synthétique 2") && !/secret-oauth|jeton-oauth|"acces"/.test(rendered));
  answer = () => reply({}, 500); assert.equal((await call(`${A}/verifier`, "POST")).data.state, "error"); assert.equal((await call("/api/avis-google")).data.data.count, 500, "derniers avis gardés pendant la panne");
  const real = Date.now; Date.now = () => real() + 8 * 86400_000; assert.equal(service.reviewsInMemory(), null, "abandon après 7 jours"); Date.now = real;
  delete process.env.GOOGLE_BUSINESS_CREDENTIALS_FILE; delete process.env.GOOGLE_PLACES_API_KEY;
  ok("Business Profile : 500 avis comptés, original sans traduction, anonymat, mémoire limitée");

  // ——— Exemples ———
  process.env.GOOGLE_REVIEWS_SOURCE = "demo"; assert.equal(sources.activeSource(), "demo");
  const url = process.env.DATABASE_URL; process.env.DATABASE_URL = "postgresql://x@h/mbl_prod"; assert.equal(sources.activeSource(), null, "exemples impossibles en production"); process.env.DATABASE_URL = url; delete process.env.GOOGLE_REVIEWS_SOURCE;
  // ——— Réglages ———
  const base = structuredClone(G.defaultSettings);
  await call(A, "PUT", { ...base, writeUrl: "https://evil.example/" }, 400); await call(A, "PUT", { ...base, delayHours: 0 }, 400);
  await call(A, "PUT", { ...base, writeUrl: "https://g.page/r/abc/review", pages: { ...base.pages, tarifs: false } });
  config = (await call("/api/avis-google/config")).data; assert.equal(config.pages.tarifs, false); assert.equal(config.links.write, "https://g.page/r/abc/review");
  ok("Exemples interdits en production ; réglages par page et liens contrôlés");

  // ——— Demandes ———
  const [room] = await db.insert(S.spaces).values({ name: "Espace Test", slug: "test", description: "x", surface: 10, capacity: "3", hourlyPrice: "12", halfDayPrice: "39", dayPrice: "69", equipment: [], usageTypes: [] }).returning();
  const dossier = async (email: string, status: string, ago = 0) => {
    const id = randomUUID(), at = new Date(Date.now() - ago);
    await db.insert(S.supportThreads).values({ id, submissionKey: randomUUID(), submissionHash: "x", reference: `T-${id.slice(0, 8)}`, category: "location" as any, subject: "Test", name: "Camille Fictive", email });
    await db.insert(S.agendaDossiers).values({ threadId: id, kind: "rental", spaceId: room.id, status, form: {}, snapshot: { price: "0", title: "Test" }, completedAt: status === "completed" ? at : null } as any);
    if (status === "completed") await db.insert(S.reviewInvites).values({ id: randomUUID(), threadId: id, kind: "rental", spaceId: room.id, title: "Test", experienceDate: at });
    return id;
  };
  const outbox: any[] = [], send = async (m: any) => { outbox.push(m); }, run = () => requests.runReviewRequests(send, "https://exemple.test");
  await dossier("ancien@example.test", "completed", 3600_000);
  assert.equal(await run(), 0); await call(A, "PUT", { ...base, requestsEnabled: true, delayHours: 1 }); assert.equal(await run(), 0, "verrou serveur");
  process.env.GOOGLE_REVIEW_REQUESTS_MODE = "enabled";
  const done = await dossier("une@example.test", "completed"), twice = await dossier("UNE@example.test", "completed"), cancelled = await dossier("annulee@example.test", "completed"), refused = await dossier("refus@example.test", "completed");
  await dossier("encours@example.test", "confirmed");
  assert.equal(await run(), 0, "délai respecté");
  let rows = await db.select().from(S.googleRequests); assert.equal(rows.length, 4, "ni ancienne, ni non terminée"); assert.ok(!JSON.stringify(rows).includes("@"));
  await db.update(S.agendaDossiers).set({ status: "cancelled" }).where(eq(S.agendaDossiers.threadId, cancelled));
  const token = requests.optoutToken(rows.find(r => r.subjectId === refused)!.id);
  assert.match((await call(`/api/avis-google/refus?j=${token}`, "GET", undefined, 200, false)).text, /Confirmer/); assert.equal((await db.select().from(S.googleOptouts)).length, 0, "ouvrir le lien ne suffit pas");
  await call(`/api/avis-google/refus?j=${token.slice(0, -2)}xx`, "POST", {}, 404, false); await call(`/api/avis-google/refus?j=${token}`, "POST", {}, 200, false);
  await db.update(S.googleRequests).set({ dueAt: new Date(Date.now() - 1000) }); await db.update(S.googleRequests).set({ dueAt: new Date(Date.now() - 2000) }).where(eq(S.googleRequests.subjectId, done));
  assert.equal(await run(), 1); await run(); assert.equal(outbox.length, 1);
  rows = await db.select().from(S.googleRequests); const state = (id: string) => { const r = rows.find(x => x.subjectId === id)!; return `${r.status}:${r.reason ?? ""}`; };
  assert.deepEqual([done, twice, cancelled, refused].map(state), ["sent:", "skipped:recent", "skipped:state_changed", "skipped:opted_out"]);
  const m = outbox[0]; assert.equal(m.subject, "Comment s’est passée votre expérience chez Maison Beaux Lieux ?"); assert.match(m.text, /Bonjour Camille,/); assert.ok(m.html.includes("writereview?placeid=") && m.headers["List-Unsubscribe"] && !/5 étoiles|cinq étoiles|cadeau|réduction/i.test(m.text));
  process.env.REVIEW_INVITES_MODE = "enabled"; const other = await dossier("autre@example.test", "completed"); await run(); await db.update(S.googleRequests).set({ dueAt: new Date(Date.now() - 1000) }).where(eq(S.googleRequests.subjectId, other)); await run(); process.env.REVIEW_INVITES_MODE = "disabled";
  rows = await db.select().from(S.googleRequests); assert.equal(state(other), "skipped:other_invitation"); assert.equal(outbox.length, 1);
  assert.equal((await call(A)).data.requests.rows.length, 5);
  ok("Demandes d'avis : désactivées par défaut, double verrou, délai, doublons, annulation, refus, aucun rattrapage");
  console.log("\nRecette « Avis Google » : tout est conforme.");
} finally { server.close(); }
process.exit(0);
