// Recette de la gestion rétroactive des réservations (administration) sur PostgreSQL jetable : identités synthétiques, aucun SMTP,
// aucune clé Stripe réelle (API Stripe SIMULÉE localement, webhooks signés avec un secret de test local). Reproduit, avec des
// données anonymisées, le scénario remonté par l’équipe : anciennes demandes d’une cliente bloquées sur « Créneau passé ».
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
const { parisLocal, parseParis } = await import("../shared/agenda");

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
const visitor = browser("visiteur"), direction = browser("direction"), planner = browser("planning"), accueil = browser("accueil"), clientA = browser("client A"), clientB = browser("client B");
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

const iso = (day: string, hm: string) => parseParis(`${day}T${hm}`).toISOString();
const isSunday = (day: string) => new Date(`${day}T12:00:00Z`).getUTCDay() === 0;
let back = 3, forward = 5;
const pastDay = () => { do { back++; } while (isSunday(dayIn(-back))); return dayIn(-back); };
const nextDay = () => { do { forward++; } while (isSunday(dayIn(forward))); return dayIn(forward); };
const near = (at: string | Date, ms = 120_000) => Math.abs(Date.now() - new Date(at).getTime()) < ms;

try {
  // ——— Comptes (identités synthétiques), espaces et règles ———
  const dir = await direction("/api/auth/register", "POST", person("direction@example.invalid", "Dora", "Direction"));
  await db.update(S.users).set({ role: "admin" }).where(eq(S.users.id, dir.id));
  const plan = await planner("/api/auth/register", "POST", person("planning@example.invalid", "Paul", "Planning"));
  await direction("/api/team/planning/team/roles", "POST", { email: "planning@example.invalid", role: "planning", verified: true });
  const acc = await accueil("/api/auth/register", "POST", person("accueil@example.invalid", "Alice", "Accueil"));
  await direction("/api/team/planning/team/roles", "POST", { email: "accueil@example.invalid", role: "accueil", verified: true });
  // Cliente anonymisée reproduisant le cas remonté (plusieurs anciennes demandes jamais traitées).
  const userA = await clientA("/api/auth/register", "POST", person("cliente-a@example.invalid", "Elsa", "Fixture"));
  const userB = await clientB("/api/auth/register", "POST", person("client-b@example.invalid", "Basile", "Fixture"));
  const roomValues = (name: string, slug: string) => ({ name, slug, description: "Fixture", surface: 13, capacity: "fixture", hourlyPrice: "12.00", halfDayPrice: "39.00", dayPrice: "69.00",
    price10h: "120.00", price30h: "360.00", price60h: "720.00", price90h: "1080.00", equipment: [], usageTypes: [], isActive: true });
  const [room] = await db.insert(S.spaces).values(roomValues("Espace Élégance - recette", "espace-elegance")).returning();
  const [room2] = await db.insert(S.spaces).values(roomValues("Espace Équilibre - recette", "espace-equilibre")).returning();
  const rules = { capacity: 5, before: 15, after: 15, lead: 120, startStep: 15, hourlyOffer: true, appointmentDays: [], edgeMargins: false,
    openings: [1, 2, 3, 4, 5, 6].map(day => ({ day, start: "08:00", end: "20:00" })).concat([{ day: 0, start: "09:00", end: "18:00" }]),
    rates: [{ formula: "hour", min: 60, max: 630, step: 30 }, { formula: "half_day", min: 240, max: 240 }, { formula: "full_day", min: 420, max: 420 }], reason: "Règles de recette" };
  await direction(`/api/admin/agenda/rooms/${room.id}`, "PUT", rules);
  await direction(`/api/admin/agenda/rooms/${room2.id}`, "PUT", rules);
  const setting = (key: string, enabled: boolean, who = direction, status = 200) => who(`/api/team/planning/team/settings/${key}`, "PUT", { enabled, reason: "Recette : décision de test" }, status);
  await setting("confirmed_online_payment", true);

  const request = async (who: ReturnType<typeof browser>, slot: { start: string; end: string }, formula = "hour", spaceId = room.id) => {
    await resetLimits();
    const q = await visitor("/api/agenda/rental/quote", "POST", { spaceId, slot, formula, guests: 1 });
    return who("/api/coworking/requests", "POST", { key: randomUUID(), spaceId, slot, formula, guests: 1, use: "Pose d’ongles", quote: q.fingerprint });
  };
  // Demande « ancienne » : déposée normalement, puis datée dans le passé dans la base jetable (demande jamais traitée à temps).
  const oldRequest = async (who: ReturnType<typeof browser>, day: string, from = "10:00", to = "11:00", spaceId = room.id) => {
    const f = nextDay();
    const r = await request(who, { start: `${f}T${from}`, end: `${f}T${to}` }, "hour", spaceId);
    const slot = { start: iso(day, from), end: iso(day, to) };
    await db.update(S.agendaDossiers).set({ current: slot }).where(eq(S.agendaDossiers.threadId, r.threadId));
    await db.update(S.supportThreads).set({ createdAt: new Date(Date.parse(slot.start) - 2 * 86_400_000) }).where(eq(S.supportThreads.id, r.threadId));
    return r.threadId as string;
  };
  const fiche = (threadId: string, who = direction) => who(`/api/team/planning/fiche/${threadId}`);
  const retro = async (threadId: string, body: Record<string, unknown>, status = 200, who = direction) => {
    const f = await fiche(threadId);
    return who(`/api/team/planning/dossiers/${threadId}/retro`, "POST", { key: randomUUID(), version: f.dossier.version, confirmed: true, motive: "late_confirmation", ...body }, status);
  };
  const preview = (threadId: string, body: Record<string, unknown>, who = direction, status = 200) => who(`/api/team/planning/dossiers/${threadId}/retro/preview`, "POST", body, status);
  // E-mails au client seulement (l'alerte « team » part vers l'adresse de l'équipe, jamais vers le client).
  const mails = async (threadId: string) => (await db.select().from(S.supportMail).where(eq(S.supportMail.threadId, threadId))).filter(m => m.kind !== "team");
  const clientNotes = async (threadId: string) => (await db.select().from(S.supportNotifications).where(eq(S.supportNotifications.threadId, threadId))).filter(n => n.audience === "client");
  const { settlementState } = await import("../server/payment/settlement-state");
  const state = (threadId: string) => settlementState(db, threadId);
  const events = async (threadId: string) => db.select().from(S.agendaEvents).where(eq(S.agendaEvents.threadId, threadId)).orderBy(S.agendaEvents.id);
  const appRow = async (who: ReturnType<typeof browser>, threadId: string) => (await who("/api/coworking/reservations")).rows.find((r: any) => r.threadId === threadId);

  // ——— 1. Blocage actuel reproduit, fonctionnalité désactivée par défaut ———
  const dayE1 = pastDay(), dayE2 = pastDay(), dayE3 = pastDay();
  const e1 = await oldRequest(clientA, dayE1, "09:45", "10:45");
  const e2 = await oldRequest(clientA, dayE2, "12:00", "14:00");
  const e3 = await oldRequest(clientA, dayE3, "15:00", "16:00", room2.id);
  let f = await fiche(e1);
  assert.equal(f.dossier.rules.state, "past");
  assert.equal(f.dossier.retro.allowed, false); assert.equal(f.dossier.retro.enabled, false); assert.match(f.dossier.retro.reason, /pas activée/);
  const blocked = await direction(`/api/team/agenda/dossiers/${e1}`, "PATCH", { key: randomUUID(), version: f.dossier.version, status: "confirmed" }, 400);
  assert.match(blocked.message, /doit être future/);
  await retro(e1, { action: "confirm" }, 403);
  await preview(e1, {}, direction, 403);
  ok("Blocage reproduit : ancienne demande (créneau passé) impossible à confirmer ; gestion rétroactive désactivée par défaut (403, y compris pour la direction)");

  // ——— 2. Gouvernance : réglage de la direction, permission nominative, refus ———
  await setting("retro_management", true, accueil, 403);
  await setting("retro_management", true, planner, 403);
  await setting("retro_management", true);
  let teamData = await direction("/api/team/planning/team");
  const retroSetting = teamData.settings.find((s: any) => s.key === "retro_management");
  assert.equal(retroSetting.enabled, true); assert.match(retroSetting.label, /^Gestion rétroactive des réservations/);
  assert.match(retroSetting.label, /Chaque opération est motivée et tracée/);
  assert.equal(retroSetting.history.length, 1); assert.equal(retroSetting.history[0].to, "enabled"); assert.ok(retroSetting.history[0].by);
  f = await fiche(e1);
  assert.equal(f.dossier.retro.allowed, true); assert.deepEqual(f.dossier.retro.actions, ["confirm", "close"]);
  assert.equal((await fiche(e1, planner)).dossier.retro.allowed, false, "Responsable planning sans permission nominative");
  await retro(e1, { action: "confirm" }, 403, planner);
  await retro(e1, { action: "confirm" }, 403, accueil);
  await direction(`/api/team/planning/team/retro-grants/${acc.id}`, "PUT", { enabled: true, reason: "Essai sur l’accueil" }, 409);
  await planner(`/api/team/planning/team/retro-grants/${plan.id}`, "PUT", { enabled: true, reason: "Auto-attribution" }, 403);
  await clientA(`/api/team/planning/dossiers/${e1}/retro`, "POST", { key: randomUUID(), action: "confirm", motive: "unprocessed", confirmed: true }, 403);
  await visitor(`/api/team/planning/dossiers/${e1}/retro`, "POST", { key: randomUUID(), action: "confirm", motive: "unprocessed", confirmed: true }, 401);
  await clientA(`/api/team/planning/dossiers/${e1}/retro/preview`, "POST", {}, 403);
  await retro(e1, { action: "confirm", confirmed: false }, 400);
  await retro(e1, { action: "confirm", motive: "other" }, 400);
  ok("Gouvernance : réglage « Gestion rétroactive des réservations » activé par la direction seule (accueil et planning refusés), historique tracé ; planning sans permission, accueil, client et visiteur refusés côté serveur ; motif et confirmation explicite exigés");

  // ——— 3. Confirmation rétroactive par la direction (règlement non reçu), sans notification ———
  const before = { mails: (await mails(e1)).length, notes: (await clientNotes(e1)).length };
  const createdAt = (await db.select().from(S.supportThreads).where(eq(S.supportThreads.id, e1)))[0].createdAt;
  const pv = await preview(e1, {});
  assert.equal(pv.past, true); assert.equal(pv.conflicts.length, 0); assert.equal(pv.price.catalog, "12.00");
  const c1 = await retro(e1, { action: "confirm", motive: "unprocessed", comment: "Demande du site restée sans réponse" });
  assert.equal(c1.status, "confirmed"); assert.equal(c1.notified, false);
  let d = await dossier(e1);
  assert.equal(d.status, "confirmed"); assert.equal(d.validatedPrice, "12.00"); assert.equal(d.form.retro, 1);
  assert.equal(d.current!.start, iso(dayE1, "09:45"), "La prestation garde sa date");
  assert.equal((await activeOccupations(e1)).length, 1); assert.equal((await activeOccupations(e1))[0].startsAt.toISOString(), iso(dayE1, "09:45"));
  const ev1 = (await events(e1)).filter(e => e.field === "status" && e.to === "confirmed");
  assert.equal(ev1.length, 1); assert.ok(near(ev1[0].at), "Date réelle de confirmation (jamais antidatée)");
  const trace1 = (ev1[0].data as any).retro;
  assert.deepEqual([trace1.action, trace1.role, trace1.actorId, trace1.motive, trace1.before.status, trace1.after.status, trace1.notified, trace1.payment.mode], ["confirm", "direction", dir.id, "unprocessed", "received", "confirmed", false, "unpaid"]);
  assert.equal(trace1.comment, "Demande du site restée sans réponse");
  assert.equal((await db.select().from(S.supportThreads).where(eq(S.supportThreads.id, e1)))[0].createdAt.getTime(), createdAt.getTime(), "Date de la demande conservée");
  assert.equal((await mails(e1)).length, before.mails, "Aucun e-mail"); assert.equal((await clientNotes(e1)).length, before.notes, "Aucune notification");
  let s1 = await state(e1);
  assert.equal(s1.state, "unpaid"); assert.equal(s1.eligible, false, "Aucun paiement demandé pour une prestation passée");
  assert.equal((await appRow(clientA, e1)).payment.key, "unpaid", "Confirmée ≠ payée (application)");
  const replay = await direction(`/api/team/planning/dossiers/${e1}/retro`, "POST", { key: randomUUID(), version: d.updatedAt.toISOString(), confirmed: true, motive: "late_confirmation", action: "confirm" }, 409);
  assert.match(replay.message, /en attente/);
  ok("Confirmation rétroactive (direction) : statut confirmé, prestation à sa date, date réelle de confirmation, demande d’origine conservée, salle occupée ; règlement « non reçu » (jamais payé par défaut) ; aucun e-mail ni notification ; trace complète (auteur, rôle, motif, avant/après)");

  // ——— 4. Responsable planning habilité par la direction ; règlement déjà reçu ———
  await direction(`/api/team/planning/team/retro-grants/${plan.id}`, "PUT", { enabled: true, reason: "Régularisation des anciennes demandes confiée au planning" });
  teamData = await direction("/api/team/planning/team");
  assert.equal(teamData.members.find((m: any) => m.id === plan.id).retroGrant.enabled, true);
  assert.equal((await fiche(e2, planner)).dossier.retro.allowed, true);
  const yesterday = dayIn(-1);
  await retro(e2, { action: "confirm", settlement: { mode: "received", amount: "24.00", method: "especes", receivedOn: dayIn(1) } }, 400, planner);
  const c2 = await retro(e2, { action: "confirm", motive: "payment", settlement: { mode: "received", amount: "24.00", method: "especes", receivedOn: yesterday } }, 200, planner);
  assert.equal(c2.payment.mode, "received");
  const s2 = await state(e2);
  assert.equal(s2.state, "paid"); assert.equal(s2.manualCents, 2400); assert.equal(s2.paidOnlineCents, 0);
  assert.equal(s2.entries[0].receivedOn, yesterday, "Date effective du règlement conservée");
  assert.equal(s2.orders.length, 0, "Aucune transaction Stripe fictive");
  assert.equal((await appRow(clientA, e2)).payment.key, "manual");
  assert.equal(((await events(e2)).find(e => e.field === "status" && e.to === "confirmed")!.data as any).retro.role, "planning");
  ok("Responsable planning habilité nommément par la direction : confirmation rétroactive avec règlement déjà reçu (espèces, date réelle de réception, jamais future) ; « Réglée manuellement », aucune transaction Stripe");

  // ——— 5. Un client ne peut jamais créer de réservation passée ———
  const past = pastDay();
  await resetLimits();
  const refusedQuote = await visitor("/api/agenda/rental/quote", "POST", { spaceId: room.id, slot: { start: `${past}T10:00`, end: `${past}T11:00` }, formula: "hour", guests: 1 }, 400);
  assert.match(refusedQuote.message, /future/);
  await clientA("/api/coworking/requests", "POST", { key: randomUUID(), spaceId: room.id, slot: { start: `${past}T10:00`, end: `${past}T11:00` }, formula: "hour", guests: 1, use: "Essai", quote: "x".repeat(64) }, 400);
  await resetLimits();
  await visitor("/api/agenda/rental", "POST", { key: randomUUID(), spaceId: room.id, slot: { start: `${past}T10:00`, end: `${past}T11:00` }, formula: "hour", guests: 1, use: "Essai",
    firstName: "Eve", lastName: "Fixture", email: "eve@example.invalid", phone: "0600000000", consent: true, quote: "x".repeat(64) }, 400);
  ok("Client : devis, demande depuis l’application et demande depuis le site refusés pour un créneau passé (la dérogation n’existe que côté équipe)");

  // ——— 6. Création administrative d'une réservation passée (sans limite d'ancienneté) puis régularisation ———
  const oldDay = (() => { let i = 75; while (isSunday(dayIn(-i))) i++; return dayIn(-i); })();
  const created = await direction("/api/team/planning/requests", "POST", { key: randomUUID(), kind: "rental", channel: "onsite", firstName: "Nina", lastName: "Fixture", email: "nina@example.invalid",
    note: "Réservation prise à l’accueil, jamais saisie", spaceId: room2.id, slot: { start: `${oldDay}T14:00`, end: `${oldDay}T16:00` }, formula: "hour", guests: 1, use: "Massage", retroReason: "Saisie tardive" });
  assert.equal((await mails(created.threadId)).length, 0, "Saisie rétroactive : aucun accusé de réception");
  await retro(created.threadId, { action: "confirm", motive: "onsite", completed: true, settlement: { mode: "none", justification: "" } }, 400);
  const c3 = await retro(created.threadId, { action: "confirm", motive: "onsite", completed: true, settlement: { mode: "none", justification: "Prestation offerte (geste commercial)" } });
  assert.equal(c3.status, "completed");
  d = await dossier(created.threadId);
  assert.ok(d.completedAt && near(d.completedAt)); assert.equal(d.current!.start, iso(oldDay, "14:00"));
  assert.deepEqual((await events(created.threadId)).filter(e => e.field === "status").map(e => e.to), ["received", "confirmed", "completed"]);
  assert.equal((await db.select().from(S.reviewInvites).where(eq(S.reviewInvites.threadId, created.threadId))).length, 0, "Aucune demande d’avis automatique");
  assert.equal((await mails(created.threadId)).length, 0);
  assert.equal((await state(created.threadId)).state, "none");
  ok("Création administrative d’une réservation passée de plus de 30 jours (gestion rétroactive habilitée), puis confirmation + prestation réalisée ; « aucun règlement requis » avec justification ; aucune demande d’avis, aucun e-mail");

  // ——— 7. Modification d'un créneau historique (horaire et espace) ———
  const fixDay = pastDay();
  await retro(e1, { action: "move", slot: { start: `${dayIn(2)}T10:00`, end: `${dayIn(2)}T11:00` } }, 409);
  const m1 = await retro(e1, { action: "move", motive: "correction", spaceId: room2.id, slot: { start: `${fixDay}T16:00`, end: `${fixDay}T17:00` } });
  assert.equal(m1.status, "confirmed");
  d = await dossier(e1);
  assert.equal(d.spaceId, room2.id); assert.equal(d.current!.start, iso(fixDay, "16:00")); assert.equal(d.validatedPrice, "12.00", "Montant conservé sans correction explicite");
  const occ = await activeOccupations(e1);
  assert.equal(occ.length, 1); assert.equal(occ[0].spaceId, room2.id);
  const moveEvent = (await events(e1)).filter(e => e.field === "slot").at(-1)!;
  assert.equal((moveEvent.data as any).mode, "retro"); assert.equal((moveEvent.data as any).retro.before.slot.start, iso(dayE1, "09:45"));
  ok("Correction d’un créneau historique : nouvel horaire et nouvel espace (toujours passés), occupation échangée, montant conservé, anciennes et nouvelles valeurs tracées ; vers une date à venir : refus");

  // ——— 8. Conflits historiques : alerte explicite, jamais d'autre réservation modifiée ———
  const cDay = pastDay();
  const k1 = await oldRequest(clientA, cDay, "10:00", "11:00");
  const k2 = await oldRequest(clientB, cDay, "10:30", "11:30");
  await retro(k1, { action: "confirm" });
  const cp = await preview(k2, {});
  assert.equal(cp.conflicts.length, 1); assert.match(cp.conflicts[0].explanation, /chevauche/);
  const refusedConflict = await retro(k2, { action: "confirm" }, 409);
  assert.match(refusedConflict.message, /Conflit historique/); assert.equal(refusedConflict.conflicts.length, 1);
  await retro(k2, { action: "confirm", conflictReason: "Deux praticiennes présentes" }, 403, planner);
  await retro(k2, { action: "confirm", conflictReason: "Deux praticiennes ont partagé l’espace ce jour-là" });
  assert.equal((await dossier(k1)).status, "confirmed"); assert.equal((await activeOccupations(k1)).length, 1, "Première réservation intacte");
  assert.equal(((await events(k2)).find(e => e.to === "confirmed")!.data as any).retro.conflictOverride.reason, "Deux praticiennes ont partagé l’espace ce jour-là");
  ok("Conflit historique détecté (aperçu et enregistrement) ; refus par défaut, planning refusé pour passer outre ; direction avec justification tracée ; l’autre réservation n’est ni déplacée ni annulée");

  // ——— 9. Paiement déjà enregistré : aucun double encaissement ———
  const p1 = await oldRequest(clientA, pastDay());
  await retro(p1, { action: "confirm", settlement: { mode: "received", amount: "15.00", method: "carte", receivedOn: yesterday } }, 409);
  await retro(p1, { action: "confirm", settlement: { mode: "received", amount: "5.00", method: "virement", receivedOn: yesterday } });
  assert.deepEqual([(await state(p1)).state, (await state(p1)).remainingCents], ["partial", 700]);
  const packEarly = await db.insert(S.bookings).values({ userId: userA.id, spaceId: null, bookingType: "forfait_10h", status: "confirmed", paymentStatus: "paid", amount: "120", date: null,
    createdAt: new Date(Date.now() - 200 * 86_400_000) }).returning();
  const dupPay = await retro(p1, { action: "forfait", settlement: { mode: "forfait", bookingId: packEarly[0].id } }, 409);
  assert.match(dupPay.message, /double encaissement/);
  await planner(`/api/team/payments/thread/${p1}/manual`, "POST", { key: randomUUID(), amount: "10.00", method: "especes", receivedOn: yesterday, reason: "Doublon" }, 409);
  ok("Paiement déjà enregistré détecté : montant reçu supérieur au dû refusé, règlement partiel (reste 7,00 €), forfait refusé sur une réservation déjà en partie réglée, saisie au-delà du reste refusée");

  // ——— 10–11. Forfait : éligibilité à la date de la prestation, aucun double débit ———
  const fDay = (() => { let i = 30; while (isSunday(dayIn(-i))) i++; return dayIn(-i); })();
  const [pack] = await db.insert(S.bookings).values({ userId: userB.id, spaceId: null, bookingType: "forfait_10h", status: "confirmed", paymentStatus: "paid", amount: "120", date: null,
    createdAt: new Date(Date.now() - 380 * 86_400_000) }).returning();
  const { validityEnd } = await import("../server/planning/balance");
  await db.insert(S.creditValidity).values({ bookingId: pack.id, purchasedOn: dayIn(-380), expiresOn: validityEnd(dayIn(-380)), source: "recette", reason: "Date d’achat de recette" });
  assert.ok(validityEnd(dayIn(-380)) < dayIn(0) && validityEnd(dayIn(-380)) > fDay, "Forfait échu aujourd’hui, valable à la date de la prestation");
  const fr = await oldRequest(clientB, fDay, "17:00", "18:00", room2.id);
  f = await fiche(fr);
  assert.ok(f.dossier.forfait.options.some((o: any) => o.bookingId === pack.id));
  const fc = await retro(fr, { action: "confirm", settlement: { mode: "forfait", bookingId: pack.id } });
  assert.equal(fc.forfait.minutes, 60);
  assert.equal((await dossier(fr)).validatedPrice, "0.00");
  assert.equal((await db.select().from(S.creditUses).where(eq(S.creditUses.threadId, fr))).length, 1);
  assert.equal((await appRow(clientB, fr)).payment.key, "forfait");
  const { forfaitBalance } = await import("../server/planning/balance");
  assert.equal((await forfaitBalance(db, pack.id))!.remainingMinutes, 540);
  assert.equal((await db.select().from(S.creditValidity).where(eq(S.creditValidity.bookingId, pack.id)))[0].purchasedOn, dayIn(-380), "Date d’achat inchangée");
  const debits = async () => (await db.select().from(S.creditMovements).where(eq(S.creditMovements.bookingId, pack.id))).length;
  const debitCount = await debits();
  const twice = await retro(fr, { action: "forfait", settlement: { mode: "forfait", bookingId: pack.id } }, 409);
  assert.match(twice.message, /déjà réglée par un forfait/);
  assert.equal(await debits(), debitCount, "Aucun second débit");
  const [latePack] = await db.insert(S.bookings).values({ userId: userB.id, spaceId: null, bookingType: "forfait_10h", status: "confirmed", paymentStatus: "paid", amount: "120", date: null }).returning();
  await db.insert(S.creditValidity).values({ bookingId: latePack.id, purchasedOn: dayIn(-2), expiresOn: validityEnd(dayIn(-2)), source: "recette", reason: "Achat récent" });
  const fr2 = await oldRequest(clientB, pastDay(), "17:00", "18:00", room2.id);
  const tooLate = await retro(fr2, { action: "confirm", settlement: { mode: "forfait", bookingId: latePack.id } }, 409);
  assert.match(tooLate.message, /acquis après la prestation/);
  // Sans régularisation, un forfait échu reste refusé pour une nouvelle réservation (aucune régression).
  const futDay = nextDay();
  const fut = await request(clientB, { start: `${futDay}T10:00`, end: `${futDay}T11:00` }, "hour", room2.id);
  const futVersion = (await fiche(fut.threadId)).dossier.version;
  await planner(`/api/team/agenda/dossiers/${fut.threadId}`, "PATCH", { key: randomUUID(), version: futVersion, status: "confirmed", forfait: pack.id }, 409);
  ok("Forfait : consommation rétroactive d’un forfait valable à la date de la prestation (échu aujourd’hui), date d’achat inchangée, solde 9 h ; second débit refusé ; forfait acquis après la prestation refusé ; forfait échu toujours refusé pour une réservation à venir");

  // ——— 11 bis. Cas réels anonymisés : demande « tarif à confirmer » et créneau mal saisi (24 h, minute non alignée) ———
  const noPriceDay = pastDay();
  const np = await oldRequest(clientA, noPriceDay, "12:00", "14:00");
  await db.execute(sql`update agenda_dossiers set snapshot = jsonb_set(snapshot, '{price}', 'null'::jsonb) where thread_id = ${np}`);
  await retro(np, { action: "confirm", price: "30.00", priceReason: "Tarif négocié" }, 409);
  const npc = await retro(np, { action: "confirm" });
  assert.equal(npc.status, "confirmed"); assert.equal((await dossier(np)).validatedPrice, "24.00", "Tarif catalogue exact du créneau appliqué");
  const badDay = pastDay();
  const bad = await oldRequest(clientB, badDay, "10:00", "11:00");
  const nextOf = (day: string) => new Date(Date.parse(`${day}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  await db.update(S.agendaDossiers).set({ current: { start: iso(badDay, "11:46"), end: iso(nextOf(badDay), "11:46") } }).where(eq(S.agendaDossiers.threadId, bad));
  const badPreview = await preview(bad, {});
  assert.ok(badPreview.blocker || badPreview.rules.state !== "checked", "Créneau incohérent signalé");
  await retro(bad, { action: "confirm" }, 400);
  const fixed = await retro(bad, { action: "confirm", motive: "correction", slot: { start: `${badDay}T10:00`, end: `${badDay}T11:00` } });
  assert.equal(fixed.status, "confirmed"); assert.equal((await dossier(bad)).current!.start, iso(badDay, "10:00"));
  ok("Cas réels anonymisés : demande « tarif à confirmer » confirmée au tarif catalogue exact (montant différent sans accord refusé) ; créneau mal saisi (24 h, 11:46) signalé puis corrigé à la confirmation");

  // ——— 12. Annulation et clôture d'anciennes demandes ———
  const cancelled = await retro(e1, { action: "cancel", motive: "correction", clientMessage: "Réservation enregistrée par erreur" });
  assert.equal(cancelled.status, "cancelled"); assert.equal((await activeOccupations(e1)).length, 0);
  await retro(fr, { action: "cancel", restoreForfait: true }, 403, planner);
  const keptCancel = await retro(fr, { action: "cancel" });
  assert.equal(keptCancel.forfait.kept, 60, "Après la prestation : consommation conservée sans correction de la direction");
  const closed = await retro(e3, { action: "close", motive: "unprocessed" });
  assert.equal(closed.status, "refused");
  assert.equal((await events(e3)).at(-1)!.reason, "Demande clôturée par l’équipe : le créneau demandé est passé.");
  assert.equal((await mails(e3)).filter(m => m.kind === "status").length, 0);
  ok("Annulation d’une ancienne réservation (occupation libérée, heures de forfait conservées après la prestation, restitution réservée à la direction) et clôture d’une ancienne demande, sans e-mail");

  // ——— 13. Option « Informer le client » : message adapté, envoi unique ———
  const n1 = await oldRequest(clientA, pastDay());
  const nf = await fiche(n1);
  const key = randomUUID();
  const body = { key, version: nf.dossier.version, confirmed: true, motive: "late_confirmation", action: "confirm", notify: true };
  const sent = await direction(`/api/team/planning/dossiers/${n1}/retro`, "POST", body);
  const again = await direction(`/api/team/planning/dossiers/${n1}/retro`, "POST", body);
  assert.equal(again.replay, true);
  const regul = (await mails(n1)).filter(m => m.eventKey.startsWith("regul:"));
  assert.equal(regul.length, 1, "Un seul e-mail");
  assert.equal((await clientNotes(n1)).filter(n => n.eventKey.startsWith("agenda:regul:")).length, 1);
  const { regularizationMail } = await import("../server/planning/retro");
  const mail = await regularizationMail(n1, sent.event, "MB-TEST", "https://site.example.invalid/mon-compte?vue=messages");
  assert.ok(mail); assert.match(mail!.subject, /Régularisation/); assert.match(mail!.body, /prestation passée/); assert.match(mail!.body, /aucun nouveau rendez-vous/);
  assert.doesNotMatch(mail!.body, /Payer|paiement/i);
  ok("« Informer le client » (désactivé par défaut) : un seul e-mail et une seule notification même en cas de rejeu, message propre à une prestation passée, sans invitation à payer ni rendez-vous à venir");

  // ——— 14. Historique et dates distinctes ———
  f = await fiche(e2);
  const confirmedEvent = f.dossier.events.find((e: any) => e.field === "status" && e.to === "confirmed");
  assert.ok(confirmedEvent.data.retro.after.slot.start === iso(dayE2, "12:00") && near(confirmedEvent.at));
  assert.ok(Date.parse(f.thread.createdAt) < Date.parse(iso(dayE2, "12:00")), "Demande antérieure à la prestation");
  assert.equal((await state(e2)).entries[0].receivedOn, yesterday);
  assert.ok((await events(e2)).length >= 3, "Événements conservés");
  ok("Dates distinctes et conservées : demande (date réelle), prestation (début, fin), confirmation et régularisation (date de l’opération), règlement (date de réception déclarée) ; historique complet");

  // ——— 15. Tableau de bord et cohérence des statistiques ———
  const pending = await oldRequest(clientB, pastDay());
  const o = await planner("/api/team/planning/overview");
  const [{ n: retroCount }] = (await db.execute<{ n: number }>(sql`select count(*)::int as n from agenda_dossiers where status in ('received','review','incomplete','waitlist','proposed') and (current_slot->>'start')::timestamptz <= now()`)).rows;
  assert.equal(o.kpis.retroPending.count, retroCount); assert.ok(retroCount >= 2);
  const list = await planner("/api/team/planning/requests?view=retro");
  assert.ok(list.rows.some((r: any) => r.threadId === pending)); assert.ok(!list.rows.some((r: any) => r.threadId === e2), "Les régularisées sortent de la file");
  const bySlot = await planner("/api/team/planning/requests?view=all&when=past&sort=slot");
  const starts = bySlot.rows.filter((r: any) => r.slot).map((r: any) => Date.parse(r.slot.start));
  assert.ok(starts.every((t: number, i: number) => i === 0 || starts[i - 1] >= t), "Tri par date de prestation");
  assert.ok(bySlot.rows.every((r: any) => !r.slot || Date.parse(r.slot.start) <= Date.now()));
  const upcomingOnly = await planner("/api/team/planning/requests?view=all&when=upcoming");
  assert.ok(upcomingOnly.rows.every((r: any) => !r.slot || Date.parse(r.slot.start) > Date.now()));
  const unpaid = await planner("/api/team/planning/reservations?filter=unpaid");
  const unpaidIds = unpaid.map((r: any) => r.threadId);
  assert.ok(unpaidIds.includes(p1) && unpaidIds.includes(k1)); assert.ok(!unpaidIds.includes(e2) && !unpaidIds.includes(created.threadId));
  await accueil("/api/team/planning/reservations?filter=unpaid", "GET", undefined, 403);
  const done = await planner("/api/team/planning/reservations?filter=completed");
  assert.ok(done.some((r: any) => r.threadId === created.threadId && r.retro));
  const report = await (await import("../server/payment/settlement")).settlementReport();
  assert.ok(report.counts.unpaid >= 1 && report.counts.partial >= 1, "Confirmée non réglée jamais comptée comme encaissée");
  ok(`Tableau de bord : compteur des anciennes demandes à régulariser (${retroCount}), file dédiée, filtres créneaux à venir/passés, tri par date de prestation ; réservations passées non réglées (hors accueil) et prestations réalisées ; bilan : confirmé ≠ encaissé`);

  // ——— 16. Réservations futures et Stripe : aucune régression ; règlement en ligne d'une prestation passée sous réglage distinct ———
  const fuDay = nextDay();
  const fu = await request(clientA, { start: `${fuDay}T10:00`, end: `${fuDay}T11:00` });
  await retro(fu.threadId, { action: "confirm" }, 409);
  const fuVersion = (await fiche(fu.threadId)).dossier.version;
  await planner(`/api/team/agenda/dossiers/${fu.threadId}`, "PATCH", { key: randomUUID(), version: fuVersion, status: "confirmed" });
  assert.equal((await state(fu.threadId)).eligible, true, "Réservation à venir : payable en ligne comme avant");
  await resetLimits();
  const fuPay = await clientA(`/api/payments/thread/${fu.threadId}/settle`, "POST", { surface: "site" });
  assert.ok(fuPay.url);
  await resetLimits();
  const refusedPast = await clientA(`/api/payments/thread/${k1}/settle`, "POST", { surface: "site" }, 409);
  assert.match(refusedPast.message, /après coup|passé/);
  await setting("past_online_payment", true, planner, 403);
  await setting("past_online_payment", true);
  assert.equal((await state(k1)).eligible, true);
  await resetLimits();
  const pastPay = await clientA(`/api/payments/thread/${k1}/settle`, "POST", { surface: "site" });
  const sid = pastPay.url.split("/pay/")[1];
  assert.equal(Number(mock.lastParams.line_items[0].price_data.unit_amount), 1200);
  pay(sid);
  const we = await webhook("checkout.session.completed", mock.sessions.get(sid));
  await settle(we.id);
  assert.equal((await state(k1)).state, "paid");
  await planner(`/api/team/payments/thread/${k1}/manual`, "POST", { key: randomUUID(), amount: "12.00", method: "especes", receivedOn: yesterday, reason: "Doublon" }, 409);
  await setting("past_online_payment", false);
  assert.equal((await state(p1)).eligible, false);
  ok("Aucune régression : réservation à venir confirmée et payable comme avant, régularisation refusée sur un créneau à venir ; prestation passée non payable en ligne par défaut ; réglage distinct (direction) : règlement en ligne Stripe simulé du reste dû, puis second encaissement refusé");

  // ——— 17. Compatibilité site / application ———
  const appList = await clientA("/api/coworking/reservations");
  assert.equal(appList.rows.find((r: any) => r.threadId === k1).payment.key, "paid");
  assert.equal(appList.rows.find((r: any) => r.threadId === e1).status, "cancelled");
  const clientDetail = await clientA(`/api/coworking/reservations/${e2}`);
  assert.ok(JSON.stringify(clientDetail).indexOf("retro\":{") === -1 && !JSON.stringify(clientDetail).includes("internalReason"), "Aucun motif interne côté client");
  ok("Site et application : statuts et paiements identiques pour les réservations régularisées ; aucun motif interne ni trace d’équipe exposés au client");

  // ——— 18. Désactivation et retrait de la permission ———
  await setting("retro_management", false);
  await retro(pending, { action: "confirm" }, 403);
  await retro(pending, { action: "confirm" }, 403, planner);
  f = await fiche(pending);
  assert.equal(f.dossier.retro.allowed, false); assert.equal(f.dossier.rules.state, "past");
  await direction("/api/team/planning/requests", "POST", { key: randomUUID(), kind: "rental", channel: "phone", firstName: "Nina", lastName: "Fixture", email: "nina@example.invalid",
    note: "Ancienne réservation", spaceId: room.id, slot: { start: `${oldDay}T10:00`, end: `${oldDay}T11:00` }, formula: "hour", guests: 1, use: "Massage", retroReason: "Saisie tardive" }, 400);
  await setting("retro_management", true);
  await direction(`/api/team/planning/team/roles/${plan.id}/revoke`, "POST", {});
  teamData = await direction("/api/team/planning/team");
  assert.equal(teamData.settings.find((s: any) => s.key === "retro_management").history.length, 3);
  const [grantRow] = await db.select().from(S.planningSettings).where(eq(S.planningSettings.key, `retro_grant:${plan.id}`));
  assert.equal(grantRow.enabled, false, "Permission retirée avec le rôle");
  ok("Désactivation : opérations refusées (direction et planning), blocage d’origine rétabli, saisie au-delà de 30 jours refusée ; historique des décisions conservé ; permission nominative retirée avec le rôle");

  console.log(`\nGestion rétroactive vérifiée : ${results.length} groupes de contrôles conformes (données fictives, API Stripe simulée, aucun e-mail réel).`);
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  server.close(); stripeApi.close();
}
process.exit(process.exitCode ?? 0);
