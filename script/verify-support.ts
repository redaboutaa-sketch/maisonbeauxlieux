import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import express from "express";
import { createServer } from "node:http";
import { and, eq } from "drizzle-orm";

if (!/^postgresql:\/\/maison_fixture@127\.0\.0\.1:\d+\/maison_support_fixture$/.test(process.env.DATABASE_URL ?? "")
    || process.env.NODE_ENV !== "test" || process.env.SUPPORT_MAIL_MODE !== "disabled" || process.env.SMTP_HOST) {
  throw new Error("Lancer ces tests uniquement via verify-support-isolated.sh");
}
const { registerRoutes } = await import("../server/routes");
const { db } = await import("../server/db");
const { digest } = await import("../server/support/service");
const { drainSupportMail, retrySupportMail } = await import("../server/support/mail");
const { storage } = await import("../server/storage");
const { supportClaims, supportMail, supportMailEvents, supportMessages, supportThreads, trainings, users } = await import("../shared/schema");
const app = express();
app.use(express.json());
const server = createServer(app);
await registerRoutes(server, app);
await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
const address = server.address();
assert.ok(address && typeof address === "object");
const origin = `http://127.0.0.1:${address.port}`;
const fixturePassword = "SyntheticTestPassword-24";
const settings = { origin: "https://example.invalid", team: "team@example.invalid" };
const got: { to: string; messageId: string; text: string }[] = [];
const send = async (mail: typeof got[number]) => {
  assert.ok(mail.to.endsWith("@example.invalid"));
  got.push(mail);
};

function browser() {
  let cookie = "";
  return async function request(path: string, method = "GET", data?: unknown, expected = 200, headers: Record<string, string> = {}) {
    const response = await fetch(origin + path, {
      method,
      headers: { ...(method !== "GET" ? { "Content-Type": "application/json", "X-Site-Request": "1" } : {}), ...headers, cookie },
      body: method === "GET" ? undefined : JSON.stringify(data ?? {}),
    });
    const at = response.headers.get("set-cookie");
    if (at) cookie = at.split(";")[0];
    assert.equal(response.status, expected, `${method} ${path}`);
    assert.match(response.headers.get("cache-control") ?? "", /no-store/);
    assert.equal(response.headers.get("x-robots-tag"), "noindex");
    return response.json() as Promise<any>;
  };
}
const publicApi = browser();
const admin = browser();
const client = browser();
const other = browser();
const agent = browser();
const registerData = (email: string) => ({ email, firstName: "Test", lastName: "Isolé", password: fixturePassword });
const reply = (message: string) => ({ key: randomUUID(), message });
const search = "/api/team/support/search";
const team = "/api/team/support/threads";
const mine = "/api/support/threads";

