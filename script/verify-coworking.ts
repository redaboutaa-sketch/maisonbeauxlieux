// Recette serveur de l'application coworking : PostgreSQL jetable, identités synthétiques, aucun SMTP réel.
// Même moteur que le site et l'administration : demandes (agenda_dossiers), occupations, forfaits (solde unique).
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import express from "express";
import { createServer } from "node:http";
import { and, eq, inArray, isNull } from "drizzle-orm";

if (!/^postgresql:\/\/maison_fixture@127\.0\.0\.1:\d+\/maison_support_fixture$/.test(process.env.DATABASE_URL ?? "")
    || process.env.NODE_ENV !== "test" || process.env.SUPPORT_MAIL_MODE !== "disabled" || process.env.SMTP_HOST) {
  throw new Error("Utiliser uniquement la base de test locale isolée.");
}
const { registerRoutes } = await import("../server/routes");
const { registerCoworkingHost } = await import("../server/coworking/host");
const { searchAvailability } = await import("../server/coworking/availability");
const { db } = await import("../server/db");
const S = await import("../shared/schema");
const { parisLocal, parseParis } = await import("../shared/agenda");
const { drainSupportMail } = await import("../server/support/mail");
const app = express();
app.use(express.json());
const server = createServer(app);
await registerRoutes(server, app);
await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
const address = server.address();
assert.ok(address && typeof address === "object");
const origin = `http://127.0.0.1:${address.port}`;
const password = "FixtureUser-C42-NotReal";
const results: string[] = [];
const ok = (label: string) => { results.push(`OK  ${label}`); console.log(`OK  ${label}`); };

function browser(name: string) {
  let cookie = "";
  return async (p: string, method = "GET", body?: unknown, status = 200, headers: Record<string, string> = { "Content-Type": "application/json", "X-Site-Request": "1" }) => {
    const r = await fetch(origin + p, { method, headers: { cookie, ...headers }, body: method === "GET" ? undefined : JSON.stringify(body ?? {}) });
    if (r.headers.has("set-cookie")) cookie = r.headers.get("set-cookie")!.split(";")[0];
    const text = await r.text();
    let data: any = text;
    try { data = text ? JSON.parse(text) : null; } catch { /* texte (ICS) */ }
    assert.equal(r.status, status, `[${name}] ${method} ${p}: ${data?.message || ""}`);
    return data;
  };
}
const visitor = browser("visiteur"), direction = browser("direction"), planner = browser("planning");
const clientA = browser("client A"), clientB = browser("client B");
const person = (email: string, firstName: string, lastName: string, phone: string | null = "0600000000") => ({ firstName, lastName, email, ...(phone ? { phone } : {}), password });
const dayIn = (days: number) => parisLocal(new Date(Date.now() + days * 86_400_000)).slice(0, 10);
/** Prochain jour ouvré (lundi–samedi) au moins `days` jours plus tard. */
const workday = (days: number) => { let d = days; while (new Date(`${dayIn(d)}T12:00:00Z`).getUTCDay() === 0) d++; return dayIn(d); };
const C = "/api/coworking", D = "/api/team/agenda/dossiers", A = "/api/admin/agenda", T = "/api/team/planning";
const resetLimits = () => db.delete(S.supportLimits);
const mails: { to: string; subject: string }[] = [];
let failMail = false;
const drain = async () => { for (let i = 0; i < 3; i++) await drainSupportMail(async mail => { if (failMail) throw Object.assign(new Error("rejet simulé"), { responseCode: 451 }); mails.push(mail); }, { origin: "https://example.invalid", team: "equipe@example.invalid" }); };

