// Recette du calendrier des formations (janvier-février 2027) : import idempotent des 18 sessions, 4 places par session
// (inscriptions confirmées seulement), 7e confirmation et concurrence bloquées, annulation, session complète, paiement après
// confirmation (parcours A, réglage dédié), e-mails. PostgreSQL jetable, identités synthétiques, Stripe simulé, aucun SMTP. L'API Stripe est SIMULÉE localement (sous-ensemble Checkout utilisé par le serveur) et les webhooks sont
// signés avec un secret de test local : ces contrôles valident notre logique, pas le compte Stripe (voir docs/paiements).
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import express from "express";
import { createServer, type IncomingMessage } from "node:http";
import { and, eq, isNull, sql } from "drizzle-orm";
import qs from "qs";
import Stripe from "stripe";

if (!/^postgresql:\/\/maison_fixture@127\.0\.0\.1:\d+\/maison_support_fixture$/.test(process.env.DATABASE_URL ?? "")
    || process.env.NODE_ENV !== "test" || process.env.SUPPORT_MAIL_MODE !== "disabled" || process.env.SMTP_HOST) {
  throw new Error("Utiliser uniquement la base de test locale isolée.");
}

// ——— API Stripe simulée (aucun appel réseau externe) ———
type MockSession = Record<string, any>;
const mock = { sessions: new Map<string, MockSession>(), idem: new Map<string, string>(), creates: 0, failCreate: null as null | "before" | "after" | "refuse", failRetrieve: 0, lastParams: null as any };
let seq = 0;
const body = (req: IncomingMessage) => new Promise<string>(resolve => { let b = ""; req.on("data", c => (b += c)); req.on("end", () => resolve(b)); });
const stripeApi = createServer(async (req, res) => {
  // Stripe-Should-Retry: false → le SDK ne réessaie pas tout seul (les reprises testées sont celles de l'application).
  const send = (status: number, data: unknown) => { res.writeHead(status, { "Content-Type": "application/json", "Request-Id": `req_${++seq}`, ...(status >= 500 ? { "Stripe-Should-Retry": "false" } : {}) }); res.end(JSON.stringify(data)); };
  const url = new URL(req.url!, "http://x");
  const raw = await body(req);
  if (req.method === "POST" && url.pathname === "/v1/checkout/sessions") {
    const key = String(req.headers["idempotency-key"] ?? "");
    if (key && mock.idem.has(key)) return send(200, mock.sessions.get(mock.idem.get(key)!));
    if (mock.failCreate === "before") { mock.failCreate = null; return send(500, { error: { type: "api_error", message: "panne simulée" } }); }
    if (mock.failCreate === "refuse") { mock.failCreate = null; return send(400, { error: { type: "invalid_request_error", code: "parameter_invalid", message: "refus simulé" } }); }
    const p = qs.parse(raw, { depth: 10 }) as any;
    mock.lastParams = p; mock.creates++;
    const id = `cs_test_${String(++seq).padStart(6, "0")}`;
    const session = { id, object: "checkout.session", status: "open", payment_status: "unpaid", livemode: false, mode: p.mode, currency: p.line_items[0].price_data.currency,
      amount_total: Number(p.line_items[0].price_data.unit_amount), client_reference_id: p.client_reference_id, metadata: p.metadata, expires_at: Number(p.expires_at),
      success_url: p.success_url, cancel_url: p.cancel_url, url: `http://127.0.0.1:${(stripeApi.address() as any).port}/pay/${id}`, payment_intent: null };
    mock.sessions.set(id, session);
    if (key) mock.idem.set(key, id);
    if (mock.failCreate === "after") { mock.failCreate = null; return send(500, { error: { type: "api_error", message: "réponse perdue (simulée)" } }); }
    return send(200, session);
  }
  const m = /^\/v1\/checkout\/sessions\/([^/]+)(\/expire)?$/.exec(url.pathname);
  if (m && mock.sessions.has(m[1])) {
    const s = mock.sessions.get(m[1])!;
    if (req.method === "GET") { if (mock.failRetrieve > 0) { mock.failRetrieve--; return send(500, { error: { type: "api_error", message: "indisponible (simulé)" } }); } return send(200, s); }
    if (m[2]) { if (s.status !== "open") return send(400, { error: { type: "invalid_request_error", message: "Only Checkout Sessions with a status in [open] can be expired." } }); s.status = "expired"; return send(200, s); }
  }
  send(404, { error: { type: "invalid_request_error", message: "inconnu" } });
});
await new Promise<void>(r => stripeApi.listen(0, "127.0.0.1", r));
const pay = (id: string) => Object.assign(mock.sessions.get(id)!, { status: "complete", payment_status: "paid", payment_intent: `pi_test_${id.slice(-6)}` });
const expire = (id: string) => Object.assign(mock.sessions.get(id)!, { status: "expired" });

