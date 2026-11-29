// Recette serveur du planning d'accueil : PostgreSQL jetable, identités synthétiques distinctes, aucun SMTP réel.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";
import express from "express";
import { createServer } from "node:http";
import { and, eq, isNull, sql } from "drizzle-orm";

if (!/^postgresql:\/\/maison_fixture@127\.0\.0\.1:\d+\/maison_support_fixture$/.test(process.env.DATABASE_URL ?? "")
    || process.env.NODE_ENV !== "test" || process.env.SUPPORT_MAIL_MODE !== "disabled" || process.env.SMTP_HOST) {
  throw new Error("Utiliser uniquement la base de test locale isolée.");
}
const { registerRoutes } = await import("../server/routes");
const { db } = await import("../server/db");
const S = await import("../shared/schema");
const { parisLocal } = await import("../shared/agenda");
const { drainSupportMail } = await import("../server/support/mail");
const app = express();
app.use(express.json());
const server = createServer(app);
await registerRoutes(server, app);
await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
const address = server.address();
assert.ok(address && typeof address === "object");
const origin = `http://127.0.0.1:${address.port}`;
const password = "FixtureUser-P27-NotReal";
const results: string[] = [];
const ok = (label: string) => { results.push(`OK  ${label}`); };

function browser(name: string) {
  let cookie = "";
  return async (path: string, method = "GET", body?: unknown, status = 200) => {
    const r = await fetch(origin + path, { method, headers: { cookie, "Content-Type": "application/json", "X-Site-Request": "1" },
      body: method === "GET" ? undefined : JSON.stringify(body ?? {}) });
    if (r.headers.has("set-cookie")) cookie = r.headers.get("set-cookie")!.split(";")[0];
    const text = await r.text();
    const data = text ? JSON.parse(text) : null;
    assert.equal(r.status, status, `[${name}] ${method} ${path}: ${data?.message || ""}`);
    return data;
  };
}
const visitor = browser("visiteur"), direction = browser("direction"), planner = browser("planning"), desk = browser("accueil");
const agent = browser("agent historique"), clientA = browser("client A"), clientB = browser("client B"), outsider = browser("autre client");
const person = (email: string, firstName = "Camille", lastName = "Fixture") => ({ firstName, lastName, email, phone: "0600000000", password });
const futureDate = (days: number) => parisLocal(new Date(Date.now() + days * 86_400_000)).slice(0, 10);
const slot = (days: number, start: string, end: string) => ({ start: `${futureDate(days)}T${start}`, end: `${futureDate(days)}T${end}` });
const resetLimits = () => db.delete(S.supportLimits);
const T = "/api/team/planning", D = "/api/team/agenda/dossiers", A = "/api/admin/agenda", P = "/api/agenda";
const mails: { to: string; subject: string; text: string }[] = [];
let failMail = false;
const transport: Parameters<typeof drainSupportMail>[0] = async mail => {
  if (failMail) throw Object.assign(new Error("rejet simulé"), { responseCode: 550 });
  mails.push(mail);
};
const drain = async () => { for (let i = 0; i < 4; i++) await drainSupportMail(transport, { origin: "https://example.invalid", team: "equipe@example.invalid" }); };