try {
  // ——— Comptes et catalogue synthétiques ———
  const dir = await direction("/api/auth/register", "POST", person("direction@example.invalid", "Dora", "Direction"));
  await db.update(S.users).set({ role: "admin" }).where(eq(S.users.id, dir.id));
  await planner("/api/auth/register", "POST", person("planning@example.invalid", "Paul", "Planning"));
  await direction(`${T}/team/roles`, "POST", { email: "planning@example.invalid", role: "planning", verified: true });
  const userA = await clientA("/api/auth/register", "POST", person("client-a@example.invalid", "Ambre", "Fixture"));
  const userB = await clientB("/api/auth/register", "POST", person("client-b@example.invalid", "Basile", "Fixture", null));
  const room = (name: string, slug: string, active = true) => ({ name, slug, description: "Fixture", surface: 14, capacity: "fixture", hourlyPrice: "18.00", halfDayPrice: "35.00",
    dayPrice: "55.00", price10h: "170.00", equipment: ["Point d'eau", "Connexion WiFi haut débit"], usageTypes: ["Soins visage"], isActive: active });
  const [eq1, eq2, off] = await db.insert(S.spaces).values([room("Espace Alpha - Pour les professionnels(les) fixture", "alpha-fixture"), room("Espace Beta", "beta-fixture"), room("Espace Retiré", "retire-fixture", false)]).returning();
  const rules = { capacity: 5, before: 15, after: 15, lead: 120, startStep: 15, hourlyOffer: false, appointmentDays: [0],
    openings: [1, 2, 3, 4, 5, 6].map(day => ({ day, start: "09:00", end: "20:00" })),
    rates: [{ formula: "hour", min: 60, max: 630, step: 30 }, { formula: "half_day", min: 240, max: 240 }, { formula: "full_day", min: 480, max: 480 }], reason: "Règles fixture (identiques aux règles validées)" };
  await direction(`${A}/rooms/${eq1.id}`, "PUT", rules);
  await direction(`${A}/rooms/${eq2.id}`, "PUT", rules);

  // ——— Catalogue et contrat ———
  const meta = await visitor(`${C}/meta`);
  assert.equal(meta.instantBooking, false); assert.equal(meta.onlinePayment, false); assert.equal(meta.version, 1);
  const catalog = await visitor(`${C}/catalog`);
  assert.deepEqual(catalog.map((s: any) => s.slug), ["alpha-fixture", "beta-fixture"], "Espaces actifs seulement, identifiants réels");
  assert.equal(catalog[0].name, "Espace Alpha", "Nom court, sans suffixe");
  const hour = catalog[0].formats.find((f: any) => f.formula === "hour");
  assert.equal(hour.price, null, "Aucun prix horaire sans offre horaire publiée");
  assert.equal(catalog[0].formats.find((f: any) => f.formula === "half_day").price, "35.00");
  assert.ok(!JSON.stringify(catalog).includes("@"), "Aucune adresse dans le catalogue public");
  ok("Catalogue : espaces actifs administrés, noms courts, formats et prix des règles ; à l’heure sans prix publié ; contrat v1 (validation par l’équipe, pas de paiement)");

  // ——— Disponibilités : règles communes ———
  const W = workday(9);
  const avail = async (q: Record<string, string | number>, who = visitor, status = 200) => who(`${C}/availability?${new URLSearchParams(Object.entries(q).map(([k, v]) => [k, String(v)]))}`, "GET", undefined, status);
  let r = await avail({ date: W, formula: "half_day", space: eq1.id });
  assert.equal(r.results[0].status, "open");
  assert.equal(r.results[0].starts[0], "09:15", "Préparation 15 min : premier début 09:15");
  assert.equal(r.results[0].starts.at(-1), "15:45", "Nettoyage 15 min : dernier début 15:45 pour 4 h");
  assert.equal(r.results[0].price, "35.00");
  assert.ok(r.results[0].starts.every((s: string) => Number(s.slice(3)) % 15 === 0), "Débuts par pas de 15 min");
  let sunday = 9; while (new Date(`${dayIn(sunday)}T12:00:00Z`).getUTCDay() !== 0) sunday++;
  assert.equal((await avail({ date: dayIn(sunday), formula: "half_day", space: eq1.id })).results[0].status, "appointment", "Dimanche sur rendez-vous");
  assert.equal((await avail({ date: dayIn(0), formula: "full_day", space: eq1.id })).results[0].starts.every((s: string) => parseParis(`${dayIn(0)}T${s}`).getTime() >= Date.now() + 120 * 60_000), true, "Délai minimum de 2 h respecté");
  await avail({ date: dayIn(-1), formula: "half_day" }, visitor, 400);
  await avail({ date: W, formula: "hour", minutes: 45, space: eq1.id }, visitor, 400);
  await avail({ date: W, formula: "half_day", space: off.id }, visitor, 404);
  r = await avail({ date: W, formula: "hour", minutes: 90 });
  assert.equal(r.results.length, 2); assert.equal(r.results[0].price, null);
  ok("Disponibilités : plages, marges, pas de 15 min, délai de 2 h, dimanche sur rendez-vous, durées configurées ; espace désactivé exclu");

  // Changement d'heure : instants exacts en Europe/Paris (dernier dimanche de mars/octobre → samedi et lundi voisins).
  const dst = (y: number, m: number) => { const d = new Date(Date.UTC(y, m, 31)); while (d.getUTCDay() !== 0) d.setUTCDate(d.getUTCDate() - 1); return d; };
  const now = new Date();
  for (const change of [dst(now.getUTCFullYear() + 1, 2), dst(now.getUTCFullYear() + 1, 9)].filter(d => d.getTime() - now.getTime() < 360 * 86_400_000)) {
    for (const offset of [-1, 1]) {
      const day = new Date(change.getTime() + offset * 86_400_000).toISOString().slice(0, 10);
      const res = await searchAvailability(db, { date: day, formula: "half_day", space: eq1.id });
      const iso = parseParis(`${day}T${res[0].starts[0]}`).toISOString();
      assert.equal(parisLocal(iso), `${day}T09:15`, `Pas de décalage d’une heure le ${day}`);
    }
  }
  ok("Fuseau et changement d’heure : débuts affichés et instants enregistrés cohérents en Europe/Paris autour des bascules");

  // ——— Dépôt depuis l'application ———
  const slot = { start: `${W}T09:15`, end: `${W}T13:15` };
  const quote = await visitor("/api/agenda/rental/quote", "POST", { spaceId: eq1.id, slot, formula: "half_day", guests: 2 });
  assert.equal(quote.price, "35.00");
  const body = (key = randomUUID(), extra: Record<string, unknown> = {}) => ({ key, spaceId: eq1.id, slot, formula: "half_day", guests: 2, use: "Soins visage", quote: quote.fingerprint, ...extra });
  await visitor(`${C}/requests`, "POST", body(), 401);
  await clientA(`${C}/requests`, "POST", body(), 403, { "Content-Type": "application/json" });
  await clientA(`${C}/requests`, "POST", body(randomUUID(), { price: "1.00" }), 400);
  await clientA(`${C}/requests`, "POST", body(randomUUID(), { guests: 3 }), 409);
  await clientA(`${C}/requests`, "POST", body(randomUUID(), { guests: 6 }), 400);
  ok("Dépôt : connexion requise, protection CSRF, montant envoyé par le client refusé, devis modifié refusé (409), capacité contrôlée par le serveur");
  const key = randomUUID();
  const [sent, again] = await Promise.all([clientA(`${C}/requests`, "POST", body(key)), clientA(`${C}/requests`, "POST", body(key))]);
  assert.equal(sent.reference, again.reference, "Double clic : une seule demande");
  assert.equal([sent.created, again.created].filter(Boolean).length, 1);
  const retry = await clientA(`${C}/requests`, "POST", body(key));
  assert.equal(retry.reference, sent.reference); assert.equal(retry.created, false);
  assert.equal((await db.select().from(S.supportThreads).where(eq(S.supportThreads.submissionKey, key))).length, 1);
  const [thread] = await db.select().from(S.supportThreads).where(eq(S.supportThreads.id, sent.threadId));
  assert.equal(thread.clientId, userA.id, "Demande rattachée au compte qui l’a déposée");
  assert.equal(thread.email, "client-a@example.invalid", "Identité reprise du compte");
  ok("Double clic et nouvel essai réseau : une seule demande (même référence) ; rattachée au compte, identité issue du compte");

  const mine = await clientA(`${C}/reservations`);
  assert.equal(mine.rows.length, 1); assert.equal(mine.rows[0].status, "received"); assert.equal(mine.rows[0].price, "35.00");
  assert.equal((await clientB(`${C}/reservations`)).rows.length, 0);
  await clientB(`${C}/reservations/${sent.threadId}`, "GET", undefined, 404);
  await clientB(`/api/support/threads/${sent.threadId}`, "GET", undefined, 404);
  await clientB(`${C}/reservations/${sent.threadId}/calendar.ics`, "GET", undefined, 404);
  await clientA(`${D}/${sent.threadId}`, "PATCH", { status: "confirmed" }, 403);
  await clientA(`${A}/blocks`, "POST", { spaceId: eq1.id, type: "block", slot, reason: "forgé" }, 403);
  await clientA(`${C}/reservations/${sent.threadId}/calendar.ics`, "GET", undefined, 409);
  ok("Autorisations : un autre compte ne voit ni la demande, ni ses messages, ni son agenda ; aucune opération d’équipe par requête forgée ; agenda refusé avant confirmation");

  const team = await direction(`${D}?kind=rental`);
  assert.ok(team.rows.some((row: any) => row.id === sent.threadId), "Demande de l’application visible dans l’administration");
  const fiche = await planner(`${T}/fiche/${sent.threadId}`);
  assert.equal(fiche.dossier.form.channel, "app");
  r = await avail({ date: W, formula: "half_day", space: eq1.id });
  assert.ok(r.results[0].starts.includes("09:15"), "Une demande en attente ne bloque pas le créneau");
  ok("Même modèle que le site : demande visible dans l’administration (provenance « app ») ; une demande en attente ne bloque pas la salle");

  // Notifications : panne d'envoi sans perte de la demande, état visible par l'équipe.
  failMail = true; await drain(); failMail = false;
  const queued = await db.select().from(S.supportMail).where(eq(S.supportMail.threadId, sent.threadId));
  assert.ok(queued.length >= 1 && queued.every(m => m.status !== "sent"), "Envoi en échec suivi, non marqué délivré");
  assert.equal((await clientA(`${C}/reservations`)).rows.length, 1, "Demande conservée malgré la panne d’e-mail");
  ok("Mail indisponible : demande conservée, envoi suivi sans faux statut « envoyé » (relance contrôlée côté administration)");

  // ——— Confirmation concurrente : une seule occupation ———
  await resetLimits();
  const q2 = await visitor("/api/agenda/rental/quote", "POST", { spaceId: eq1.id, slot, formula: "half_day", guests: 1 });
  const rival = await clientB(`${C}/requests`, "POST", { key: randomUUID(), spaceId: eq1.id, slot, formula: "half_day", guests: 1, use: "Modelage", quote: q2.fingerprint }, 400);
  assert.match(rival.message, /téléphone/, "Téléphone exigé si le compte n’en a pas");
  const rivalSent = await clientB(`${C}/requests`, "POST", { key: randomUUID(), spaceId: eq1.id, slot, formula: "half_day", guests: 1, use: "Modelage", quote: q2.fingerprint, phone: "0611111111" });
  const confirm = await Promise.allSettled([planner(`${D}/${sent.threadId}`, "PATCH", { status: "confirmed" }), direction(`${D}/${rivalSent.threadId}`, "PATCH", { status: "confirmed" })]);
  assert.equal(confirm.filter(c => c.status === "fulfilled").length, 1, "Une seule confirmation réussit");
  const occ = await db.select().from(S.agendaOccupations).where(and(eq(S.agendaOccupations.spaceId, eq1.id), isNull(S.agendaOccupations.releasedAt)));
  assert.equal(occ.length, 1, "Une seule occupation");
  const winner = confirm[0].status === "fulfilled" ? sent : rivalSent;
  r = await avail({ date: W, formula: "half_day", space: eq1.id });
  assert.ok(!r.results[0].starts.includes("09:15") && !r.results[0].starts.includes("13:15"), "Créneau confirmé et marge retirés des disponibilités");
  assert.ok(!r.results[0].starts.includes("13:30") && r.results[0].starts.includes("13:45"), "[début, fin) + marges : fin 13:15 + nettoyage 15 + préparation 15 → 13:45");
  ok("Confirmation concurrente : une seule occupation ; le créneau et ses marges disparaissent des disponibilités du site et de l’application");

  // Confirmée : agenda ICS (identifiant stable), statut et rafraîchissement côté client.
  const winnerClient = winner === sent ? clientA : clientB;
  const ics = await winnerClient(`${C}/reservations/${winner.threadId}/calendar.ics`);
  assert.match(ics, new RegExp(`UID:${winner.threadId}@maisonbeauxlieux.com`));
  assert.match(ics, new RegExp(`DTSTART:${parseParis(slot.start).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "")}`));
  assert.equal((await winnerClient(`${C}/reservations/${winner.threadId}`)).status, "confirmed");
  ok("Réservation confirmée : visible dans « Réservations », export agenda ICS avec identifiant stable et heure exacte");

  // ——— Blocage et formation : retirés des disponibilités ———
  const W2 = workday(11);
  await direction(`${A}/blocks`, "POST", { spaceId: eq2.id, type: "block", slot: { start: `${W2}T09:00`, end: `${W2}T14:00` }, reason: "Maintenance (fixture)" });
  r = await avail({ date: W2, formula: "half_day", space: eq2.id });
  assert.equal(r.results[0].starts[0], "14:15", "Maintenance : salle indisponible jusqu’à 14:00 + préparation");
  const [training] = await db.insert(S.trainings).values({ title: "Formation fixture", slug: "formation-fixture", duration: "1 jour", description: "Fixture", audience: "Pros", price: "100.00" }).returning();
  await direction(`${A}/sessions`, "POST", { trainingId: training.id, variant: null, spaceId: eq2.id, capacity: 3, staff: 1, slots: [{ start: `${W2}T14:30`, end: `${W2}T18:00` }],
    location: "Maison Beaux Lieux (fixture)", deadline: null, status: "published", priceOverride: null });
  r = await avail({ date: W2, formula: "hour", minutes: 60, space: eq2.id });
  assert.ok(!r.results[0].starts.some((s: string) => s >= "13:45" && s < "18:15"), "Formation associée à l’espace : plage retirée");
  assert.ok(r.results[0].starts.includes("18:30"));
  ok("Blocage administrateur et formation associée à un espace : plages retirées des disponibilités proposées");

  // ——— Forfait : solde concurrent, pas de débit à la demande ———
  await resetLimits();
  const [pack] = await db.insert(S.bookings).values({ userId: userA.id, spaceId: eq2.id, bookingType: "forfait_10h", status: "confirmed", paymentStatus: "paid", amount: "170", date: null }).returning();
  const W3 = workday(13), W4 = workday(15);
  const full = async (spaceId: number, day: string) => {
    const s = { start: `${day}T09:15`, end: `${day}T17:15` };
    const q = await visitor("/api/agenda/rental/quote", "POST", { spaceId, slot: s, formula: "full_day", guests: 1 });
    return clientA(`${C}/requests`, "POST", { key: randomUUID(), spaceId, slot: s, formula: "full_day", guests: 1, use: "Soins", quote: q.fingerprint, forfait: true });
  };
  const f1 = await full(eq1.id, W3), f2 = await full(eq2.id, W4);
  let balance = (await clientA(`${C}/forfaits`)).rows[0];
  assert.equal(balance.remainingMinutes, 600, "Demande avec souhait de forfait : aucun débit avant confirmation");
  assert.equal((await planner(`${T}/fiche/${f1.threadId}`)).dossier.form.forfaitWish, 1);
  const both = await Promise.allSettled([planner(`${D}/${f1.threadId}`, "PATCH", { status: "confirmed", forfait: pack.id }), direction(`${D}/${f2.threadId}`, "PATCH", { status: "confirmed", forfait: pack.id })]);
  assert.equal(both.filter(b => b.status === "fulfilled").length, 1, "10 h : deux journées de 8 h ne peuvent pas être confirmées toutes deux");
  balance = (await clientA(`${C}/forfaits`)).rows[0];
  assert.equal(balance.remainingMinutes, 120); assert.equal(balance.uses.length, 1);
  assert.equal((await clientB(`${C}/forfaits`)).rows.length, 0, "Forfait invisible pour un autre compte");
  const used = both[0].status === "fulfilled" ? f1 : f2;
  await planner(`${D}/${used.threadId}`, "PATCH", { status: "cancelled", reason: "Annulation (fixture)", internalReason: "fixture" });
  await planner(`${D}/${used.threadId}`, "PATCH", { status: "cancelled", reason: "Annulation (fixture)", internalReason: "fixture" }, 409).catch(() => null);
  balance = (await clientA(`${C}/forfaits`)).rows[0];
  assert.equal(balance.remainingMinutes, 600, "Annulation : restitution unique");
  const movements = await db.select().from(S.creditMovements).where(eq(S.creditMovements.bookingId, pack.id));
  assert.equal(movements.filter(m => m.kind === "debit").length, 1); assert.equal(movements.filter(m => m.kind === "restitution").length, 1);
  ok("Forfait : aucun débit à la demande ; deux confirmations simultanées ne dépassent pas le solde ; annulation = restitution unique tracée ; forfait d’un autre compte invisible");

  // ——— Favoris et suppression de compte ———
  await clientA(`${C}/favorites/${eq2.id}`, "PUT", {});
  await clientA(`${C}/favorites/${eq2.id}`, "PUT", {});
  await clientA(`${C}/favorites/${off.id}`, "PUT", {}, 404);
  assert.deepEqual((await clientA(`${C}/favorites`)).ids, [eq2.id]);
  assert.deepEqual((await clientB(`${C}/favorites`)).ids, []);
  await visitor(`${C}/favorites`, "GET", undefined, 401);
  await clientA(`${C}/favorites/${eq2.id}`, "DELETE", {});
  assert.deepEqual((await clientA(`${C}/favorites`)).ids, []);
  const delKey = randomUUID();
  const del = await clientB(`${C}/account/deletion-request`, "POST", { key: delKey });
  assert.equal((await clientB(`${C}/account/deletion-request`, "POST", { key: delKey })).reference, del.reference);
  const [delThread] = await db.select().from(S.supportThreads).where(eq(S.supportThreads.reference, del.reference));
  assert.equal(delThread.clientId, userB.id);
  assert.equal((await db.select().from(S.users).where(eq(S.users.id, userB.id))).length, 1, "Aucun effacement automatique");
  ok("Favoris rattachés au compte (idempotents, espace désactivé refusé, isolés par compte) ; suppression de compte = demande tracée à l’équipe, sans effacement arbitraire");

  // ——— Demande faite sur le site sans compte : rattachement par référence + code reçu par e-mail ———
  await resetLimits();
  const { claimCode } = await import("../server/support/service");
  const W5 = workday(17);
  const siteSlot = { start: `${W5}T10:00`, end: `${W5}T14:00` };
  const sq = await visitor("/api/agenda/rental/quote", "POST", { spaceId: eq2.id, slot: siteSlot, formula: "half_day", guests: 1 });
  const site = await visitor("/api/agenda/rental", "POST", { key: randomUUID(), firstName: "Ambre", lastName: "Fixture", email: "client-a@example.invalid", phone: "0600000000",
    spaceId: eq2.id, slot: siteSlot, formula: "half_day", guests: 1, use: "Soins (site)", quote: sq.fingerprint });
  assert.equal(site.threadId, undefined, "Réponse publique du site inchangée (aucun identifiant interne)");
  const [siteThread] = await db.select().from(S.supportThreads).where(eq(S.supportThreads.reference, site.reference));
  assert.equal(siteThread.clientId, null, "Aucun rattachement sur la seule adresse déclarée");
  assert.ok(!(await clientA(`${C}/reservations`)).rows.some((r: any) => r.reference === site.reference));
  const [claimRow] = await db.select().from(S.supportClaims).where(and(eq(S.supportClaims.threadId, siteThread.id), isNull(S.supportClaims.revokedAt)));
  const code = claimCode(claimRow.id);
  await clientB("/api/support/claim", "POST", { reference: site.reference, code }, 400);
  await clientA("/api/support/claim", "POST", { reference: site.reference, code: code.slice(0, -1) + (code.endsWith("A") ? "B" : "A") }, 400);
  await clientA("/api/support/claim", "POST", { reference: site.reference, code });
  assert.ok((await clientA(`${C}/reservations`)).rows.some((r: any) => r.reference === site.reference), "Demande du site visible dans l’application après rattachement");
  await clientA("/api/support/claim", "POST", { reference: site.reference, code }, 400);
  ok("Demande du site : rattachement seulement avec la référence, le code personnel et le compte à la même adresse ; visible ensuite dans l’application ; code à usage unique");

  const originUrl = origin;
  // ——— Application native : origine Capacitor acceptée seulement sur l'hôte de l'application ———
  const loginAs = (from: string) => fetch(`${originUrl}/api/auth/login`, { method: "POST",
    headers: { "Content-Type": "application/json", ...(from === "none" ? {} : { Origin: from }) }, body: JSON.stringify({ email: "client-a@example.invalid", password }) }).then(r => r.status);
  await resetLimits();
  assert.equal(await loginAs("https://localhost"), 403, "Origine native refusée hors de l’hôte de l’application");
  process.env.COWORKING_APP_HOSTS = "127.0.0.1";
  assert.equal(await loginAs("https://localhost"), 200, "Android (https://localhost) accepté sur l’hôte de l’application");
  assert.equal(await loginAs("capacitor://localhost"), 200, "iOS (capacitor://localhost) accepté sur l’hôte de l’application");
  assert.equal(await loginAs("https://evil.example"), 403, "Autre origine toujours refusée");
  assert.equal(await loginAs("none"), 200, "Requête native sans en-tête Origin acceptée");
  delete process.env.COWORKING_APP_HOSTS;
  ok("Application native : origines Capacitor (Android, iOS) acceptées sur l’hôte de l’application uniquement ; toute autre origine refusée");

  // ——— Hôte de l'application : site vitrine non servi, API partagée, robots exclus ———
  const dist = path.join(process.env.MAISON_FIXTURE_DIR ?? "/tmp", "coworking-dist");
  await mkdir(path.join(dist, "coworking-assets"), { recursive: true });
  await writeFile(path.join(dist, "index.html"), "<!doctype html><html><head><title>app</title></head><body>APP</body></html>");
  await writeFile(path.join(dist, "sw.js"), "/* sw */");
  await writeFile(path.join(dist, "manifest.webmanifest"), "{}");
  process.env.COWORKING_APP_HOSTS = "app.example.test";
  const hostApp = express();
  hostApp.set("trust proxy", 1);
  registerCoworkingHost(hostApp, dist);
  hostApp.get("/api/ping", (_q, s) => s.json({ ok: true }));
  hostApp.use((_q, s) => s.send("SITE"));
  const hs = createServer(hostApp); await new Promise<void>(res => hs.listen(0, "127.0.0.1", res));
  const hp = (hs.address() as { port: number }).port;
  const { request } = await import("node:http");
  const get = (p: string, host: string) => new Promise<{ status: number; text: string; type: string | null; robots: string | null; sw: string | null }>((resolve, reject) => {
    request({ host: "127.0.0.1", port: hp, path: p, headers: { host } }, res => {
      let text = ""; res.setEncoding("utf8"); res.on("data", c => text += c);
      res.on("end", () => resolve({ status: res.statusCode ?? 0, text, type: (res.headers["content-type"] as string) ?? null, robots: (res.headers["x-robots-tag"] as string) ?? null, sw: (res.headers["service-worker-allowed"] as string) ?? null }));
    }).on("error", reject).end();
  });
  assert.match((await get("/espaces/alpha", "app.example.test")).text, /APP/);
  assert.equal((await get("/espaces/alpha", "maisonbeauxlieux.example")).text, "SITE", "Site vitrine inchangé sur son hôte");
  assert.equal((await get("/app/espaces", "maisonbeauxlieux.example")).text, "SITE", "/app inactif sans COWORKING_APP_PATH");
  assert.match((await get("/robots.txt", "app.example.test")).text, /Disallow: \//);
  assert.equal((await get("/api/ping", "app.example.test")).text, '{"ok":true}');
  assert.equal((await get("/sw.js", "app.example.test")).sw, "/");
  assert.equal((await get("/.well-known/assetlinks.json", "app.example.test")).status, 404, "Aucun lien d’application revendiqué sans empreinte de signature");
  process.env.COWORKING_ANDROID_PACKAGE = "com.example.fixture"; process.env.COWORKING_ANDROID_CERT_SHA256 = "AA:BB";
  assert.match((await get("/.well-known/assetlinks.json", "app.example.test")).text, /com\.example\.fixture/);
  assert.equal((await get("/.well-known/assetlinks.json", "maisonbeauxlieux.example")).text, "SITE", "Liens d’application jamais publiés sur l’hôte du site");
  const AASA = "/.well-known/apple-app-site-association";
  assert.equal((await get(AASA, "app.example.test")).status, 404, "Aucun lien universel sans identifiant Apple");
  process.env.COWORKING_IOS_APP_ID = "pas-un-team-id.com.maisonbeauxlieux.coworking";
  assert.equal((await get(AASA, "app.example.test")).status, 404, "Identifiant mal formé : jamais publié");
  process.env.COWORKING_IOS_APP_ID = "ABCDE12345.com.maisonbeauxlieux.coworking";
  const aasa = await get(AASA, "app.example.test");
  assert.equal(aasa.status, 200, "Servi directement, sans redirection");
  assert.match(aasa.type ?? "", /^application\/json/, "Type de contenu JSON");
  const links = JSON.parse(aasa.text).applinks.details[0];
  assert.deepEqual(links.appIDs, ["ABCDE12345.com.maisonbeauxlieux.coworking"]);
  for (const route of ["/paiement/*", "/reservations/*", "/espaces/*", "/forfaits", "/compte/*"]) assert.ok(links.components.some((c: any) => c["/"] === route), `Route ${route}`);
  assert.equal((await get(AASA, "maisonbeauxlieux.example")).text, "SITE", "Jamais publié sur l’hôte du site");
  delete process.env.COWORKING_IOS_APP_ID;
  delete process.env.COWORKING_ANDROID_PACKAGE; delete process.env.COWORKING_ANDROID_CERT_SHA256;
  process.env.COWORKING_APP_PATH = "enabled";
  const pv = await get("/app/reservations/x", "preprod.example");
  assert.match(pv.text, /coworking-base" content="\/app"/); assert.match(pv.robots ?? "", /noindex/);
  delete process.env.COWORKING_APP_PATH; delete process.env.COWORKING_APP_HOSTS;
  hs.close();
  ok("Hôte dédié : application et routes profondes servies, site vitrine non servi sur cet hôte et inchangé ailleurs, API partagée, robots exclus ; prévisualisation /app uniquement si activée");

  // ——— Suppression effective du compte depuis l'application (App Store 5.1.1(v)) ———
  {
    await resetLimits();
    const ownerIsA = winner === sent;
    const owner = ownerIsA ? clientA : clientB;
    const ownerId = ownerIsA ? userA.id : userB.id;
    const ownerEmail = ownerIsA ? "client-a@example.invalid" : "client-b@example.invalid";
    const second = browser("second appareil");
    await second("/api/auth/login", "POST", { email: ownerEmail, password });
    const blocked = await owner(`${C}/account/deletion-check`);
    assert.ok(blocked.blockers.some((b: string) => /confirmée est à venir/.test(b)), "Réservation à venir : suppression différée");
    await owner(`${C}/account/delete`, "POST", { password, confirm: true }, 409);
    await planner(`${D}/${winner.threadId}`, "PATCH", { status: "cancelled", reason: "Annulation avant suppression du compte (recette)" });
    assert.deepEqual((await owner(`${C}/account/deletion-check`)).blockers, []);
    await owner(`${C}/account/delete`, "POST", { password: "mauvais-mot-de-passe", confirm: true }, 400);
    await owner(`${C}/account/delete`, "POST", { password }, 400);
    await planner(`${C}/account/delete`, "POST", { password, confirm: true }, 403);
    await direction(`${C}/account/delete`, "POST", { password, confirm: true }, 403);
    assert.equal((await planner(`${C}/me`)).user?.email, "planning@example.invalid", "Compte de l’équipe intact");
    await visitor(`${C}/account/delete`, "POST", { password, confirm: true }, 401);
    const threadsBefore = await db.select().from(S.supportThreads).where(eq(S.supportThreads.clientId, ownerId));
    assert.ok(threadsBefore.length > 0);
    await owner(`${C}/account/delete`, "POST", { password, confirm: true });
    assert.equal((await owner(`${C}/me`)).user, null, "Session fermée");
    assert.equal((await second(`${C}/me`)).user, null, "Sessions des autres appareils fermées");
    await visitor("/api/auth/login", "POST", { email: ownerEmail, password }, 401);
    const [gone] = await db.select().from(S.users).where(eq(S.users.id, ownerId));
    assert.equal(gone.firstName, "Compte supprimé"); assert.equal(gone.phone, null); assert.match(gone.email, /@compte-supprime\.invalid$/);
    const threadsAfter = await db.select().from(S.supportThreads).where(eq(S.supportThreads.clientId, ownerId));
    assert.equal(threadsAfter.length, threadsBefore.length, "Demandes conservées (traces légales), rattachées au compte anonyme");
    assert.ok(threadsAfter.every(t => t.name === "Compte supprimé" && t.phone === null && t.email.endsWith("@compte-supprime.invalid")), "Coordonnées effacées des demandes");
    const msgs = await db.select().from(S.supportMessages).where(and(inArray(S.supportMessages.threadId, threadsAfter.map(t => t.id)), eq(S.supportMessages.author, "client")));
    assert.ok(msgs.every(m => m.body === "[Message supprimé avec le compte]"), "Messages du client effacés");
    assert.ok((await db.select().from(S.agendaDossiers).where(inArray(S.agendaDossiers.threadId, threadsAfter.map(t => t.id)))).length >= 1, "Réservations conservées");
    await owner(`${C}/account/delete`, "POST", { password, confirm: true }, 401);
    ok("Suppression du compte depuis l’application : différée tant qu’une réservation est à venir ; mot de passe et confirmation exigés ; équipe et visiteur refusés ; suppression immédiate (identité, coordonnées, messages, accès, sessions de tous les appareils) ; réservations et traces légales conservées sans identité");
  }

  await writeFile(path.join(process.env.MAISON_FIXTURE_DIR ?? "/tmp", "coworking-results.txt"), results.join("\n") + "\n");
  console.log(`\n${results.length} groupes de contrôles réussis.`);
} finally {
  server.close();
}
process.exit(0);
