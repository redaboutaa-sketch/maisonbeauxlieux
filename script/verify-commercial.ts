// Recette du suivi commercial et de l'e-learning : PostgreSQL jetable, données synthétiques, aucun e-mail ni paiement réel.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import express from "express";
import { createServer } from "node:http";
import { eq } from "drizzle-orm";

if (!/^postgresql:\/\/maison_fixture@127\.0\.0\.1:\d+\/maison_support_fixture$/.test(process.env.DATABASE_URL ?? "") || process.env.NODE_ENV !== "test") throw new Error("Utiliser uniquement la base de test isolée.");
const { registerRoutes } = await import("../server/routes");
const { db } = await import("../server/db");
const S = await import("../shared/schema");
const { prospectState, hoursUntil } = await import("../shared/commercial");
const { videoPlayer } = await import("../shared/elearning");
const { parisLocal } = await import("../shared/agenda");
const { defaultOffer } = await import("../shared/offer");
const { deleteOwnAccount } = await import("../server/account/deletion");
const app = express(); app.set("trust proxy", true); app.use(express.json({ limit: "10mb" }));
const server = createServer(app); await registerRoutes(server, app);
await new Promise<void>(r => server.listen(0, "127.0.0.1", r));
const address = server.address(); assert.ok(address && typeof address === "object");
const origin = `http://127.0.0.1:${address.port}`, ok = (l: string) => console.log(`OK  ${l}`);
let visitor = 0;
const as = (cookie = "") => async (path: string, method = "GET", body?: unknown, status = 200) => {
  const r = await fetch(origin + path, { method, redirect: "manual", headers: { cookie, "Content-Type": "application/json", "X-Site-Request": "1", "X-Forwarded-For": `10.0.${++visitor >> 8}.${visitor & 255}` }, body: method === "GET" ? undefined : JSON.stringify(body ?? {}) });
  const text = await r.text(); let data: any = text; try { data = JSON.parse(text); } catch { /* fichier */ }
  if (status) assert.equal(r.status, status, `${method} ${path}: ${data?.message ?? ""}`);
  return { data, text, status: r.status, headers: r.headers };
};
const password = "Synthetic-Commercial-21!";
const account = async (prefix: string) => {
  const email = `${prefix}-${randomUUID()}@example.test`;
  const r = await fetch(`${origin}/api/auth/register`, { method: "POST", headers: { "Content-Type": "application/json", "X-Site-Request": "1" }, body: JSON.stringify({ firstName: "Test", lastName: prefix, email, password }) });
  const [user] = await db.select().from(S.users).where(eq(S.users.email, email)); assert.ok(user);
  return { id: user.id, email, call: as(r.headers.get("set-cookie")!.split(";")[0]) };
};

