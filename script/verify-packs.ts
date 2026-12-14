// Recette des packs d'heures (achat Stripe Checkout simulé, crédit après webhook, utilisation dans une demande, débit,
// restitution, remboursement, administration), sur PostgreSQL jetable : identités synthétiques, aucune clé Stripe réelle. L'API Stripe est SIMULÉE localement (sous-ensemble Checkout utilisé par le serveur) et les webhooks sont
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
  const userB = await clientB("/api/auth/register", "POST", person("client-b@example.invalid", "Basile", "Fixture"));
  const userC = await clientC("/api/auth/register", "POST", person("client-c@example.invalid", "Chloé", "Fixture"));
  const [room] = await db.insert(S.spaces).values({ name: "Espace Équilibre - recette", slug: "espace-equilibre", description: "Fixture", surface: 13, capacity: "fixture",
    hourlyPrice: "12.00", halfDayPrice: "39.00", dayPrice: "69.00", price10h: "120.00", price30h: "360.00", price60h: "720.00", price90h: "1080.00", equipment: [], usageTypes: [], isActive: true }).returning();
  const rules = { capacity: 5, before: 15, after: 15, lead: 120, startStep: 15, hourlyOffer: true, appointmentDays: [], edgeMargins: false,
    openings: [1, 2, 3, 4, 5, 6].map(day => ({ day, start: "08:00", end: "20:00" })).concat([{ day: 0, start: "09:00", end: "18:00" }]),
    rates: [{ formula: "hour", min: 60, max: 630, step: 30 }, { formula: "half_day", min: 240, max: 240 }, { formula: "full_day", min: 420, max: 420 }], reason: "Règles de la grille de décembre 2026 (recette)" };
  await direction(`/api/admin/agenda/rooms/${room.id}`, "PUT", rules);

  let cursor = 5;
  const nextDay = () => { do { cursor++; } while (new Date(`${dayIn(cursor)}T12:00:00Z`).getUTCDay() === 0); return dayIn(cursor); };
  const detail = async (threadId: string) => planner(`/api/team/agenda/dossiers/${threadId}`);
  const decide = async (threadId: string, data: Record<string, unknown>, status = 200, who = planner) => { const d = await detail(threadId); return who(`/api/team/agenda/dossiers/${threadId}`, "PATCH", { key: randomUUID(), version: d.version, ...data }, status); };
  const [room2] = await db.insert(S.spaces).values({ name: "Espace Éclat - recette", slug: "espace-eclat", description: "Fixture", surface: 13, capacity: "fixture",
    hourlyPrice: "14.00", halfDayPrice: "45.00", dayPrice: "79.00", price10h: "140.00", price30h: "420.00", price60h: "840.00", price90h: "1260.00", equipment: [], usageTypes: [], isActive: true }).returning();
  await direction(`/api/admin/agenda/rooms/${room2.id}`, "PUT", rules);
  const setting = (key: string, enabled: boolean, who = direction, status = 200) => who(`/api/team/planning/team/settings/${key}`, "PUT", { enabled, reason: "Recette des packs" }, status);
  const buy = async (who: ReturnType<typeof browser>, spaceId: number, hours: number, status = 200) => { await resetLimits(); return who("/api/payments/packs/checkout", "POST", { spaceId, hours, accepted: true, surface: "site" }, status); };
  const sessionOf = (url: string) => url.split("/pay/")[1];
  const packsOf = async (userId: number) => db.select().from(S.bookings).where(and(eq(S.bookings.userId, userId), sql`${S.bookings.bookingType} like 'forfait_%'`));
  const appRequest = async (who: ReturnType<typeof browser>, spaceId: number, slot: { start: string; end: string }, formula: string, forfait?: number, status = 200) => {
    await resetLimits();
    const q = await visitor("/api/agenda/rental/quote", "POST", { spaceId, slot, formula, guests: 1 });
    return who("/api/coworking/requests", "POST", { key: randomUUID(), spaceId, slot, formula, guests: 1, use: "Soins visage", quote: q.fingerprint, ...(forfait ? { forfait } : {}) }, status);
  };

  // ——— Catalogue : fermé par défaut, ouvert par la direction, validité appliquée = règle en vigueur ———
  let cfg = await visitor("/api/payments/config");
  assert.equal(cfg.packs.enabled, false); assert.equal(cfg.packs.catalog.length, 4); assert.ok(cfg.packs.catalog.every((c: any) => !c.enabled));
  await buy(clientA, room.id, 10, 409);
  await setting("pack_online_sales", true, planner, 403);
  await setting("pack_online_sales", true);
  cfg = await visitor("/api/payments/config");
  assert.equal(cfg.packs.enabled, true);
  assert.deepEqual(cfg.packs.catalog.map((c: any) => [c.hours, c.enabled]), [[10, true], [30, true], [60, true], [90, true]]);
  assert.ok(cfg.packs.catalog.every((c: any) => c.validity === "12 mois calendaires à compter de l’achat"), "Validité appliquée : règle en vigueur, jamais les durées seulement proposées");
  await setting("pack_sale_30h", false);
  cfg = await visitor("/api/payments/config");
  assert.equal(cfg.packs.catalog.find((c: any) => c.hours === 30).enabled, false);
  await buy(clientA, room.id, 30, 409);
  await setting("pack_sale_30h", true);
  ok("Catalogue : vente fermée par défaut, ouverte par la direction (planning refusé) ; vente coupée pack par pack ; validité affichée = règle en vigueur (12 mois), pas les durées proposées");

  // ——— Achat : montant serveur, crédit après webhook seulement, webhook dupliqué ———
  const b1 = await buy(clientA, room.id, 10);
  assert.equal(Number(mock.lastParams.line_items[0].price_data.unit_amount), 12000);
  assert.equal(mock.lastParams.metadata.mbl_kind, "pack");
  assert.equal((await packsOf(userA.id)).length, 0, "Aucun crédit avant le paiement");
  await resetLimits();
  await clientA("/api/payments/packs/checkout", "POST", { spaceId: room.id, hours: 10, accepted: true, surface: "site", amount: 1 }, 400);
  pay(sessionOf(b1.url));
  const e1 = await webhook("checkout.session.completed", mock.sessions.get(sessionOf(b1.url)));
  assert.equal((await settle(e1.id)).outcome, "fait");
  const e2 = await webhook("checkout.session.completed", mock.sessions.get(sessionOf(b1.url)));
  assert.equal((await settle(e2.id)).outcome, "deja_fait");
  const owned = await packsOf(userA.id);
  assert.equal(owned.length, 1, "Crédité une seule fois");
  const pack = owned[0];
  let mine = (await clientA("/api/coworking/forfaits")).rows.find((r: any) => r.id === pack.id);
  assert.equal(mine.state, "Actif"); assert.equal(mine.availableMinutes, 600); assert.equal(mine.spaceId, room.id);
  assert.match(mine.payment.reference, /^MBL-P-/); assert.equal(mine.payment.amountCents, 12000); assert.ok(mine.validity.expiresOn);
  ok("Achat d’un pack 10 h (120 € calculés par le serveur, montant navigateur rejeté) : crédit de 10 h uniquement après le webhook, une seule fois malgré le doublon ; justificatif (référence, montant) et échéance visibles");

  // ——— Paiement échoué / abandonné : aucun crédit ———
  const before = (await packsOf(userB.id)).length;
  const b2 = await buy(clientB, room.id, 10);
  expire(sessionOf(b2.url));
  await settle((await webhook("checkout.session.expired", mock.sessions.get(sessionOf(b2.url)))).id);
  assert.equal((await packsOf(userB.id)).length, before, "Session expirée : aucun crédit");
  ok("Paiement non abouti (session expirée) : aucune heure créditée");

  // ——— Demande avec pack : contrôles au dépôt ———
  const D1 = nextDay();
  await appRequest(clientA, room2.id, { start: `${D1}T09:00`, end: `${D1}T11:00` }, "hour", pack.id, 409);
  const D2 = nextDay();
  await appRequest(clientA, room.id, { start: `${D2}T09:00`, end: `${D2}T19:30` }, "hour", pack.id, 409);
  await appRequest(clientB, room.id, { start: `${D2}T09:00`, end: `${D2}T11:00` }, "hour", pack.id, 404);
  const r1 = await appRequest(clientA, room.id, { start: `${D2}T09:00`, end: `${D2}T13:00` }, "half_day", pack.id);
  const d1 = (await db.select().from(S.agendaDossiers).where(eq(S.agendaDossiers.threadId, r1.threadId)))[0];
  assert.equal(d1.form.forfaitPack, pack.id); assert.equal(d1.status, "received");
  mine = (await clientA("/api/coworking/forfaits")).rows.find((r: any) => r.id === pack.id);
  assert.equal(mine.availableMinutes, 600, "Aucun débit au dépôt");
  ok("Demande « Utiliser mon pack » : pack d’un autre espace, solde insuffisant (10 h 30 pour 10 h) et pack d’autrui refusés au dépôt ; demande valide enregistrée avec le pack choisi, sans débit");

  // ——— Confirmation : débit atomique, aucun paiement Stripe, garde d'espace ———
  const creates = mock.creates;
  await decide(r1.threadId, { status: "confirmed", forfait: pack.id });
  mine = (await clientA("/api/coworking/forfaits")).rows.find((r: any) => r.id === pack.id);
  assert.equal(mine.availableMinutes, 360, "4 h débitées");
  assert.equal(mock.creates, creates);
  const covered = (await clientA(`/api/payments/thread/${r1.threadId}`)).settlement;
  assert.deepEqual([covered.label, covered.eligible, covered.remainingCents], ["Couverte par un forfait", false, 0], "Aucun paiement proposé (réglée par forfait)");
  assert.equal((await clientA("/api/coworking/reservations")).rows.find((r: any) => r.threadId === r1.threadId).payment.key, "forfait", "Application : « Couverte par un forfait »");
  const D3 = nextDay();
  const r2 = await appRequest(clientA, room2.id, { start: `${D3}T09:00`, end: `${D3}T11:00` }, "hour");
  await decide(r2.threadId, { status: "confirmed", forfait: pack.id }, 409);
  ok("Confirmation avec le pack : 4 h débitées sous verrou (solde 6 h), aucune session Stripe ni bouton de paiement ; débit d’un pack d’un autre espace refusé à la confirmation");

  // ——— Pack expiré, solde insuffisant à la confirmation ———
  await db.update(S.creditValidity).set({ expiresOn: dayIn(-1) }).where(eq(S.creditValidity.bookingId, pack.id));
  const D4 = nextDay();
  await appRequest(clientA, room.id, { start: `${D4}T09:00`, end: `${D4}T11:00` }, "hour", pack.id, 409);
  mine = (await clientA("/api/coworking/forfaits")).rows.find((r: any) => r.id === pack.id);
  assert.equal(mine.state, "Expiré"); assert.equal(mine.availableMinutes, 0);
  await db.update(S.creditValidity).set({ expiresOn: "2030-01-01" }).where(eq(S.creditValidity.bookingId, pack.id));
  const D5 = nextDay();
  const r3 = await appRequest(clientA, room.id, { start: `${D5}T09:00`, end: `${D5}T13:00` }, "half_day", pack.id);
  const D6 = nextDay();
  const r4 = await appRequest(clientA, room.id, { start: `${D6}T09:00`, end: `${D6}T13:00` }, "half_day", pack.id);
  await decide(r3.threadId, { status: "confirmed", forfait: pack.id });
  await decide(r4.threadId, { status: "confirmed", forfait: pack.id }, 409);
  ok("Pack expiré : refusé et affiché « Expiré » (heures indisponibles) ; solde insuffisant au moment de la confirmation (2 h pour 4 h) : débit refusé, pas de solde négatif");

  // ——— Concurrence : deux confirmations simultanées sur le même solde ———
  const D7 = nextDay(), D8 = nextDay();
  const [x, y] = [await appRequest(clientA, room.id, { start: `${D7}T09:00`, end: `${D7}T11:00` }, "hour"), await appRequest(clientA, room.id, { start: `${D8}T09:00`, end: `${D8}T11:00` }, "hour")];
  const race = await Promise.allSettled([decide(x.threadId, { status: "confirmed", forfait: pack.id }), decide(y.threadId, { status: "confirmed", forfait: pack.id })]);
  assert.equal(race.filter(r => r.status === "fulfilled").length, 1, "Une seule consommation des 2 dernières heures");
  mine = (await clientA("/api/coworking/forfaits")).rows.find((r: any) => r.id === pack.id);
  assert.equal(mine.availableMinutes, 0); assert.equal(mine.state, "Épuisé");
  ok("Deux confirmations simultanées sur les 2 dernières heures : une seule passe (verrou du pack), solde jamais négatif, pack « Épuisé »");

  // ——— Annulation : restitution une seule fois ———
  await decide(r1.threadId, { status: "cancelled", reason: "Annulation demandée par le client" });
  mine = (await clientA("/api/coworking/forfaits")).rows.find((r: any) => r.id === pack.id);
  assert.equal(mine.availableMinutes, 240, "4 h restituées");
  await decide(r1.threadId, { status: "cancelled", reason: "Rejeu" }, 200);
  mine = (await clientA("/api/coworking/forfaits")).rows.find((r: any) => r.id === pack.id);
  assert.equal(mine.availableMinutes, 240, "Pas de double restitution");
  assert.equal((await db.select().from(S.creditMovements).where(and(eq(S.creditMovements.bookingId, pack.id), eq(S.creditMovements.kind, "restitution")))).length, 1);
  ok("Annulation avant le début : 4 h restituées une seule fois (rejeu sans effet), mouvement unique au registre");

  // ——— Remboursements ———
  const b3 = await buy(clientC, room.id, 10);
  pay(sessionOf(b3.url)); await settle((await webhook("checkout.session.completed", mock.sessions.get(sessionOf(b3.url)))).id);
  const [packC] = await packsOf(userC.id);
  const piC = mock.sessions.get(sessionOf(b3.url))!.payment_intent;
  await settle((await webhook("charge.refunded", { id: "ch_c", object: "charge", payment_intent: piC, refunds: { data: [{ id: "re_c", status: "succeeded", amount: 12000 }] } })).id);
  const [closed] = await db.select().from(S.bookings).where(eq(S.bookings.id, packC.id));
  assert.equal(closed.status, "refunded");
  const mineC = (await clientC("/api/coworking/forfaits")).rows.find((r: any) => r.id === packC.id);
  assert.equal(mineC.state, "Remboursé"); assert.equal(mineC.availableMinutes, 0);
  const piA = mock.sessions.get(sessionOf(b1.url))!.payment_intent;
  await settle((await webhook("charge.refunded", { id: "ch_a", object: "charge", payment_intent: piA, refunds: { data: [{ id: "re_a", status: "succeeded", amount: 12000 }] } })).id);
  const [partial] = await db.select().from(S.bookings).where(eq(S.bookings.id, pack.id));
  assert.equal(partial.status, "confirmed", "Pack entamé : aucune clôture automatique");
  assert.ok((await db.select().from(S.planningAlerts).where(eq(S.planningAlerts.kind, "payment_refund"))).some(a => /décidez/.test(a.message)));
  ok("Remboursement intégral d’un pack non utilisé : clôturé automatiquement (« Remboursé », 0 h disponible) ; pack entamé : aucune décision automatique, alerte à l’équipe");

  // ——— Administration ———
  const admin = await planner("/api/team/planning/packs");
  assert.equal(admin.catalog.length, 4);
  assert.equal(admin.catalog[0].prices.find((p: any) => p.spaceId === room.id).hourly, "12.00");
  assert.ok(admin.packs.length >= 2); assert.equal(admin.canAdjust, false);
  await clientA("/api/team/planning/packs", "GET", undefined, 403);
  await planner(`/api/team/planning/packs/${pack.id}/status`, "POST", { status: "refunded", reason: "Essai" }, 403);
  await direction(`/api/team/planning/packs/${pack.id}/status`, "POST", { status: "refunded", reason: "Remboursement partiel convenu" });
  assert.equal((await clientA("/api/coworking/forfaits")).rows.find((r: any) => r.id === pack.id).availableMinutes, 0);
  await direction(`/api/team/planning/packs/${pack.id}/status`, "POST", { status: "confirmed", reason: "Essai de réactivation" }, 409);
  assert.ok((await db.select().from(S.creditMovements).where(and(eq(S.creditMovements.bookingId, pack.id), eq(S.creditMovements.kind, "correction")))).some(m => m.reason === "Remboursement partiel convenu"));
  ok("Administration : catalogue (prix par espace, 12,00 €/h), packs des clients ; client refusé ; clôture d’un pack réservée à la direction, motivée et tracée ; un pack remboursé ne se réactive pas");

  console.log(`\nPacks d’heures vérifiés : ${results.length} groupes de contrôles conformes (API Stripe simulée, aucun paiement réel).`);
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  server.close(); stripeApi.close();
}
process.exit(process.exitCode ?? 0);