const WEBHOOK_SECRET = "whsec_fixture_local_only_not_a_secret";
Object.assign(process.env, {
  PAYMENTS_ENABLED: "true", STRIPE_ENV: "test", STRIPE_SECRET_KEY: "sk_test_fixture_local_only_not_a_key", STRIPE_WEBHOOK_SECRET: WEBHOOK_SECRET,
  STRIPE_API_BASE: `http://127.0.0.1:${(stripeApi.address() as any).port}`, APP_PUBLIC_URL: "https://app.example.invalid", SITE_PUBLIC_URL: "https://site.example.invalid",
  FORFAIT_VALIDITY_FROM: "2026-01-01", PAYMENT_CHECKOUT_MINUTES: "30", PAYMENT_HOLD_HOURS: "24",
});

const { registerRoutes } = await import("../server/routes");
const { db } = await import("../server/db");
const S = await import("../shared/schema");
const { parisLocal } = await import("../shared/agenda");
const P = await import("../server/payment/service");
const { drainSupportMail } = await import("../server/support/mail");
const app = express();
app.use(express.json({ verify: (req, _res, buf) => { (req as any).rawBody = buf; } }));
const server = createServer(app);
await registerRoutes(server, app);
await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
const origin = `http://127.0.0.1:${(server.address() as any).port}`;
const results: string[] = [];
const ok = (label: string) => { results.push(`OK  ${label}`); console.log(`OK  ${label}`); };
const password = "FixtureUser-P42-NotReal";
function browser(name: string) {
  let cookie = "";
  return async (p: string, method = "GET", data?: unknown, status = 200) => {
    const r = await fetch(origin + p, { method, headers: { cookie, "Content-Type": "application/json", "X-Site-Request": "1" }, body: method === "GET" ? undefined : JSON.stringify(data ?? {}) });
    if (r.headers.has("set-cookie")) cookie = r.headers.get("set-cookie")!.split(";")[0];
    const text = await r.text();
    let out: any = text;
    try { out = text ? JSON.parse(text) : null; } catch { /* */ }
    assert.equal(r.status, status, `[${name}] ${method} ${p}: ${out?.message || ""}`);
    return out;
  };
}
const visitor = browser("visiteur"), direction = browser("direction"), planner = browser("planning"), clientA = browser("client A"), clientB = browser("client B"), clientC = browser("client C");
const person = (email: string, firstName: string, lastName: string) => ({ firstName, lastName, email, phone: "0600000000", password });
const resetLimits = () => db.delete(S.supportLimits);
const dayIn = (days: number) => parisLocal(new Date(Date.now() + days * 86_400_000)).slice(0, 10);
const workday = (from: number) => { let i = from; while ([0].includes(new Date(`${dayIn(i)}T12:00:00Z`).getUTCDay())) i++; return dayIn(i); };
const signer = new Stripe("sk_test_fixture_local_only_not_a_key");
let evt = 0;
async function webhook(type: string, object: unknown, options: { livemode?: boolean; secret?: string; id?: string; signature?: string | null } = {}) {
  const payload = JSON.stringify({ id: options.id ?? `evt_test_${++evt}`, object: "event", type, livemode: options.livemode ?? false, created: Math.floor(Date.now() / 1000), api_version: Stripe.API_VERSION, data: { object } });
  const signature = options.signature === null ? undefined : options.signature ?? signer.webhooks.generateTestHeaderString({ payload, secret: options.secret ?? WEBHOOK_SECRET });
  const r = await fetch(`${origin}/api/payments/stripe/webhook`, { method: "POST", headers: { "Content-Type": "application/json", ...(signature ? { "Stripe-Signature": signature } : {}) }, body: payload });
  return { status: r.status, id: JSON.parse(payload).id as string };
}
const settle = async (id: string) => { for (let i = 0; i < 100; i++) { const [row] = await db.select().from(S.paymentEvents).where(eq(S.paymentEvents.id, id)); if (row?.processedAt || row?.error) return row; await new Promise(r => setTimeout(r, 30)); } throw new Error(`événement ${id} non traité`); };
const order = async (id: string) => (await db.select().from(S.paymentOrders).where(eq(S.paymentOrders.id, id)))[0];
const dossier = async (threadId: string) => (await db.select().from(S.agendaDossiers).where(eq(S.agendaDossiers.threadId, threadId)))[0];
const activeOccupations = async (threadId: string) => db.select().from(S.agendaOccupations).where(and(eq(S.agendaOccupations.threadId, threadId), isNull(S.agendaOccupations.releasedAt)));

