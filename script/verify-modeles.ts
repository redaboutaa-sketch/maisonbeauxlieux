// Recette « Devenir modèle » : PostgreSQL jetable, données synthétiques, aucun e-mail réel (envoi simulé).
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import express from "express";
import { createServer } from "node:http";
import { and, eq } from "drizzle-orm";

if (!/^postgresql:\/\/maison_fixture@127\.0\.0\.1:\d+\/maison_support_fixture$/.test(process.env.DATABASE_URL ?? "") || process.env.NODE_ENV !== "test") throw new Error("Utiliser uniquement la base de test isolée.");
const { registerRoutes } = await import("../server/routes");
const { registerSeoRoutes, respondWithPage } = await import("../server/seo");
const { db } = await import("../server/db");
const S = await import("../shared/schema");
const M = await import("../server/modeles/service");
const { drainModelMail } = await import("../server/modeles/mail");
const { offerDelay } = await import("../shared/modeles");
const { parisLocal } = await import("../shared/agenda");
const app = express(); app.set("trust proxy", true); app.use(express.json());
const server = createServer(app); await registerRoutes(server, app); registerSeoRoutes(app);
app.use("/{*path}", (req, res, next) => { respondWithPage(req, res, "<head><!--page-head--></head><!--page-body--><!--page-state-->", async () => ({ renderPage: (_u, queries) => ({ html: "corps", state: queries }) })).catch(next); });
await new Promise<void>(r => server.listen(0, "127.0.0.1", r));
const address = server.address(); assert.ok(address && typeof address === "object");
const origin = `http://127.0.0.1:${address.port}`, ok = (l: string) => console.log(`OK  ${l}`);
let visitor = 0;
const as = (cookie = "") => async (path: string, method = "GET", body?: unknown, status = 200) => {
  const r = await fetch(origin + path, { method, redirect: "manual", headers: { cookie, "Content-Type": "application/json", "X-Site-Request": "1", "X-Forwarded-For": `10.0.${++visitor >> 8}.${visitor & 255}` }, body: method === "GET" ? undefined : JSON.stringify(body ?? {}) });
  const text = await r.text(); let data: any = text; try { data = JSON.parse(text); } catch { /* html */ }
  if (status) assert.equal(r.status, status, `${method} ${path}: ${data?.message ?? ""}`);
  return { data, text, status: r.status, headers: r.headers };
};
const site = as(), T = "/api/team/modeles";
const account = async (prefix: string) => {
  const email = `${prefix}-${randomUUID()}@example.test`;
  const r = await fetch(`${origin}/api/auth/register`, { method: "POST", headers: { "Content-Type": "application/json", "X-Site-Request": "1" }, body: JSON.stringify({ firstName: "Test", lastName: prefix, email, password: "motdepasse-test" }) });
  const [user] = await db.select().from(S.users).where(eq(S.users.email, email)); assert.ok(user);
  return { id: user.id, call: as(r.headers.get("set-cookie")!.split(";")[0]) };
};
const sent: { to: string; subject: string; text: string }[] = [];
const drain = async () => { const from = sent.length; await drainModelMail(async m => { sent.push(m); }, { origin: "https://site.test", team: "equipe@example.test" }); return sent.slice(from); };