try {
  const site = as(), T = "/api/team/commercial", E = "/api/team/elearning", L = "/api/elearning";
  const boss = await account("direction"), planner = await account("planning"), desk = await account("accueil"), agent = await account("agent"), client = await account("client"), other = await account("autre");
  await db.update(S.users).set({ role: "admin" }).where(eq(S.users.id, boss.id));
  for (const [who, role] of [[planner, "planning"], [desk, "accueil"], [agent, null]] as const) {
    await db.insert(S.supportAgents).values({ userId: who.id, grantedBy: boss.id } as any);
    if (role) await db.insert(S.planningRoles).values({ userId: who.id, role, grantedBy: boss.id } as any);
  }
  const today = parisLocal(new Date()).slice(0, 10), at = (days: number, hour = 9) => new Date(Date.parse(`${parisLocal(new Date(Date.now() + days * 864e5)).slice(0, 10)}T00:00:00Z`) + (hour - 1) * 36e5);
  const dayOf = (days: number) => parisLocal(at(days, 12)).slice(0, 10), range = `from=${dayOf(-40)}&to=${dayOf(40)}`;
  for (const [who, prospects, figures] of [[site, 401, 401], [client.call, 403, 403], [agent.call, 403, 403], [desk.call, 200, 403], [planner.call, 200, 200], [boss.call, 200, 200]] as const) {
    await who(`${T}/prospects`, "GET", undefined, prospects); await who(`${T}/chiffres?${range}`, "GET", undefined, figures); await who(`${T}/heures`, "GET", undefined, figures);
  }
  ok("Accès : anonyme, client et simple membre refusés ; accueil limité aux prospects ; planning et direction autorisés");

  const old = new Date(Date.now() - 4 * 864e5), now = new Date();
  assert.equal(prospectState({ lastClientAt: now, lastTeamAt: null, nextOn: null }, today), "reply"); assert.equal(prospectState({ lastClientAt: now, lastTeamAt: old, nextOn: dayOf(5) }, today), "reply");
  assert.equal(prospectState({ lastClientAt: new Date(0), lastTeamAt: old, nextOn: null }, today), "due"); assert.equal(prospectState({ lastClientAt: old, lastTeamAt: now, nextOn: null }, today), "recent");
  assert.equal(prospectState({ lastClientAt: old, lastTeamAt: now, nextOn: today }, today), "due"); assert.equal(prospectState({ lastClientAt: old, lastTeamAt: now, nextOn: dayOf(2) }, today), "planned"); assert.equal(hoursUntil("2027-01-31", 30), "2027-03-02");

  const contact = (n: string, patch = {}) => ({ key: randomUUID(), name: `Prospect ${n}`, email: `${n}@example.test`, phone: "0612345678", category: "formation", message: "Bonjour, je souhaite des informations.", ...patch });
  await site("/api/contact", "POST", contact("bad", { source: "inventee" }), 400);
  const withSource = contact("alba", { source: "instagram" }); await site("/api/contact", "POST", withSource); await site("/api/contact", "POST", withSource); await site("/api/contact", "POST", contact("bea", { source: "" }));
  const list = async (who = boss, q = "") => (await who.call(`${T}/prospects${q}`)).data.prospects as any[], find = async (n: string, q = "") => (await list(boss, q)).find(p => p.name === `Prospect ${n}`);
  const alba = await find("alba"), bea = await find("bea"); assert.deepEqual([alba.source, bea.source, alba.state], ["instagram", null, "reply"]);
  const reception = (await list(desk)).find(p => p.id === alba.id); assert.deepEqual([reception.email, reception.phone, reception.name], [null, null, "Prospect A."]);
  const act = (id: string, body: unknown, status = 200, who = boss) => who.call(`${T}/prospects/${id}`, "POST", body, status);
  await act(alba.id, { action: { kind: "call", note: "Rappeler" }, nextOn: dayOf(-1) }, 400); await act(alba.id, { action: { kind: "note", note: "" } }, 400); await act(alba.id, { outcome: "lost" }, 400); await act(randomUUID(), { outcome: "won" }, 404); await client.call(`${T}/prospects/${alba.id}`, "POST", { outcome: "won" }, 403);
  await act(alba.id, { action: { kind: "note", note: "À voir" } }); assert.equal((await find("alba")).state, "reply");
  await act(alba.id, { action: { kind: "call", note: "Intéressée" }, nextOn: dayOf(2) }, 200, desk); let p = await find("alba"); assert.deepEqual([p.state, p.nextOn, p.actions.length, p.source], ["planned", dayOf(2), 2, "instagram"]);
  await act(alba.id, { action: { kind: "sms", note: "" } }); assert.equal((await find("alba")).state, "recent"); await act(bea.id, { source: "google" });
  await act(bea.id, { outcome: "lost", reason: "Trop loin" }); assert.equal(await find("bea"), undefined); assert.equal((await find("bea", "?vue=closes")).reason, "Trop loin"); await act(bea.id, { outcome: "open" }); assert.ok(await find("bea"));
  ok("Prospects : provenance facultative, coordonnées masquées à l’accueil, relances datées, sans suite motivé puis repris");

  // Jeu de données : formation éligible terminée, formation hors offre, inscription CPF, locations.
  const training = async (slug: string) => (await db.insert(S.trainings).values({ title: slug, slug, description: "x", duration: "14 heures", audience: "x", program: [], price: "500", isActive: true } as any).returning())[0];
  const cils = await training("extensions-de-cils"), autre = await training("hors-offre");
  const [room] = await db.insert(S.spaces).values({ name: "Espace Test", slug: "espace-test", description: "x", surface: 20, capacity: "5", equipment: [], usageTypes: [], hourlyPrice: "10", halfDayPrice: "40", dayPrice: "80", isActive: true } as any).returning();
  const session = async (trainingId: number, days: number) => { const id = randomUUID(), slots = [{ start: at(days, 9).toISOString(), end: at(days, 17).toISOString() }]; await db.insert(S.agendaSessions).values({ id, trainingId, capacity: 4, slots, firstAt: at(days, 9), lastAt: at(days, 17), location: "Maison Beaux Lieux", status: "published" }); return id; };
  const dossier = async (who: { id: number; email: string }, patch: any, thread: any = {}) => {
    const id = randomUUID();
    await db.insert(S.supportThreads).values({ id, submissionKey: randomUUID(), submissionHash: "x", reference: `MB-${id.slice(0, 16)}`, kind: patch.kind === "rental" ? "space_request" : "training_application", category: patch.kind === "rental" ? "location" : "formation", subject: "Test", name: "Client Test", email: who.email, clientId: who.id, contextLabel: "Espace Test", ...thread } as any);
    await db.insert(S.agendaDossiers).values({ threadId: id, status: "confirmed", form: {}, snapshot: { price: "0", title: "Test" }, ...patch } as any); return id;
  };
  const done = await session(cils.id, -3), coming = await session(cils.id, 10), outside = await session(autre.id, -3);
  const enrolled = await dossier(client, { kind: "training", sessionId: done, trainingId: cils.id, funding: "opco", fundingStatus: "pending", validatedPrice: "500" });
  const cpf = await dossier(other, { kind: "training", sessionId: done, trainingId: cils.id, funding: "cpf", fundingStatus: "pending", validatedPrice: "500" });
  const later = await dossier(other, { kind: "training", sessionId: coming, trainingId: cils.id, funding: "personal", validatedPrice: "500" });
  await dossier(other, { kind: "training", sessionId: outside, trainingId: autre.id, funding: "personal", validatedPrice: "300" });
  const early = await dossier(other, { kind: "training", sessionId: done, trainingId: cils.id, funding: "personal", validatedPrice: "500" }, { createdAt: at(-30) });
  await dossier(other, { kind: "training", sessionId: coming, trainingId: cils.id, funding: "personal", status: "received" });
  assert.equal((await boss.call(`${T}/heures`)).data.eligible.length, 0);
  await db.insert(S.siteContent).values({ section: "offre", key: "formation_2027", label: "Offre", value: JSON.stringify({ ...defaultOffer, enabled: true, trainings: [cils.slug], startDate: dayOf(-5), endDate: dayOf(20), hours: 5, validityDays: 30, scope: "poste", cpf: false }) } as any);
  const hours = async () => (await boss.call(`${T}/heures`)).data; let state = await hours();
  assert.deepEqual(state.eligible.map((e: any) => [e.id, e.excluded]).sort(), [[enrolled, false], [cpf, true], [later, false]].sort()); assert.ok(!state.eligible.some((e: any) => e.id === early)); assert.equal(state.totals.waiting, 2);
  await planner.call(`${T}/heures`, "POST", { dossierId: enrolled }, 403); await boss.call(`${T}/heures`, "POST", { dossierId: cpf }, 409); await boss.call(`${T}/heures`, "POST", { dossierId: early }, 409);
  const twice = await Promise.all([1, 2].map(() => boss.call(`${T}/heures`, "POST", { dossierId: enrolled }, 0))); assert.deepEqual(twice.map(r => r.status).sort(), [200, 409]);
  const grant = twice.find(r => r.status === 200)!.data.id, futureGrant = (await boss.call(`${T}/heures`, "POST", { dossierId: later })).data.id;
  ok("Heures offertes : conditions de l’offre relues, CPF exclu, hors dates et hors offre écartés, une seule attribution par inscription");

  const rental = (who: typeof client, days: number, length: number, patch: any = {}) => dossier(who, { kind: "rental", spaceId: room.id, current: { start: at(days, 9).toISOString(), end: at(days, 9 + length).toISOString() }, validatedPrice: "30", ...patch });
  const r3 = await rental(client, 5, 3), r2b = await rental(client, 6, 3), whole = await rental(client, 7, 1, { snapshot: { price: "0", title: "Test", wholeRoom: true } }), two = await rental(client, 8, 1, { form: { seats: 2 } }), lateRental = await rental(client, 35, 1), foreign = await rental(other, 5, 1);
  const shown = (await planner.call(`${T}/heures/${grant}/locations`)).data.rentals; assert.deepEqual(shown.map((r: any) => [r.id, r.covered]), [[r3, true], [r2b, true], [whole, false], [two, false]]);
  const before = (await boss.call(`${T}/chiffres?${range}`)).data;
  const use = (id: string, rentalId: string, status = 200) => planner.call(`${T}/heures/${id}/locations`, "POST", { rentalId }, status);
  for (const bad of [whole, two, lateRental, foreign]) await use(grant, bad, 409); await use(futureGrant, foreign, 409);
  const race = await Promise.all([r3, r2b].map(id => use(grant, id, 0))); assert.deepEqual(race.map(r => r.status).sort(), [200, 409]);
  const covered = race[0].status === 200 ? r3 : r2b; await use(grant, covered, 409);
  state = await hours(); let g = state.grants.find((x: any) => x.id === grant); assert.deepEqual([g.usedMinutes, g.remainingMinutes], [180, 120]);
  const { settlementState } = await import("../server/payment/settlement-state"); assert.equal((await settlementState(db, covered)).state, "none");
  const after = (await boss.call(`${T}/chiffres?${range}`)).data; assert.equal(before.rentals.revenueCents - after.rentals.revenueCents, 3000); assert.equal(before.rentals.confirmed, after.rentals.confirmed); assert.equal(before.payments.remainingCents - after.payments.remainingCents, 3000);
  await db.update(S.agendaDossiers).set({ status: "cancelled" }).where(eq(S.agendaDossiers.threadId, covered)); assert.equal((await hours()).grants.find((x: any) => x.id === grant).remainingMinutes, 300); await db.update(S.agendaDossiers).set({ status: "confirmed" }).where(eq(S.agendaDossiers.threadId, covered));
  await planner.call(`${T}/locations/${covered}/detacher`, "POST", {}, 403); await boss.call(`${T}/locations/${covered}/detacher`, "POST"); assert.notEqual((await settlementState(db, covered)).state, "none"); await use(grant, covered);
  await boss.call(`${T}/heures/${futureGrant}/retrait`, "POST", { reason: "" }, 400); await boss.call(`${T}/heures/${futureGrant}/retrait`, "POST", { reason: "Désistement" }); assert.equal((await hours()).grants.find((x: any) => x.id === futureGrant).state, "cancelled");
  ok("Utilisation : un poste, bonne personne, bon délai, solde jamais dépassé en simultané, règlement dispensé puis rétabli, annulation rendue");

  const row = after.byTraining.find((t: any) => t.title === cils.slug); assert.deepEqual([row.requests, row.converted, row.sessions, row.seats, row.capacity, row.cents], [5, 4, 2, 4, 8, 200000]);
  assert.deepEqual(after.funding.map((f: any) => [f.funding, f.count]).sort(), [["cpf", 1], ["opco", 1]]); assert.equal(after.bySource.find((s: any) => s.source === "instagram").count, 1); assert.equal(after.bySource.find((s: any) => s.source === "google").count, 1);
  const limited = (await planner.call(`${T}/chiffres?${range}`)).data; assert.deepEqual([limited.money, limited.payments, limited.trainings.revenueCents, limited.rentals.revenueCents, limited.byTraining[0].cents], [false, null, null, null, null]);
  await boss.call(`${T}/chiffres?from=2027-02-01&to=2027-01-01`, "GET", undefined, 400); await planner.call(`/api/team/planning/commercial?${range}`, "GET", undefined, 403);
  ok("Chiffres : par formation, financement et provenance ; aucun montant pour le responsable planning");

  // ——— E-learning ———
  assert.equal(videoPlayer("https://youtu.be/abcdefghijk")?.src, "https://www.youtube-nocookie.com/embed/abcdefghijk"); assert.equal(videoPlayer("https://vimeo.com/123456/ab12cd")?.src, "https://player.vimeo.com/video/123456?dnt=1&h=ab12cd");
  for (const bad of ["http://youtu.be/abcdefghijk", "javascript:alert(1)", "https://exemple.test/page", "https://youtube.com.evil.test/watch?v=abcdefghijk"]) assert.equal(videoPlayer(bad), null);
  const course = { trainingId: cils.id, title: "Module test", description: "", open: false, practical: true };
  await client.call(E, "GET", undefined, 403); await desk.call(E, "GET", undefined, 403); await planner.call(`${E}/modules`, "POST", course, 403); await boss.call(`${E}/modules`, "POST", { ...course, open: true }, 409);
  const m = (await boss.call(`${E}/modules`, "POST", course)).data.id, base = { kind: "text", title: "Leçon", body: "Texte", videoUrl: null, file: null, questions: [], passMark: 70 }, U = `${E}/modules/${m}/lecons`;
  const pdf = { name: "support.pdf", data: `data:application/pdf;base64,${Buffer.from("%PDF-1.4 test").toString("base64")}` }, qs = [0, 1].map(answer => ({ id: randomUUID(), label: "Question test", choices: ["Oui", "Non"], answer }));
  for (const bad of [{ body: "" }, { kind: "video", videoUrl: "https://exemple.test/page" }, { kind: "pdf", file: { name: "x.pdf", data: Buffer.from("<html>").toString("base64") } }, { kind: "quiz" }, { kind: "quiz", questions: [{ ...qs[0], answer: 4 }] }]) await boss.call(U, "POST", { ...base, ...bad }, 400);
  const text = (await boss.call(U, "POST", base)).data.id, doc = (await boss.call(U, "POST", { ...base, kind: "pdf", file: pdf })).data.id, quiz = (await boss.call(U, "POST", { ...base, kind: "quiz", questions: qs })).data.id;
  await boss.call(`${E}/modules/${m}/ordre`, "POST", { ids: [text, quiz] }, 409); await boss.call(`${E}/modules/${m}/ordre`, "POST", { ids: [quiz, text, doc] });
  await planner.call(`${E}/modules/${m}/inscriptions`, "POST", { email: "inconnu@example.test" }, 404); await planner.call(`${E}/modules/${m}/inscriptions`, "POST", { email: client.email.toUpperCase() });
  assert.equal((await client.call(L)).data.modules.length, 0); await boss.call(`${E}/modules/${m}`, "PUT", { ...course, open: true });
  const [mine] = (await client.call(L)).data.modules; assert.equal(mine.lessons, 3); assert.equal((await other.call(L)).data.modules.length, 0); await site(L, "GET", undefined, 401);
  await other.call(`${L}/${mine.id}`, "GET", undefined, 404); await other.call(`${L}/lecons/${doc}/fichier`, "GET", undefined, 404); await site(`${L}/lecons/${doc}/fichier`, "GET", undefined, 401);
  const view = await client.call(`${L}/${mine.id}`); assert.ok(!view.text.includes("answer")); assert.equal(view.data.lessons[0].id, quiz); assert.equal(view.data.practice.length, 1); assert.equal((await client.call(`${L}/lecons/${doc}/fichier`)).headers.get("content-type"), "application/pdf");
  for (const path of ["/api/trainings", "/api/content", "/api/navigation"]) assert.ok(!(await site(path)).text.includes("Module test"));
  ok("E-learning : invisible du public, module fermé masqué, contenus réservés aux inscrits, réponses du quiz jamais transmises");

  const finish = (lesson: string, body = {}, status = 200) => client.call(`${L}/${mine.id}/lecons/${lesson}`, "POST", body, status), answers = (a: number, b: number) => ({ answers: { [qs[0].id]: a, [qs[1].id]: b } });
  await finish(quiz, { answers: { [qs[0].id]: 0 } }, 400); const failed = (await finish(quiz, answers(0, 0))).data; assert.deepEqual([failed.passed, failed.score, failed.wrong], [false, 50, [qs[1].id]]);
  assert.equal((await finish(quiz, answers(0, 1))).data.passed, true); await finish(quiz, answers(1, 0)); await finish(text); const cert = (status: number, file = pdf) => boss.call(`${E}/acces/${mine.id}/attestation`, "POST", file, status);
  await cert(409); await finish(doc); await cert(409); await planner.call(`${E}/acces/${mine.id}/pratique`, "POST", { done: true }); await planner.call(`${E}/acces/${mine.id}/attestation`, "POST", pdf, 403); await cert(400, { name: "x.pdf", data: "AAAA" });
  await client.call(`${L}/${mine.id}/attestation`, "GET", undefined, 404); await cert(200); await other.call(`${L}/${mine.id}/attestation`, "GET", undefined, 404); await client.call(`${L}/${mine.id}/attestation`);
  const key = randomUUID(), ask = () => client.call(`${L}/${mine.id}/question`, "POST", { key, message: "Une question sur la leçon" }); assert.equal((await ask()).data.reference, (await ask()).data.reference); assert.ok((await client.call("/api/support/threads")).text.includes("Module test"));
  const learner = (await planner.call(E)).data.modules[0].learners[0]; assert.deepEqual([learner.done, learner.visits.length], [3, 1]);
  await planner.call(`${E}/acces/${mine.id}`, "POST", { revoked: true }); await client.call(`${L}/${mine.id}`, "GET", undefined, 404); await client.call(`${L}/lecons/${doc}/fichier`, "GET", undefined, 404); await client.call(`${L}/${mine.id}/attestation`);
  ok("Parcours : quiz corrigé et acquis conservé, attestation après leçons et pratique, question unique, accès suspendu");

  const [pupil] = [await account("apprenant")]; await planner.call(`${E}/modules/${m}/inscriptions`, "POST", { email: pupil.email }); const [hers] = (await pupil.call(L)).data.modules; await pupil.call(`${L}/${hers.id}`); await pupil.call(`${L}/${hers.id}/question`, "POST", { key: randomUUID(), message: "Une autre question" });
  const thread = (await db.select().from(S.supportThreads).where(eq(S.supportThreads.clientId, pupil.id)))[0].id; await act(thread, { action: { kind: "call", note: "Texte personnel" } }); await deleteOwnAccount(pupil.id, password);
  assert.equal((await db.select().from(S.elearningVisits).where(eq(S.elearningVisits.accessId, hers.id))).length, 0); assert.equal((await db.select().from(S.commercialActions).where(eq(S.commercialActions.threadId, thread)))[0].note, "");
  ok("Suppression de compte : notes de relance, connexions et attestation effacées");
  console.log("Suivi commercial et e-learning : tous les contrôles sont passés.");
} finally { server.close(); await db.$client.end(); }
process.exit(0);
