import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createServer } from "node:http";
import express from "express";
import { and, eq } from "drizzle-orm";
import type { AgendaQuote } from "../shared/agenda";

if (!/^postgresql:\/\/maison_fixture@127\.0\.0\.1:\d+\/maison_support_fixture$/.test(process.env.DATABASE_URL ?? "") ||
  process.env.NODE_ENV !== "test" || process.env.SUPPORT_MAIL_MODE !== "disabled" || process.env.REVIEW_INVITES_MODE !== "disabled" ||
  process.env.SMTP_HOST || !process.env.MAISON_FIXTURE_DIR?.startsWith("/tmp/maison-support-test.")) {
  throw new Error("Les tests d’avis nécessitent la base locale isolée et le transport désactivé.");
}
const { registerRoutes } = await import("../server/routes");
const { db } = await import("../server/db");
const { digest } = await import("../server/support/service");
const { drainSupportMail } = await import("../server/support/mail");
const { agendaDossiers, agendaSessions, reviewEntries, reviewInvites, spaces, supportAgents, supportMail, supportThreads, trainings, users } = await import("../shared/schema");
const app = express();
app.use(express.json());
const server = createServer(app);
await registerRoutes(server, app);
await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
const address = server.address();
assert.ok(address && typeof address !== "string");
const origin = `http://127.0.0.1:${address.port}`;
const root = "/api/avis";
const adminRoot = "/api/admin/avis";
const dossierRoot = "/api/team/agenda/dossiers";
const password = "Review-Test-Only-381";

function browser() {
  let cookie = "";
  return async (path: string, method = "GET", value?: object, status = 200, headers?: Record<string, string>) => {
    const result = await fetch(origin + path, {
      method, headers: { cookie, "Content-Type": "application/json", "X-Site-Request": "1", ...headers },
      body: method === "GET" ? undefined : JSON.stringify(value || {}),
    });
    if (result.headers.has("set-cookie")) cookie = result.headers.get("set-cookie")!.split(";")[0];
    const data = await result.json();
    assert.equal(result.status, status, `${method} ${path}: ${data.message || ""}`);
    if (path.startsWith(root) || path.startsWith(adminRoot)) {
      assert.match(result.headers.get("cache-control") || "", /no-store/);
      assert.match(result.headers.get("x-robots-tag") || "", /noindex/);
      if (status !== 403 || !headers?.origin) assert.equal(result.headers.get("referrer-policy"), "no-referrer");
    }
    return data;
  };
}
const visitor = browser();
const admin = browser();
const client = browser();
const agent = browser();
const stranger = browser();
const email = "avis-client@example.invalid";
const start = new Date(Date.now() - 3 * 86_400_000);
const end = new Date(+start + 3600_000);
const slot = { start: start.toISOString(), end: end.toISOString() };
const snapshot: Omit<AgendaQuote, "fingerprint"> = { price: null, currency: "EUR", availability: "unknown", title: "Fixture avis" };