try {
  const boss = await account("direction"), planner = await account("planning"), desk = await account("accueil"), client = await account("client");
  await db.update(S.users).set({ role: "admin" }).where(eq(S.users.id, boss.id));
  for (const [who, role] of [[planner, "planning"], [desk, "accueil"]] as const) {
    await db.insert(S.supportAgents).values({ userId: who.id, grantedBy: boss.id } as any);
    await db.insert(S.planningRoles).values({ userId: who.id, role, grantedBy: boss.id } as any);
  }
  await site(T, "GET", undefined, 401); await client.call(T, "GET", undefined, 403); await desk.call(T, "GET", undefined, 403); await planner.call(T); const team = boss.call;
  ok("Accès : anonyme 401 ; client et accueil 403 ; responsable planning et direction autorisés");

  assert.equal((await site("/api/modeles")).data, null);
  assert.equal((await site("/devenir-modele", "GET", undefined, 302)).headers.get("location"), "/formations");
  assert.ok(!(await site("/sitemap.xml")).text.includes("devenir-modele") && !(await site("/mcp-context.json")).text.includes("devenir-modele")); assert.equal((await site("/api/navigation")).data.models, false);
  const settings = { published: false, intro: "Introduction en préparation", practical: "Règlement sur place.", reminderHours: 48, lastMinuteHours: 72 };
  await team(`${T}/reglages`, "PUT", { ...settings, published: true }, 400); await planner.call(`${T}/reglages`, "PUT", settings, 403); await team(`${T}/reglages`, "PUT", settings);
  assert.ok(!(await site("/api/content")).text.includes("en préparation"));
  ok("Page masquée : redirection, plan du site, menu et contenus publics ne révèlent rien ; publication réservée à la direction");

  const [cils] = await db.insert(S.trainings).values({ title: "Extensions de cils", slug: "extensions-de-cils", description: "x", duration: "14 heures", audience: "x", program: [], price: "500", isActive: true }).returning();
  const [ongles] = await db.insert(S.trainings).values({ title: "Pose gel", slug: "pose-gel-capsules", description: "x", duration: "21 heures", audience: "x", program: [], price: "500", isActive: true }).returning();
  const dayAt = (n: number) => parisLocal(new Date(Date.now() + n * 864e5)).slice(0, 10), { parseParis } = await import("../shared/agenda");
  const session = async (trainingId: number, n: number) => { const slots = [{ start: parseParis(`${dayAt(n)}T09:00`).toISOString(), end: parseParis(`${dayAt(n)}T17:00`).toISOString() }]; const id = randomUUID();
    await db.insert(S.agendaSessions).values({ id, trainingId, capacity: 4, slots, firstAt: new Date(slots[0].start), lastAt: new Date(slots[0].end), location: "Maison Beaux Lieux", status: "published" }); return id; };
  const s10 = await session(cils.id, 10), s2 = await session(cils.id, 2), so = await session(ongles.id, 12);
  const base = { title: "Pose de cils", technique: "regard", trainingId: cils.id, description: "Pose complète", conditions: "Venir sans maquillage", duration: 120, price: "25", active: false, questions: [] as unknown[] };
  await team(`${T}/prestations`, "POST", { ...base, active: true }, 400);
  await team(`${T}/prestations`, "POST", { ...base, price: "gratuit" }, 400);
  const questions = [{ id: "allergie", label: "Avez-vous une allergie ?", check: true }, { id: "lentilles", label: "Portez-vous des lentilles ?", check: false }];
  const service = (await team(`${T}/prestations`, "POST", { ...base, active: true, questions })).data;
  const slotOf = (patch = {}) => ({ serviceId: service.id, sessionId: s10, start: `${dayAt(10)}T10:00`, capacity: 2, lastMinutePrice: null, ...patch });
  for (const bad of [{ start: `${dayAt(10)}T16:30` }, { start: `${dayAt(11)}T10:00` }, { start: `${dayAt(-3)}T10:00` }, { sessionId: so, start: `${dayAt(12)}T10:00` }, { capacity: 5 }, { lastMinutePrice: "30" }]) await team(`${T}/creneaux`, "POST", slotOf(bad), 400);
  const slot = (await team(`${T}/creneaux`, "POST", slotOf())).data;
  await team(`${T}/creneaux`, "POST", slotOf({ start: `${dayAt(10)}T11:00`, capacity: 3 }), 409);
  const other = (await team(`${T}/creneaux`, "POST", slotOf({ start: `${dayAt(10)}T14:00`, capacity: 1 }))).data;
  const late = (await team(`${T}/creneaux`, "POST", slotOf({ sessionId: s2, start: `${dayAt(2)}T10:00`, capacity: 1, lastMinutePrice: "15" }))).data;
  ok("Prestations et rendez-vous : questionnaire exigé, dans la session de la bonne formation, au plus 4 modèles en même temps");

  const form = (n: string, patch = {}) => ({ slotId: slot.id, firstName: "Ana", lastName: "Martin", email: `${n}@example.test`, phone: "06 12 34 56 78", price: "25", waitlist: false, adult: true, consent: true, answers: { allergie: false, lentilles: true }, note: "", website: "", ...patch });
  const B = "/api/modeles/reservations";
  await site(B, "POST", form("a"), 404); await team(`${T}/reglages`, "PUT", { ...settings, published: true });
  const shown = (await site("/api/modeles")).data; assert.equal(shown.slots.length, 3);
  assert.deepEqual([shown.slots[0].lastMinutePrice, shown.slots[1].lastMinutePrice, shown.slots[1].places], ["15.00", null, 2]);
  const page = await site("/devenir-modele"); assert.ok(page.text.includes("Devenir modèle beauté") && page.text.includes("index, follow") && (await site("/sitemap.xml")).text.includes("/devenir-modele<"));
  assert.ok((await site("/rendez-vous-modele")).text.includes("noindex"));
  for (const bad of [{ adult: false }, { consent: false }, { answers: { allergie: false } }, { answers: { allergie: false, lentilles: false, autre: true } }, { phone: "abc" }, { email: "x" }, { website: "robot" }]) await site(B, "POST", form("a", bad), 400);
  await site(B, "POST", form("a", { price: "10" }), 409);
  // Six demandes simultanées pour deux places : jamais plus de deux.
  const rush = await Promise.all(["a", "b", "c", "d", "e", "f"].map(n => site(B, "POST", form(n), 0)));
  assert.deepEqual(rush.map(r => r.status).sort(), [200, 200, 409, 409, 409, 409]); assert.ok(rush.filter(r => r.status === 409).every(r => r.data.full));
  assert.equal((await site("/api/modeles")).data.slots.find((s: any) => s.id === slot.id).places, 0);
  const [first, second] = rush.filter(r => r.status === 200).map(r => r.data); assert.equal(first.status, "confirmed");
  const firstMail = (await db.select().from(S.modelesReservations).where(eq(S.modelesReservations.id, first.id)))[0].email.split("@")[0];
  await site(B, "POST", form(firstMail, { waitlist: true }), 409);
  const w1 = (await site(B, "POST", form("w1", { waitlist: true }))).data, w2 = (await site(B, "POST", form("w2", { waitlist: true, answers: { allergie: true, lentilles: false } }))).data; assert.equal(w1.status, "waitlist");
  let mails = await drain(); assert.equal(mails.filter(m => m.subject.includes("confirmé")).length, 2); assert.equal(mails.filter(m => m.subject.includes("liste d’attente")).length, 2);
  assert.ok(mails[0].text.includes("Règlement sur place.") && mails[0].text.includes(`#${mails[0].text.includes(first.id) ? first.id : second.id}.`) && mails[0].text.includes("25,00")); assert.ok(!mails.some(m => m.text.includes("allergie")));
  assert.equal((await drain()).length, 0);
  ok("Réservation : âge, accord, réponses et tarif vérifiés ; 6 demandes simultanées pour 2 places ; e-mails envoyés une seule fois, sans réponse de santé");

  const R = "/api/modeles/rendez-vous", key = (b: any) => ({ id: b.id, token: b.token });
  await site(R, "POST", { id: first.id, token: second.token }, 404); assert.equal((await site(R, "POST", key(w2))).data.position, 2);
  assert.equal((await site(`${R}/annuler`, "POST", key(first))).data.status, "cancelled"); await site(`${R}/annuler`, "POST", key(first));
  assert.equal((await db.select().from(S.modelesReservations).where(eq(S.modelesReservations.id, first.id)))[0].answers, null);
  let one = (await site(R, "POST", key(w1))).data; assert.equal(one.status, "offered"); assert.ok(one.offeredUntil);
  await site(B, "POST", form("g"), 409); // la place proposée n'est pas reprise par quelqu'un d'autre
  mails = await drain(); assert.deepEqual(mails.map(m => m.subject.split(" —")[0]).sort(), ["Une place s’est libérée", "Votre rendez-vous modèle est annulé"]);
  await db.update(S.modelesReservations).set({ offeredUntil: new Date(Date.now() - 1000) }).where(eq(S.modelesReservations.id, w1.id));
  await site(`${R}/accepter`, "POST", key(w1), 409); await M.modelesUpkeep();
  assert.equal((await site(R, "POST", key(w1))).data.status, "cancelled"); assert.equal((await site(R, "POST", key(w2))).data.status, "offered");
  assert.equal((await site(`${R}/accepter`, "POST", key(w2))).data.status, "review", "« oui » à une question à vérifier");
  mails = await drain(); assert.ok(mails.some(m => m.to === "equipe@example.test" && !m.text.includes("w2@")) && mails.some(m => m.subject.includes("demande de rendez-vous modèle est reçue")));
  const now = new Date(); assert.equal(offerDelay(new Date(+now + 30 * 864e5), now), 864e5); assert.equal(offerDelay(new Date(+now + 6 * 36e5), now), 72e5);
  ok("Liste d’attente : place proposée dans l’ordre, réservée pendant le délai, personne suivante ensuite ; lien personnel obligatoire");

  const act = (b: any, action: string, status = 200, message = "") => team(`${T}/reservations/${b.id}/action`, "POST", { action, message }, status);
  const seen = (await team(T)).data.slots.find((s: any) => s.id === slot.id).bookings.find((b: any) => b.id === w2.id); assert.deepEqual(seen.answers.yes.map((y: any) => y.id), ["allergie"]);
  await act(w2, "attended", 409); await act(w2, "confirm"); await act(w2, "confirm", 409); assert.ok((await drain())[0].subject.includes("confirmé"));
  await team(`${T}/reservations/${w2.id}/deplacement`, "POST", { slotId: late.id }); mails = await drain(); assert.ok(mails[0].subject.includes("a changé"));
  await team(`${T}/reservations/${second.id}/deplacement`, "POST", { slotId: late.id }, 409);
  await team(`${T}/creneaux/${slot.id}`, "PUT", slotOf({ start: `${dayAt(10)}T09:00`, capacity: 1 })); assert.ok((await drain())[0].text.includes("09:00"));
  await team(`${T}/creneaux/${other.id}/reservations`, "POST", { firstName: "Tel", lastName: "Phone", email: "tel@example.test", phone: "0320000000" }); assert.equal((await drain()).length, 1);
  await team(`${T}/creneaux/${other.id}/annulation`, "POST", { message: "Formatrice absente" }); assert.ok((await drain())[0].text.includes("Formatrice absente"));
  await act(second, "refuse", 409); await act(second, "erase", 409);
  ok("Équipe : validation, déplacement, ajout par téléphone, changement d’heure et annulation, avec e-mail à chaque fois");

  // Rappel : une fois, seulement si la réservation est plus ancienne que le délai de rappel.
  await M.modelesUpkeep(); assert.equal((await drain()).length, 0, "réservation récente : pas de rappel");
  await db.update(S.modelesReservations).set({ createdAt: new Date(Date.now() - 9 * 864e5) }).where(eq(S.modelesReservations.id, w2.id));
  await db.update(S.modelesCreneaux).set({ startAt: new Date(Date.now() + 40 * 36e5), endAt: new Date(Date.now() + 42 * 36e5) }).where(eq(S.modelesCreneaux.id, late.id));
  await M.modelesUpkeep(); await M.modelesUpkeep(); mails = await drain(); assert.equal(mails.length, 1); assert.ok(mails[0].subject.includes("Rappel"));
  // Session annulée après coup : retirée du site, équipe prévenue une fois.
  await db.update(S.agendaSessions).set({ status: "cancelled" }).where(eq(S.agendaSessions.id, s10)); await M.modelesUpkeep(); await M.modelesUpkeep();
  mails = await drain(); assert.deepEqual(mails.map(m => m.to), ["equipe@example.test"]); assert.ok(!(await site("/api/modeles")).data.slots.some((s: any) => s.id === slot.id));
  assert.ok((await team(T)).data.slots.find((s: any) => s.id === slot.id).problem);
  // Fin du rendez-vous : présence, effacement des réponses après 30 jours, effacement à la demande.
  const [kept] = await db.select().from(S.modelesReservations).where(eq(S.modelesReservations.id, w2.id)); assert.ok(kept.answers);
  await db.update(S.modelesCreneaux).set({ startAt: new Date(Date.now() - 31 * 864e5), endAt: new Date(Date.now() - 31 * 864e5 + 36e5) }).where(eq(S.modelesCreneaux.id, late.id));
  await act(w2, "attended"); await act(w2, "cancel", 409); await M.modelesUpkeep(); assert.equal((await db.select().from(S.modelesReservations).where(eq(S.modelesReservations.id, w2.id)))[0].answers, null);
  await act(w2, "erase"); const [gone] = await db.select().from(S.modelesReservations).where(eq(S.modelesReservations.id, w2.id)); assert.ok(!JSON.stringify(gone).includes("w2@") && gone.phone === "" && gone.status === "attended");
  ok("Automatismes : rappel unique, session annulée signalée, réponses effacées après 30 jours, effacement à la demande");

  // Envoi refusé temporairement puis accepté ; adresse refusée : signalée à l'équipe.
  const s20 = await session(cils.id, 20), last = (await team(`${T}/creneaux`, "POST", slotOf({ sessionId: s20, start: `${dayAt(20)}T10:00`, capacity: 2 }))).data;
  const bad = (await site(B, "POST", form("refus", { slotId: last.id }))).data;
  await drainModelMail(async () => { throw Object.assign(new Error("x"), { responseCode: 550 }); }, { origin: "https://site.test", team: null });
  assert.equal((await team(T)).data.slots.find((s: any) => s.id === last.id).bookings.find((b: any) => b.id === bad.id).mailProblem, true);
  for (let i = 0; i < 6; i++) await site(B, "POST", form("limite", { slotId: last.id, price: "1" }), 409); await site(B, "POST", form("limite", { slotId: last.id }), 429);
  assert.equal((await fetch(origin + B, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form("z")) })).status, 403);
  await team(`${T}/reglages`, "PUT", { ...settings, published: false }); assert.equal((await site("/api/modeles")).data, null); await site(R, "POST", key(bad));
  assert.equal((await db.select().from(S.modelesMails).where(and(eq(S.modelesMails.bookingId, bad.id), eq(S.modelesMails.status, "failed")))).length, 1);
  ok("Protection : e-mail refusé signalé, tentatives limitées ; page retirée, les liens personnels restent valables");
} finally { server.close(); await db.$client.end(); }