try {
  // ——— Comptes, espace et grille active (Équilibre, cadrage de décembre 2026) ———
  const dir = await direction("/api/auth/register", "POST", person("direction@example.invalid", "Dora", "Direction"));
  await db.update(S.users).set({ role: "admin" }).where(eq(S.users.id, dir.id));
  await planner("/api/auth/register", "POST", person("planning@example.invalid", "Paul", "Planning"));
  await direction("/api/team/planning/team/roles", "POST", { email: "planning@example.invalid", role: "planning", verified: true });
  const userA = await clientA("/api/auth/register", "POST", person("client-a@example.invalid", "Ambre", "Fixture"));
  await clientB("/api/auth/register", "POST", person("client-b@example.invalid", "Basile", "Fixture"));
  const userC = await clientC("/api/auth/register", "POST", person("client-c@example.invalid", "Chloé", "Fixture"));
  const [room] = await db.insert(S.spaces).values({ name: "Espace Équilibre - recette", slug: "espace-equilibre", description: "Fixture", surface: 13, capacity: "fixture",
    hourlyPrice: "12.00", halfDayPrice: "39.00", dayPrice: "69.00", price10h: "120.00", price30h: "360.00", price60h: "720.00", price90h: "1080.00", equipment: [], usageTypes: [], isActive: true }).returning();
  const rules = { capacity: 5, before: 15, after: 15, lead: 120, startStep: 15, hourlyOffer: true, appointmentDays: [], edgeMargins: false,
    openings: [1, 2, 3, 4, 5, 6].map(day => ({ day, start: "08:00", end: "20:00" })).concat([{ day: 0, start: "09:00", end: "18:00" }]),
    rates: [{ formula: "hour", min: 60, max: 630, step: 30 }, { formula: "half_day", min: 240, max: 240 }, { formula: "full_day", min: 420, max: 420 }], reason: "Règles de la grille de décembre 2026 (recette)" };
  await direction(`/api/admin/agenda/rooms/${room.id}`, "PUT", rules);

  const { spawnSync } = await import("node:child_process");
  const runImport = (...args: string[]) => {
    const r = spawnSync("./node_modules/.bin/tsx", ["script/training-sessions-2027.ts", ...args], { env: process.env, encoding: "utf8" });
    if (r.status !== 0) throw new Error(`import : ${r.stderr.slice(-800)}`);
    return r.stdout;
  };
  const T = [["blanchiment-dentaire", "Blanchiment dentaire cosmétique", "690.00", []], ["extensions-de-cils", "Extensions de cils", "690.00", [{ label: "Forfait 1", price: "690.00" }, { label: "Forfait 2", price: "850.00" }]],
    ["head-spa", "Head spa", "690.00", []], ["rehaussement-cils-browlift", "Réhaussement de cils, Browlift, Restructuration et teinture", "690.00", []],
    ["lissage-bresilien-botox-capillaire", "Lissage brésilien & Soin Botox Capillaire", "450.00", []], ["pose-gel-capsules", "Pose gel + capsules", "750.00", []],
    ["hydra-face-peeling-nano", "Hydra Face — Peeling Doux — Nano Needling", "935.00", []]] as const;
  const trainingRows = await db.insert(S.trainings).values(T.map(([slug, title, price, priceOptions]) => ({ slug, title, price, priceOptions: priceOptions as any, description: "Fixture", duration: "7 heures", audience: "Fixture" }))).returning();
  const tid = (slug: string) => trainingRows.find(t => t.slug === slug)!.id;
  // Session existante (reprise de l'ancien site) : brouillon, 3 places, dans la salle à 5 personnes.
  await direction("/api/admin/agenda/sessions", "POST", { trainingId: tid("blanchiment-dentaire"), variant: null, spaceId: room.id, capacity: 3, staff: 1, location: "Maison Beaux Lieux",
    slots: [{ start: "2027-01-04T09:00", end: "2027-01-04T17:00" }], deadline: null, status: "draft", priceOverride: null });
  // Session déjà publiée (3 places) avec une demande en attente, comme Pose gel du 18/01 en production : l'import ne doit pas
  // prévenir la cliente d'une « modification » (incident du 14/12/2026 : horaires identiques jugés modifiés).
  const published = await direction("/api/admin/agenda/sessions", "POST", { trainingId: tid("pose-gel-capsules"), variant: null, spaceId: room.id, capacity: 3, staff: 1, location: "Maison Beaux Lieux",
    slots: ["2027-01-18", "2027-01-19", "2027-01-20"].map(d => ({ start: `${d}T09:00`, end: `${d}T17:00` })), deadline: null, status: "published", priceOverride: null });
  {
    await resetLimits();
    const q = await visitor("/api/agenda/training/quote", "POST", { trainingId: tid("pose-gel-capsules"), sessionId: published.id, variant: "Fonds propres" });
    await visitor("/api/agenda/training", "POST", { key: randomUUID(), firstName: "Attente", lastName: "Import", email: "attente@example.invalid", phone: "0600000000",
      trainingId: tid("pose-gel-capsules"), sessionId: published.id, variant: "Fonds propres", situation: "professional", funding: "personal", quote: q.fingerprint });
  }
  const mailsBefore = (await db.select().from(S.supportMail)).length;
  const notesBefore = (await db.select().from(S.supportNotifications)).length;

  // ——— Import : simulation, application, idempotence ———
  const dry = JSON.parse(runImport().split("\n").join("\n"));
  assert.equal(dry.mode, "simulation"); assert.equal((await db.select().from(S.agendaSessions)).length, 2, "Simulation : aucune écriture");
  assert.equal(dry.sessions.filter((s: any) => /ABSENTE/.test(s.état)).length, 16);
  runImport("--appliquer", "--creer-manquantes");
  const sessions = await db.select().from(S.agendaSessions);
  assert.equal(sessions.length, 18, "18 sessions, aucun doublon");
  assert.ok(sessions.every(s => s.capacity === 4 && s.status === "published"));
  const [ruleRoom] = await db.select().from(S.agendaPolicies).where(eq(S.agendaPolicies.spaceId, room.id));
  assert.equal(ruleRoom.data.trainingSeats, 4); assert.equal(ruleRoom.data.capacity, 5, "Locations inchangées (5 personnes)");
  assert.equal(ruleRoom.data.lead, 60, "Réservation jusqu’à 1 h avant");
  {
    const { checkSchedule } = await import("../server/agenda/rooms");
    const { parseParis } = await import("../shared/agenda");
    const slot = { start: parseParis("2027-01-12T10:00").toISOString(), end: parseParis("2027-01-12T11:00").toISOString() };
    assert.equal(checkSchedule(ruleRoom.data, slot, parseParis("2027-01-12T08:55")), "available", "Demande à 1 h 05 du début : acceptée");
    assert.throws(() => checkSchedule(ruleRoom.data, slot, parseParis("2027-01-12T09:05")), /délai minimum/, "Demande à 55 min du début : refusée");
  }
  const again = runImport("--appliquer", "--creer-manquantes");
  assert.equal((await db.select().from(S.agendaSessions)).length, 18, "Seconde exécution : aucun doublon");
  assert.ok(JSON.parse(again.slice(0, again.lastIndexOf("}\n{") + 2) || again).sessions.every((s: any) => s.état === "à jour"));
  assert.equal((await db.select().from(S.supportMail)).length, mailsBefore, "Import : aucun e-mail (demande en attente comprise)");
  assert.equal((await db.select().from(S.supportNotifications)).length, notesBefore, "Import : aucune notification Mon compte");
  assert.equal((await dossier((await db.select().from(S.agendaDossiers).where(eq(S.agendaDossiers.sessionId, published.id)))[0].threadId)).status, "received", "Demande en attente préservée");
  ok("Import des 18 sessions : simulation sans écriture ; application (sessions reprises 3 → 4 places (brouillon publié ; publiée avec demande en attente, sans e-mail ni notification), 16 créées, plafond formations 4 dans la salle, locations toujours à 5, délai minimum 60 min : accepté à 1 h 05, refusé à 55 min) ; seconde exécution sans doublon ni changement ; aucune notification");

  // ——— Calendrier public : janvier et février ———
  const cal = await visitor("/api/agenda/calendar?months=2027-01,2027-02");
  const jan = cal.filter((s: any) => s.firstDay.startsWith("2027-01")), feb = cal.filter((s: any) => s.firstDay.startsWith("2027-02"));
  assert.equal(jan.length, 9); assert.equal(feb.length, 9);
  const ext = cal.find((s: any) => s.firstDay === "2027-01-06");
  assert.deepEqual([ext.title, ext.lastDay, ext.days, ext.price, ext.priceFrom, ext.seats, ext.capacity], ["Extensions de cils", "2027-01-08", 3, "690.00", true, 4, 4]);
  const hydra = cal.find((s: any) => s.firstDay === "2027-01-21");
  assert.deepEqual([hydra.days, hydra.price, hydra.priceFrom], [2, "935.00", false]);
  assert.equal(cal.find((s: any) => s.firstDay === "2027-01-15").price, "450.00");
  ok("Calendrier : janvier 9 sessions, février 9 ; formation de plusieurs jours = une session (Extensions 6→8 janvier, 3 jours) ; tarifs 690 / 935 / 450 € ; « à partir de » pour Extensions (2 variantes) ; 4 places");

  // ——— Quatre places : demandes, confirmations, 5e, concurrence, annulation ———
  const target = cal.find((s: any) => s.firstDay === "2027-01-13");
  const ask = async (i: number, status = 200) => {
    await resetLimits();
    const q = await visitor("/api/agenda/training/quote", "POST", { trainingId: target.trainingId, sessionId: target.id, variant: "Fonds propres" }, status === 409 ? 409 : 200);
    if (status === 409) return q;
    const r = await visitor("/api/agenda/training", "POST", { key: randomUUID(), firstName: "Apprenante", lastName: `N${i}`, email: `app${i}@example.invalid`, phone: "0600000000",
      trainingId: target.trainingId, sessionId: target.id, variant: "Fonds propres", situation: "professional", funding: "personal", quote: q.fingerprint });
    const [t] = await db.select().from(S.supportThreads).where(eq(S.supportThreads.reference, r.reference));
    return t.id as string;
  };
  const detail = async (threadId: string) => planner(`/api/team/agenda/dossiers/${threadId}`);
  const decide = async (threadId: string, data: Record<string, unknown>, status = 200) => { const d = await detail(threadId); return planner(`/api/team/agenda/dossiers/${threadId}`, "PATCH", { key: randomUUID(), version: d.version, ...data }, status); };
  const seats = async () => (await visitor(`/api/agenda/training/${target.trainingId}`)).find((s: any) => s.id === target.id);
  const ids: string[] = [];
  for (let i = 0; i < 6; i++) ids.push(await ask(i));
  assert.equal((await seats()).seats, 4, "6 demandes en attente : aucune place consommée");
  for (let i = 0; i < 3; i++) await decide(ids[i], { status: "confirmed" });
  assert.equal((await seats()).seats, 1);
  const race = await Promise.allSettled([decide(ids[3], { status: "confirmed" }), decide(ids[4], { status: "confirmed" })]);
  assert.equal(race.filter(r => r.status === "fulfilled").length, 1, "Concurrence : une seule confirmation pour la dernière place");
  const s1 = await seats();
  assert.equal(s1.availability, "waitlist"); assert.equal(s1.seats, 0);
  await decide(ids[5], { status: "confirmed" }, 409);
  assert.match((await ask(99, 409)).message, /complète/);
  const confirmedCount = (await db.select().from(S.agendaDossiers).where(and(eq(S.agendaDossiers.sessionId, target.id), eq(S.agendaDossiers.status, "confirmed")))).length;
  assert.equal(confirmedCount, 4, "Jamais plus de 4 confirmées");
  ok("4 places : demandes en attente sans effet sur les places ; 4 confirmations → « Complet » ; dernière place disputée par deux confirmations simultanées : une seule passe ; 5e confirmation refusée (409) ; nouvelle demande refusée sur session complète");

  await decide(ids[0], { status: "cancelled", reason: "Annulation demandée par l’apprenante" });
  const s2 = await seats();
  assert.equal(s2.availability, "open"); assert.equal(s2.seats, 1);
  await decide(ids[0], { status: "confirmed" }, 409);
  const refused = ids.find((_, i) => i >= 3 && i <= 5 && true)!;
  ok("Annulation : la place est libérée (« Dernière place disponible ») ; une inscription annulée ne peut pas être réactivée");
  void refused;

  // ——— Administration : synthèse ———
  const admin = await direction("/api/admin/agenda/sessions");
  const row = admin.find((s: any) => s.id === target.id);
  assert.deepEqual([row.confirmed, row.remaining, row.capacity], [3, 1, 4]);
  assert.ok(row.pending >= 1); assert.equal(row.dueCents, 3 * 69000);
  await clientA("/api/admin/agenda/sessions", "GET", undefined, 403);
  ok("Administration › Formations : confirmées 3/4, en attente, places restantes 1, montant dû 2 070 € ; client refusé");

  // ——— Paiement après confirmation (parcours A), réglage dédié désactivé par défaut ———
  const learner = ids[1];
  await db.update(S.supportThreads).set({ clientId: userA.id }).where(eq(S.supportThreads.id, learner));
  assert.equal((await db.select().from(S.agendaDossiers).where(eq(S.agendaDossiers.threadId, learner)))[0].validatedPrice, "690.00", "Montant validé à la confirmation");
  assert.equal((await clientA(`/api/payments/thread/${learner}`)).settlement, null);
  await resetLimits();
  await clientA(`/api/payments/thread/${learner}/settle`, "POST", { surface: "site" }, 409);
  await direction("/api/team/planning/team/settings/confirmed_online_payment", "PUT", { enabled: true, reason: "Locations seulement" });
  await resetLimits();
  await clientA(`/api/payments/thread/${learner}/settle`, "POST", { surface: "site" }, 409);
  await direction("/api/team/planning/team/settings/training_online_payment", "PUT", { enabled: true, reason: "Recette formations" });
  await new Promise(r => setTimeout(r, 20));
  const tv = await planner(`/api/team/payments/thread/${learner}`);
  assert.equal(tv.state, "verify", "Confirmée avant l’activation : à vérifier");
  await planner(`/api/team/payments/thread/${learner}/open`, "POST", { key: randomUUID(), reason: "Aucun règlement reçu" });
  const v = (await clientA(`/api/payments/thread/${learner}`)).settlement;
  assert.deepEqual([v.state, v.remainingCents, v.eligible], ["unpaid", 69000, true]);
  await resetLimits();
  const pay1 = await clientA(`/api/payments/thread/${learner}/settle`, "POST", { surface: "site" });
  assert.equal(Number(mock.lastParams.line_items[0].price_data.unit_amount), 69000);
  assert.match(mock.lastParams.line_items[0].price_data.product_data.name, /^Formation Head spa · 13\/01\/2027/);
  pay(pay1.url.split("/pay/")[1]);
  const ev = await webhook("checkout.session.completed", mock.sessions.get(pay1.url.split("/pay/")[1]));
  assert.equal((await settle(ev.id)).outcome, "fait");
  assert.equal((await clientA(`/api/payments/thread/${learner}`)).settlement.state, "paid");
  assert.equal((await db.select().from(S.agendaDossiers).where(eq(S.agendaDossiers.threadId, learner)))[0].status, "confirmed");
  assert.equal((await seats()).seats, 1, "Le paiement ne consomme pas de place");
  ok("Paiement après confirmation (parcours A) : coupé par défaut, indépendant du réglage des locations ; une fois ouvert, 690 € calculés par le serveur, libellé « Formation Head spa · 13/01/2027 » ; inscription toujours confirmée, places inchangées");

  // ——— E-mails : accusé de réception et confirmation ———
  const sent: { subject: string; text: string }[] = [];
  await db.update(S.supportMail).set({ status: "sent" }).where(and(eq(S.supportMail.status, "queued"), sql`${S.supportMail.threadId} not in (${ids[2]}, ${learner})`));
  await drainSupportMail(async mail => { sent.push(mail); }, { origin: "https://site.example.invalid", team: null });
  const receipt = sent.find(m => m.subject.startsWith("Votre demande a été enregistrée"));
  assert.ok(receipt); assert.match(receipt!.text, /Formation : Head spa/); assert.match(receipt!.text, /Dates : mercredi 13 janvier 2027/);
  assert.match(receipt!.text, /Tarif : 690,00 € TTC/); assert.match(receipt!.text, /soumise à confirmation/);
  const status = sent.find(m => m.subject.includes("changé de statut") && /Statut de l’inscription : Confirmée/.test(m.text));
  assert.ok(status); assert.match(status!.text, /Montant validé : 690,00 € TTC/); assert.match(status!.text, /Lieu : Maison Beaux Lieux/);
  const withTime = sent.map(m => m.text.split("\n").filter(l => /^(Dates?|Formation|Date et créneau) :/.test(l) && /\d{1,2}[:h]\d{2}/.test(l))).flat();
  assert.deepEqual(withTime, [], "Aucun horaire de session communiqué");
  const paidMail = sent.find(m => m.subject.startsWith("Paiement reçu : votre inscription est réglée"));
  assert.ok(paidMail); assert.match(paidMail!.text, /Formation : Head spa/);
  ok("E-mails : accusé de réception (formation, dates sans horaire, tarif, « soumise à confirmation ») ; confirmation (montant validé, lieu, statut) ; reçu de paiement adapté à la formation");

  console.log(`\nCalendrier des formations vérifié : ${results.length} groupes de contrôles conformes (Stripe simulé, aucun paiement réel).`);
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  server.close(); stripeApi.close();
}
process.exit(process.exitCode ?? 0);