try {
  // ——— Identités et rôles ———
  const directionUser = await direction("/api/auth/register", "POST", person("direction@example.invalid", "Dora", "Direction"));
  await db.update(S.users).set({ role: "admin" }).where(eq(S.users.id, directionUser.id));
  await planner("/api/auth/register", "POST", person("planning@example.invalid", "Paul", "Planning"));
  await desk("/api/auth/register", "POST", person("accueil@example.invalid", "Alice", "Accueil"));
  await agent("/api/auth/register", "POST", person("agent@example.invalid", "Ange", "Agent"));
  await clientA("/api/auth/register", "POST", person("client-a@example.invalid", "Ambre", "Lefèvre"));
  await clientB("/api/auth/register", "POST", person("client-b@example.invalid", "Basile", "Martin"));
  await outsider("/api/auth/register", "POST", person("outsider@example.invalid", "Oscar", "Autre"));
  await desk(`${T}/me`, "GET", undefined, 403);
  await planner(`${T}/team/roles`, "POST", { email: "accueil@example.invalid", role: "accueil", verified: true }, 403);
  await direction(`${T}/team/roles`, "POST", { email: "planning@example.invalid", role: "planning", verified: true });
  await direction(`${T}/team/roles`, "POST", { email: "accueil@example.invalid", role: "accueil", verified: true });
  await direction("/api/team/support/agents", "POST", { email: "agent@example.invalid", verified: true });
  assert.equal((await direction(`${T}/me`)).role, "direction");
  assert.equal((await planner(`${T}/me`)).role, "planning");
  assert.equal((await desk(`${T}/me`)).role, "accueil");
  assert.equal((await agent(`${T}/me`)).role, "agent", "Un agent sans rôle explicite garde l’ancien périmètre");
  await agent(`${T}/board?from=${futureDate(1)}&days=7`, "GET", undefined, 403);
  await outsider(`${T}/board?from=${futureDate(1)}&days=7`, "GET", undefined, 403);
  ok("Rôles : direction (admin), planning et accueil explicites ; agent historique sans élargissement ; client refusé");

  // ——— Catalogue synthétique et règles de démonstration (fixtures isolées uniquement) ———
  const room = (name: string, slug: string) => ({ name, slug, description: "Fixture", surface: 20, capacity: "fixture", hourlyPrice: "20.00", halfDayPrice: "50.00", dayPrice: "80.00", equipment: [], usageTypes: [] });
  const [essentiel, atelier, sansRegles] = await db.insert(S.spaces).values([room("Espace Essentiel", "essentiel-fixture"), room("Atelier Lumière", "atelier-fixture"), room("Salon sans règles", "salon-fixture")]).returning();
  const rules = { capacity: 4, before: 15, after: 15, lead: 0, openings: Array.from({ length: 7 }, (_, day) => ({ day, start: "08:00", end: "20:00" })),
    rates: [{ formula: "hour", min: 60, max: 240 }], reason: "Règles de démonstration (fixture isolée)" };
  await desk(`${A}/rooms/${essentiel.id}`, "PUT", rules, 403);
  await planner(`${A}/rooms/${essentiel.id}`, "PUT", rules);
  await direction(`${A}/rooms/${atelier.id}`, "PUT", rules);
  const [training] = await db.insert(S.trainings).values({ title: "Extension de cils", slug: "cils-fixture", duration: "1 jour", description: "Fixture", audience: "Pros", price: "390.00",
    priceOptions: [{ label: "Standard", price: "390.00" }] }).returning();
  ok("Règles d’espace modifiables par planning et direction, refusées à l’accueil (403)");

  // ——— Demandes publiques : location, question sans date, intérêt ———
  const opening = (spaceId: number, at: ReturnType<typeof slot>) => ({ spaceId, slot: at, formula: "hour", guests: 2 });
  const rent = async (spaceId: number, at: ReturnType<typeof slot>, email: string, firstName = "Ambre", lastName = "Lefèvre") => {
    await resetLimits();
    const quote = await visitor(`${P}/rental/quote`, "POST", opening(spaceId, at));
    const receipt = await visitor(`${P}/rental`, "POST", { firstName, lastName, email, phone: "0600000000", ...opening(spaceId, at), quote: quote.fingerprint, key: randomUUID(), use: "Soin synthétique" });
    const [thread] = await db.select().from(S.supportThreads).where(eq(S.supportThreads.reference, receipt.reference));
    return thread.id;
  };
  const rentalA = await rent(essentiel.id, slot(10, "10:00", "12:00"), "client-a@example.invalid");
  await resetLimits();
  const question = await visitor("/api/contact", "POST", { key: randomUUID(), name: "Quentin Question", email: "client-b@example.invalid", category: "location", message: "Puis-je louer une cabine un samedi ?" });
  const interestQuote = await visitor(`${P}/training/quote`, "POST", { trainingId: training.id, sessionId: null, variant: "Standard" });
  await visitor(`${P}/training`, "POST", { firstName: "Iris", lastName: "Intérêt", email: "interest@example.invalid", phone: "0600000000", trainingId: training.id, sessionId: null,
    variant: "Standard", situation: "professional", funding: "personal", quote: interestQuote.fingerprint, key: randomUUID() });
  const overview1 = await direction(`${T}/overview`);
  assert.equal(overview1.kpis.toProcess.count, 3, "Location, question sans date et intérêt sont tous à traiter");
  const inbox = await direction("/api/team/support/search", "POST", { page: 0 });
  assert.equal(inbox.unreadThreads, 3, "Compteur = fils distincts avec message client non lu");
  const todo = await desk(`${T}/requests?view=todo`);
  assert.deepEqual(new Set(todo.rows.map((r: { kind: string }) => r.kind)), new Set(["rental", "question", "interest"]));
  assert.ok(todo.rows.every((r: { conversation: string; demande: string | null }) => r.conversation === "new"));
  const questionRow = todo.rows.find((r: { kind: string }) => r.kind === "question");
  assert.equal(questionRow.reference, question.reference);
  ok("Lot 0 · « À traiter · tous types » : location, intérêt et question sans date visibles ; compteur de fils non lus distincts (3)");

  // ——— Historique : forfait annulé et horaire inconnu ———
  const clientAUser = (await db.select().from(S.users).where(eq(S.users.email, "client-a@example.invalid")))[0];
  const [forfait] = await db.insert(S.bookings).values({ userId: clientAUser.id, spaceId: atelier.id, bookingType: "forfait_10h", status: "cancelled", amount: "200", date: null }).returning();
  await db.insert(S.forfaitSlots).values({ bookingId: forfait.id, spaceId: atelier.id, date: futureDate(12), startTime: "09:00", endTime: "11:00", hours: 2, status: "confirmed" });
  await db.insert(S.bookings).values({ userId: clientAUser.id, spaceId: sansRegles.id, bookingType: "half_day", status: "confirmed", amount: "50", date: new Date(`${futureDate(12)}T00:00:00Z`), startTime: null, endTime: null });
  const week = await direction(`${T}/board?from=${futureDate(10)}&days=7`);
  assert.ok(!week.entries.some((e: { kind: string; spaceId: number }) => e.spaceId === atelier.id && ["legacy", "history"].includes(e.kind)), "Forfait annulé : aucune occupation active");
  const legacyDay = week.entries.find((e: { kind: string; spaceId: number }) => e.kind === "legacy" && e.spaceId === sansRegles.id);
  assert.ok(legacyDay?.fullDay && /journée entière \(horaire inconnu\)/.test(legacyDay.label));
  const withHistory = await direction(`${T}/board?from=${futureDate(10)}&days=7&history=1`);
  const ghost = withHistory.entries.find((e: { kind: string; spaceId: number }) => e.kind === "history" && e.spaceId === atelier.id);
  assert.match(ghost.legacyStatus, /forfait annulé/);
  await planner(`${A}/rooms/${atelier.id}`, "GET");
  const quoteGhost = await visitor(`${P}/rental/quote`, "POST", opening(atelier.id, slot(12, "09:00", "11:00")));
  assert.ok(quoteGhost.fingerprint, "Le créneau du forfait annulé ne bloque pas la salle");
  assert.equal(week.rooms.find((r: { id: number }) => r.id === sansRegles.id).days[0].state, "unknown");
  assert.equal((await direction(`${T}/overview`)).missingRules.length, 1);
  ok("Lot 0 · Créneau « confirmé » d’un forfait annulé : visible en historique avec provenance, exclu des occupations ; horaire inconnu = journée entière libellée ; règles manquantes signalées");

  // ——— Confirmations concurrentes sur la même cabine ———
  const rentalB = await rent(essentiel.id, slot(10, "10:00", "12:00"), "client-b@example.invalid", "Basile", "Martin");
  await desk(`${D}/${rentalA}`, "PATCH", { status: "confirmed" }, 403);
  const race = await Promise.allSettled([direction(`${D}/${rentalA}`, "PATCH", { status: "confirmed", key: randomUUID() }), planner(`${D}/${rentalB}`, "PATCH", { status: "confirmed", key: randomUUID() })]);
  assert.equal(race.filter(r => r.status === "fulfilled").length, 1);
  const winner = race[0].status === "fulfilled" ? rentalA : rentalB;
  const loser = winner === rentalA ? rentalB : rentalA;
  assert.equal((await db.select().from(S.agendaOccupations).where(and(eq(S.agendaOccupations.spaceId, essentiel.id), isNull(S.agendaOccupations.releasedAt)))).length, 1);
  ok("Confirmations concurrentes sur la même cabine : une seule réussit (200/409), une seule occupation");
  // Par la suite, « ambre » désigne la réservation confirmée.
  const ambre = winner;

  // ——— Droits D5 : accueil confirme au prix catalogue seulement si la direction l'active ———
  await direction(`${T}/team/settings/accueil_confirm_catalog`, "PUT", { enabled: true, reason: "Hypothèse de recette D5" });
  const deskRental = await rent(essentiel.id, slot(13, "10:00", "11:00"), "desk@example.invalid", "Denis", "Desk");
  await desk(`${D}/${deskRental}`, "PATCH", { status: "confirmed", price: "10.00", priceReason: "remise" }, 403);
  await desk(`${D}/${deskRental}`, "PATCH", { status: "confirmed" });
  const deskNoRules = await rent(sansRegles.id, slot(14, "10:00", "11:00"), "desk2@example.invalid", "Dina", "Desk");
  await desk(`${D}/${deskNoRules}`, "PATCH", { status: "confirmed" }, 403);
  await direction(`${T}/team/settings/accueil_confirm_catalog`, "PUT", { enabled: false, reason: "Retour au comportement restrictif" });
  ok("D5 · Accueil : confirmation au prix catalogue avec règles validées seulement si activée ; montant manuel et espace sans règles refusés (403)");

  // ——— Montants filtrés pour l'accueil, y compris imbriqués ———
  const deskFiche = await desk(`${T}/fiche/${ambre}`);
  const deskJson = JSON.stringify([deskFiche, await desk(`${D}/${ambre}`), await desk(`${D}?kind=rental`), await desk(`${T}/reservations`), await desk(`${T}/board?from=${futureDate(10)}&days=7`)]);
  assert.ok(!deskJson.includes("40.00") && !deskJson.includes("20.00"), "Aucun montant pour l’accueil");
  assert.equal(deskFiche.dossier.amountsHidden, true);
  assert.ok((await planner(`${T}/fiche/${ambre}`)).dossier.validatedPrice === "40.00");
  assert.match((await desk(`${T}/board?from=${futureDate(10)}&days=7`)).entries.find((e: { threadId?: string }) => e.threadId === ambre).label, /^\S+ [A-Z]\.$/);
  ok("Montants masqués côté serveur pour l’accueil (fiche, dossier, liste, réservations, planning) ; prénom + initiale dans la grille");

  // ——— Déplacer : collision expliquée, ancienne réservation conservée, alternatives réelles ———
  const session = await direction(`${A}/sessions`, "POST", { trainingId: training.id, variant: "Standard", spaceId: essentiel.id, capacity: 6,
    slots: [slot(11, "13:30", "17:00"), slot(12, "13:30", "17:00")], deadline: null, location: "Vendeville (fixture)", status: "published", priceOverride: null, scheduleReason: "Règles fixture" });
  const ambreFiche = await planner(`${T}/fiche/${ambre}`);
  const target = { spaceId: essentiel.id, slot: slot(11, "14:00", "16:00") };
  const preview = await planner(`${T}/dossiers/${ambre}/move/preview`, "POST", target);
  assert.equal(preview.availability, "conflict");
  assert.match(preview.conflicts[0].explanation, /Espace Essentiel, .* 14:00–16:00 : chevauche la formation « Extension de cils » \(13:30–17:00\)/);
  assert.ok(preview.suggestions.length >= 1 && preview.suggestions.length <= 3);
  for (const s of preview.suggestions) {
    const check = await planner(`${T}/dossiers/${ambre}/move/preview`, "POST", { spaceId: s.spaceId, slot: { start: parisLocal(s.start), end: parisLocal(s.end) } });
    assert.equal(check.availability, "checked", `Suggestion réellement disponible : ${s.why}`);
  }
  await desk(`${T}/dossiers/${ambre}/move`, "POST", { ...target, mode: "now", clientMessage: "Nouvel horaire", agreement: { date: futureDate(0), channel: "phone", note: "Accord au téléphone" } }, 403);
  const collision = await planner(`${T}/dossiers/${ambre}/move`, "POST", { ...target, mode: "now", version: ambreFiche.dossier.version, clientMessage: "Nouvel horaire",
    internalReason: "Demande cliente", agreement: { date: futureDate(0), channel: "phone", note: "Accord au téléphone" } }, 409);
  assert.match(collision.message, /chevauche la formation/);
  assert.ok(collision.suggestions.length >= 1);
  const kept = await db.select().from(S.agendaOccupations).where(and(eq(S.agendaOccupations.threadId, ambre), isNull(S.agendaOccupations.releasedAt)));
  assert.equal(kept.length, 1); assert.equal(kept[0].spaceId, essentiel.id);
  ok("Déplacer : collision expliquée (formation, horaires), ancienne réservation intacte, 1 à 3 alternatives vérifiées disponibles ; accueil refusé (403)");

  // ——— Déplacement entre salles, atomique et idempotent ———
  const toAtelier = { spaceId: atelier.id, slot: slot(11, "14:00", "16:00") };
  const moveKey = randomUUID();
  const move = { ...toAtelier, mode: "now", key: moveKey, version: ambreFiche.dossier.version, clientMessage: "Votre réservation est déplacée à l’Atelier Lumière.",
    internalReason: "Formation dans l’Essentiel", agreement: { date: futureDate(0), channel: "phone", note: "Accord oral du client" } };
  const moved = await Promise.all([planner(`${T}/dossiers/${ambre}/move`, "POST", move), planner(`${T}/dossiers/${ambre}/move`, "POST", move)]);
  assert.ok(moved.some(m => m.replay) && moved.some(m => !m.replay));
  const after = await db.select().from(S.agendaOccupations).where(and(eq(S.agendaOccupations.threadId, ambre), isNull(S.agendaOccupations.releasedAt)));
  assert.equal(after.length, 1); assert.equal(after[0].spaceId, atelier.id);
  assert.equal((await db.select().from(S.agendaEvents).where(and(eq(S.agendaEvents.threadId, ambre), eq(S.agendaEvents.field, "slot")))).length, 1);
  const boardAfter = await planner(`${T}/board?from=${futureDate(10)}&days=7`);
  assert.ok(boardAfter.entries.some((e: { threadId?: string; spaceId: number; kind: string }) => e.threadId === ambre && e.spaceId === atelier.id && e.kind === "rental"));
  assert.ok(!boardAfter.entries.some((e: { threadId?: string; spaceId: number }) => e.threadId === ambre && e.spaceId === essentiel.id));
  await planner(`${T}/dossiers/${ambre}/move`, "POST", { ...move, key: randomUUID(), slot: slot(11, "17:00", "19:00") }, 409);
  ok("Déplacement entre salles : échange atomique, rejoué deux fois en parallèle = 1 événement ; planning à jour ; fiche périmée refusée (409)");

  // ——— Proposer un déplacement : ancien lien, acceptation, conflit durable ———
  await clientA("/api/support/claim", "POST", { reference: "MB-0000000000000000", code: "x".repeat(43) }, 400);
  const linkThread = async (threadId: string, user: string) => {
    const [u] = await db.select().from(S.users).where(eq(S.users.email, user));
    await db.update(S.supportThreads).set({ clientId: u.id }).where(eq(S.supportThreads.id, threadId));
  };
  await linkThread(ambre, winner === rentalA ? "client-a@example.invalid" : "client-b@example.invalid");
  const owner = winner === rentalA ? clientA : clientB;
  const other = winner === rentalA ? clientB : clientA;
  const v1 = (await planner(`${T}/fiche/${ambre}`)).dossier.version;
  await desk(`${T}/dossiers/${ambre}/move`, "POST", { spaceId: atelier.id, slot: slot(15, "10:00", "12:00"), mode: "propose", version: v1, clientMessage: "Pouvons-nous décaler au jour 15 ?" });
  const firstLink = (await owner(`${P}/my/${ambre}`)).events.find((e: { field: string; to: string }) => e.field === "reschedule" && e.to === "proposed").id;
  const v2 = (await planner(`${T}/fiche/${ambre}`)).dossier.version;
  await planner(`${T}/dossiers/${ambre}/move`, "POST", { spaceId: atelier.id, slot: slot(16, "10:00", "12:00"), mode: "propose", version: v2, clientMessage: "Ou plutôt au jour 16 ?" });
  const proposalBoard = await planner(`${T}/board?from=${futureDate(16)}&days=1`);
  assert.ok(proposalBoard.entries.some((e: { kind: string; proposalKind: string; threadId: string }) => e.kind === "proposal" && e.proposalKind === "move" && e.threadId === ambre));
  assert.equal((await db.select().from(S.agendaOccupations).where(and(eq(S.agendaOccupations.threadId, ambre), isNull(S.agendaOccupations.releasedAt))))[0].startsAt.toISOString().slice(0, 10) <= futureDate(12), true);
  await owner(`${P}/my/${ambre}/proposal`, "POST", { version: String(firstLink), accept: true }, 409);
  await other(`${P}/my/${ambre}/proposal`, "POST", { version: String(firstLink), accept: true }, 404);
  // Le créneau proposé est pris par une autre réservation avant l'acceptation.
  const thief = await rent(atelier.id, slot(16, "10:00", "12:00"), "thief@example.invalid", "Théo", "Rival");
  await direction(`${D}/${thief}`, "PATCH", { status: "confirmed" });
  const link = (await owner(`${P}/my/${ambre}`)).events.find((e: { field: string; to: string }) => e.field === "reschedule" && e.to === "proposed").id;
  const refused = await owner(`${P}/my/${ambre}/proposal`, "POST", { version: String(link), accept: true }, 409);
  assert.match(refused.message, /réservation actuelle est conservée/);
  const [afterConflict] = await db.select().from(S.agendaDossiers).where(eq(S.agendaDossiers.threadId, ambre));
  assert.equal(afterConflict.status, "confirmed"); assert.equal(afterConflict.proposal, null);
  assert.equal((await db.select().from(S.agendaOccupations).where(and(eq(S.agendaOccupations.threadId, ambre), isNull(S.agendaOccupations.releasedAt))))[0].spaceId, atelier.id);
  assert.ok((await planner(`${T}/overview`)).alerts.some((a: { kind: string; threadId: string }) => a.kind === "move_conflict" && a.threadId === ambre));
  // Nouvelle proposition, acceptée depuis la session du client.
  const v3 = (await planner(`${T}/fiche/${ambre}`)).dossier.version;
  await planner(`${T}/dossiers/${ambre}/move`, "POST", { spaceId: atelier.id, slot: slot(17, "10:00", "12:00"), mode: "propose", version: v3, clientMessage: "Jour 17 à 10 h ?" });
  const link2 = (await owner(`${P}/my/${ambre}`)).events.find((e: { field: string; to: string }) => e.field === "reschedule" && e.to === "proposed").id;
  await owner(`${P}/my/${ambre}/proposal`, "POST", { version: String(link2), accept: true });
  const accepted = await db.select().from(S.agendaOccupations).where(and(eq(S.agendaOccupations.threadId, ambre), isNull(S.agendaOccupations.releasedAt)));
  assert.equal(accepted.length, 1); assert.equal(parisLocal(accepted[0].startsAt), `${futureDate(17)}T10:00`);
  ok("Proposer un déplacement : réservation actuelle conservée, proposition non bloquante, ancien lien refusé (409), autre client 404, conflit à l’acceptation = 409 + réservation gardée + alerte durable, acceptation valide = échange");

  // ——— Proposition initiale devenue impossible (C6) et proposition rejouée (C7) ———
  await linkThread(loser, loser === rentalA ? "client-a@example.invalid" : "client-b@example.invalid");
  const loserClient = loser === rentalA ? clientA : clientB;
  const proposal = { status: "proposed", reason: "Ce créneau vous convient-il ?", proposal: slot(18, "10:00", "12:00") };
  const pKey = randomUUID();
  await Promise.all([planner(`${D}/${loser}`, "PATCH", { ...proposal, key: pKey }), planner(`${D}/${loser}`, "PATCH", { ...proposal, key: pKey })]);
  await planner(`${D}/${loser}`, "PATCH", proposal);
  const proposalEvents = await db.select().from(S.agendaEvents).where(and(eq(S.agendaEvents.threadId, loser), eq(S.agendaEvents.to, "proposed")));
  assert.equal(proposalEvents.length, 1, "Proposition identique rejouée : un seul événement");
  const proposalMails = await db.select().from(S.supportMail).where(and(eq(S.supportMail.threadId, loser), eq(S.supportMail.kind, "status")));
  assert.equal(proposalMails.length, 1, "… et un seul e-mail");
  const taker = await rent(essentiel.id, slot(18, "10:00", "12:00"), "taker@example.invalid", "Tina", "Prise");
  await direction(`${D}/${taker}`, "PATCH", { status: "confirmed" });
  await loserClient(`${P}/my/${loser}/proposal`, "POST", { version: String(proposalEvents[0].id), accept: true }, 409);
  const [backToReview] = await db.select().from(S.agendaDossiers).where(eq(S.agendaDossiers.threadId, loser));
  assert.equal(backToReview.status, "review");
  assert.equal((await db.select().from(S.agendaOccupations).where(and(eq(S.agendaOccupations.threadId, taker), isNull(S.agendaOccupations.releasedAt)))).length, 1);
  assert.ok((await desk(`${T}/overview`)).alerts.some((a: { kind: string; threadId: string }) => a.kind === "proposal_conflict" && a.threadId === loser));
  ok("C6 · Proposition initiale acceptée après prise du créneau : 409, créneau de l’autre dossier conservé, dossier remis « En étude » de façon persistante, alerte équipe ; C7 · proposition rejouée = 1 événement, 1 e-mail");

  // ——— Annuler : motif interne jamais exposé, double clic, échec d'e-mail ———
  await drain();
  mails.length = 0;
  await desk(`${D}/${ambre}`, "PATCH", { status: "cancelled", reason: "Annulation", internalReason: "x" }, 403);
  const secret = "Fermeture technique cabine 2 — note interne";
  const cancelKey = randomUUID();
  const vCancel = (await planner(`${T}/fiche/${ambre}`)).dossier.version;
  const cancel = { status: "cancelled", key: cancelKey, version: vCancel, reason: "Nous devons annuler votre réservation. Toutes nos excuses.", internalReason: secret };
  failMail = true;
  await Promise.all([planner(`${D}/${ambre}`, "PATCH", cancel), planner(`${D}/${ambre}`, "PATCH", cancel)]);
  assert.equal((await db.select().from(S.agendaEvents).where(and(eq(S.agendaEvents.threadId, ambre), eq(S.agendaEvents.to, "cancelled")))).length, 1);
  assert.equal((await db.select().from(S.agendaOccupations).where(and(eq(S.agendaOccupations.threadId, ambre), isNull(S.agendaOccupations.releasedAt)))).length, 0);
  await drain();
  const [failed] = await db.select().from(S.supportMail).where(and(eq(S.supportMail.threadId, ambre), eq(S.supportMail.status, "failed")));
  assert.ok(failed, "Échec d’e-mail visible");
  assert.equal((await db.select().from(S.agendaDossiers).where(eq(S.agendaDossiers.threadId, ambre)))[0].status, "cancelled", "Décision acquise malgré l’échec");
  failMail = false;
  // La route de relance exige un SMTP configuré ; on appelle la même fonction (retrySupportMail) sans SMTP réel.
  const { retrySupportMail } = await import("../server/support/mail");
  await retrySupportMail(failed.id, directionUser.id);
  await assert.rejects(retrySupportMail(failed.id, directionUser.id), /échec est confirmé/);
  await drain();
  assert.equal(mails.filter(m => m.subject.includes("changé de statut")).length, 1, "Relance contrôlée : un seul envoi");
  const clientView = JSON.stringify([await owner(`${P}/my/${ambre}`), await owner(`/api/support/threads/${ambre}`), mails]);
  assert.ok(!clientView.includes(secret), "Motif interne absent de l’API client et des e-mails");
  assert.ok(JSON.stringify(await planner(`${T}/fiche/${ambre}`)).includes(secret), "Motif interne visible par l’équipe");
  const publicCalendar = JSON.stringify(await visitor(`${P}/calendar?upcoming=1`));
  assert.ok(!/Lefèvre|Martin|Ambre|Basile/.test(publicCalendar), "Calendrier public sans identité de location");
  ok("Annuler : accueil refusé (403), double clic = 1 événement, salle libérée ; échec d’e-mail → décision acquise, relance unique ; motif interne absent de l’API client, des e-mails et du calendrier public");

  // ——— D3 : exception tarifaire datée et tracée ———
  const priced = await rent(atelier.id, slot(19, "10:00", "12:00"), "price@example.invalid", "Prisca", "Prix");
  await planner(`${D}/${priced}`, "PATCH", { status: "confirmed", price: "35.00", priceReason: "Geste commercial", agreement: { date: futureDate(0), channel: "phone", note: "Accord du client au téléphone" } }, 409);
  await direction(`${T}/team/settings/price_exception_agreement`, "PUT", { enabled: true, reason: "Hypothèse de recette D3" });
  await planner(`${D}/${priced}`, "PATCH", { status: "confirmed", price: "35.00", priceReason: "Geste commercial" }, 409);
  await planner(`${D}/${priced}`, "PATCH", { status: "confirmed", price: "35.00", priceReason: "Geste commercial", agreement: { date: futureDate(0), channel: "phone", note: "Accord du client au téléphone" } });
  const [d3] = await db.select().from(S.agendaEvents).where(and(eq(S.agendaEvents.threadId, priced), eq(S.agendaEvents.to, "confirmed")));
  assert.equal((d3.data as { agreement: { channel: string } }).agreement.channel, "phone");
  await direction(`${T}/team/settings/price_exception_agreement`, "PUT", { enabled: false, reason: "Retour au comportement restrictif" });
  ok("D3 · Montant différent : refusé par défaut (409) ; activé, exige un accord daté, tracé dans l’historique");

  // ——— Question → location, intérêt → session, saisie téléphone, prise en charge ———
  const qThread = (await db.select().from(S.supportThreads).where(eq(S.supportThreads.reference, question.reference)))[0];
  await agent(`${T}/threads/${qThread.id}/take`, "POST", {}, 403);
  await desk(`${T}/threads/${qThread.id}/take`, "POST", {});
  await planner(`${T}/threads/${qThread.id}/take`, "POST", {}, 409);
  await planner(`/api/team/support/threads/${qThread.id}`, "PATCH", { assigneeId: null });
  await desk(`/api/team/support/threads/${qThread.id}`, "PATCH", { assigneeId: (await db.select().from(S.users).where(eq(S.users.email, "planning@example.invalid")))[0].id }, 403);
  const convertKey = randomUUID();
  const conversion = { key: convertKey, spaceId: essentiel.id, slot: slot(20, "10:00", "12:00"), formula: "hour", guests: 1, use: "Location demandée par message" };
  await Promise.all([desk(`${T}/threads/${qThread.id}/convert`, "POST", conversion), desk(`${T}/threads/${qThread.id}/convert`, "POST", conversion)]);
  const [converted] = await db.select().from(S.supportThreads).where(eq(S.supportThreads.id, qThread.id));
  assert.equal(converted.reference, question.reference); assert.equal(converted.kind, "space_request");
  assert.equal((await db.select().from(S.agendaOccupations).where(eq(S.agendaOccupations.threadId, qThread.id))).length, 0);
  assert.equal((await db.select().from(S.supportMessages).where(eq(S.supportMessages.threadId, qThread.id))).length, 1, "Conversation conservée");
  const interestRow = (await direction(`${T}/requests?view=todo&type=interest`)).rows[0];
  await desk(`${T}/dossiers/${interestRow.threadId}/attach`, "POST", { key: randomUUID(), sessionId: session.id });
  const [attached] = await db.select().from(S.agendaDossiers).where(eq(S.agendaDossiers.threadId, interestRow.threadId));
  assert.equal(attached.kind, "training"); assert.equal(attached.sessionId, session.id);
  const phone = await desk(`${T}/requests`, "POST", { key: randomUUID(), kind: "rental", channel: "phone", firstName: "Téléphone", lastName: "Fixture", email: "phone@example.invalid",
    phone: "0600000001", note: "Appel du matin, souhaite une cabine", spaceId: essentiel.id, slot: slot(21, "10:00", "11:00"), formula: "hour", guests: 1, use: "Soin" });
  const [phoneMsg] = await db.select().from(S.supportMessages).where(eq(S.supportMessages.threadId, phone.threadId));
  assert.equal(phoneMsg.author, "note");
  assert.equal((await db.select().from(S.agendaDossiers).where(eq(S.agendaDossiers.threadId, phone.threadId)))[0].status, "received");
  ok("Prise pour soi (accueil) puis 409 pour un second preneur ; attribution réservée ; question → location sur le même fil (même référence, conversation conservée, aucune occupation, rejouée sans doublon) ; intérêt → session ; saisie téléphone à l’état « Reçue »");

  // ——— Session déplacée : inscrits présentés, une notification par inscrit et par décision ———
  const impact = await planner(`${T}/sessions/${session.id}/impact`);
  assert.equal(impact.count, 1);
  const before = (await db.select({ n: sql<number>`count(*)::int` }).from(S.supportNotifications).where(eq(S.supportNotifications.threadId, interestRow.threadId)))[0].n;
  await planner(`${A}/sessions/${session.id}`, "PATCH", { trainingId: training.id, variant: "Standard", spaceId: essentiel.id, capacity: 6,
    slots: [slot(22, "13:30", "17:00")], deadline: null, location: "Vendeville (fixture)", status: "published", priceOverride: null, scheduleReason: "Règles fixture" });
  const afterSession = (await db.select({ n: sql<number>`count(*)::int` }).from(S.supportNotifications).where(and(eq(S.supportNotifications.threadId, interestRow.threadId), eq(S.supportNotifications.audience, "client"))))[0].n;
  assert.equal(afterSession - (before - 1 >= 0 ? before - 1 : 0) >= 1, true);
  const sessionMails = await db.select().from(S.supportMail).where(and(eq(S.supportMail.threadId, interestRow.threadId), sql`${S.supportMail.eventKey} like 'agenda-mail:session:%'`));
  assert.equal(sessionMails.length, 1);
  ok("Session déplacée : inscrits présentés avant validation ; une seule notification logique par inscrit et par décision");

  // ——— Portées 403/404, recherche historique, mois, Europe/Paris ———
  await agent(`${T}/fiche/${phone.threadId}`, "GET", undefined, 404);
  await agent(`${D}/${phone.threadId}`, "GET", undefined, 404);
  await outsider(`${P}/my/${phone.threadId}`, "GET", undefined, 404);
  await desk(`${A}/blocks`, "POST", { spaceId: essentiel.id, type: "block", slot: slot(23, "10:00", "11:00"), reason: "Test" }, 403);
  await db.insert(S.contactMessages).values({ name: "Ancienne Cliente", email: "ancien@example.invalid", subject: "Ancien message", message: "Bonjour, ancien message de test" });
  const found = await desk(`${T}/search?q=ancien`);
  assert.equal(found.legacyMessages[0].provenance, "Ancien message (avant mai 2026)");
  const legacyFound = await planner(`${T}/search?q=Lefèvre`);
  assert.ok(legacyFound.legacyBookings.some((b: { provenance: string }) => b.provenance === "Ancienne réservation"));
  const month = await desk(`${T}/summary?month=${futureDate(10).slice(0, 7)}`);
  assert.ok(month.days.length === 35 || month.days.length === 42);
  assert.ok(!/Lefèvre|Martin|Ambre|Basile|example\.invalid/.test(JSON.stringify(month)), "Mois : aucune donnée nominative");
  await desk(`${T}/board?from=${futureDate(1)}&days=9`, "GET", undefined, 400);
  const dst = await desk(`${T}/board?from=2027-03-28&days=1`);
  assert.equal(dst.days[0].hours, 23); assert.match(dst.days[0].dst, /23 h/);
  await visitor(`${P}/rental/quote`, "POST", { spaceId: essentiel.id, slot: { start: "2027-03-28T02:30", end: "2027-03-28T03:30" }, formula: "hour", guests: 1 }, 400);
  await visitor(`${P}/rental/quote`, "POST", { spaceId: essentiel.id, slot: { start: "2027-10-31T02:30", end: "2027-10-31T03:30" }, formula: "hour", guests: 1 }, 400);
  ok("Portées : agent historique 404 hors attribution, autre client 404, blocage refusé à l’accueil (403) ; recherche historique avec provenance (D9) ; mois sur 5–6 semaines sans nom ; borne 8 jours ; journée de 23 h signalée ; heures inexistantes/ambiguës refusées (400)");

  // ——— Compteurs sur fixtures mixtes ———
  const finalOverview = await direction(`${T}/overview`);
  const pending = await db.select({ n: sql<number>`count(*)::int` }).from(S.agendaDossiers).where(sql`${S.agendaDossiers.status} in ('received','review','incomplete')`);
  const openQuestions = (await db.select({ n: sql<number>`count(*)::int` }).from(S.supportThreads)
    .where(sql`${S.supportThreads.kind} = 'question' and ${S.supportThreads.status} in ('new','active') and not exists (select 1 from agenda_dossiers d where d.thread_id = ${S.supportThreads.id})`))[0].n;
  assert.equal(finalOverview.kpis.toProcess.count, pending[0].n + openQuestions);
  assert.ok(!finalOverview.arrivals.some((a: { kind: string }) => a.kind === "history"));

  // ——— Horaires d'ouverture et prochaines arrivées, heure de référence maîtrisée (hiver, UTC+1) ———
  const [horloge] = await db.insert(S.spaces).values(room("Studio horloge", "horloge-fixture")).returning();
  await planner(`${A}/rooms/${horloge.id}`, "PUT", { ...rules, openings: [{ day: 2, start: "14:00", end: "20:00" }, { day: 2, start: "08:00", end: "12:00" }, { day: 3, start: "08:00", end: "20:00" }] });
  const hours = await desk(`${T}/board?from=2031-01-14&days=6&space=${horloge.id}`);
  assert.deepEqual(hours.rooms[0].days[0], { date: "2031-01-14", state: "open", ranges: [{ start: "08:00", end: "12:00" }, { start: "14:00", end: "20:00" }] }, "Plusieurs plages, triées, telles que configurées");
  assert.deepEqual(hours.rooms[0].days[1].ranges, [{ start: "08:00", end: "20:00" }]);
  assert.equal(hours.rooms[0].days[5].state, "closed", "Dimanche sans plage : fermé");
  const { overview } = await import("../server/planning/board");
  const { getActor } = await import("../server/support/service");
  const at = (iso: string, minutes = 60) => ({ startsAt: new Date(iso), endsAt: new Date(Date.parse(iso) + minutes * 60_000) });
  // Insertion volontairement désordonnée ; instants UTC, Paris = UTC+1 en janvier.
  const arrivalsFixture = [
    ["2031-01-16T08:00:00Z", "jeudi 09:00"], ["2031-01-14T22:30:00Z", "mardi 23:30 (reste aujourd’hui)"], ["2031-01-14T07:00:00Z", "mardi 08:00 (passée)"],
    ["2031-01-20T08:00:00Z", "lundi 09:00 (7e, hors liste)"], ["2031-01-14T23:30:00Z", "mercredi 00:30 Paris, mardi en UTC"], ["2031-01-14T13:00:00Z", "mardi 14:00"],
    ["2031-01-18T08:00:00Z", "samedi 09:00"], ["2031-01-17T08:00:00Z", "vendredi 09:00"],
  ] as const;
  await db.insert(S.agendaOccupations).values(arrivalsFixture.map(([iso, note]) => ({ id: randomUUID(), spaceId: horloge.id, type: "rental" as const, ...at(iso), note })));
  const controlled = await overview((await getActor(directionUser.id, true))!, new Date("2031-01-14T10:00:00Z"));
  assert.equal(controlled.today, "2031-01-14");
  assert.deepEqual(controlled.next.map((e: { start: string }) => e.start),
    ["2031-01-14T13:00:00.000Z", "2031-01-14T22:30:00.000Z", "2031-01-14T23:30:00.000Z", "2031-01-16T08:00:00.000Z", "2031-01-17T08:00:00.000Z", "2031-01-18T08:00:00.000Z"],
    "Ordre chronologique, arrivées restantes du jour en tête, arrivée passée exclue, six au plus");
  assert.deepEqual(controlled.next.map((e: { day: string }) => e.day), ["2031-01-14", "2031-01-14", "2031-01-15", "2031-01-16", "2031-01-17", "2031-01-18"], "Jour calculé en heure de Paris");
  assert.equal(controlled.kpis.arrivalsToday.count, 3, "Arrivées du jour : 08:00, 14:00 et 23:30 (00:30 appartient au lendemain)");
  const later = await overview((await getActor(directionUser.id, true))!, new Date("2031-01-14T22:45:00Z"));
  assert.equal(later.next[0].start, "2031-01-14T23:30:00.000Z", "À 23:45, l’arrivée de 00:30 vient en premier");
  ok("Ouverture : plages multiples triées, jour fermé ; prochaines arrivées chronologiques à heure maîtrisée (restantes du jour, passée exclue, jour en heure de Paris, six au plus)");
  await writeFile(`${process.env.MAISON_FIXTURE_DIR ?? "/tmp"}/planning-results.txt`, results.join("\n") + "\n");
  console.log(results.join("\n"));
  console.log(`Planning vérifié : ${results.length} groupes de contrôles conformes.`);
} finally {
  await new Promise<void>(resolve => server.close(() => resolve()));
  await db.$client.end();
}