try {
  const adminUser = await admin("/api/auth/register", "POST", { ...registerData("admin@example.invalid"), role: "admin" });
  assert.equal(adminUser.role, "client");
  const clientUser = await client("/api/auth/register", "POST", registerData("client@example.invalid"));
  await other("/api/auth/register", "POST", registerData("other@example.invalid"));
  const agentUser = await agent("/api/auth/register", "POST", registerData("agent@example.invalid"));
  await db.update(users).set({ role: "admin" }).where(eq(users.id, adminUser.id));
  await admin("/api/auth/login", "POST", { email: adminUser.email, password: fixturePassword });
  await db.insert(trainings).values({ title: "Formation fixture", slug: "formation-fixture", description: "Test uniquement", duration: "Test", audience: "Test", price: "100.00" });
  assert.equal((await admin("/api/admin/users")).every((user: object) => !("password" in user)), true);
  await publicApi(mine, "GET", undefined, 401);
  await other(search, "POST", {}, 403);

  const input = { key: randomUUID(), name: "Client test", email: clientUser.email, category: "financement",
    message: "Le récit de test pour une demande contextualisée.", training: "formation-fixture" };
  await publicApi("/api/contact", "POST", input, 403, { origin: "https://outside.invalid" });
  await publicApi("/api/contact", "POST", input, 403, { "X-Site-Request": "0" });
  await publicApi("/api/contact", "POST", { ...input, website: "spam" }, 400);
  await publicApi("/api/contact", "POST", { ...input, training: "inconnu" }, 400);
  const simultaneous = await Promise.all(Array.from({ length: 3 }, () => browser()("/api/contact", "POST", input)));
  const reference = simultaneous[0].reference;
  assert.match(reference, /^MB-[A-F0-9]{16}$/);
  assert.ok(simultaneous.every(item => item.reference === reference));
  assert.ok(simultaneous.every(item => item.emailEnabled === false));
  assert.equal(simultaneous.filter(item => item.created).length, 1);
  await publicApi("/api/contact", "POST", { ...input, message: "Un autre texte avec la même clé." }, 409);
  const inbox = await admin(search, "POST", { search: reference.toLowerCase(), category: "financement", status: "new", assignee: "none" });
  assert.equal(inbox.rows.length, 1);
  assert.equal(inbox.unread, 1);
  const id = inbox.rows[0].id;
  assert.equal(inbox.rows[0].context.label, "Formation fixture");
  assert.equal((await client(mine)).rows.length, 0, "Same address without proof does not grant access");
  await client(`${mine}/${id}`, "GET", undefined, 404);

  // Explicitly failed transport, then a fresh worker instance, plus concurrent
  // drains. No networked SMTP connection is ever created for this test.
  await drainSupportMail(async () => { throw { responseCode: 421 }; }, settings);
  const pending = await db.select().from(supportMail);
  assert.equal(pending.length, 2);
  assert.ok(pending.every(m => m.status === "queued" && m.attempts === 1));
  assert.equal((await admin(search, "POST", {})).rows[0].reference, reference);
  await db.update(supportMail).set({ nextAt: new Date(0) });
  await Promise.all([drainSupportMail(send, settings), drainSupportMail(send, settings)]);
  assert.equal(got.length, 2);
  assert.equal(new Set(got.map(mail => mail.messageId)).size, 2);
  const initialCode = got.find(m => m.to === clientUser.email)?.text.match(/^[a-zA-Z0-9_-]{43}$/m)?.[0];
  assert.ok(initialCode);
  const [claim] = await db.select().from(supportClaims);
  assert.equal(claim.digest, digest(initialCode));
  assert.notEqual(claim.digest, initialCode);
  assert.ok(!got[0].text.includes(input.message));
  await other("/api/support/claim", "POST", { reference, code: initialCode }, 400);
  await db.update(supportClaims).set({ expiresAt: new Date(0), createdAt: new Date(0) }).where(eq(supportClaims.id, claim.id));
  await client("/api/support/claim", "POST", { reference, code: initialCode }, 400);
  const hidden = await other("/api/support/reissue", "POST", { reference }, 202);
  assert.deepEqual(hidden, await other("/api/support/reissue", "POST", { reference: "MB-1111111111111111" }, 202));
  assert.equal((await db.select().from(supportClaims)).length, 1);
  await client("/api/support/reissue", "POST", { reference }, 202);
  await drainSupportMail(send, settings);
  const newCode = got.at(-1)?.text.match(/^[a-zA-Z0-9_-]{43}$/m)?.[0];
  assert.ok(newCode && newCode !== initialCode);
  await client("/api/support/claim", "POST", { reference, code: initialCode }, 400);
  assert.equal((await client("/api/support/claim", "POST", { reference, code: newCode })).id, id);
  await client("/api/support/claim", "POST", { reference, code: newCode }, 400);

  // Assignment, role isolation, notes, reply deduplication, transitions and unread.
  await agent(search, "POST", {}, 403);
  await admin("/api/team/support/agents", "POST", { email: agentUser.email }, 400);
  await admin("/api/team/support/agents", "POST", { email: agentUser.email, verified: true });
  assert.deepEqual((await agent(search, "POST", {})).rows, []);
  await agent(`${team}/${id}`, "GET", undefined, 404);
  await admin(`${team}/${id}`, "PATCH", { assigneeId: agentUser.id, status: "active" });
  assert.equal((await agent(search, "POST", {})).rows[0].id, id);
  await agent(`${team}/${id}`, "PATCH", { assigneeId: clientUser.id }, 403);
  await agent("/api/team/support/agents", "POST", { email: clientUser.email }, 403);
  await agent(`${team}/${id}/note`, "POST", reply("Cette note ne doit jamais être montrée au client."));
  const teamReply = reply("La réponse de l’équipe a bien été enregistrée.");
  await agent(`${team}/${id}/reply`, "POST", teamReply);
  assert.equal((await agent(`${team}/${id}/reply`, "POST", teamReply)).created, false);
  await agent(`${team}/${id}`, "PATCH", { status: "waiting" });
  const before = await client(`${mine}/${id}`);
  assert.equal(before.unread, 2);
  assert.equal(before.messages.length, 2);
  assert.equal(before.messages[1].body, teamReply.message);
  assert.ok(!JSON.stringify(before).includes("Cette note"));
  assert.ok(!("email" in before) && !("mail" in before));
  assert.equal((await agent(`${team}/${id}`)).messages.filter((m: any) => m.author === "note").length, 1);
  await other(`${mine}/${id}`, "GET", undefined, 404);
  await other(`${mine}/${id}/reply`, "POST", reply("Pas mon dossier."), 404);
  await client(`${mine}/${id}/read`, "POST", { through: before.unreadThrough });
  assert.equal((await client(mine)).unread, 0);
  await client(`${mine}/${id}/reply`, "POST", reply("Merci pour votre réponse."));
  assert.equal((await client(`${mine}/${id}`)).status, "active");
  await admin(`${team}/${id}`, "PATCH", { status: "archived" });
  await client(`${mine}/${id}/reply`, "POST", reply("Ne peut plus écrire ici."), 409);
  await admin(`/api/team/support/agents/${agentUser.id}`, "DELETE");
  await agent(`${team}/${id}`, "GET", undefined, 403);
  assert.equal((await db.select().from(supportMessages).where(eq(supportMessages.threadId, id))).length, 4);
  assert.equal((await db.select().from(supportThreads)).length, 1);

  // An ambiguous SMTP outcome is never automatically re-attempted.
  await drainSupportMail(async () => { throw { code: "ETIMEDOUT" }; }, settings);
  const [uncertain] = await db.select().from(supportMail).where(eq(supportMail.status, "uncertain"));
  assert.ok(uncertain);
  const countBefore = got.length;
  await drainSupportMail(send, settings);
  assert.equal(got.length, countBefore);
  await assert.rejects(() => retrySupportMail(uncertain.id, adminUser.id), { status: 409 });
  assert.ok((await db.select().from(supportMailEvents)
    .where(and(eq(supportMailEvents.mailId, uncertain.id), eq(supportMailEvents.status, "uncertain")))).length);

  // Account reset consumes the digest once and invalidates preceding sessions.
  const token = randomUUID().replaceAll("-", "").repeat(2);
  await storage.issuePasswordReset(clientUser.id, `sha256:${digest(token)}`, new Date(Date.now() + 10 * 60_000));
  const newPassword = "SyntheticResetPassword-43";
  await publicApi("/api/auth/reset-password", "POST", { token, password: newPassword });
  await publicApi("/api/auth/reset-password", "POST", { token, password: newPassword }, 400);
  await client(mine, "GET", undefined, 401);
  await client("/api/auth/login", "POST", { email: clientUser.email, password: newPassword });
  assert.equal((await client(mine)).rows[0].id, id);
  const payments = await publicApi("/api/payments/publishable-key", "GET", undefined, 503);
  assert.equal(payments.code, "ONLINE_PAYMENTS_DISABLED");
  console.log("Vérifié : demande unique, contexte, accès par code, rôles, confidentialité, réponses, non-lus, reprise et non-doublon SMTP, réinitialisation atomique, paiements inactifs.");
} finally {
  await new Promise<void>(resolve => server.close(() => resolve()));
  await db.$client.end();
}
