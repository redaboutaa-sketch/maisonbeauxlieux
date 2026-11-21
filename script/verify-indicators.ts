import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { join } from "node:path";
import { promisify } from "node:util";
import express from "express";
import { eq } from "drizzle-orm";

if (!/^postgresql:\/\/maison_fixture@127\.0\.0\.1:\d+\/maison_support_fixture$/.test(process.env.DATABASE_URL ?? "")
  || process.env.NODE_ENV !== "test" || process.env.SUPPORT_MAIL_MODE !== "disabled"
  || process.env.SMTP_HOST || !process.env.MAISON_FIXTURE_DIR?.startsWith("/tmp/maison-support-test.")) {
  throw new Error("Base temporaire, prévisualisation locale et transport désactivé requis.");
}
const { db } = await import("../server/db");
const { registerRoutes } = await import("../server/routes");
const { registerSeoRoutes } = await import("../server/seo");
const { setupVite } = await import("../server/vite");
const { pageSeo } = await import("../shared/seo");
const { csvCell } = await import("../server/indicators");
const { agendaDossiers, agendaEvents, agendaSessions, spaces, supportAgents, supportMessages, supportThreads, trainings, users } = await import("../shared/schema");
const app = express();
app.use(express.json());
const http = createServer(app);
const sent: Parameters<NonNullable<Parameters<typeof registerRoutes>[2]>["deliver"]>[0][] = [];
let available = true;
await registerRoutes(http, app, {
  settings: () => available ? { id: "G-SYNTHETIC", secret: "not-a-provider-credential", signer: "fixture-analytics-consent" } : null,
  deliver: async payload => { sent.push(payload); },
});
app.get("/__fixture/size", (_req, res) => res.json(sent.length));
registerSeoRoutes(app);
if (process.argv.includes("--browser")) await setupVite(http, app);
await new Promise<void>(resolve => http.listen(0, "127.0.0.1", resolve));
const address = http.address();
assert.ok(address && typeof address === "object");
const origin = `http://127.0.0.1:${address.port}`;
const root = "/api/admin/indicateurs";
const scope = "?start=2030-03-31&end=2030-03-31";
function browser() {
  const jar = new Map<string, string>();
  return async (path: string, method = "GET", data?: unknown, status = 200, header?: Record<string, string>) => {
    const reply = await fetch(origin + path, {
      method, headers: { cookie: [...jar].map(([k, v]) => `${k}=${v}`).join("; "), "Content-Type": "application/json", "X-Site-Request": "1", ...header },
      body: method === "GET" ? undefined : JSON.stringify(data),
    });
    for (const cookie of reply.headers.getSetCookie()) {
      const entry = cookie.split(";")[0];
      const separator = entry.indexOf("=");
      jar.set(entry.slice(0, separator), entry.slice(separator + 1));
    }
    const raw = await reply.text();
    assert.equal(reply.status, status, `${path} ${raw}`);
    return reply.headers.get("content-type")?.includes("json") ? JSON.parse(raw) : raw;
  };
}
const publicUser = browser(), admin = browser(), agent = browser(), customer = browser();
const password = "Synthetic-Indicators-21!";
const adminEmail = "admin-indicators@example.invalid";
const named = { firstName: "Équipe", lastName: "Synthétique", password };
const event = { name: "view_calendar", route: "calendar", session: 1_800_000_000 };
const writing = { key: randomUUID(), name: "Personne privée", email: "visitor@example.invalid", category: "autre", message: "Texte privé de la demande synthétique." };
const thatDay = new Date("2030-03-31T10:00:00Z");
const past = new Date("2030-03-30T22:59:59Z");
try {
  available = false;
  assert.deepEqual(await publicUser("/api/mesure"), { available: false, choice: "unset" });
  await publicUser("/api/mesure/consentement", "POST", { choice: "accepted" }, 503);
  available = true;
  await publicUser("/api/mesure/evenement", "POST", event, 204);
  await publicUser("/api/mesure/consentement", "POST", { choice: "refused" });
  assert.equal((await publicUser("/api/contact", "POST", { ...writing, key: randomUUID() })).audienceTicket, undefined);
  await publicUser("/api/mesure/evenement", "POST", event, 204);
  assert.equal(sent.length, 0);
  await publicUser("/api/mesure/consentement", "POST", { choice: "accepted" });
  await publicUser("/api/mesure/evenement", "POST", event, 204);
  await publicUser("/api/mesure/evenement", "POST", { ...event, text: writing.message }, 400);
  await publicUser("/api/mesure/evenement", "POST", { ...event, route: "/donner-un-avis?jeton=private" }, 400);
  await publicUser("/api/mesure/evenement", "POST", { ...event, route: "contact", name: "submit_contact" }, 400);
  await publicUser("/api/contact", "POST", { ...writing, message: "" }, 400);
  const created = await publicUser("/api/contact", "POST", writing);
  assert.equal(created.created, true);
  assert.ok(created.audienceTicket);
  const replay = await publicUser("/api/contact", "POST", writing);
  assert.equal(replay.created, false);
  assert.equal(replay.audienceTicket, undefined);
  const conversion = { ...event, route: "contact", name: "submit_contact", ticket: created.audienceTicket };
  await publicUser("/api/mesure/evenement", "POST", conversion, 204);
  await publicUser("/api/mesure/evenement", "POST", conversion, 429);
  await publicUser("/api/mesure/consentement", "POST", { choice: "refused" });
  await publicUser("/api/mesure/evenement", "POST", event, 204);
  assert.equal(sent.length, 2);
  assert.deepEqual(Object.keys(sent[1].events[0].params).sort(), ["page_location", "page_referrer", "page_title", "placement", "session_id"]);
  const forwarded = JSON.stringify(sent);
  for (const privateValue of [writing.email, writing.name, writing.message, created.reference, created.audienceTicket, "private", "G-SYNTHETIC"]) {
    assert.ok(!forwarded.includes(privateValue));
  }
  const staff = await admin("/api/auth/register", "POST", { ...named, email: adminEmail });
  const support = await agent("/api/auth/register", "POST", { ...named, email: "agent-indicators@example.invalid" });
  await customer("/api/auth/register", "POST", { ...named, email: "customer-indicators@example.invalid" });
  await db.update(users).set({ role: "admin" }).where(eq(users.id, staff.id));
  await db.insert(supportAgents).values({ userId: support.id, grantedBy: staff.id });
  await admin("/api/mesure/consentement", "POST", { choice: "accepted" });
  await admin("/api/mesure/evenement", "POST", event, 204);
  assert.equal(sent.length, 2);
  for (const path of [root + scope, root + ".csv" + scope, root + "/options"]) {
    await publicUser(path, "GET", undefined, 401);
    await agent(path, "GET", undefined, 403);
    await customer(path, "GET", undefined, 403);
  }
  const [training] = await db.insert(trainings).values({ title: "=1+2", slug: "training-indicators", duration: "1 jour", description: "Test", audience: "Test", price: "100", imageUrl: "/images/hero-main.webp" }).returning();
  const [space] = await db.insert(spaces).values({ name: "Salle synthétique", slug: "space-indicators", description: "Test", surface: 10,
    capacity: "2", hourlyPrice: "10", halfDayPrice: "30", dayPrice: "50", equipment: [], usageTypes: [], imageUrl: "/images/hero-main.webp" }).returning();
  const slot = { start: "2030-04-09T10:00:00.000Z", end: "2030-04-09T15:00:00.000Z" };
  const sessionId = randomUUID();
  await db.insert(agendaSessions).values({ id: sessionId, trainingId: training.id, spaceId: space.id, status: "published",
    slots: [slot], capacity: 3, firstAt: new Date(slot.start), lastAt: new Date(slot.end), location: "Lieu validé synthétique" });
  const newThread = async (date: Date, related = false) => {
    const id = randomUUID();
    await db.insert(supportThreads).values({ id, submissionKey: randomUUID(), submissionHash: "fixture", reference: randomUUID(),
      kind: "question", category: "autre", subject: "Ne doit jamais être exporté", name: writing.name, email: writing.email,
      createdAt: date, ...(related && { trainingId: training.id }) });
    return id;
  };
  const [a, b, c, d, e] = await Promise.all([newThread(thatDay), newThread(thatDay), newThread(past), newThread(thatDay), newThread(thatDay, true)]);
  await db.insert(agendaDossiers).values([
    { threadId: a, kind: "training", status: "confirmed", trainingId: training.id, sessionId, funding: "personal" },
    { threadId: b, kind: "interest", status: "received", trainingId: training.id, funding: "opco" },
    { threadId: c, kind: "rental", status: "cancelled", spaceId: space.id },
    { threadId: d, kind: "rental", status: "received", spaceId: space.id },
  ].map(row => ({ ...row, kind: row.kind as "training" | "interest" | "rental", form: {}, snapshot: { currency: "EUR", price: null, title: "Test", availability: "unknown" } })));
  await db.insert(agendaEvents).values([
    { threadId: a, field: "status", to: "confirmed", at: thatDay },
    { threadId: c, field: "status", to: "confirmed", at: thatDay },
    { threadId: c, field: "status", to: "cancelled", at: thatDay },
    { threadId: c, field: "status", to: "cancelled", at: thatDay },
    { threadId: d, field: "status", to: "confirmed", at: new Date("2030-03-31T22:00:00Z") }, // Next Paris day.
  ]);
  await db.insert(supportMessages).values([
    { threadId: a, key: randomUUID(), author: "note", body: "Note interne", createdAt: new Date(+thatDay + 60_000) },
    { threadId: a, key: randomUUID(), author: "team", body: "Réponse", createdAt: new Date(+thatDay + 90 * 60_000) },
    { threadId: d, key: randomUUID(), author: "client", body: "Demande", createdAt: thatDay },
    { threadId: e, key: randomUUID(), author: "team", body: "Réponse", createdAt: new Date(+thatDay + 30 * 60_000) },
  ]);
  const totals = await admin(root + scope);
  assert.deepEqual(totals.created, ["interest", "question", "rental", "training"].map(kind => ({ kind, count: 1 })));
  assert.deepEqual(totals.transitions, [
    { kind: "rental", status: "cancelled", count: 1 }, { kind: "rental", status: "confirmed", count: 1 }, { kind: "training", status: "confirmed", count: 1 },
  ]);
  assert.deepEqual(totals.replies, { answered: 2, averageMinutes: 60 });
  assert.equal(totals.upcomingSeats, 1);
  assert.deepEqual(totals.cohort, [{ kind: "rental", count: 1, confirmed: 1 }, { kind: "training", count: 1, confirmed: 1 }]);
  assert.deepEqual(totals.funding, [{ funding: "opco", count: 1 }, { funding: "personal", count: 1 }]);
  const both = await admin(`${root}${scope}&training=${training.id}&space=${space.id}`);
  assert.deepEqual(both.created, [{ kind: "training", count: 1 }]);
  await admin(`${root}?start=2030-02-31&end=2030-03-31`, "GET", undefined, 400);
  const csv = await admin(`${root}.csv${scope}&training=${training.id}`);
  assert.ok(csv.includes(`"'=1+2"`));
  assert.ok(!csv.includes(writing.email) && !csv.includes("Ne doit jamais être exporté"));
  assert.equal(csvCell(` \t+SOMME("x")`), `"'\x20\t+SOMME(""x"")"`);
  const session = { id: sessionId, trainingId: training.id, slug: training.slug, title: training.title, availability: "open" as const, slots: [slot], location: "Lieu validé synthétique", seats: 3, variant: null, deadline: null, trainer: null };
  const schema = pageSeo(`/formations/${training.slug}`, { training, sessions: [session, { ...session, id: randomUUID(), availability: "cancelled" }] }).schema;
  assert.equal((JSON.stringify(schema).match(/"@type":"CourseInstance"/g) ?? []).length, 1);
  assert.ok(JSON.stringify(schema).includes(slot.start));
  assert.ok(!JSON.stringify(pageSeo(`/formations/${training.slug}`, { training, sessions: [] }).schema).includes("CourseInstance"));
  if (process.argv.includes("--browser")) {
    const file = join(process.env.MAISON_FIXTURE_DIR!, "indicators-browser.json");
    await writeFile(file, JSON.stringify({ adminEmail, password }));
    console.log((await promisify(execFile)(process.execPath, ["script/browser-seo-check.mjs", origin, "--indicators-fixture", file], { timeout: 120_000 })).stdout);
  }
  await publicUser("/api/mesure/consentement", "POST", { choice: "accepted" });
  const coordinates = { firstName: "Personne", lastName: "Test", email: "agenda-measure@example.invalid", phone: "0300000000" };
  const applicant = { ...coordinates, situation: "professional", funding: "personal" };
  async function confirmAudience(kind: "training" | "rental", body: object, name: string, route: string) {
    const result = await publicUser(`/api/agenda/${kind}`, "POST", body);
    assert.ok(result.created && result.audienceTicket);
    const repeated = await publicUser(`/api/agenda/${kind}`, "POST", body);
    assert.equal(repeated.created, false);
    assert.equal(repeated.audienceTicket, undefined);
    await publicUser("/api/mesure/evenement", "POST", { ...event, name, route, ticket: result.audienceTicket }, 204);
    assert.equal(sent[sent.length - 1].events[0].name, name);
    assert.ok(!JSON.stringify(sent[sent.length - 1]).includes(coordinates.email));
  }
  for (const session of [sessionId, null]) {
    const selected = { trainingId: training.id, variant: "Fonds propres", sessionId: session };
    const quote = await publicUser("/api/agenda/training/quote", "POST", selected);
    await confirmAudience("training", { ...selected, ...applicant, key: randomUUID(), quote: quote.fingerprint },
      session ? "submit_training_application" : "submit_training_date_interest", "enrollment");
    assert.equal(sent[sent.length - 1].events[0].params.course_session_id, session ?? undefined);
  }
  const rental = { spaceId: space.id, slot: { start: "2030-04-12T10:00", end: "2030-04-12T13:00" }, formula: "half_day", guests: 1 };
  const rentalPrice = await publicUser("/api/agenda/rental/quote", "POST", rental);
  await confirmAudience("rental", { ...rental, ...coordinates, key: randomUUID(), quote: rentalPrice.fingerprint, use: "Atelier synthétique" }, "submit_space_request", "rental");
  assert.equal(sent[sent.length - 1].events[0].params.space_id, space.id);
  await customer(`/api/admin/trainings/${training.id}`, "PUT", { price: "1" }, 403);
  await agent(`/api/admin/spaces/${space.id}`, "PUT", { dayPrice: "1" }, 403);
  await db.update(trainings).set({ isActive: false }).where(eq(trainings.id, training.id));
  await db.update(spaces).set({ isActive: false }).where(eq(spaces.id, space.id));
  await publicUser(`/api/trainings/${training.slug}`, "GET", undefined, 404);
  await publicUser(`/api/spaces/${space.slug}`, "GET", undefined, 404);
  assert.deepEqual((await admin(`${root}${scope}&training=${training.id}&space=${space.id}`)).created, both.created);
  assert.equal((await db.select().from(agendaDossiers).where(eq(agendaDossiers.threadId, a)))[0].status, "confirmed");
  console.log("Indicateurs : consentement, refus, retrait, privé, répétition, rôles, dates Paris, CSV, répartition et données structurées vérifiés.");
} finally { http.closeAllConnections(); http.close(); void db.$client.end(); }
