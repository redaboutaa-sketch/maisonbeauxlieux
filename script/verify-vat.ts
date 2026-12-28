// Recette des tarifs HT / TVA / TTC, des activités de Signature et du tarif par poste d'Élégance (mission du 15/12/2026),
// sur PostgreSQL jetable : identités et espaces synthétiques, aucun SMTP, aucune clé Stripe réelle. L'API Stripe est SIMULÉE
// localement : ces contrôles valident le montant transmis par notre serveur, jamais un paiement réel.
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

const { amountLines } = await import("../shared/vat");
const { execFile } = await import("node:child_process");
const runFix = (env: Record<string, string>) => new Promise<string>((resolve, reject) =>
  execFile("./node_modules/.bin/tsx", ["script/apply-space-corrections.ts"], { env: { ...process.env, ...env } }, (err, stdout, stderr) => err ? reject(new Error(stderr || stdout)) : resolve(stdout)));

try {
  // ——— Comptes et espaces synthétiques (valeurs du catalogue réel, identités fictives) ———
  const dir = await direction("/api/auth/register", "POST", person("direction@example.invalid", "Dora", "Direction"));
  await db.update(S.users).set({ role: "admin" }).where(eq(S.users.id, dir.id));
  await planner("/api/auth/register", "POST", person("planning@example.invalid", "Paul", "Planning"));
  await direction("/api/team/planning/team/roles", "POST", { email: "planning@example.invalid", role: "planning", verified: true });
  await clientA("/api/auth/register", "POST", person("client-a@example.invalid", "Ambre", "Fixture"));
  await clientB("/api/auth/register", "POST", person("client-b@example.invalid", "Basile", "Fixture"));
  const oldUses = ["Madérothérapie", "Extensions de cils", "Brow lift", "Hydra face", "Maquillage permanent", "Head Spa", "Toutes prestations premium"];
  const [signature, elegance, eclat] = await db.insert(S.spaces).values([
    { name: "Espace Signature - Pour les professionnels(les) qui souhaitent un espace polyvalent", slug: "espace-prestige", surface: 23, capacity: "fixture",
      description: "L'Espace Prestige est notre espace phare. 23 m² (fixture).\n\nVéritable studio de formation, l'Espace Prestige est idéal.",
      hourlyPrice: "20.00", halfDayPrice: "69.00", dayPrice: "119.00", price10h: "200.00", price30h: "600.00", price60h: "1200.00", price90h: "1800.00",
      equipment: ["Point d'eau"], usageTypes: oldUses, imageUrl: "/images/fixture-signature.jpg", isActive: true },
    { name: "Espace Elégance - Pour les professionnel(les) de l'onglerie", slug: "espace-elegance", surface: 18, capacity: "fixture", description: "Espace onglerie (fixture).",
      hourlyPrice: "18.00", halfDayPrice: "59.00", dayPrice: "99.00", price10h: "180.00", price30h: "540.00", price60h: "1080.00", price90h: "1620.00",
      equipment: ["Postes de travail onglerie"], usageTypes: ["Onglerie"], isActive: true },
    { name: "Espace Éclat - fixture", slug: "espace-eclat", surface: 11, capacity: "fixture", description: "Fixture",
      hourlyPrice: "14.00", halfDayPrice: "45.00", dayPrice: "79.00", equipment: [], usageTypes: ["Madérothérapie", "Modelages"], isActive: true },
  ]).returning();
  const rules = { capacity: 5, before: 15, after: 15, lead: 120, startStep: 15, hourlyOffer: true, appointmentDays: [], edgeMargins: false,
    openings: [0, 1, 2, 3, 4, 5, 6].map(day => ({ day, start: "08:00", end: "20:00" })),
    rates: [{ formula: "hour", min: 60, max: 630, step: 30 }, { formula: "half_day", min: 240, max: 240 }, { formula: "full_day", min: 420, max: 420 }], reason: "Règles de la grille de décembre 2026 (recette)" };
  for (const r of [signature, elegance, eclat]) await direction(`/api/admin/agenda/rooms/${r.id}`, "PUT", rules);
  let cursor = 3;
  const nextDay = () => { cursor++; return dayIn(cursor); };
  const at = (day: string, start: string, end: string) => ({ start: `${day}T${start}`, end: `${day}T${end}` });
  const quote = async (spaceId: number, slot: { start: string; end: string }, formula = "hour", extra: Record<string, unknown> = {}, status = 200) => {
    await resetLimits(); return visitor("/api/agenda/rental/quote", "POST", { spaceId, slot, formula, guests: 1, ...extra }, status);
  };
  const request = async (who: ReturnType<typeof browser>, spaceId: number, slot: { start: string; end: string }, extra: Record<string, unknown> = {}, formula = "hour") => {
    const q = await quote(spaceId, slot, formula, extra);
    await resetLimits();
    const r = await who("/api/coworking/requests", "POST", { key: randomUUID(), spaceId, slot, formula, guests: 1, use: "Prestation fictive", quote: q.fingerprint, ...extra });
    return { threadId: r.threadId as string, quote: q };
  };
  const decide = async (threadId: string, data: Record<string, unknown>, status = 200) => {
    const d = await planner(`/api/team/agenda/dossiers/${threadId}`);
    return planner(`/api/team/agenda/dossiers/${threadId}`, "PATCH", { key: randomUUID(), version: d.version, ...data }, status);
  };
  const setting = (key: string, enabled: boolean, who = direction, status = 200) => who(`/api/team/planning/team/settings/${key}`, "PUT", { enabled, reason: `Recette : ${key} ${enabled ? "activé" : "désactivé"}` }, status);
  const hourFormat = async (spaceId: number) => (await visitor("/api/coworking/catalog")).find((s: any) => s.id === spaceId).formats.find((f: any) => f.formula === "hour");

  // ——— 1. Par défaut : comportement inchangé (tarifs TTC, aucun taux supposé) ———
  const d1 = nextDay();
  let q = await quote(signature.id, at(d1, "10:00", "11:00"));
  assert.equal(q.price, "20.00"); assert.equal(q.tax, undefined, "Aucune TVA ajoutée par défaut");
  assert.equal((await quote(signature.id, at(d1, "10:00", "14:00"), "half_day")).price, "69.00");
  let tarifs = await visitor("/api/tarifs");
  assert.deepEqual(tarifs.tax, { hourlyBasis: "ttc", vatRateBp: null, hourlyHt: false });
  assert.deepEqual(await hourFormat(signature.id), { formula: "hour", label: "À l’heure", min: 60, max: 630, step: 30, price: "20.00", taxes: "TTC", priceTtc: "20.00" });
  assert.deepEqual(amountLines(q), [{ key: "ttc", label: "Total TTC", value: "20,00 €" }]);
  const team0 = await direction("/api/team/planning/team");
  assert.equal(team0.vat.rateBp, null);
  for (const key of ["hourly_prices_ht", "seat_booking"]) assert.equal(team0.settings.find((s: any) => s.key === key).enabled, false, `${key} désactivé par défaut`);
  const old = await request(clientA, signature.id, at(d1, "10:00", "11:00"));
  ok("Par défaut : tarifs TTC inchangés (1 h Signature 20,00 €, demi-journée 69,00 €), aucun taux de TVA supposé, réglages « Tarifs horaires HT » et « Réservation par poste » désactivés");

  // ——— 2. Taux de TVA : direction seulement, confirmation explicite, historique ; « HT » sans taux reste sans effet ———
  await setting("hourly_prices_ht", true);
  assert.equal((await quote(signature.id, at(d1, "15:00", "16:00"))).price, "20.00", "HT activé sans taux confirmé : aucun effet");
  assert.equal((await hourFormat(signature.id)).taxes, "TTC");
  await setting("hourly_prices_ht", true, planner, 403);
  await planner("/api/team/planning/team/vat-rate", "PUT", { rateBp: 2000, reason: "Essai planning", confirmed: true }, 403);
  await direction("/api/team/planning/team/vat-rate", "PUT", { rateBp: 2000, reason: "Sans confirmation" }, 400);
  await direction("/api/team/planning/team/vat-rate", "PUT", { rateBp: 1234, reason: "Taux inconnu", confirmed: true }, 400);
  await direction("/api/team/planning/team/vat-rate", "PUT", { rateBp: 2000, reason: "Recette : taux confirmé par l’expert-comptable (fictif)", confirmed: true });
  assert.equal((await direction("/api/team/planning/team/vat-rate", "PUT", { rateBp: 2000, reason: "Rejeu", confirmed: true })).changed, false, "Rejeu sans effet");
  const team1 = await direction("/api/team/planning/team");
  assert.equal(team1.vat.rateBp, 2000);
  assert.equal(team1.vat.history[0].to, "TVA 20 %");
  ok("Taux de TVA : réservé à la direction (planning 403), confirmation explicite et taux reconnu exigés (400), historisé (« TVA 20 % »), rejeu sans effet ; « Tarifs horaires HT » sans taux confirmé reste sans effet");

  // ——— 3. Calcul HT / TVA / TTC : TVA ajoutée une seule fois, seulement au tarif horaire ———
  const d2 = nextDay();
  q = await quote(signature.id, at(d2, "10:00", "11:00"));
  assert.equal(q.price, "24.00", "1 h Signature : 24,00 € TTC à régler");
  assert.deepEqual(q.tax, { basis: "HT", htCents: 2000, vatCents: 400, ttcCents: 2400, rateBp: 2000 });
  assert.deepEqual(amountLines(q)!.map(l => `${l.label} ${l.value}`), ["Montant HT 20,00 €", "TVA (20 %) 4,00 €", "Total TTC 24,00 €"]);
  const q90 = await quote(signature.id, at(d2, "12:00", "13:30"));
  assert.deepEqual([q90.price, q90.tax.htCents, q90.tax.vatCents], ["36.00", 3000, 600]);
  const half = await quote(signature.id, at(d2, "14:00", "18:00"), "half_day");
  assert.equal(half.price, "69.00", "Demi-journée : régime non confirmé, montant TTC inchangé"); assert.equal(half.tax, undefined);
  assert.equal((await quote(signature.id, at(d2, "08:00", "15:00"), "full_day")).price, "119.00");
  assert.deepEqual(await hourFormat(signature.id), { formula: "hour", label: "À l’heure", min: 60, max: 630, step: 30, price: "20.00", taxes: "HT", priceTtc: "24.00" });
  tarifs = await visitor("/api/tarifs");
  assert.equal(tarifs.tax.hourlyHt, true);
  const sigFormats = tarifs.spaces.find((s: any) => s.id === signature.id).formats;
  assert.deepEqual(sigFormats.map((f: any) => [f.formula, f.taxes]), [["hour", "HT"], ["half_day", "TTC"], ["full_day", "TTC"]]);
  const { priceLabels } = await import("../shared/tarif");
  assert.deepEqual(priceLabels(sigFormats[0]), { amount: "20 € HT", unit: "/ heure", ttcHint: "soit 24 € TTC" });
  const [stored] = await db.select({ hourly: S.spaces.hourlyPrice }).from(S.spaces).where(eq(S.spaces.id, signature.id));
  assert.equal(stored.hourly, "20.00", "Valeur du catalogue jamais modifiée");
  // Simulateur public : mêmes montants que le devis du serveur, au centime.
  const simulation = async (duree: number, venues = 1) => visitor(`/api/simulateur?espace=${signature.id}&duree=${duree}&venues=${venues}`);
  const option = (r: any, key: string) => r.options.find((o: any) => o.key === key);
  assert.deepEqual((({ ht, vat, ttc }) => [ht, vat, ttc])(option(await simulation(60), "hour")), ["20.00", "4.00", q.price]);
  assert.equal(option(await simulation(90), "hour").ttc, q90.price); assert.equal(option(await simulation(240), "half_day").ttc, half.price);
  assert.deepEqual([option(await simulation(240), "half_day").ht, option(await simulation(240), "half_day").vat], [null, null], "Formule publiée TTC : aucune décomposition inventée");
  const several = await simulation(120, 5);
  assert.equal(option(several, "hour").ttc, "240.00"); assert.equal(several.best, several.options[0].key); assert.ok(several.options.every((o: any) => Number(o.ttc) >= Number(several.options[0].ttc)));
  await visitor("/api/simulateur?espace=1&duree=10", "GET", undefined, 400); await visitor("/api/simulateur?espace=999999&duree=60", "GET", undefined, 404);
  ok("TVA 20 % confirmée : 1 h Signature = 20,00 € HT + 4,00 € TVA = 24,00 € TTC (1 h 30 : 30 + 6 = 36 €) ; demi-journée 69 € et journée 119 € inchangées (TTC) ; catalogue et grille publique « 20 € HT / heure, soit 24 € TTC » ; valeur du catalogue intacte");

  // ——— 4. Stripe : montant TTC validé transmis une fois ; demande antérieure conservée à son montant ———
  await setting("confirmed_online_payment", true);
  const ht = await request(clientB, signature.id, at(d2, "10:00", "11:00"));
  const [htDossier] = await db.select().from(S.agendaDossiers).where(eq(S.agendaDossiers.threadId, ht.threadId));
  assert.equal(htDossier.snapshot.price, "24.00"); assert.equal(htDossier.snapshot.tax?.vatCents, 400, "Décomposition conservée dans la demande");
  await decide(ht.threadId, { status: "confirmed" });
  const sHt = await clientB(`/api/payments/thread/${ht.threadId}`);
  assert.deepEqual([sHt.settlement.dueCents, sHt.settlement.remainingCents], [2400, 2400]);
  await resetLimits();
  await clientB(`/api/payments/thread/${ht.threadId}/settle`, "POST", { surface: "site" });
  assert.equal(String(mock.lastParams.line_items[0].price_data.unit_amount), "2400", "Stripe reçoit 2 400 c (TTC), jamais 2 880 c");
  const [oldDossier] = await db.select().from(S.agendaDossiers).where(eq(S.agendaDossiers.threadId, old.threadId));
  assert.equal(oldDossier.snapshot.price, "20.00"); assert.equal(oldDossier.snapshot.tax, undefined, "Demande antérieure : montant d’origine conservé");
  // Sans montant explicite, le devis actuel (24 €) diffère de la demande : refus D3, rien n'est modifié en silence.
  assert.match((await decide(old.threadId, { status: "confirmed" }, 409)).message, /diffère de la demande initiale/);
  await decide(old.threadId, { status: "confirmed", price: "20.00", priceReason: "Montant de la demande d’origine (déposée avant les tarifs HT)" });
  const sOld = await clientA(`/api/payments/thread/${old.threadId}`);
  assert.equal(sOld.settlement.dueCents, 2000, "Demande antérieure : 20,00 € conservés, aucune TVA ajoutée a posteriori");
  await resetLimits();
  await clientA(`/api/payments/thread/${old.threadId}/settle`, "POST", { surface: "site" });
  assert.equal(String(mock.lastParams.line_items[0].price_data.unit_amount), "2000");
  ok("Stripe (simulé) : demande HT confirmée → 2 400 c transmis (TTC validé, TVA appliquée une seule fois) ; demande déposée avant l’activation : jamais réévaluée en silence (D3 409), confirmée à son montant d’origine motivé → 2 000 c ; aucun paiement réel");

  // ——— 4 bis. Activation en production (mission du 16/12/2026) : plusieurs heures, paiement complet, doublon, remboursement, packs ———
  const dm = nextDay();
  const q3 = await quote(signature.id, at(dm, "09:00", "12:00"));
  assert.deepEqual([q3.price, q3.tax.htCents, q3.tax.vatCents, q3.tax.ttcCents], ["72.00", 6000, 1200, 7200], "3 h Signature : 60 € HT + 12 € TVA = 72 € TTC");
  const qe = await quote(elegance.id, at(dm, "09:00", "11:00"));
  assert.deepEqual([qe.price, qe.tax.htCents, qe.tax.vatCents], ["43.20", 3600, 720], "2 h Élégance (salle, postes fermés) : 36 € HT + 7,20 € = 43,20 € TTC");
  const qe1 = await quote(elegance.id, at(dm, "14:00", "15:00"));
  assert.deepEqual([qe1.price, qe1.tax.htCents, qe1.tax.vatCents, qe1.tax.ttcCents], ["21.60", 1800, 360, 2160], "1 h Élégance : 18 € HT + 3,60 € = 21,60 € TTC");
  const [htOrder] = await db.select().from(S.paymentOrders).where(and(eq(S.paymentOrders.threadId, ht.threadId), eq(S.paymentOrders.kind, "settlement")));
  assert.equal(htOrder.amountCents, 2400);
  assert.deepEqual(htOrder.terms.tax, { basis: "HT", htCents: 2000, vatCents: 400, ttcCents: 2400, rateBp: 2000 }, "Commande de règlement : ventilation du devis conservée");
  const [oldOrder] = await db.select().from(S.paymentOrders).where(and(eq(S.paymentOrders.threadId, old.threadId), eq(S.paymentOrders.kind, "settlement")));
  assert.equal(oldOrder.terms.tax, undefined, "Demande antérieure : aucune ventilation inventée");
  const two = await request(clientB, signature.id, at(dm, "14:00", "16:00"));
  assert.equal(two.quote.price, "48.00");
  await decide(two.threadId, { status: "confirmed" });
  await resetLimits();
  const started = await clientB(`/api/payments/thread/${two.threadId}/settle`, "POST", { surface: "app" });
  const sid = started.url.split("/pay/")[1];
  assert.equal(mock.sessions.get(sid)!.amount_total, 4800, "Stripe : 4 800 c (TTC), TVA appliquée une seule fois");
  pay(sid);
  const done = await webhook("checkout.session.completed", mock.sessions.get(sid));
  assert.equal((await settle(done.id)).outcome, "fait");
  let st = (await clientB(`/api/payments/thread/${two.threadId}`)).settlement;
  assert.deepEqual([st.state, st.paidCents, st.remainingCents], ["paid", 4800, 0]);
  const again = await webhook("checkout.session.completed", mock.sessions.get(sid));
  assert.equal((await settle(again.id)).outcome, "deja_fait", "Webhook rejoué : aucun second encaissement");
  const creates = mock.creates;
  await resetLimits();
  assert.match((await clientB(`/api/payments/thread/${two.threadId}/settle`, "POST", { surface: "site" }, 409)).message, /déjà réglée/);
  assert.equal(mock.creates, creates, "Réservation réglée : aucune nouvelle session Stripe");
  const pi = mock.sessions.get(sid)!.payment_intent;
  await settle((await webhook("refund.created", { id: "re_ht_1", object: "refund", status: "pending", amount: 4800, payment_intent: pi })).id);
  await settle((await webhook("refund.updated", { id: "re_ht_1", object: "refund", status: "succeeded", amount: 4800, payment_intent: pi })).id);
  const [refunded] = await db.select().from(S.paymentOrders).where(eq(S.paymentOrders.id, mock.sessions.get(sid)!.client_reference_id));
  assert.equal(refunded.refundedCents, 4800, "Remboursement intégral du TTC encaissé");
  assert.deepEqual(refunded.terms.tax, { basis: "HT", htCents: 4000, vatCents: 800, ttcCents: 4800, rateBp: 2000 }, "Ventilation d'origine conservée après remboursement");
  st = (await clientB(`/api/payments/thread/${two.threadId}`)).settlement;
  assert.equal(st.state, "refunded");
  // Packs : prix du catalogue inchangés (TTC), aucune TVA ajoutée, même avec les tarifs horaires HT actifs.
  await setting("pack_online_sales", true);
  await resetLimits();
  const pack = await clientA("/api/payments/packs/checkout", "POST", { spaceId: signature.id, hours: 10, accepted: true, surface: "site" });
  const packSession = mock.sessions.get(pack.url.split("/pay/")[1])!;
  assert.equal(packSession.amount_total, 20000, "Pack 10 h Signature : 200 € TTC, inchangé");
  const [packOrder] = await db.select().from(S.paymentOrders).where(eq(S.paymentOrders.id, packSession.client_reference_id));
  assert.deepEqual([packOrder.terms.taxes, packOrder.terms.tax], ["TTC", undefined]);
  ok("Activation : 3 h Signature = 72 € TTC, 1 h et 2 h Élégance = 21,60 € et 43,20 € TTC ; règlement après confirmation : 4 800 c transmis, ventilation HT/TVA/TTC conservée dans la commande ; webhook rejoué et nouveau règlement refusés (aucun double encaissement) ; remboursement intégral, ventilation intacte ; pack 10 h inchangé (200 € TTC)");

  // ——— 5. Élégance : tarif par poste affiché ; nombre de postes inconnu → réservation simultanée fermée ———
  const seatRules = (seats: unknown) => direction(`/api/admin/agenda/rooms/${elegance.id}`, "PUT", { ...rules, seats, reason: "Recette : postes d’onglerie" });
  await direction(`/api/admin/agenda/rooms/${elegance.id}`, "PUT", { ...rules, seats: { unit: "poste", count: null, open: true }, reason: "Ouverture sans nombre de postes" }, 400);
  await seatRules({ unit: "poste", count: null, open: false });
  let cat = (await visitor("/api/coworking/catalog")).find((s: any) => s.id === elegance.id);
  assert.deepEqual(cat.seats, { perSeat: true, count: null, booking: false });
  assert.deepEqual(priceLabels(cat.formats[0], true), { amount: "18 € HT", unit: "/ heure / poste", ttcHint: "soit 21,60 € TTC" });
  const d3 = nextDay();
  await quote(elegance.id, at(d3, "10:00", "11:00"), "hour", { seats: 2 }, 400);
  const whole = await request(clientA, elegance.id, at(d3, "10:00", "11:00"));
  await decide(whole.threadId, { status: "confirmed" });
  await seatRules({ unit: "poste", count: 3, open: true });
  await quote(elegance.id, at(d3, "15:00", "16:00"), "hour", { seats: 2 }, 400);
  assert.equal((await visitor("/api/coworking/catalog")).find((s: any) => s.id === elegance.id).seats.booking, false, "Sans décision de la direction : fermé");
  await setting("seat_booking", true, planner, 403);
  await setting("seat_booking", true);
  cat = (await visitor("/api/coworking/catalog")).find((s: any) => s.id === elegance.id);
  assert.deepEqual(cat.seats, { perSeat: true, count: 3, booking: true });
  ok("Élégance : « 18 € HT / heure / poste, soit 21,60 € TTC » ; nombre de postes requis avant ouverture (400) ; plusieurs postes refusés tant que le nombre réel n’est pas renseigné et que la décision « Réservation par poste » (direction seulement) n’est pas activée");

  // ——— 6. Postes : calcul, réservations simultanées, aucune surréservation ———
  await quote(elegance.id, at(d3, "15:00", "16:00"), "hour", { seats: 4 }, 400);
  await quote(elegance.id, at(d3, "10:00", "11:00"), "hour", { seats: 1 }, 409);
  const d4 = nextDay();
  const q2 = await quote(elegance.id, at(d4, "10:00", "11:00"), "hour", { seats: 2 });
  assert.deepEqual([q2.price, q2.seats, q2.tax.htCents, q2.tax.vatCents, q2.tax.ttcCents], ["43.20", 2, 3600, 720, 4320], "2 postes × 1 h : 36 € HT, 7,20 € TVA, 43,20 € TTC");
  assert.equal((await quote(elegance.id, at(d4, "10:00", "11:00"), "hour", { seats: 1 })).price, "21.60");
  const r1 = await request(clientA, elegance.id, at(d4, "10:00", "11:00"), { seats: 2 });
  await decide(r1.threadId, { status: "confirmed" });
  const r2 = await request(clientB, elegance.id, at(d4, "10:30", "11:30"), { seats: 1 });
  await decide(r2.threadId, { status: "confirmed" });
  await quote(elegance.id, at(d4, "10:00", "11:00"), "hour", { seats: 1 }, 409);
  const [f1] = await db.select().from(S.agendaDossiers).where(eq(S.agendaDossiers.threadId, r1.threadId));
  assert.equal(f1.form.seats, 2);
  const board = await planner(`/api/team/planning/board?from=${d4}&days=1&space=${elegance.id}`);
  const rentals = board.entries.filter((e: any) => e.kind === "rental");
  assert.equal(rentals.length, 2); assert.ok(rentals.every((e: any) => !e.conflict && e.capacity === 3), "Locations par poste simultanées : aucun conflit signalé");
  const avail = await visitor(`/api/coworking/availability?date=${d4}&formula=hour&minutes=60&space=${elegance.id}`);
  assert.ok(!avail.results[0].starts.includes("10:30"), "Créneau complet (3 postes sur 3) retiré des disponibilités");
  assert.ok(avail.results[0].starts.includes("14:00"));

  // ——— 6 bis. Décision du 28/12/2026 : à l'heure, un poste ; demi-journée, journée et packs, salle entière ———
  const starts = async (day: string, query: string) => { await resetLimits(); return (await visitor(`/api/coworking/availability?date=${day}&space=${elegance.id}&${query}`)).results[0].starts as string[]; };
  const book = async (client: typeof clientA, day: string, start: string, end: string, extra = {}) => { const r = await request(client, elegance.id, at(day, start, end), extra); await decide(r.threadId, { status: "confirmed" }); return r; };
  // Trois clientes qui se succèdent sur deux postes : le troisième poste reste libre toute la journée.
  const d6 = nextDay();
  await book(clientA, d6, "10:00", "11:00", { seats: 2 }); await book(clientB, d6, "11:30", "12:30", { seats: 2 }); await book(clientA, d6, "14:00", "15:00", { seats: 2 });
  assert.equal((await quote(elegance.id, at(d6, "10:00", "15:00"), "hour", { seats: 1 })).price, "108.00", "Un poste libre en continu : 5 h acceptées");
  await quote(elegance.id, at(d6, "10:00", "15:00"), "hour", { seats: 2 }, 409);
  assert.ok((await starts(d6, "formula=hour&minutes=300")).includes("10:00"));
  await book(clientB, d6, "10:00", "15:00", { seats: 1 });
  await quote(elegance.id, at(d6, "10:15", "11:15"), "hour", {}, 409);
  assert.ok((await planner(`/api/team/planning/board?from=${d6}&days=1&space=${elegance.id}`)).entries.every((e: any) => !e.conflict), "Planning : aucun faux conflit");
  // Demi-journée et journée : prix du forfait, jamais multiplié, et salle entière.
  const d7 = nextDay();
  const halfDay = await quote(elegance.id, at(d7, "09:00", "13:00"), "half_day", { seats: 2 });
  assert.deepEqual([halfDay.price, halfDay.seats, halfDay.wholeRoom], ["59.00", undefined, true]);
  assert.equal((await quote(elegance.id, at(d7, "09:00", "16:00"), "full_day")).price, "99.00");
  assert.deepEqual(amountLines(halfDay)!.map(l => l.value), ["Salle entière", "59,00 €"]);
  await book(clientA, d7, "15:00", "16:00", { seats: 1 });
  await quote(elegance.id, at(d7, "12:00", "16:00"), "half_day", {}, 409);
  assert.ok(!(await starts(d7, "formula=half_day")).includes("12:00")); assert.ok((await starts(d7, "formula=half_day")).includes("09:00"));
  const room = await request(clientB, elegance.id, at(d7, "09:00", "13:00"), {}, "half_day");
  await decide(room.threadId, { status: "confirmed" });
  assert.equal((await dossier(room.threadId)).form.seats, undefined);
  await quote(elegance.id, at(d7, "10:00", "11:00"), "hour", { seats: 1 }, 409);
  assert.ok(!(await starts(d7, "formula=hour&minutes=60")).includes("10:00"));
  // Pack d'heures : salle entière, aucun prix de poste ; le récapitulatif d'une application déjà installée reste accepté.
  const [me] = await db.select().from(S.users).where(eq(S.users.email, "client-a@example.invalid"));
  const [tenHours] = await db.insert(S.bookings).values({ userId: me.id, spaceId: elegance.id, bookingType: "forfait_10h", status: "confirmed", paymentStatus: "paid", amount: "180", date: null }).returning();
  const d8 = nextDay();
  const packQuote = await quote(elegance.id, at(d8, "10:00", "12:00"), "hour", { pack: true });
  assert.deepEqual([packQuote.price, packQuote.wholeRoom, packQuote.tax, packQuote.seats], [null, true, undefined, undefined]);
  const send = async (slot: { start: string; end: string }, fingerprint: string, status = 200) => { await resetLimits(); return clientA("/api/coworking/requests", "POST", { key: randomUUID(), spaceId: elegance.id, slot, formula: "hour", guests: 1, use: "Pose de gel", forfait: tenHours.id, quote: fingerprint, seats: 1 }, status); };
  const packed = await send(at(d8, "10:00", "12:00"), packQuote.fingerprint);
  const older = await send(at(d8, "14:00", "15:00"), (await quote(elegance.id, at(d8, "14:00", "15:00"), "hour", { seats: 1 })).fingerprint);
  assert.equal((await dossier(older.threadId)).snapshot.wholeRoom, true);
  await send(at(d8, "16:00", "17:00"), packQuote.fingerprint, 409);
  await decide(packed.threadId, { status: "confirmed", forfait: tenHours.id });
  await quote(elegance.id, at(d8, "10:30", "11:30"), "hour", { seats: 1 }, 409);
  assert.equal((await dossier(packed.threadId)).form.seats, undefined);
  // Demande d'un poste réglée finalement par pack : salle entière, donc refusée si un autre poste est déjà pris.
  const d9 = nextDay();
  await book(clientB, d9, "10:00", "11:00", { seats: 1 });
  const switched = await request(clientA, elegance.id, at(d9, "10:00", "11:00"), { seats: 1 });
  await decide(switched.threadId, { status: "confirmed", forfait: tenHours.id }, 409);
  await decide(switched.threadId, { status: "confirmed" });
  assert.equal((await dossier(switched.threadId)).form.seats, 1);
  const alone = await request(clientA, elegance.id, at(d9, "14:00", "15:00"), { seats: 1 });
  await decide(alone.threadId, { status: "confirmed", forfait: tenHours.id });
  assert.deepEqual([(await dossier(alone.threadId)).form.seats, (await dossier(alone.threadId)).form.forfaitWish], [undefined, 1]);
  await quote(elegance.id, at(d9, "14:00", "15:00"), "hour", { seats: 1 }, 409);
  // Déplacement et demande saisie par l'équipe : le nombre de postes suit la réservation.
  const d10 = nextDay();
  const double = await book(clientB, d10, "10:00", "11:00", { seats: 2 });
  await resetLimits();
  await planner(`/api/team/planning/dossiers/${double.threadId}/move`, "POST", { spaceId: elegance.id, slot: at(d10, "15:00", "16:00"), mode: "now", key: randomUUID(), clientMessage: "Créneau déplacé (recette)", agreement: { channel: "phone", date: dayIn(0), note: "Accord de recette" } });
  const moved = await dossier(double.threadId);
  assert.deepEqual([moved.form.seats, moved.validatedPrice], [2, "43.20"]);
  await quote(elegance.id, at(d10, "15:00", "16:00"), "hour", { seats: 2 }, 409);
  await quote(elegance.id, at(d10, "15:00", "16:00"), "hour", { seats: 1 });
  const phoned = await planner("/api/team/planning/requests", "POST", { key: randomUUID(), kind: "rental", channel: "phone", firstName: "Nora", lastName: "Fixture", email: "nora@example.invalid", note: "Demande par téléphone", spaceId: elegance.id, slot: at(d10, "17:00", "18:00"), formula: "hour", guests: 1, seats: 3, use: "Onglerie" });
  assert.deepEqual([(await dossier(phoned.threadId)).form.seats, (await dossier(phoned.threadId)).snapshot.price], [3, "64.80"]);
  // Formation et blocage : toujours la salle entière.
  const d11 = nextDay();
  await db.insert(S.agendaOccupations).values({ id: randomUUID(), spaceId: elegance.id, type: "block", startsAt: new Date(parseParis(`${d11}T10:00`)), endsAt: new Date(parseParis(`${d11}T12:00`)), note: "Recette" });
  await quote(elegance.id, at(d11, "10:00", "11:00"), "hour", { seats: 1 }, 409);
  // Demandes simultanées pour le dernier poste : une seule confirmée.
  await book(clientA, d11, "15:00", "16:00", { seats: 2 });
  const race = [await request(clientA, elegance.id, at(d11, "15:00", "16:00")), await request(clientB, elegance.id, at(d11, "15:00", "16:00"))];
  const outcomes = await Promise.allSettled(race.map(r => decide(r.threadId, { status: "confirmed" })));
  assert.equal(outcomes.filter(o => o.status === "fulfilled").length, 1, "Dernier poste : une seule confirmation");
  ok("Salle entière : demi-journée 59 € et journée 99 € jamais multipliées, pack sans prix de poste ; un poste réservé bloque les formules salle entière et inversement ; clientes successives sur un même poste ; ancienne application acceptée ; déplacement, saisie par l’équipe, formation/blocage et demandes simultanées sans surréservation");
  await setting("seat_booking", false);
  const d5 = nextDay();
  const r3 = await request(clientA, elegance.id, at(d5, "10:00", "11:00"));
  await decide(r3.threadId, { status: "confirmed" });
  await quote(elegance.id, at(d5, "10:30", "11:30"), "hour", {}, 409);
  ok("Postes (3 réels, ouverts) : 2 postes × 1 h = 43,20 € TTC ; 2 + 1 postes simultanés confirmés, 4e refusé (409), location antérieure = salle entière ; planning sans faux conflit ; disponibilités sans surréservation ; décision désactivée → privatisation de la salle");

  // ——— 7. Retour au régime TTC : effet immédiat sur les nouveaux devis seulement ———
  await setting("hourly_prices_ht", false);
  assert.equal((await quote(signature.id, at(nextDay(), "10:00", "11:00"))).price, "20.00");
  const [htKept] = await db.select().from(S.agendaDossiers).where(eq(S.agendaDossiers.threadId, ht.threadId));
  assert.equal(htKept.snapshot.price, "24.00", "Les demandes déjà reçues gardent leur montant");
  ok("Désactivation de « Tarifs horaires HT » : nouveaux devis à 20,00 € TTC, demandes et montants déjà acceptés inchangés");

  // ——— 7 bis. Script d'activation (mêmes fonctions que l'écran de la direction) ———
  const runActivation = (env: Record<string, string>) => new Promise<string>((resolve, reject) =>
    execFile("./node_modules/.bin/tsx", ["script/activate-hourly-ht.ts"], { env: { ...process.env, ...env } }, (err, stdout, stderr) => err ? reject(new Error(stderr || stdout)) : resolve(stdout)));
  assert.match(await runActivation({}), /SIMULATION[\s\S]*"hourlyHt":false[\s\S]*Après : .*"hourlyHt":false/);
  await assert.rejects(runActivation({ HT_APPLY: "1", HT_EDITOR: "999999" }), /compte direction/);
  const act = await runActivation({ HT_APPLY: "1", HT_EDITOR: String(dir.id) });
  assert.match(act, /Après : \{"hourlyBasis":"ht","vatRateBp":2000,"hourlyHt":true\}/);
  assert.equal((await quote(signature.id, at(nextDay(), "10:00", "11:00"))).price, "24.00");
  const teamAct = await direction("/api/team/planning/team");
  const lastHt = (await db.select().from(S.agendaEvents).where(eq(S.agendaEvents.field, "setting"))).filter((e: any) => e.data?.key === "hourly_prices_ht").pop()!;
  assert.match(lastHt.reason!, /^Décision de la direction : les tarifs horaires du catalogue sont exprimés hors taxes/); assert.equal(lastHt.actorId, dir.id);
  assert.equal(teamAct.vat.rateBp, 2000);
  assert.match(await runActivation({ HT_APPLY: "1", HT_EDITOR: String(dir.id) }), /déjà enregistré[\s\S]*déjà actif/);
  assert.match(await runActivation({ HT_ROLLBACK: "1", HT_EDITOR: String(dir.id) }), /désactivé[\s\S]*"hourlyHt":false/);
  assert.equal((await quote(signature.id, at(nextDay(), "10:00", "11:00"))).price, "20.00");
  ok("Script d’activation : simulation sans écriture ; compte direction exigé ; taux 20 % + « Tarifs horaires HT » historisés avec le motif de la direction ; rejeu sans effet ; retour arrière immédiat (nouveaux devis TTC)");

  // ——— 8. Correction des espaces (script tout ou rien, idempotent, retour arrière) ———
  const env = { SPACE_FIX_EDITOR: String(dir.id) };
  const sim = await runFix({});
  assert.match(sim, /SIMULATION/); assert.match(sim, /Coiffure, Soins capillaires/);
  assert.equal((await db.select().from(S.spaces).where(eq(S.spaces.id, signature.id)))[0].usageTypes.length, 7, "Simulation : aucune écriture");
  await runFix({ ...env, SPACE_FIX_APPLY: "1" });
  const [sig] = await db.select().from(S.spaces).where(eq(S.spaces.id, signature.id));
  assert.deepEqual(sig.usageTypes, ["Coiffure", "Soins capillaires"]);
  assert.equal(sig.name, "Espace Signature - Pour les professionnel(les) de la coiffure et des soins capillaires");
  assert.doesNotMatch(sig.description, /Prestige/); assert.equal(sig.surface, 23); assert.equal(sig.hourlyPrice, "20.00"); assert.equal(sig.imageUrl, "/images/fixture-signature.jpg");
  const [ecl] = await db.select().from(S.spaces).where(eq(S.spaces.id, eclat.id));
  assert.ok(ecl.usageTypes.includes("Madérothérapie"), "Madérothérapie conservée dans les autres espaces");
  const [ele] = await db.select().from(S.spaces).where(eq(S.spaces.id, elegance.id));
  assert.equal(ele.name, "Espace Élégance - Pour les professionnel(les) de l'onglerie");
  const [elePolicy] = await db.select().from(S.agendaPolicies).where(eq(S.agendaPolicies.spaceId, elegance.id));
  assert.deepEqual(elePolicy.data.seats, { unit: "poste", count: 3, open: true }, "Postes renseignés par l’équipe : jamais écrasés");
  assert.match(await runFix({ ...env, SPACE_FIX_APPLY: "1" }), /déjà conforme[\s\S]*déjà conforme/);
  assert.equal((await visitor("/api/coworking/catalog")).find((s: any) => s.id === signature.id).uses.join(", "), "Coiffure, Soins capillaires", "Application : activités à jour");
  await runFix({ ...env, SPACE_FIX_ROLLBACK: "1" });
  assert.deepEqual((await db.select().from(S.spaces).where(eq(S.spaces.id, signature.id)))[0].usageTypes, oldUses, "Retour arrière : valeurs d’origine");
  await runFix({ ...env, SPACE_FIX_APPLY: "1" });
  await assert.rejects(runFix({ ...env, SPACE_FIX_APPLY: "1", DATABASE_URL: process.env.DATABASE_URL!.replace("maison_support_fixture", "mbl_prod") }), /SPACE_FIX_PRODUCTION/);
  ok("Script de correction : simulation sans écriture ; Signature = Coiffure, Soins capillaires (nom et texte corrigés, surface, tarif et photo intacts) ; Madérothérapie conservée ailleurs ; postes déjà renseignés préservés ; idempotent ; retour arrière ; production refusée sans confirmation");

  console.log(`\nTarifs HT/TVA/TTC, Signature et postes d’Élégance vérifiés : ${results.length} groupes de contrôles conformes (API Stripe simulée, aucun paiement réel).`);
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  server.close(); stripeApi.close();
}
process.exit(process.exitCode ?? 0);
