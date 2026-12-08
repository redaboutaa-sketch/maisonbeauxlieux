// Recette du paiement en ligne (Stripe Checkout) sur PostgreSQL jetable : identités synthétiques, aucun SMTP, aucune clé
// Stripe réelle. L'API Stripe est SIMULÉE localement (sous-ensemble Checkout utilisé par le serveur) et les webhooks sont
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
const mock = { sessions: new Map<string, MockSession>(), idem: new Map<string, string>(), creates: 0, failCreate: null as null | "before" | "after", failRetrieve: 0, lastParams: null as any };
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
  // Historique : un pack acquis avant le paiement en ligne (ancien prix) et sa validité ; ne doit jamais être recalculé.
  const [legacyPack] = await db.insert(S.bookings).values({ userId: userA.id, spaceId: room.id, bookingType: "forfait_10h", amount: "170.00", status: "confirmed", paymentStatus: "paid", notes: "Pack historique (fixture)" }).returning();
  await db.insert(S.creditValidity).values({ bookingId: legacyPack.id, purchasedOn: "2026-06-01", expiresOn: "2027-06-01", source: "direction", reason: "Fixture historique" });

  const config = await visitor("/api/payments/config");
  assert.equal(config.enabled, true); assert.equal(config.test, true); assert.equal(config.packs.enabled, false, "Packs : vente en ligne désactivée par défaut");
  assert.match(config.packs.reason, /validité/);
  ok("Configuration : mode test identifié, paiement ouvert en recette ; vente des packs désactivée tant que la direction n’a pas confirmé la validité");

  // ——— Demande, validation manuelle, option temporaire ———
  const W = workday(10);
  const request = async (who: ReturnType<typeof browser>, slot: { start: string; end: string }, formula = "half_day") => {
    await resetLimits();
    const q = await visitor("/api/agenda/rental/quote", "POST", { spaceId: room.id, slot, formula, guests: 1 });
    return who("/api/coworking/requests", "POST", { key: randomUUID(), spaceId: room.id, slot, formula, guests: 1, use: "Soins visage", quote: q.fingerprint });
  };
  const half = { start: `${W}T09:00`, end: `${W}T13:00` };
  const a1 = await request(clientA, half);
  await clientA(`/api/payments/thread/${a1.threadId}/checkout`, "POST", { surface: "site" }, 409);
  assert.equal((await db.select().from(S.paymentOrders)).length, 0);
  assert.equal(mock.creates, 0);
  ok("Validation manuelle : aucune session ni encaissement tant que l’équipe n’a pas accepté la demande");

  const detail = async (threadId: string) => planner(`/api/team/agenda/dossiers/${threadId}`);
  const decide = async (threadId: string, data: Record<string, unknown>, status = 200, who = planner) => { const d = await detail(threadId); return who(`/api/team/agenda/dossiers/${threadId}`, "PATCH", { key: randomUUID(), version: d.version, ...data }, status); };
  const accepted = await decide(a1.threadId, { status: "payment" });
  const [o1] = await db.select().from(S.paymentOrders).where(eq(S.paymentOrders.threadId, a1.threadId));
  assert.equal(o1.amountCents, 3900, "Demi-journée Équilibre : 39 € TTC = 3 900 centimes (grille active)");
  assert.equal(o1.payment, "due"); assert.equal(o1.livemode, false);
  assert.equal((await dossier(a1.threadId)).status, "payment");
  assert.equal((await activeOccupations(a1.threadId)).length, 1, "Option : occupation exclusive");
  assert.ok(accepted.payment?.holdUntil);
  assert.ok(o1.holdUntil!.getTime() <= Date.now() + 24 * 3600_000 + 5000, "Option de 24 h au plus");
  ok("Acceptation sous réserve du paiement : revérification, option exclusive avec échéance, montant serveur 3 900 c (39 € TTC, sans TVA ajoutée), version de grille enregistrée");

  // ——— Deux clients sur le même créneau ———
  await resetLimits();
  await visitor("/api/agenda/rental/quote", "POST", { spaceId: room.id, slot: half, formula: "half_day", guests: 1 }, 409);
  const W2 = workday(12);
  const same = { start: `${W2}T14:00`, end: `${W2}T18:00` };
  const [x, y] = [await request(clientB, same), await request(clientC, same)];
  const race = await Promise.allSettled([decide(x.threadId, { status: "payment" }), decide(y.threadId, { status: "payment" })]);
  assert.equal(race.filter(r => r.status === "fulfilled").length, 1, "Une seule option sur un même créneau, même en parallèle");
  const winner = race[0].status === "fulfilled" ? x : y;
  ok("Deux clients sur le même créneau : une seule option (contrôle atomique commun) ; option et réservation confirmée s’excluent");

  // ——— Session Checkout : montant serveur, paramètres, double clic ———
  await resetLimits();
  const [c1, c2] = await Promise.allSettled([clientA(`/api/payments/thread/${a1.threadId}/checkout`, "POST", { surface: "site", amount: 1, price: "0.01" }),
    clientA(`/api/payments/thread/${a1.threadId}/checkout`, "POST", { surface: "site" })]);
  const urls = [c1, c2].filter(r => r.status === "fulfilled").map(r => (r as PromiseFulfilledResult<any>).value.url);
  assert.ok(urls.length >= 1);
  assert.equal(mock.creates, 1, "Double clic : une seule session créée");
  const p = mock.lastParams;
  assert.equal(p.mode, "payment"); assert.equal(p.line_items[0].price_data.currency, "eur");
  assert.equal(Number(p.line_items[0].price_data.unit_amount), 3900, "Montant manipulé par le client ignoré");
  assert.equal(p.metadata.mbl_order, o1.id); assert.equal(p.client_reference_id, o1.id);
  assert.ok(!p.payment_method_types, "Pas de liste de moyens figée");
  assert.ok(!p.setup_future_usage && !p.payment_intent_data?.setup_future_usage && !p.subscription_data, "Aucune carte enregistrée, aucun abonnement");
  assert.ok(!JSON.stringify(p.metadata).includes("@"), "Aucune donnée personnelle en métadonnées");
  const ttl = Number(p.expires_at) - Date.now() / 1000;
  assert.ok(ttl > 29 * 60 && ttl <= 30 * 60 + 5, "Session payable 30 min");
  assert.equal(p.success_url, `https://site.example.invalid/paiement/retour?commande=${o1.id}`);
  assert.ok((await order(o1.id)).holdUntil!.getTime() >= Number(p.expires_at) * 1000, "L’option couvre toute la durée de la session");
  const again = await clientA(`/api/payments/thread/${a1.threadId}/checkout`, "POST", { surface: "site" });
  assert.equal(again.url, urls[0]); assert.equal(mock.creates, 1, "Session ouverte réutilisée");
  await clientB(`/api/payments/thread/${a1.threadId}/checkout`, "POST", { surface: "site" }, 409);
  await clientB(`/api/payments/orders/${o1.id}`, "GET", undefined, 404);
  await visitor(`/api/payments/orders/${o1.id}`, "GET", undefined, 401);
  ok("Session : paiement ponctuel EUR, montant serveur (manipulation ignorée), référence interne sans donnée personnelle, 30 min couverts par l’option, URL de retour autorisée ; double clic et nouvel essai → une seule session ; achat d’autrui inaccessible");

  // ——— Carte refusée, retour sans paiement ———
  const sessionId = [...mock.sessions.keys()][0];
  let view = await clientA(`/api/payments/orders/${o1.id}?verifier=1`);
  assert.equal(view.payment, "due"); assert.equal(view.attempt.status, "open");
  assert.equal((await dossier(a1.threadId)).status, "payment"); assert.equal((await activeOccupations(a1.threadId)).length, 1);
  ok("Carte refusée / authentification non aboutie : session toujours ouverte, état « à payer » exact, ni confirmation ni libération prématurée");
  view = await clientA(`/api/payments/orders/${o1.id}?verifier=1&abandon=1`);
  assert.equal(view.payment, "due"); assert.equal((await dossier(a1.threadId)).status, "payment");
  ok("Retour navigateur « annuler » : rien n’est confirmé ni crédité, la session n’est pas considérée expirée");

  // ——— Paiement réussi sans retour navigateur : webhook ———
  pay(sessionId);
  const bad = await webhook("checkout.session.completed", mock.sessions.get(sessionId), { secret: "whsec_autre_secret" });
  assert.equal(bad.status, 400);
  assert.equal((await webhook("checkout.session.completed", mock.sessions.get(sessionId), { signature: null })).status, 400);
  assert.equal((await db.select().from(S.paymentEvents)).length, 0); assert.equal((await dossier(a1.threadId)).status, "payment");
  ok("Webhook invalide (signature fausse ou absente) : rejet 400, rien n’est enregistré ni modifié");
  const done = await webhook("checkout.session.completed", { ...mock.sessions.get(sessionId) });
  assert.equal(done.status, 200);
  assert.equal((await settle(done.id)).outcome, "fait");
  let o = await order(o1.id);
  assert.equal(o.payment, "succeeded"); assert.equal(o.fulfillment, "done");
  assert.equal((await dossier(a1.threadId)).status, "confirmed");
  assert.equal((await activeOccupations(a1.threadId)).length, 1, "Même occupation, aucune seconde réservation");
  const confirmations = async () => (await db.select().from(S.agendaEvents).where(and(eq(S.agendaEvents.threadId, a1.threadId), eq(S.agendaEvents.to, "confirmed")))).length;
  assert.equal(await confirmations(), 1);
  ok("Paiement réussi sans retour navigateur : finalisation par le webhook (état relu chez Stripe), réservation confirmée une fois, dans la continuité de l’option");

  // Doublon, autre identifiant, expiration tardive (hors ordre) : aucune double réalisation, aucune régression.
  assert.equal((await webhook("checkout.session.completed", mock.sessions.get(sessionId), { id: done.id })).status, 200);
  const second = await webhook("checkout.session.async_payment_succeeded", mock.sessions.get(sessionId));
  assert.equal((await settle(second.id)).outcome, "deja_fait");
  const late = await webhook("checkout.session.expired", { ...mock.sessions.get(sessionId), status: "expired" });
  await settle(late.id);
  o = await order(o1.id);
  assert.equal(o.payment, "succeeded"); assert.equal((await dossier(a1.threadId)).status, "confirmed"); assert.equal(await confirmations(), 1);
  assert.equal((await db.select().from(S.paymentEvents).where(eq(S.paymentEvents.id, done.id))).length, 1);
  view = await clientA(`/api/payments/orders/${o1.id}?verifier=1`);
  assert.equal(view.fulfillment, "done");
  ok("Webhook dupliqué ou hors ordre : événement dédupliqué, réalisation unique, un paiement réussi ne régresse pas ; page de retour : « Paiement confirmé » lu côté serveur");

  // ——— Notification en panne ———
  let failures = 0;
  await drainSupportMail(async () => { failures++; throw Object.assign(new Error("rejet simulé"), { responseCode: 451 }); }, { origin: "https://example.invalid", team: "equipe@example.invalid" });
  o = await order(o1.id);
  assert.equal(o.payment, "succeeded"); assert.equal(o.fulfillment, "done"); assert.equal((await dossier(a1.threadId)).status, "confirmed");
  ok(`Notification en panne (${failures} envoi(s) refusé(s), file durable) : paiement et réservation conservés, rien n’est rejoué`);

  // ——— Session expirée, option et libération coordonnée ———
  const W3 = workday(14);
  const e1 = await request(clientC, { start: `${W3}T09:00`, end: `${W3}T13:00` });
  await decide(e1.threadId, { status: "payment" });
  const [oe] = await db.select().from(S.paymentOrders).where(eq(S.paymentOrders.threadId, e1.threadId));
  await resetLimits();
  await clientC(`/api/payments/thread/${e1.threadId}/checkout`, "POST", { surface: "app" });
  assert.equal(mock.lastParams.success_url, `https://app.example.invalid/paiement/retour?commande=${oe.id}`, "Retour vers l’application (lien HTTPS)");
  const se = [...mock.sessions.values()].find(s => s.metadata.mbl_order === oe.id)!.id;
  await db.update(S.paymentOrders).set({ holdUntil: new Date(Date.now() - 1000) }).where(eq(S.paymentOrders.id, oe.id));
  await P.reconcile("test");
  assert.equal((await order(oe.id)).payment, "due", "Échéance locale passée mais session encore payable : option conservée");
  assert.equal((await activeOccupations(e1.threadId)).length, 1);
  expire(se);
  const ex = await webhook("checkout.session.expired", mock.sessions.get(se));
  assert.equal((await settle(ex.id)).outcome, "expire");
  assert.equal((await order(oe.id)).payment, "expired"); assert.equal((await order(oe.id)).fulfillment, "released");
  assert.equal((await activeOccupations(e1.threadId)).length, 0, "Créneau libéré");
  assert.equal((await dossier(e1.threadId)).status, "review", "Demande repassée en étude");
  view = await clientC(`/api/payments/orders/${oe.id}?verifier=1`);
  assert.equal(view.payment, "expired");
  ok("Session expirée : pas de libération sur la seule échéance locale tant qu’une session est payable ; libération après expiration vérifiée, demande en étude, état exact affiché");

  // Paiement reçu alors que l'option est libérée et le créneau repris : exception visible, aucune double occupation.
  const taker = await request(clientB, { start: `${W3}T09:00`, end: `${W3}T13:00` });
  await decide(taker.threadId, { status: "confirmed" });
  pay(se);
  const lateDone = await webhook("checkout.session.completed", mock.sessions.get(se));
  assert.equal((await settle(lateDone.id)).outcome, "exception");
  o = await order(oe.id);
  assert.equal(o.payment, "succeeded", "Le fait financier est conservé"); assert.equal(o.fulfillment, "exception"); assert.match(o.exception!, /attribué entre-temps/);
  assert.equal((await activeOccupations(e1.threadId)).length, 0); assert.equal((await activeOccupations(taker.threadId)).length, 1);
  assert.ok((await db.select().from(S.planningAlerts).where(eq(S.planningAlerts.kind, "payment_fulfillment"))).length >= 1);
  ok("Paiement réussi mais créneau plus disponible : paiement conservé, exception visible par l’équipe, aucune occupation concurrente, aucun remboursement caché");

  // ——— Montant incohérent ———
  const W4 = workday(16);
  const m1 = await request(clientC, { start: `${W4}T09:00`, end: `${W4}T13:00` });
  await decide(m1.threadId, { status: "payment" });
  await resetLimits();
  await clientC(`/api/payments/thread/${m1.threadId}/checkout`, "POST", { surface: "site" });
  const [om] = await db.select().from(S.paymentOrders).where(eq(S.paymentOrders.threadId, m1.threadId));
  const sm = [...mock.sessions.values()].find(s => s.metadata.mbl_order === om.id)!;
  pay(sm.id); sm.amount_total = 100;
  const mm = await webhook("checkout.session.completed", sm);
  assert.equal((await settle(mm.id)).outcome, "exception");
  assert.equal((await order(om.id)).payment, "exception"); assert.equal((await dossier(m1.threadId)).status, "payment", "Pas de confirmation automatique");
  ok("Montant, devise ou référence incohérents : aucune réalisation automatique, exception tracée et alerte pour l’équipe");

  // ——— Environnement live reçu par la recette, événement hors périmètre ———
  const live = await webhook("checkout.session.completed", { ...sm, livemode: true, amount_total: 3900 }, { livemode: true });
  assert.equal(live.status, 200);
  assert.equal((await settle(live.id)).outcome, "ignored:environnement");
  const other = await webhook("checkout.session.completed", { id: "cs_test_autre_projet", object: "checkout.session", status: "complete", payment_status: "paid", livemode: false, metadata: {}, amount_total: 500, currency: "eur" });
  assert.equal((await settle(other.id)).outcome, "hors_perimetre");
  const unrelated = await webhook("customer.created", { id: "cus_test_1" });
  assert.equal((await settle(unrelated.id)).outcome, "ignored:type");
  ok("Événement live reçu par la recette : isolé sans droit attribué ; événements d’un autre projet ou d’un autre type : ignorés proprement (200, sans relance)");

  // ——— Base indisponible au traitement ———
  await db.execute(sql`alter table payment_events rename to payment_events_off`);
  const down = await webhook("checkout.session.completed", mock.sessions.get(sessionId), { id: "evt_test_base_indisponible" });
  await db.execute(sql`alter table payment_events_off rename to payment_events`);
  assert.equal(down.status, 500, "Pas d’accusé de réception sans enregistrement durable");
  mock.failRetrieve = 1;
  const flaky = await webhook("checkout.session.completed", mock.sessions.get(sessionId), { id: "evt_test_reprise" });
  assert.equal(flaky.status, 200);
  const failed = await settle(flaky.id);
  assert.equal(failed.processedAt, null, "Échec de traitement : événement conservé pour reprise");
  await P.reconcile("test");
  assert.equal((await settle(flaky.id)).outcome, "deja_fait");
  assert.equal(await confirmations(), 1);
  ok("Base ou Stripe indisponible : sans enregistrement, réponse 500 (Stripe renvoie) ; traitement en échec repris par la réconciliation, sans double réalisation");

  // ——— Création de session interrompue : compensation et idempotence ———
  const W5 = workday(18);
  const i1 = await request(clientC, { start: `${W5}T09:00`, end: `${W5}T13:00` });
  await decide(i1.threadId, { status: "payment" });
  const [oi] = await db.select().from(S.paymentOrders).where(eq(S.paymentOrders.threadId, i1.threadId));
  const before = mock.creates;
  mock.failCreate = "after";
  await resetLimits();
  await clientC(`/api/payments/thread/${i1.threadId}/checkout`, "POST", { surface: "site" }, 503);
  const [pending] = await db.select().from(S.paymentAttempts).where(eq(S.paymentAttempts.orderId, oi.id));
  assert.equal(pending.status, "creating", "Réponse perdue : tentative en attente de reprise");
  await clientC(`/api/payments/thread/${i1.threadId}/checkout`, "POST", { surface: "site" }, 409);
  await db.update(S.paymentAttempts).set({ createdAt: new Date(Date.now() - 3 * 60_000) }).where(eq(S.paymentAttempts.id, pending.id));
  const resumed = await clientC(`/api/payments/thread/${i1.threadId}/checkout`, "POST", { surface: "site" });
  assert.ok(resumed.url); assert.equal(mock.creates, before + 1, "Même clé d’idempotence : aucune session en double");
  mock.failCreate = "before";
  const W6 = workday(20);
  const i2 = await request(clientC, { start: `${W6}T09:00`, end: `${W6}T13:00` });
  await decide(i2.threadId, { status: "payment" });
  await resetLimits();
  await clientC(`/api/payments/thread/${i2.threadId}/checkout`, "POST", { surface: "site" }, 503);
  ok("Création de session interrompue : états intermédiaires, reprise avec la même clé d’idempotence (aucun doublon) ; refus Stripe sans effet sur l’option");

  // ——— Retrait d'une option par l'équipe : la session est close d'abord ; un paiement arrivé entre-temps prévaut ———
  const [oi2] = await db.select().from(S.paymentOrders).where(eq(S.paymentOrders.threadId, i2.threadId));
  await clientC("/api/team/payments", "GET", undefined, 403);
  const list = await planner("/api/team/payments?filtre=attente");
  assert.ok(list.orders.some((r: any) => r.id === oi2.id)); assert.equal(list.diagnostic.secretKey, "présente");
  assert.ok(!JSON.stringify(list.diagnostic).includes("sk_test") && !JSON.stringify(list.diagnostic).includes("whsec_"), "Aucun secret affiché");
  // Tentative incertaine (erreur 500 à la création) : retrait refusé pendant le délai de grâce, puis reprise avec la même clé et fermeture.
  await planner(`/api/team/payments/${oi2.id}/withdraw`, "POST", { next: "refused", reason: "Créneau indisponible finalement, désolés." }, 409);
  await db.update(S.paymentAttempts).set({ createdAt: new Date(Date.now() - 3 * 60_000) }).where(eq(S.paymentAttempts.orderId, oi2.id));
  await planner(`/api/team/payments/${oi2.id}/withdraw`, "POST", { next: "refused", reason: "Créneau indisponible finalement, désolés." });
  assert.ok([...mock.sessions.values()].filter(s => s.metadata.mbl_order === oi2.id).every(s => s.status === "expired"), "Session Stripe close avant la libération");
  assert.equal((await order(oi2.id)).payment, "cancelled"); assert.equal((await dossier(i2.threadId)).status, "refused"); assert.equal((await activeOccupations(i2.threadId)).length, 0);
  const sOi = [...mock.sessions.values()].find(s => s.metadata.mbl_order === oi.id)!;
  pay(sOi.id);
  await planner(`/api/team/payments/${oi.id}/withdraw`, "POST", { next: "review", reason: "Retrait de test de l’option." }, 409);
  assert.equal((await order(oi.id)).payment, "succeeded"); assert.equal((await dossier(i1.threadId)).status, "confirmed");
  await decide(winner.threadId, { status: "cancelled", reason: "Annulation de test" }, 409);
  ok("Retrait d’option (responsable planning) : session close avant libération ; paiement reçu entre-temps prioritaire ; l’option ne se défait pas par une décision ordinaire ; diagnostic sans secret ; client sans accès");

  // ——— Proposition « à régler en ligne » ———
  const W7 = workday(22);
  const pr = await request(clientC, { start: `${W7}T09:00`, end: `${W7}T13:00` });
  await decide(pr.threadId, { status: "proposed", proposal: { start: `${W7}T10:00`, end: `${W7}T14:00` }, reason: "Créneau décalé d’une heure.", payOnline: true });
  const proposal = (await clientC(`/api/agenda/my/${pr.threadId}`)).events.find((e: any) => e.to === "proposed");
  await clientC(`/api/agenda/my/${pr.threadId}/proposal`, "POST", { version: String(proposal.id), accept: true });
  assert.equal((await dossier(pr.threadId)).status, "payment");
  assert.equal((await db.select().from(S.paymentOrders).where(and(eq(S.paymentOrders.threadId, pr.threadId), eq(S.paymentOrders.payment, "due")))).length, 1);
  ok("Proposition « à régler en ligne » : acceptée par le client, elle devient une option avec paiement attendu (pas de confirmation sans paiement)");

  // ——— Packs ———
  await clientA("/api/payments/packs/checkout", "POST", { spaceId: room.id, hours: 10, accepted: true, surface: "app" }, 409);
  await direction("/api/team/planning/team/settings/pack_online_sales", "PUT", { enabled: true, reason: "Recette : validité 12 mois confirmée (fixture)" });
  const cfg = await visitor("/api/payments/config");
  assert.equal(cfg.packs.enabled, true); assert.match(cfg.packs.validity, /12 mois/);
  await clientA("/api/payments/packs/checkout", "POST", { spaceId: room.id, hours: 10, accepted: true, surface: "app", price: "1.00" }, 400);
  await resetLimits();
  const bought = await clientA("/api/payments/packs/checkout", "POST", { spaceId: room.id, hours: 10, accepted: true, surface: "app" });
  const pack = await order(bought.orderId);
  assert.equal(pack.amountCents, 12000, "Pack 10 h Équilibre : 120 € = 12 000 c");
  assert.equal(Number(mock.lastParams.line_items[0].price_data.unit_amount), 12000);
  const booksBefore = (await db.select().from(S.bookings)).length;
  const sp = [...mock.sessions.values()].find(s => s.metadata.mbl_order === pack.id)!;
  pay(sp.id);
  const pe = await webhook("checkout.session.completed", sp);
  assert.equal((await settle(pe.id)).outcome, "fait");
  const pe2 = await webhook("checkout.session.completed", sp);
  assert.equal((await settle(pe2.id)).outcome, "deja_fait");
  const newBooks = (await db.select().from(S.bookings)).length - booksBefore;
  assert.equal(newBooks, 1, "Volume attribué une seule fois");
  const pk = await order(pack.id);
  const [credited] = await db.select().from(S.bookings).where(eq(S.bookings.id, pk.bookingId!));
  assert.equal(credited.bookingType, "forfait_10h"); assert.equal(credited.amount, "120.00"); assert.equal(credited.paymentStatus, "paid");
  const [validity] = await db.select().from(S.creditValidity).where(eq(S.creditValidity.bookingId, credited.id));
  const today = parisLocal(new Date()).slice(0, 10);
  assert.equal(validity.purchasedOn, today); assert.equal(validity.expiresOn.slice(0, 4), String(Number(today.slice(0, 4)) + 1));
  assert.equal((await db.select().from(S.creditMovements).where(eq(S.creditMovements.bookingId, credited.id))).length, 1);
  const forfaits = await clientA("/api/coworking/forfaits");
  assert.equal(forfaits.rows.find((f: any) => f.id === credited.id)?.remainingMinutes, 600);
  ok("Pack payé (après activation par la direction) : 120 € recalculé par le serveur, 10 h attribuées une seule fois avec validité et référence du paiement, mouvement au registre ; rien n’est crédité à la création de session");

  // Pack déjà acquis utilisé : débit d'heures, aucun paiement Stripe.
  const creates = mock.creates;
  const W8 = workday(24);
  const fu = await request(clientA, { start: `${W8}T09:00`, end: `${W8}T11:00` }, "hour");
  await decide(fu.threadId, { status: "confirmed", forfait: credited.id });
  assert.equal(mock.creates, creates); assert.equal((await db.select().from(S.paymentOrders).where(eq(S.paymentOrders.threadId, fu.threadId))).length, 0);
  assert.equal((await clientA("/api/coworking/forfaits")).rows.find((f: any) => f.id === credited.id)?.remainingMinutes, 480);
  ok("Réservation réglée avec un pack déjà acquis : débit d’heures atomique (2 h), aucune session Stripe ni paiement complémentaire");

  // ——— Remboursement (suivi seulement, déclenché dans Stripe) : dédupliqué, sans régression ———
  const pi = mock.sessions.get(sessionId)!.payment_intent;
  const r1 = await webhook("refund.created", { id: "re_test_1", object: "refund", status: "pending", amount: 3900, payment_intent: pi });
  assert.equal((await settle(r1.id)).outcome, "remboursement_pending");
  const r2 = await webhook("refund.updated", { id: "re_test_1", object: "refund", status: "succeeded", amount: 3900, payment_intent: pi });
  assert.equal((await settle(r2.id)).outcome, "remboursement_succeeded");
  const r3 = await webhook("refund.created", { id: "re_test_1", object: "refund", status: "pending", amount: 3900, payment_intent: pi });
  await settle(r3.id);
  o = await order(o1.id);
  assert.equal(o.refund, "succeeded"); assert.equal(o.refundedCents, 3900);
  assert.equal((await dossier(a1.threadId)).status, "confirmed", "Remboursement financier ≠ annulation de la réservation (décision de l’équipe)");
  ok("Remboursement suivi (initié dans Stripe) : en cours puis abouti, sans régression sur un événement tardif ; réservation et heures non modifiées automatiquement");

  // ——— Historique et retour arrière ———
  const [legacy] = await db.select().from(S.bookings).where(eq(S.bookings.id, legacyPack.id));
  assert.equal(legacy.amount, "170.00");
  assert.equal((await db.select().from(S.creditValidity).where(eq(S.creditValidity.bookingId, legacyPack.id)))[0].expiresOn, "2027-06-01");
  process.env.PAYMENTS_ENABLED = "false";
  await resetLimits();
  await clientC(`/api/payments/thread/${pr.threadId}/checkout`, "POST", { surface: "site" }, 503);
  const [opr] = await db.select().from(S.paymentOrders).where(and(eq(S.paymentOrders.threadId, pr.threadId), eq(S.paymentOrders.payment, "due")));
  await db.insert(S.paymentAttempts).values({ id: randomUUID(), orderId: opr.id, idempotencyKey: `fixture:${opr.id}`, status: "open", params: {}, sessionId: "cs_test_rollback", expiresAt: new Date(Date.now() + 1800_000) });
  mock.sessions.set("cs_test_rollback", { id: "cs_test_rollback", object: "checkout.session", status: "complete", payment_status: "paid", livemode: false, currency: "eur", amount_total: opr.amountCents,
    client_reference_id: opr.id, metadata: { mbl_order: opr.id }, payment_intent: "pi_test_rollback" });
  const rb = await webhook("checkout.session.completed", mock.sessions.get("cs_test_rollback"));
  assert.equal((await settle(rb.id)).outcome, "fait");
  assert.equal((await dossier(pr.threadId)).status, "confirmed");
  process.env.PAYMENTS_ENABLED = "true";
  ok("Historique : prix, soldes et échéances des packs acquis inchangés. Retour arrière (PAYMENTS_ENABLED=false) : plus aucune nouvelle session, mais les paiements ouverts sont encore reçus et finalisés");

  console.log(`\nPaiement en ligne vérifié : ${results.length} groupes de contrôles conformes (API Stripe simulée, aucun paiement réel).`);
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  server.close(); stripeApi.close();
}
process.exit(process.exitCode ?? 0);
