// Recette du règlement en ligne des réservations déjà confirmées (parcours A) et de sa coexistence avec le parcours
// « sous réserve du paiement » (B), sur PostgreSQL jetable : identités synthétiques, aucun SMTP, aucune clé Stripe réelle. L'API Stripe est SIMULÉE localement (sous-ensemble Checkout utilisé par le serveur) et les webhooks sont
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

  const ROLE_PATH = "/api/team/planning/team/settings/confirmed_online_payment";
  // Un jour ouvré distinct par dossier (aucun chevauchement entre scénarios).
  let cursor = 5;
  const nextDay = () => { do { cursor++; } while (new Date(`${dayIn(cursor)}T12:00:00Z`).getUTCDay() === 0); return dayIn(cursor); };
  const request = async (who: ReturnType<typeof browser>, slot: { start: string; end: string }, formula = "half_day") => {
    await resetLimits();
    const q = await visitor("/api/agenda/rental/quote", "POST", { spaceId: room.id, slot, formula, guests: 1 });
    return who("/api/coworking/requests", "POST", { key: randomUUID(), spaceId: room.id, slot, formula, guests: 1, use: "Soins visage", quote: q.fingerprint });
  };
  const detail = async (threadId: string) => planner(`/api/team/agenda/dossiers/${threadId}`);
  const decide = async (threadId: string, data: Record<string, unknown>, status = 200, who = planner) => { const d = await detail(threadId); return who(`/api/team/agenda/dossiers/${threadId}`, "PATCH", { key: randomUUID(), version: d.version, ...data }, status); };
  const confirmed = async (who: ReturnType<typeof browser>) => {
    const day = nextDay();
    const r = await request(who, { start: `${day}T09:00`, end: `${day}T13:00` });
    await decide(r.threadId, { status: "confirmed" });
    assert.equal((await dossier(r.threadId)).status, "confirmed");
    return r.threadId as string;
  };
  const view = async (who: ReturnType<typeof browser>, threadId: string) => (await who(`/api/payments/thread/${threadId}`)).settlement;
  const team = async (threadId: string, who = planner) => who(`/api/team/payments/thread/${threadId}`);
  const settleNow = async (who: ReturnType<typeof browser>, threadId: string, status = 200, body: Record<string, unknown> = { surface: "site" }) => { await resetLimits(); return who(`/api/payments/thread/${threadId}/settle`, "POST", body, status); };
  const sessionOf = (url: string) => url.split("/pay/")[1];
  const mails = async (threadId: string, kind?: string) => (await db.select().from(S.supportMail).where(eq(S.supportMail.threadId, threadId))).filter(m => !kind || m.kind === kind);
  const statusEvents = async (threadId: string) => (await db.select().from(S.agendaEvents).where(and(eq(S.agendaEvents.threadId, threadId), eq(S.agendaEvents.field, "status"))));
  const settlementOrders = async (threadId: string) => db.select().from(S.paymentOrders).where(and(eq(S.paymentOrders.threadId, threadId), eq(S.paymentOrders.kind, "settlement")));
  // Parité site / application : la liste de l'application, la liste « Mes messages » du site et la fiche donnent le même statut.
  const findRow = async (who: ReturnType<typeof browser>, threadId: string) => {
    for (let page = 0; page < 20; page++) {
      const list = await who(`/api/support/threads?page=${page}`);
      const row = list.rows.find((r: any) => r.id === threadId);
      if (row || !list.hasMore) return row;
    }
  };
  const parity = async (who: ReturnType<typeof browser>, threadId: string, key: string | null) => {
    const appList = await who("/api/coworking/reservations");
    const appRow = appList.rows?.find((r: any) => r.threadId === threadId);
    const siteRow = await findRow(who, threadId);
    assert.ok(appRow, "Demande visible dans l’application"); assert.ok(siteRow, "Demande visible sur le site");
    assert.deepEqual(appRow.payment ?? null, siteRow.payment ?? null, "Même statut de paiement sur le site et dans l’application");
    assert.equal(appRow.payment?.key ?? null, key);
    const panel = await view(who, threadId);
    if (panel && appRow.payment) { assert.equal(panel.label, appRow.payment.label, "Même libellé dans la fiche"); assert.equal(panel.remainingCents, appRow.payment.remainingCents, "Même reste à régler"); }
    return appRow.payment;
  };
  const modes = async () => { const c = await visitor("/api/payments/config"); const m = await visitor("/api/coworking/meta"); return [c.settlement.rental, m.onlinePayment]; };
  const payWebhook = async (sessionId: string, type = "checkout.session.completed") => { pay(sessionId); const e = await webhook(type, mock.sessions.get(sessionId)); return (await settle(e.id)).outcome; };

  // ——— 0. Réglage désactivé par défaut ; réservation confirmée avant l'activation ———
  const historical = await confirmed(clientA);
  assert.equal(await view(clientA, historical), null, "Réglage désactivé : aucune section de paiement");
  const closed = await settleNow(clientA, historical, 409);
  assert.match(closed.message, /pas ouvert/);
  assert.equal(mock.creates, 0);
  assert.deepEqual(await modes(), ["off", false], "Configuration exposée : paiement des réservations confirmées fermé");
  const { requestPaymentText } = await import("../shared/payment-text");
  assert.doesNotMatch(requestPaymentText("off").text + requestPaymentText("off").short, /Stripe|espace client/, "Fermé : aucun paiement en ligne annoncé");
  ok("Réglage « paiement des réservations confirmées » désactivé par défaut : aucun bouton, aucune session (activation explicite de la direction)");

  await new Promise(r => setTimeout(r, 20));
  await direction(ROLE_PATH, "PUT", { enabled: true, reason: "Recette : ouverture du paiement des réservations confirmées" });
  const [settingRow] = await db.select().from(S.planningSettings).where(eq(S.planningSettings.key, "confirmed_online_payment"));
  await direction(ROLE_PATH, "PUT", { enabled: true, reason: "Recette : motif modifié" });
  const [settingAfter] = await db.select().from(S.planningSettings).where(eq(S.planningSettings.key, "confirmed_online_payment"));
  assert.equal(settingAfter.updatedAt.getTime(), settingRow.updatedAt.getTime(), "La date d’activation ne bouge pas sur une simple modification du motif");
  await planner(ROLE_PATH, "PUT", { enabled: false, reason: "Essai responsable planning" }, 403);
  assert.deepEqual(await modes(), ["open", true], "Configuration exposée : ouvert, sans changement de code");
  {
    const { requestPaymentText } = await import("../shared/payment-text");
    const open = requestPaymentText("open");
    assert.equal(open.text, "Après confirmation de votre réservation par notre équipe, vous pourrez régler votre réservation directement depuis votre espace client.");
    assert.equal(open.secure, "Paiement sécurisé par Stripe");
    assert.doesNotMatch(open.text + open.short, /modalités habituelles|Aucun paiement en ligne/);
  }

  // ——— 19. Réservation antérieure : statut incertain → à vérifier, aucune session automatique ———
  assert.equal(await view(clientA, historical), null, "Historique : rien n’est proposé au client");
  assert.match((await settleNow(clientA, historical, 409)).message, /vérification/);
  let t = await team(historical);
  assert.equal(t.state, "verify"); assert.equal(t.historical, true); assert.equal(t.actions.open, true); assert.equal(t.actions.manual, true);
  assert.equal(mock.creates, 0); assert.equal((await settlementOrders(historical)).length, 0);
  await planner(`/api/team/payments/thread/${historical}/open`, "POST", { key: randomUUID(), reason: "Vérifié : aucun règlement reçu" });
  const opened = await view(clientA, historical);
  assert.equal(opened.state, "unpaid"); assert.equal(opened.eligible, true); assert.equal(opened.remainingCents, 3900);
  ok("Réservation confirmée avant l’activation : « à vérifier » (aucune transaction Stripe ≠ impayée), aucun bouton ni session ; ouverte au paiement seulement après décision tracée de l’équipe");

  // ——— 1, 7, 8. Réservation confirmée non réglée : bouton, accès, montant serveur ———
  const a = await confirmed(clientA);
  const v = await view(clientA, a);
  assert.deepEqual([v.state, v.eligible, v.dueCents, v.paidCents, v.remainingCents, v.currency], ["unpaid", true, 3900, 0, 3900, "EUR"]);
  assert.equal(await (async () => (await team(a)).state)(), "unpaid");
  await clientB(`/api/payments/thread/${a}`, "GET", undefined, 404);
  await clientB(`/api/payments/thread/${a}/settle`, "POST", { surface: "site" }, 404);
  await visitor(`/api/payments/thread/${a}/settle`, "POST", { surface: "site" }, 401);
  await clientA(`/api/team/payments/thread/${a}`, "GET", undefined, 403);
  await settleNow(clientA, a, 400, { surface: "site", amount: 1, amountCents: 100 });
  const pa = await parity(clientA, a, "unpaid");
  assert.deepEqual([pa.label, pa.dueCents, pa.remainingCents, pa.eligible], ["Confirmée, non réglée", 3900, 3900, true]);
  // Demande déposée depuis le site par un client connecté : mêmes règles, même statut dans l'application.
  {
    await resetLimits();
    const day = nextDay();
    const q = await visitor("/api/agenda/rental/quote", "POST", { spaceId: room.id, slot: { start: `${day}T09:00`, end: `${day}T13:00` }, formula: "half_day", guests: 1 });
    const site = await clientA("/api/agenda/rental", "POST", { key: randomUUID(), firstName: "Ambre", lastName: "Fixture", email: "client-a@example.invalid", phone: "0600000000",
      spaceId: room.id, slot: { start: `${day}T09:00`, end: `${day}T13:00` }, formula: "half_day", guests: 1, use: "Soins visage", quote: q.fingerprint });
    const [st] = await db.select().from(S.supportThreads).where(eq(S.supportThreads.reference, site.reference));
    assert.equal((await parity(clientA, st.id, "awaiting_confirmation")).label, "En attente de confirmation");
    await decide(st.id, { status: "confirmed" });
    const ps = await parity(clientA, st.id, "unpaid");
    assert.equal(ps.remainingCents, pa.remainingCents, "Même montant pour une demande du site et de l’application");
    await decide(st.id, { status: "cancelled", reason: "Fin du contrôle de parité" });
    assert.equal((await parity(clientA, st.id, "cancelled")).label, "Annulée");
    // Adresse différente de celle du compte : jamais rattachée d'office (rattachement par code, demande d'un tiers protégée).
    await resetLimits();
    const day2 = nextDay();
    const q2 = await visitor("/api/agenda/rental/quote", "POST", { spaceId: room.id, slot: { start: `${day2}T09:00`, end: `${day2}T13:00` }, formula: "half_day", guests: 1 });
    const other = await clientA("/api/agenda/rental", "POST", { key: randomUUID(), firstName: "Tiers", lastName: "Fixture", email: "tiers@example.invalid", phone: "0600000000",
      spaceId: room.id, slot: { start: `${day2}T09:00`, end: `${day2}T13:00` }, formula: "half_day", guests: 1, use: "Soins visage", quote: q2.fingerprint });
    const [ot] = await db.select().from(S.supportThreads).where(eq(S.supportThreads.reference, other.reference));
    assert.equal(ot.clientId, null, "Autre adresse : non rattachée");
    assert.equal(st.clientId, userA.id, "Adresse du compte : rattachée d’office");
  }
  ok("Réservation confirmée non réglée : bouton proposé (39,00 € restants, EUR), même statut et même montant sur le site et dans l’application (demande déposée sur l’un ou l’autre, rattachée d’office à l’adresse du compte) ; client d’un autre compte, visiteur et client sur l’API équipe refusés ; un montant envoyé par le navigateur est rejeté");

  // ——— 9, 10. Double clic, sessions concurrentes ———
  const clicks = await Promise.allSettled([settleNow(clientA, a), clientA(`/api/payments/thread/${a}/settle`, "POST", { surface: "site" })]);
  const okClicks = clicks.filter(c => c.status === "fulfilled").map(c => (c as PromiseFulfilledResult<any>).value.url);
  assert.ok(okClicks.length >= 1); assert.equal(mock.creates, 1, "Double clic : une seule session");
  assert.equal(Number(mock.lastParams.line_items[0].price_data.unit_amount), 3900, "Montant calculé par le serveur");
  assert.equal(mock.lastParams.metadata.mbl_kind, "settlement"); assert.ok(!mock.lastParams.payment_method_types);
  assert.match(mock.lastParams.success_url, /^https:\/\/site\.example\.invalid\/paiement\/retour\?commande=/);
  const again = await settleNow(clientA, a);
  assert.equal(again.url, okClicks[0]); assert.equal(mock.creates, 1, "Session ouverte reprise");
  assert.equal((await settlementOrders(a)).filter(o => o.payment === "due").length, 1, "Une seule commande ouverte (index unique)");
  assert.equal((await view(clientA, a)).state, "pending"); assert.equal((await view(clientA, a)).resume, true);
  ok("Double clic et nouvel essai : une seule commande et une seule session payable, reprise de la session ouverte (« Reprendre le paiement ») ; paramètres serveur (EUR, 3 900 c, sans liste de moyens figée)");

  // ——— 11, 15, 20. Paiement réussi : réservation toujours confirmée, une seule réalisation, un seul e-mail ———
  const sA = sessionOf(again.url);
  const occBefore = (await activeOccupations(a)).length;
  const statusBefore = (await statusEvents(a)).length;
  const statusMailsBefore = (await mails(a, "status")).length;
  assert.equal(await payWebhook(sA), "fait");
  const dA = await dossier(a);
  assert.equal(dA.status, "confirmed"); assert.equal(dA.validatedPrice, "39.00");
  assert.equal((await activeOccupations(a)).length, occBefore, "Aucune nouvelle occupation du créneau");
  assert.equal((await statusEvents(a)).length, statusBefore, "Aucune nouvelle confirmation métier");
  assert.equal((await mails(a, "status")).length, statusMailsBefore, "Pas de second e-mail de confirmation de réservation");
  assert.equal((await mails(a, "payment")).length, 1, "Reçu de règlement mis en file");
  const paid = await view(clientA, a);
  assert.deepEqual([paid.state, paid.eligible, paid.paidCents, paid.remainingCents], ["paid", false, 3900, 0]); assert.ok(paid.paidAt);
  const dup = await webhook("checkout.session.completed", mock.sessions.get(sA));
  assert.equal((await settle(dup.id)).outcome, "deja_fait");
  const same = await webhook("checkout.session.completed", mock.sessions.get(sA), { id: dup.id });
  assert.equal(same.status, 200);
  assert.equal((await mails(a, "payment")).length, 1, "Webhook dupliqué : aucun second e-mail");
  assert.equal((await db.select().from(S.paymentJournal).where(eq(S.paymentJournal.action, "reglement_enregistre"))).length, 1);
  assert.match((await settleNow(clientA, a, 409)).message, /déjà réglée/);
  assert.equal(mock.creates, 1);
  ok("Paiement réussi (webhook signé, session relue) : réservation toujours « Confirmée » sans nouvelle occupation ni nouvelle confirmation ; paiement « Réglée » ; reçu e-mail unique ; webhook rejoué ou dupliqué sans double traitement ; plus de bouton");

  // ——— 2. Réservation payée : bouton absent (site et application) ———
  const mine = await clientA(`/api/agenda/my/${a}`);
  assert.ok(mine.events.some((e: any) => e.field === "payment" && e.to === "paid"), "Historique client : règlement visible");
  const pp = await parity(clientA, a, "paid");
  assert.deepEqual([pp.label, pp.paidCents, pp.remainingCents, pp.eligible, Boolean(pp.paidAt)], ["Confirmée et payée", 3900, 0, false, true]);
  ok("Réservation réglée : aucun bouton, statut « Réglée » avec montant et date ; l’historique client montre le règlement");

  // ——— 13, 12. Session expirée ou création refusée : réservation toujours confirmée, nouvel essai ———
  const b = await confirmed(clientA);
  const s1 = await settleNow(clientA, b);
  const statusB = (await statusEvents(b)).length;
  expire(sessionOf(s1.url));
  const ex = await webhook("checkout.session.expired", mock.sessions.get(sessionOf(s1.url)));
  assert.ok(["expire", "aucun_changement"].includes((await settle(ex.id)).outcome!));
  assert.equal((await dossier(b)).status, "confirmed", "Session expirée : réservation conservée");
  assert.equal((await statusEvents(b)).length, statusB, "Aucun changement de statut");
  let vb = await view(clientA, b);
  assert.equal(vb.state, "expired"); assert.equal(vb.eligible, true);
  const creates = mock.creates;
  const s2 = await settleNow(clientA, b);
  assert.equal(mock.creates, creates + 1); assert.notEqual(s2.url, s1.url);
  expire(sessionOf(s2.url)); await settle((await webhook("checkout.session.expired", mock.sessions.get(sessionOf(s2.url)))).id);
  mock.failCreate = "refuse";
  await settleNow(clientA, b, 503);
  vb = await view(clientA, b);
  assert.equal(vb.state, "failed"); assert.equal(vb.eligible, true); assert.equal((await dossier(b)).status, "confirmed");
  const s3 = await settleNow(clientA, b);
  pay(sessionOf(s3.url)); Object.assign(mock.sessions.get(sessionOf(s3.url))!, { status: "complete", payment_status: "unpaid" });
  const af = await webhook("checkout.session.async_payment_failed", mock.sessions.get(sessionOf(s3.url)));
  await settle(af.id);
  assert.equal((await dossier(b)).status, "confirmed", "Paiement échoué : réservation conservée");
  ok("Session expirée, création refusée par Stripe ou paiement échoué : la réservation reste confirmée (aucune annulation automatique), état « expirée » / « échec », nouvel essai possible avec une nouvelle session");

  // ——— 14. Remboursement ———
  const pi = mock.sessions.get(sA)!.payment_intent;
  const r1 = await webhook("refund.created", { id: "re_settle_1", object: "refund", status: "pending", amount: 3900, payment_intent: pi });
  assert.equal((await settle(r1.id)).outcome, "remboursement_pending");
  assert.equal((await view(clientA, a)).state, "refund_pending");
  const r2 = await webhook("refund.updated", { id: "re_settle_1", object: "refund", status: "succeeded", amount: 3900, payment_intent: pi });
  assert.equal((await settle(r2.id)).outcome, "remboursement_succeeded");
  const ra = await view(clientA, a);
  assert.deepEqual([ra.state, ra.refundedCents, ra.eligible], ["refunded", 3900, false]);
  assert.equal((await parity(clientA, a, "refunded")).label, "Remboursée");
  assert.equal((await dossier(a)).status, "confirmed", "Remboursement ≠ annulation automatique");
  await settleNow(clientA, a, 409);
  ok("Remboursement (déclenché dans Stripe) : « Remboursement en cours » puis « Remboursée » (39,00 €), sans nouvel encaissement proposé ni annulation automatique de la réservation");

  // ——— 4. Réservation couverte par un forfait ———
  const [pack] = await db.insert(S.bookings).values({ userId: userA.id, spaceId: room.id, bookingType: "forfait_10h", amount: "120.00", status: "confirmed", paymentStatus: "paid", notes: "Pack (fixture)" }).returning();
  await db.insert(S.creditValidity).values({ bookingId: pack.id, purchasedOn: parisLocal(new Date()).slice(0, 10), expiresOn: "2030-01-01", source: "direction", reason: "Fixture" });
  const DAY4 = nextDay();
  const fr = await request(clientA, { start: `${DAY4}T09:00`, end: `${DAY4}T11:00` }, "hour");
  await decide(fr.threadId, { status: "confirmed", forfait: pack.id });
  const vf = await view(clientA, fr.threadId);
  assert.deepEqual([vf.label, vf.eligible, vf.remainingCents], ["Couverte par un forfait", false, 0], "Forfait : affiché comme tel, sans montant à régler");
  assert.equal((await parity(clientA, fr.threadId, "forfait")).remainingCents, 0);
  assert.equal((await team(fr.threadId)).state, "none");
  await settleNow(clientA, fr.threadId, 409);
  ok("Réservation réglée par forfait : « Couverte par un forfait » (site et application), aucun montant, aucun bouton ni session");

  // ——— 5. Règlement manuel ———
  const m = await confirmed(clientA);
  const mk = randomUUID();
  await planner(`/api/team/payments/thread/${m}/manual`, "POST", { key: mk, amount: "50.00", method: "especes", receivedOn: parisLocal(new Date()).slice(0, 10), reason: "Essai au-delà" }, 409);
  await planner(`/api/team/payments/thread/${m}/manual`, "POST", { key: mk, amount: "39.00", method: "especes", receivedOn: parisLocal(new Date()).slice(0, 10), reason: "Réglé à l’accueil" });
  await planner(`/api/team/payments/thread/${m}/manual`, "POST", { key: mk, amount: "39.00", method: "especes", receivedOn: parisLocal(new Date()).slice(0, 10), reason: "Réglé à l’accueil" });
  assert.equal((await db.select().from(S.paymentSettlements).where(eq(S.paymentSettlements.threadId, m))).length, 1, "Saisie idempotente");
  const vm = await view(clientA, m);
  assert.deepEqual([vm.state, vm.eligible, vm.paidCents], ["paid", false, 3900]);
  assert.equal((await parity(clientA, m, "manual")).label, "Réglée manuellement");
  await settleNow(clientA, m, 409);
  t = await team(m);
  assert.equal(t.method, "hors ligne"); assert.equal(t.manualCents, 3900); assert.equal(t.actions.void, false);
  const entry = t.entries[0].id;
  await planner(`/api/team/payments/settlements/${entry}/void`, "POST", { reason: "Erreur de saisie" }, 403);
  await direction(`/api/team/payments/settlements/${entry}/void`, "POST", { reason: "Erreur de saisie" });
  assert.equal((await view(clientA, m)).state, "unpaid");
  assert.ok((await team(m, direction)).entries[0].voidedAt, "Saisie neutralisée conservée");
  ok("Règlement hors ligne enregistré (idempotent, plafonné au reste) : « Réglée », plus de paiement en ligne ; neutralisation réservée à la direction, tracée et non effacée");

  // ——— 18. Règlement manuel concurrent d'une session en ligne ———
  const c = await confirmed(clientA);
  const sc = await settleNow(clientA, c);
  pay(sessionOf(sc.url)); // payé chez Stripe, webhook pas encore reçu
  const manualRace = await planner(`/api/team/payments/thread/${c}/manual`, "POST", { key: randomUUID(), amount: "39.00", method: "carte", receivedOn: parisLocal(new Date()).slice(0, 10), reason: "Payé sur place" }, 409);
  assert.match(manualRace.message, /dépasse le reste|à traiter|réglée/);
  assert.equal((await view(clientA, c)).state, "paid", "Le paiement en ligne reçu prévaut");
  assert.equal((await db.select().from(S.paymentSettlements).where(eq(S.paymentSettlements.threadId, c))).length, 0, "Aucun double encaissement enregistré");
  const c2 = await confirmed(clientA);
  const sc2 = await settleNow(clientA, c2);
  await planner(`/api/team/payments/thread/${c2}/manual`, "POST", { key: randomUUID(), amount: "39.00", method: "carte", receivedOn: parisLocal(new Date()).slice(0, 10), reason: "Payé sur place" });
  assert.equal(mock.sessions.get(sessionOf(sc2.url))!.status, "expired", "Session en ligne fermée avant l’enregistrement");
  assert.equal((await settlementOrders(c2)).filter(o => o.payment === "due").length, 0);
  ok("Règlement sur place pendant une session : la session Stripe est fermée avant l’enregistrement ; si le paiement en ligne est déjà passé, il prévaut et la saisie manuelle est refusée (pas de double encaissement)");

  // ——— 16. Modification du montant pendant une session ———
  const d16 = await confirmed(clientA);
  const s16 = await settleNow(clientA, d16);
  await db.update(S.agendaDossiers).set({ validatedPrice: "45.00" }).where(eq(S.agendaDossiers.threadId, d16));
  await (await import("../server/payment/settlement")).reviewSettlement(d16, "recette");
  assert.equal(mock.sessions.get(sessionOf(s16.url))!.status, "expired", "Ancienne session close");
  const s16b = await settleNow(clientA, d16);
  assert.equal(Number(mock.lastParams.line_items[0].price_data.unit_amount), 4500, "Nouveau montant");
  assert.equal(await payWebhook(sessionOf(s16b.url)), "fait");
  assert.equal((await view(clientA, d16)).state, "paid");
  ok("Montant modifié pendant une session : session obsolète fermée chez Stripe et commande annulée ; la nouvelle session porte le nouveau montant");

  // ——— 17. Annulation pendant une session ; paiement reçu sur une réservation annulée ———
  const d17 = await confirmed(clientA);
  const s17 = await settleNow(clientA, d17);
  await decide(d17, { status: "cancelled", reason: "Annulation demandée par le client" });
  assert.equal(mock.sessions.get(sessionOf(s17.url))!.status, "expired", "Session fermée à l’annulation");
  assert.equal((await settlementOrders(d17)).filter(o => o.payment === "due").length, 0);
  await settleNow(clientA, d17, 409);
  const d17b = await confirmed(clientA);
  const s17b = await settleNow(clientA, d17b);
  pay(sessionOf(s17b.url));
  await decide(d17b, { status: "cancelled", reason: "Annulation" });
  assert.equal((await dossier(d17b)).status, "cancelled", "Jamais réactivée");
  const [o17] = await settlementOrders(d17b);
  assert.equal(o17.payment, "succeeded"); assert.equal(o17.fulfillment, "exception");
  assert.ok((await db.select().from(S.planningAlerts).where(and(eq(S.planningAlerts.threadId, d17b), eq(S.planningAlerts.kind, "payment_fulfillment")))).length >= 1, "Anomalie signalée");
  ok("Annulation pendant une session : session fermée, paiement refusé ensuite ; paiement arrivé sur une réservation annulée : enregistré, réservation non réactivée, anomalie signalée à l’équipe");

  // ——— 6. Paiements désactivés ———
  process.env.PAYMENTS_ENABLED = "false";
  await settleNow(clientA, historical, 503);
  assert.equal((await view(clientA, d16)).state, "paid", "Paiement réalisé toujours affiché");
  const pausedView = await view(clientA, historical);
  assert.equal(pausedView.eligible, false); assert.match(pausedView.message, /momentanément indisponible/);
  assert.deepEqual(await modes(), ["paused", false], "Paiements coupés : textes « momentanément indisponible », aucun bouton");
  assert.equal((await parity(clientA, historical, "unpaid")).eligible, false);
  process.env.PAYMENTS_ENABLED = "true";
  ok("PAYMENTS_ENABLED=false : aucune nouvelle session ; les paiements réalisés restent affichés");

  // ——— Créneau passé ———
  const past = await confirmed(clientA);
  await db.update(S.agendaDossiers).set({ current: { start: new Date(Date.now() - 6 * 3600_000).toISOString(), end: new Date(Date.now() - 2 * 3600_000).toISOString() } }).where(eq(S.agendaDossiers.threadId, past));
  assert.match((await settleNow(clientA, past, 409)).message, /passé/);
  ok("Créneau passé : aucun paiement en ligne (règle explicite : payable jusqu’à la fin du créneau), règlement avec l’équipe");

  // ——— 21. Coexistence avec « sous réserve du paiement » ———
  const DAYB = nextDay();
  const bReq = await request(clientA, { start: `${DAYB}T09:00`, end: `${DAYB}T13:00` });
  await decide(bReq.threadId, { status: "payment" });
  assert.equal(await view(clientA, bReq.threadId), null, "Parcours B : pas de section règlement");
  const hb = await parity(clientA, bReq.threadId, "awaiting_payment");
  assert.deepEqual([hb.label, hb.remainingCents, hb.eligible], ["En attente de paiement", 3900, true], "Option : montant de la commande ouverte, identique partout");
  await settleNow(clientA, bReq.threadId, 409);
  await resetLimits();
  const bs = await clientA(`/api/payments/thread/${bReq.threadId}/checkout`, "POST", { surface: "site" });
  assert.equal(await payWebhook(sessionOf(bs.url)), "fait");
  assert.equal((await dossier(bReq.threadId)).status, "confirmed");
  const vbB = await view(clientA, bReq.threadId);
  assert.equal(vbB.state, "paid"); assert.equal(vbB.eligible, false);
  assert.equal((await parity(clientA, bReq.threadId, "paid")).remainingCents, 0);
  ok("Parcours « sous réserve du paiement » inchangé (option, paiement, confirmation) ; une fois confirmée, la réservation est « Réglée » et aucun second paiement n’est proposé");

  // ——— Équipe : lien de paiement, dispense ; demande non rattachée ———
  const link = await planner(`/api/team/payments/thread/${historical}/link`, "POST", {});
  assert.equal(link.claim, false); assert.equal((await mails(historical, "payment_link")).length, 1);
  await resetLimits();
  const DAYG = nextDay();
  const q = await visitor("/api/agenda/rental/quote", "POST", { spaceId: room.id, slot: { start: `${DAYG}T09:00`, end: `${DAYG}T13:00` }, formula: "half_day", guests: 1 });
  const guest = await visitor("/api/agenda/rental", "POST", { key: randomUUID(), firstName: "Gaspard", lastName: "Invité", email: "guest@example.invalid", phone: "0600000000",
    spaceId: room.id, slot: { start: `${DAYG}T09:00`, end: `${DAYG}T13:00` }, formula: "half_day", guests: 1, use: "Soins visage", quote: q.fingerprint });
  const [gThread] = await db.select().from(S.supportThreads).where(eq(S.supportThreads.reference, guest.reference));
  await decide(gThread.id, { status: "confirmed" });
  t = await team(gThread.id);
  assert.equal(t.state, "unpaid"); assert.equal(t.clientLinked, false); assert.equal(t.eligible, false); assert.equal(t.actions.link, true);
  const gl = await planner(`/api/team/payments/thread/${gThread.id}/link`, "POST", {});
  assert.equal(gl.claim, true, "Demande non rattachée : code de rattachement joint");
  const ex2 = await confirmed(clientA);
  await planner(`/api/team/payments/thread/${ex2}/exempt`, "POST", { key: randomUUID(), reason: "Geste commercial" });
  assert.equal(await view(clientA, ex2), null); assert.equal((await team(ex2)).state, "none");
  ok("Équipe : « Envoyer un lien de paiement » (lien vers l’espace client, jamais un lien Stripe figé ; code de rattachement si la demande n’est pas liée à un compte) ; « Aucun paiement requis »");

  // ——— 20. E-mails : contenu et unicité ———
  const sent: { to: string; subject: string; text: string }[] = [];
  await db.update(S.supportMail).set({ status: "sent" }).where(and(eq(S.supportMail.status, "queued"), sql`${S.supportMail.threadId} not in (${a}, ${historical}, ${gThread.id})`));
  await drainSupportMail(async mail => { sent.push(mail); }, { origin: "https://site.example.invalid", team: null });
  const receipt = sent.find(mm => mm.subject.startsWith("Paiement reçu"));
  assert.ok(receipt, "Reçu de règlement envoyé");
  assert.match(receipt!.text, /Montant réglé : 39,00 € TTC/); assert.match(receipt!.text, /Statut du règlement : réglée/);
  assert.match(receipt!.text, /Date et créneau : /); assert.match(receipt!.text, /mon-compte\?vue=messages&fil=/);
  assert.ok(!/cs_test|pi_test|sk_|whsec/.test(receipt!.text), "Aucun identifiant Stripe ni secret");
  const invite = sent.filter(mm => mm.subject.includes("réglez-la en ligne"));
  assert.equal(invite.length, 2);
  assert.ok(invite.every(mm => /Payer ma réservation : https:\/\/site\.example\.invalid\/mon-compte\?vue=messages&fil=[0-9a-f-]{36}/.test(mm.text)));
  assert.ok(invite.some(mm => /code personnel/.test(mm.text)), "Code de rattachement pour la demande non liée");
  const confirmMail = sent.find(mm => mm.subject.includes("changé de statut") && /Payer ma réservation/.test(mm.text));
  assert.ok(confirmMail, "E-mail de confirmation : invitation à régler");
  assert.match(confirmMail!.text, /Votre réservation est confirmée\. Vous pouvez dès maintenant régler votre réservation en ligne\./);
  const sentCount = sent.length;
  await drainSupportMail(async mail => { sent.push(mail); }, { origin: "https://site.example.invalid", team: null });
  assert.equal(sent.length, sentCount, "Aucun renvoi");
  ok("E-mails : reçu de règlement (référence, espace, créneau, 39,00 €, date, statut, lien espace client, sans identifiant Stripe), invitation « Payer ma réservation » dans la confirmation et le lien d’équipe ; envoi unique");

  // ——— Bilan des réservations existantes (lecture seule) ———
  const report = await (await import("../server/payment/settlement")).settlementReport();
  assert.ok(report.total >= 10); assert.ok(report.counts.paid >= 1);
  ok(`Bilan en lecture seule des réservations confirmées : ${report.total} dossiers (${Object.entries(report.counts).map(([k, n]) => `${k} ${n}`).join(", ")})`);

  console.log(`\nRèglement des réservations confirmées vérifié : ${results.length} groupes de contrôles conformes (API Stripe simulée, aucun paiement réel).`);
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  server.close(); stripeApi.close();
}
process.exit(process.exitCode ?? 0);