try {
  async function account(request: ReturnType<typeof browser>, email: string) {
    return request("/api/auth/register", "POST", { firstName: "Compte", lastName: "Synthétique", email, password });
  }
  const staff = await account(admin, "avis-admin@example.invalid");
  const owner = await account(client, email);
  const staffAgent = await account(agent, "avis-agent@example.invalid");
  await account(stranger, "avis-autre@example.invalid");
  await db.update(users).set({ role: "admin" }).where(eq(users.id, staff.id));
  await db.insert(supportAgents).values({ userId: staffAgent.id, grantedBy: staff.id });
  const [training] = await db.insert(trainings).values({ title: "Formation synthétique des avis", slug: "formation-avis-fixture",
    duration: "1 heure", description: "Réservé aux tests locaux", audience: "Professionnels", price: "100.00" }).returning();
  const [room] = await db.insert(spaces).values({ name: "Espace synthétique des avis", slug: "espace-avis-fixture",
    surface: 15, description: "Réservé aux tests locaux", capacity: "1", equipment: [], usageTypes: [], hourlyPrice: "12", halfDayPrice: "25", dayPrice: "35" }).returning();
  const sessionId = randomUUID();
  await db.insert(agendaSessions).values({ id: sessionId, trainingId: training.id, capacity: 2, location: "Lieu fixture", slots: [slot],
    firstAt: start, lastAt: end, status: "published" });
  async function fixture(kind: "training" | "rental" | "interest", status: string, current = slot, recipient = email) {
    const id = randomUUID();
    await db.insert(supportThreads).values({
      id, kind, submissionKey: randomUUID(), submissionHash: "fixture", reference: `MB-${id.slice(0, 8)}`,
      category: kind === "rental" ? "location" : "formation", subject: "Expérience de test", name: "Identité non publique", email: recipient,
      clientId: recipient === email ? owner.id : null, assigneeId: staffAgent.id,
    });
    await db.insert(agendaDossiers).values({
      threadId: id, kind, status, form: {}, snapshot,
      ...(kind === "rental" ? { spaceId: room.id, current } : { trainingId: training.id, sessionId: kind === "training" ? sessionId : null }),
    });
    return id;
  }
  const course = await fixture("training", "confirmed");
  const noConsent = await fixture("rental", "confirmed", slot, "avis-interne@example.invalid");
  const invalid = await fixture("rental", "confirmed", slot, "avis-expire@example.invalid");
  const unsafe = await fixture("rental", "confirmed", slot, "avis-prive@example.invalid");
  const browserCandidate = await fixture("rental", "confirmed", slot, "avis-navigateur@example.invalid");
  const cancelled = await fixture("rental", "cancelled");
  const upcoming = await fixture("rental", "confirmed", { start: new Date(Date.now() + 86400_000).toISOString(), end: new Date(Date.now() + 90000_000).toISOString() });
  const interest = await fixture("interest", "received");
  for (const id of [cancelled, interest, upcoming, course]) await admin(`${dossierRoot}/${id}`, "PATCH", { status: "completed" }, 409);
  assert.equal((await db.select().from(reviewInvites)).length, 0);
  await db.update(agendaSessions).set({ status: "completed" }).where(eq(agendaSessions.id, sessionId));
  assert.equal((await db.select().from(reviewInvites)).length, 0, "Fin de session sans présence vérifiée.");
  // Two concurrent decisions must produce one invitation and one queued email.
  await Promise.all(Array.from({ length: 2 }, () => admin(`${dossierRoot}/${course}`, "PATCH", { status: "completed" })));
  assert.equal((await db.select().from(reviewInvites)).length, 1);
  assert.equal((await db.select().from(supportMail).where(eq(supportMail.kind, "review"))).length, 1);
  for (const id of [noConsent, invalid, unsafe, browserCandidate]) await admin(`${dossierRoot}/${id}`, "PATCH", { status: "completed" });
  assert.equal((await db.select().from(reviewInvites)).length, 5);
  assert.equal((await db.select().from(supportMail).where(eq(supportMail.kind, "review"))).length, 5);

  await visitor(adminRoot, "GET", undefined, 401);
  await agent(adminRoot, "GET", undefined, 403);
  assert.equal((await admin(adminRoot)).invitationsEnabled, false);
  assert.deepEqual(await visitor(root), { rows: [], count: 0, average: null });
  const mailed = new Map<string, string>();
  const transport: Parameters<typeof drainSupportMail>[0] = async ({ to, text }) => {
    assert.ok(to.endsWith("@example.invalid"));
    const token = text.match(/\/donner-un-avis#invitation=([A-Za-z0-9_-]{43})/)?.[1];
    if (!token) return;
    assert.match(text, /positif, mitigé ou négatif/i);
    assert.ok(!mailed.has(to), "Aucune invitation en double.");
    mailed.set(to, token);
  };
  await drainSupportMail(transport, { origin: "https://example.invalid", team: null });
  assert.equal(mailed.size, 0);
  for (let i = 0; i < 3; i++) await drainSupportMail(transport, { origin: "https://example.invalid", team: null, reviews: true });
  assert.equal(mailed.size, 5);
  const token = mailed.get(email)!;
  const [savedInvite] = await db.select().from(reviewInvites).where(eq(reviewInvites.threadId, course));
  assert.equal(savedInvite.digest, digest(token));
  assert.ok(savedInvite.expiresAt && +savedInvite.expiresAt > Date.now());
  await visitor(`${root}/invitation`, "POST", { token: "invalide" }, 404);
  const expiredToken = mailed.get("avis-expire@example.invalid")!;
  await db.update(reviewInvites).set({ expiresAt: new Date(0) }).where(eq(reviewInvites.threadId, invalid));
  await visitor(`${root}/invitation`, "POST", { token: expiredToken }, 404);
  const context = await visitor(`${root}/invitation`, "POST", { token });
  assert.deepEqual(Object.keys(context).sort(), ["experienceDate", "kind", "title"]);
  assert.equal(context.kind, "training");
  await visitor(`${root}/invitation`, "POST", { token });
  const review = { token, note: 1, comment: "Formation décevante : j’aurais souhaité davantage de pratique.", displayName: "Léa", profession: "", consent: true };
  await visitor(`${root}/depot`, "POST", { ...review, note: 0 }, 400);
  await visitor(`${root}/depot`, "POST", { ...review, token: expiredToken }, 404);
  await visitor(`${root}/depot`, "POST", review, 403, { origin: "https://third-party.invalid" });
  const simultaneous = await Promise.allSettled([visitor(`${root}/depot`, "POST", review), visitor(`${root}/depot`, "POST", review)]);
  assert.equal(simultaneous.filter(r => r.status === "fulfilled").length, 1);
  await visitor(`${root}/invitation`, "POST", { token }, 404);
  await visitor(`${root}/depot`, "POST", review, 404);
  await visitor(`${root}/depot`, "POST", { ...review, note: 5, displayName: "Interne", token: mailed.get("avis-interne@example.invalid"), consent: false });
  await visitor(`${root}/depot`, "POST", { ...review, note: 4, displayName: "Non publiable", comment: "Écrivez-moi à auteur@example.invalid.", token: mailed.get("avis-prive@example.invalid") });
  const rows = (await admin(adminRoot)).rows;
  assert.equal(rows.length, 3);
  const negative = rows.find(r => r.kind === "training");
  const internal = rows.find(r => r.status === "internal");
  const sensitive = rows.find(r => r.displayName === "Non publiable");
  const publish = { action: "publish", reason: "policy", version: 0 };
  await agent(`${adminRoot}/${negative.id}`, "PATCH", publish, 403);
  await admin(`${adminRoot}/${negative.id}`, "PATCH", { action: "hide", reason: "policy", version: 0 }, 400);
  await admin(`${adminRoot}/${internal.id}`, "PATCH", publish, 409);
  await admin(`${adminRoot}/${sensitive.id}`, "PATCH", publish, 409);
  await admin(`${adminRoot}/${sensitive.id}`, "PATCH", { action: "hide", reason: "privacy", version: 0 });
  assert.deepEqual(await visitor(root), { rows: [], count: 0, average: null });
  await admin(`${adminRoot}/${negative.id}`, "PATCH", publish);
  await admin(`${adminRoot}/${negative.id}`, "PATCH", { action: "hide", reason: "spam", version: 0 }, 409);
  const published = await visitor(root);
  assert.equal(published.count, 1);
  assert.equal(published.average, 1);
  assert.equal(published.rows[0].comment, review.comment);
  assert.deepEqual(Object.keys(published.rows[0]).sort(), ["comment", "displayName", "experienceDate", "id", "kind", "note", "profession", "publishedAt", "title"]);
  assert.ok(!JSON.stringify(published).includes("@"));
  assert.equal((await visitor(`${root}?kind=training&item=${training.id}&excerpt=1`)).rows.length, 1);
  assert.equal((await visitor(`${root}?kind=rental&item=${room.id}`)).count, 0);
  assert.equal((await visitor(`${root}?page=1`)).rows.length, 0);
  await admin(`${adminRoot}/${negative.id}`, "PATCH", { action: "hide", reason: "irrelevant", note: "Test du retrait par modération", version: 1 });
  assert.equal((await visitor(root)).count, 0);
  await admin(`${adminRoot}/${negative.id}`, "PATCH", { ...publish, version: 2 });
  const own = `${root}/mes-experiences/${course}`;
  assert.deepEqual(await stranger(own), { review: null });
  await stranger(`${own}/retrait`, "POST", {}, 404);
  assert.equal((await client(own)).review.status, "published");
  await client(`${own}/retrait`, "POST", {});
  assert.equal((await visitor(root)).count, 0);
  await admin(`${adminRoot}/${negative.id}`, "PATCH", { ...publish, version: 4 }, 409);
  const audit = await admin(`${adminRoot}/${negative.id}`);
  assert.equal(audit.events.length, 4);
  assert.equal(audit.events[0].reason, "withdrawal");
  assert.equal(audit.events[0].actorId, owner.id);
  assert.equal((await db.select().from(reviewEntries).where(and(eq(reviewEntries.id, negative.id), eq(reviewEntries.status, "withdrawn"))))[0].comment, review.comment);
  await writeFile(join(process.env.MAISON_FIXTURE_DIR!, "review-browser.json"), JSON.stringify({ token: mailed.get("avis-navigateur@example.invalid"), admin: "avis-admin@example.invalid", password,
    room: room.slug, training: training.slug }), { mode: 0o600 });
  console.log("Avis vérifiés : éligibilité, file uniforme, expiration, usage unique concurrent, consentement, note basse, rôles, confidentialité et retrait.");
} finally {
  await new Promise<void>(resolve => server.close(() => resolve()));
  await db.$client.end();
}
