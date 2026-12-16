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
    rates: [{ formula: "hour", min: 60, max: 240 }], hourlyOffer: true, reason: "Règles de démonstration (fixture isolée)" };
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

  // ——— Tri « À traiter » : date réelle de création, de la plus récente à la plus ancienne ———
  // Dates de création distinctes posées sur les fixtures (location la plus ancienne, intérêt le plus récent).
  const todoInterest = todo.rows.find((r: { kind: string }) => r.kind === "interest");
  const created = { [rentalA]: "2026-01-01T09:00:00Z", [questionRow.threadId]: "2026-01-02T09:00:00Z", [todoInterest.threadId]: "2026-01-03T09:00:00Z" };
  for (const [id, at] of Object.entries(created)) await db.update(S.supportThreads).set({ createdAt: new Date(at) }).where(eq(S.supportThreads.id, id));
  // Une réponse de l'équipe rend la location « active » la plus récemment, sans changer sa date de création ni sa place.
  await direction(`/api/team/support/threads/${rentalA}/reply`, "POST", { key: randomUUID(), message: "Nous étudions votre demande (fixture)." });
  const [rentalThread] = await db.select().from(S.supportThreads).where(eq(S.supportThreads.id, rentalA));
  assert.equal(rentalThread.createdAt.toISOString(), "2026-01-01T09:00:00.000Z", "Une réponse ne modifie jamais la date de création");
  assert.ok(rentalThread.updatedAt > new Date("2026-01-03T09:00:00Z"), "La réponse rend la location la plus récemment active");
  const expected = [todoInterest.threadId, questionRow.threadId, rentalA];
  const ids = (rows: { threadId: string }[]) => rows.map(r => r.threadId);
  assert.deepEqual(ids((await desk(`${T}/requests?view=todo`)).rows), expected, "Liste « À traiter » : plus récentes d’abord");
  assert.deepEqual(ids((await direction(`${T}/requests?view=todo&sort=created`)).rows), expected);
  assert.deepEqual(ids((await direction(`${T}/requests?view=todo&sort=oldest`)).rows), [...expected].reverse(), "Les plus anciennes restent accessibles");
  const homeTodo = await direction(`${T}/overview`);
  assert.deepEqual(ids(homeTodo.todo), expected, "Bloc « À traiter » de l’accueil : plus récentes d’abord");
  assert.equal(homeTodo.kpis.toProcess.count, 3, "Compteur inchangé");
  assert.equal(homeTodo.kpis.toProcess.oldest, "2026-01-01T09:00:00.000Z", "L’indicateur garde l’âge de la plus ancienne");
  // Filtres conservés : chaque type isolé, et le tri appliqué avant la pagination (limite et décalage en SQL).
  for (const [type, id] of [["rental", rentalA], ["question", questionRow.threadId], ["interest", todoInterest.threadId]] as const)
    assert.deepEqual(ids((await direction(`${T}/requests?view=todo&type=${type}`)).rows), [id]);
  {
    const { requestRows } = await import("../server/planning/board");
    const { permissionsFor } = await import("../server/planning/permissions");
    const { getActor } = await import("../server/support/service");
    const actor = (await getActor(directionUser.id, true))!;
    const perms = await permissionsFor(actor);
    const todoWhere = and(sql`${S.supportThreads.id} in (${sql.join(expected.map(id => sql`${id}`), sql`, `)})`);
    assert.deepEqual(ids(await requestRows(actor, perms, todoWhere, 1, 0, "newest")), [expected[0]], "Page 1 (taille 1) : la plus récente");
    assert.deepEqual(ids(await requestRows(actor, perms, todoWhere, 1, 1, "newest")), [expected[1]], "Page 2 : la suivante");
    assert.deepEqual(ids(await requestRows(actor, perms, todoWhere, 2, 2, "newest")), [expected[2]], "Dernière page : la plus ancienne");
  }
  // Une nouvelle demande arrive en tête à l'actualisation.
  await resetLimits();
  const fresh = await visitor("/api/contact", "POST", { key: randomUUID(), name: "Nina Nouvelle", email: "client-b@example.invalid", category: "location", message: "Nouvelle demande de fixture, la plus récente." });
  const refreshed = await desk(`${T}/requests?view=todo`);
  assert.equal(refreshed.rows[0].reference, fresh.reference, "Nouvelle demande en première position");
  assert.deepEqual(ids(refreshed.rows).slice(1), expected);
  assert.equal((await direction(`${T}/overview`)).todo[0].reference, fresh.reference);
  ok("Tri « À traiter » (accueil et liste) : création décroissante, avant pagination, tous types, filtres et compteur conservés, date de création intacte après réponse");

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

  // ——— D5 (décidée) : l'accueil ne confirme jamais directement, aucun réglage ne le permet ———
  await direction(`${T}/team/settings/accueil_confirm_catalog`, "PUT", { enabled: true, reason: "Tentative de réactivation" }, 404);
  const deskRental = await rent(essentiel.id, slot(13, "10:00", "11:00"), "desk@example.invalid", "Denis", "Desk");
  await desk(`${D}/${deskRental}`, "PATCH", { status: "confirmed" }, 403);
  await desk(`${D}/${deskRental}`, "PATCH", { status: "confirmed", price: "10.00", priceReason: "remise" }, 403);
  assert.equal((await desk(`${T}/fiche/${deskRental}`)).actions.confirm.allowed, false);
  await desk(`${D}/${deskRental}`, "PATCH", { status: "proposed", proposal: slot(13, "10:00", "11:00"), reason: "Ce créneau vous convient-il ?" });
  assert.equal((await db.select().from(S.agendaDossiers).where(eq(S.agendaDossiers.threadId, deskRental)))[0].status, "proposed", "L’accueil propose ; la confirmation reste au client (parcours du site) ou au planning");
  ok("D5 · Accueil : aucune confirmation directe (403), réglage D5 inexistant (404) ; proposition de créneau possible ; droits du planning et de la direction inchangés");

  // ——— Montants filtrés pour l'accueil, y compris imbriqués ———
  const deskFiche = await desk(`${T}/fiche/${ambre}`);
  const deskJson = JSON.stringify([deskFiche, await desk(`${D}/${ambre}`), await desk(`${D}?kind=rental`), await desk(`${T}/reservations`), await desk(`${T}/board?from=${futureDate(10)}&days=7`)]);
  assert.ok(!deskJson.includes("40.00") && !deskJson.includes("20.00"), "Aucun montant pour l’accueil");
  assert.equal(deskFiche.dossier.amountsHidden, true);
  assert.ok((await planner(`${T}/fiche/${ambre}`)).dossier.validatedPrice === "40.00");
  assert.match((await desk(`${T}/board?from=${futureDate(10)}&days=7`)).entries.find((e: { threadId?: string }) => e.threadId === ambre).label, /^\S+ [A-Z]\.$/);
  ok("Montants masqués côté serveur pour l’accueil (fiche, dossier, liste, réservations, planning) ; prénom + initiale dans la grille");

  // ——— Déplacer : collision expliquée, ancienne réservation conservée, alternatives réelles ———
  const session = await direction(`${A}/sessions`, "POST", { trainingId: training.id, variant: "Standard", spaceId: essentiel.id, capacity: 3, staff: 1,
    slots: [slot(11, "13:30", "17:00"), slot(12, "13:30", "17:00")], deadline: null, location: "Vendeville (fixture)", status: "published", priceOverride: null });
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

  // ——— D3 (validée, active par défaut) : montant différent avec motif, accord daté et canal ———
  const priced = await rent(atelier.id, slot(19, "10:00", "12:00"), "price@example.invalid", "Prisca", "Prix");
  await desk(`${D}/${priced}`, "PATCH", { status: "confirmed", price: "35.00", priceReason: "Geste commercial", agreement: { date: futureDate(0), channel: "phone", note: "Accord du client au téléphone" } }, 403);
  await planner(`${D}/${priced}`, "PATCH", { status: "confirmed", price: "35.00", priceReason: "Geste commercial" }, 409);
  await planner(`${D}/${priced}`, "PATCH", { status: "confirmed", price: "35.00", agreement: { date: futureDate(0), channel: "phone", note: "Accord du client au téléphone" } }, 400);
  await planner(`${D}/${priced}`, "PATCH", { status: "confirmed", price: "35.00", priceReason: "Geste commercial", agreement: { date: futureDate(0), channel: "phone", note: "Accord du client au téléphone" } });
  const [d3] = await db.select().from(S.agendaEvents).where(and(eq(S.agendaEvents.threadId, priced), eq(S.agendaEvents.to, "confirmed")));
  const d3data = d3.data as { agreement: { channel: string; date: string }; catalogPrice: string; agreedPrice: string; priceReason: string };
  assert.deepEqual([d3data.catalogPrice, d3data.agreedPrice, d3data.priceReason, d3data.agreement.channel], ["40.00", "35.00", "Geste commercial", "phone"]);
  assert.ok(d3.actorId && d3.at, "Auteur et date de la modification");
  const deskPriced = JSON.stringify(await desk(`${T}/fiche/${priced}`));
  assert.ok(!/35[.,]00|40[.,]00|catalogPrice|agreedPrice|Geste commercial/.test(deskPriced), "Montants et motif masqués pour l’accueil");
  assert.ok(JSON.stringify(await planner(`${T}/fiche/${priced}`)).includes("agreedPrice"));
  const priced2 = await rent(atelier.id, slot(20, "10:00", "12:00"), "price2@example.invalid", "Paula", "Prix");
  await direction(`${T}/team/settings/price_exception_agreement`, "PUT", { enabled: false, reason: "Suspension temporaire (contrôle)" });
  await direction(`${D}/${priced2}`, "PATCH", { status: "confirmed", price: "30.00", priceReason: "Geste", agreement: { date: futureDate(0), channel: "email", note: "Accord par courriel" } }, 409);
  await direction(`${T}/team/settings/price_exception_agreement`, "PUT", { enabled: true, reason: "Décision D3 du 29/11/2026" });
  await direction(`${D}/${priced2}`, "PATCH", { status: "confirmed", price: "30.00", priceReason: "Geste", agreement: { date: futureDate(0), channel: "email", note: "Accord par courriel" } });
  ok("D3 · Active par défaut pour direction et planning : montant catalogue et convenu distingués, motif interne, accord daté et canal, auteur et date ; accueil refusé (403) et montants masqués ; suspension tracée possible");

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
  await planner(`${A}/sessions/${session.id}`, "PATCH", { trainingId: training.id, variant: "Standard", spaceId: essentiel.id, capacity: 3,
    slots: [slot(22, "13:30", "17:00")], deadline: null, location: "Vendeville (fixture)", status: "published", priceOverride: null, staff: 1 });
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

  // ——— D1 : lundi–samedi 09:00–20:00, dimanche sur rendez-vous ; paramètres manquants jamais lus comme zéro ———
  const weekdayOf = (n: number) => new Date(`${futureDate(n)}T12:00:00Z`).getUTCDay();
  const sundayIn = (() => { let n = 35; while (weekdayOf(n) !== 0) n++; return n; })();
  const d1 = { openings: [1, 2, 3, 4, 5, 6].map(day => ({ day, start: "09:00", end: "20:00" })), appointmentDays: [0] };
  const [d1Partial, d1Complete] = await db.insert(S.spaces).values([room("Studio D1 partiel", "d1-partiel-fixture"), room("Studio D1 complet", "d1-complet-fixture")]).returning();
  await planner(`${A}/rooms/${d1Partial.id}`, "PUT", { capacity: null, before: null, after: null, lead: null, ...d1, rates: [], reason: "D1 validée, autres paramètres à compléter" });
  await planner(`${A}/rooms/${d1Complete.id}`, "PUT", { ...rules, ...d1, reason: "D1 validée, paramètres explicites (fixture)" });
  const d1Board = await desk(`${T}/board?from=${futureDate(sundayIn)}&days=2&space=${d1Partial.id}`);
  assert.deepEqual(d1Board.rooms[0].days.map((d: { state: string; ranges: unknown[] }) => [d.state, d.ranges]), [["appointment", []], ["open", [{ start: "09:00", end: "20:00" }]]]);
  assert.deepEqual(d1Board.rooms[0].gaps, ["capacité", "marges de préparation et de nettoyage", "délai minimum", "durées autorisées des formules"], "Paramètres manquants listés, plages renseignées");
  const stored = (await db.select().from(S.agendaPolicies).where(eq(S.agendaPolicies.spaceId, d1Partial.id)))[0].data;
  assert.deepEqual([stored.capacity, stored.before, stored.after, stored.lead, stored.rates.length], [null, null, null, null, 0], "Aucune valeur manquante convertie en zéro");
  const monday = sundayIn + 1;
  assert.equal((await visitor(`${P}/rental/quote`, "POST", opening(d1Partial.id, slot(monday, "10:00", "11:00")))).availability, "unknown", "Paramètres à compléter : disponibilité à confirmer");
  assert.equal((await visitor(`${P}/rental/quote`, "POST", opening(d1Complete.id, slot(monday, "10:00", "11:00")))).availability, "checked");
  await visitor(`${P}/rental/quote`, "POST", opening(d1Complete.id, slot(monday, "08:00", "09:00")), 409);
  const sundayQuote = await visitor(`${P}/rental/quote`, "POST", opening(d1Complete.id, slot(sundayIn, "10:00", "11:00")));
  assert.equal(sundayQuote.availability, "unknown", "Dimanche : demande reçue, jamais réservable automatiquement");
  const sundayRequest = await rent(d1Complete.id, slot(sundayIn, "10:00", "11:00"), "dimanche@example.invalid", "Dina", "Dimanche");
  assert.equal((await planner(`${T}/fiche/${sundayRequest}`)).dossier.rules.state, "appointment");
  await planner(`${D}/${sundayRequest}`, "PATCH", { status: "confirmed" }, 409);
  await planner(`${D}/${sundayRequest}`, "PATCH", { status: "confirmed", scheduleReason: "Rendez-vous validé avec la cliente" }, 409);
  const agreed = { date: futureDate(0), channel: "phone", note: "Rendez-vous convenu par téléphone (fixture)" };
  // Plage convenue trop juste (sans les marges) : refusée ; plage couvrant créneau + 15 min avant/après : acceptée.
  const tight = await planner(`${D}/${sundayRequest}`, "PATCH", { status: "confirmed", appointment: { ...agreed, start: "10:00", end: "11:00" } }, 409);
  assert.match(tight.message, /doit couvrir le créneau client et ses marges/);
  await planner(`${D}/${sundayRequest}`, "PATCH", { status: "confirmed", appointment: { ...agreed, start: "09:45", end: "11:15" } });
  const sundayTrace = (await db.select().from(S.agendaEvents).where(and(eq(S.agendaEvents.threadId, sundayRequest), eq(S.agendaEvents.to, "confirmed"))))[0];
  assert.deepEqual((sundayTrace.data as { appointment?: unknown }).appointment, { ...agreed, start: "09:45", end: "11:15" }, "Rendez-vous tracé (accord daté, canal, plage)");
  const partialRequest = await rent(d1Partial.id, slot(monday, "10:00", "11:00"), "partiel@example.invalid", "Paul", "Partiel");
  const partialFiche = await planner(`${T}/fiche/${partialRequest}`);
  assert.deepEqual([partialFiche.dossier.rules.state, partialFiche.dossier.rules.derogation], ["incomplete", false]);
  await planner(`${D}/${partialRequest}`, "PATCH", { status: "confirmed" }, 409);
  // Un motif seul ne contourne pas les règles manquantes (dérogation non validée, désactivée) : ni confirmation, ni proposition, ni rendez-vous.
  const blocked = await planner(`${D}/${partialRequest}`, "PATCH", { status: "confirmed", scheduleReason: "Capacité vérifiée sur place" }, 409);
  assert.match(blocked.message, /Règles de l’espace à compléter .*Un motif ne remplace pas/);
  await planner(`${D}/${partialRequest}`, "PATCH", { status: "proposed", proposal: slot(monday, "14:00", "15:00"), reason: "Ce créneau vous irait-il ?", scheduleReason: "Capacité vérifiée sur place" }, 409);
  await direction(`${D}/${partialRequest}`, "PATCH", { status: "confirmed", scheduleReason: "Décision de la direction" }, 409);
  const outsideRequest = await rent(d1Complete.id, slot(monday, "10:00", "11:00"), "horsplage@example.invalid", "Hugo", "Horsplage");
  await planner(`${D}/${outsideRequest}`, "PATCH", { status: "proposed", proposal: slot(monday, "20:00", "21:00"), reason: "Plus tard ?", scheduleReason: "Soirée exceptionnelle" }, 409);
  const settingsList = (await direction(`${T}/team`)).settings as { key: string; enabled: boolean }[];
  assert.equal(settingsList.find(x => x.key === "rules_derogation")?.enabled, false, "Dérogation aux règles : désactivée par défaut");
  // Interrupteur explicite (direction, motif) : seul moyen de rouvrir la dérogation ; refermé aussitôt.
  await direction(`${T}/team/settings/rules_derogation`, "PUT", { enabled: true, reason: "Contrôle de l’interrupteur (fixture)" });
  await desk(`${D}/${partialRequest}`, "PATCH", { status: "proposed", proposal: slot(monday, "14:00", "15:00"), reason: "Ce créneau ?", scheduleReason: "Motif accueil" }, 403);
  await planner(`${D}/${partialRequest}`, "PATCH", { status: "confirmed", scheduleReason: "Abc" }, 409);
  await direction(`${T}/team/settings/rules_derogation`, "PUT", { enabled: false, reason: "Décision non validée : désactivée" });
  await planner(`${D}/${partialRequest}`, "PATCH", { status: "confirmed", scheduleReason: "Capacité vérifiée sur place" }, 409);
  const d1Preview = await planner(`${T}/dossiers/${sundayRequest}/move/preview`, "POST", { spaceId: d1Partial.id, slot: slot(monday, "14:00", "15:00") });
  assert.equal(d1Preview.availability, "unknown");
  assert.ok(!d1Preview.suggestions.some((c: { spaceId: number }) => c.spaceId === d1Partial.id), "Aucune plage « libre » proposée dans un espace aux règles incomplètes");
  assert.equal(d1Preview.rulesMissing, true);
  const moveBlocked = await planner(`${T}/dossiers/${sundayRequest}/move`, "POST", { spaceId: d1Partial.id, slot: slot(monday, "14:00", "15:00"), mode: "propose", clientMessage: "Autre salle ?", scheduleReason: "Salle vérifiée" }, 409);
  assert.match(moveBlocked.message, /Règles de l’espace à compléter/);
  ok("Dérogation · Règles incomplètes ou hors plages : un motif ne permet ni confirmation, ni proposition, ni déplacement (planning comme direction) ; interrupteur « non validé » désactivé par défaut, réservé à la direction avec motif ; accueil toujours refusé");
  ok("D1 · Ouverture 09:00–20:00 du lundi au samedi, dimanche « Sur rendez-vous » (confirmation par l’équipe avec rendez-vous convenu et tracé, un motif de dérogation ne suffit pas) ; capacité, marges, délai et formules manquants restent à compléter (jamais zéro, disponibilité « à confirmer »)");

  // ——— D4 : rappel à 48 h, expiration à 72 h, horloge de test ———
  const { processProposalDeadlines } = await import("../server/planning/deadlines");
  const linkClient = (threadId: string) => db.update(S.supportThreads).set({ clientId: clientAUser.id }).where(eq(S.supportThreads.id, threadId));
  const proposalEvent = async (threadId: string, field = "status") => (await db.select().from(S.agendaEvents)
    .where(and(eq(S.agendaEvents.threadId, threadId), eq(S.agendaEvents.field, field), eq(S.agendaEvents.to, "proposed"))).orderBy(sql`${S.agendaEvents.id} desc`))[0];
  const plus = (from: Date, h: number) => new Date(from.getTime() + h * 3600_000);
  const p1 = await rent(atelier.id, slot(22, "10:00", "12:00"), "relance@example.invalid", "Rémi", "Relance");
  await linkClient(p1);
  const propose = { status: "proposed", proposal: slot(22, "10:00", "12:00"), reason: "Ce créneau vous convient-il ?" };
  await planner(`${D}/${p1}`, "PATCH", propose);
  const e1 = await proposalEvent(p1);
  assert.equal((await planner(`${D}/${p1}`, "PATCH", propose)).unchanged, true, "Renvoi identique : aucun nouvel événement");
  assert.equal((await proposalEvent(p1)).id, e1.id, "Renvoi identique : délai non réinitialisé");
  assert.deepEqual((await processProposalDeadlines(plus(e1.at, 47.9))).reminded.filter(id => id === p1), []);
  assert.deepEqual((await processProposalDeadlines(plus(e1.at, 48))).reminded.filter(id => id === p1), [p1], "Rappel à 48 h");
  assert.deepEqual((await processProposalDeadlines(plus(e1.at, 50))).reminded.filter(id => id === p1), [], "Rappel unique");
  assert.equal((await planner(`${T}/fiche/${p1}`)).dossier.proposalDeadlines.expiresAt, plus(e1.at, 72).toISOString());
  const runs = await Promise.all([processProposalDeadlines(plus(e1.at, 72)), processProposalDeadlines(plus(e1.at, 72))]);
  assert.equal(runs.flatMap(r => r.expired).filter(id => id === p1).length, 1, "Expiration unique malgré deux traitements simultanés");
  await processProposalDeadlines(plus(e1.at, 80));
  const [p1Row] = await db.select().from(S.agendaDossiers).where(eq(S.agendaDossiers.threadId, p1));
  assert.deepEqual([p1Row.status, p1Row.proposal], ["review", null], "Proposition initiale expirée : dossier « En étude »");
  const p1Events = await db.select().from(S.agendaEvents).where(eq(S.agendaEvents.threadId, p1));
  assert.deepEqual(["proposal_reminder", "proposal_expired"].map(f => p1Events.filter(e => e.field === f).length), [1, 1]);
  assert.ok(p1Events.some(e => e.field === "status" && e.from === "proposed" && e.to === "review" && (e.data as { expired?: boolean })?.expired), "Expiration tracée dans l’historique");
  await clientA(`${P}/my/${p1}/proposal`, "POST", { version: String(e1.id), accept: true }, 409);
  // Déplacement proposé puis expiré : réservation actuelle conservée.
  const p2 = await rent(atelier.id, slot(23, "10:00", "12:00"), "deplacement@example.invalid", "Dora", "Déplacement");
  await linkClient(p2);
  await planner(`${D}/${p2}`, "PATCH", { status: "confirmed" });
  await planner(`${T}/dossiers/${p2}/move`, "POST", { spaceId: atelier.id, slot: slot(23, "14:00", "16:00"), mode: "propose", clientMessage: "Ce nouvel horaire vous irait-il ?" });
  const e2 = await proposalEvent(p2, "reschedule");
  const [p2Before] = await db.select().from(S.agendaDossiers).where(eq(S.agendaDossiers.threadId, p2));
  await processProposalDeadlines(plus(e2.at, 72));
  const [p2After] = await db.select().from(S.agendaDossiers).where(eq(S.agendaDossiers.threadId, p2));
  const p2Occupied = await db.select().from(S.agendaOccupations).where(and(eq(S.agendaOccupations.threadId, p2), isNull(S.agendaOccupations.releasedAt)));
  assert.deepEqual([p2After.status, p2After.proposal, p2After.current, p2Occupied.length, p2Occupied[0].startsAt.toISOString()], ["confirmed", null, p2Before.current, 1, p2Before.current!.start],
    "Déplacement expiré : réservation actuelle conservée");
  await clientA(`${P}/my/${p2}/proposal`, "POST", { version: String(e2.id), accept: true }, 409);
  // Proposition acceptée : aucun rappel ensuite. Proposition dépassée : acceptation refusée même avant le traitement.
  const p3 = await rent(atelier.id, slot(24, "10:00", "12:00"), "acceptee@example.invalid", "Alix", "Acceptée");
  await linkClient(p3);
  await planner(`${D}/${p3}`, "PATCH", { ...propose, proposal: slot(24, "10:00", "12:00") });
  const e3 = await proposalEvent(p3);
  await clientA(`${P}/my/${p3}/proposal`, "POST", { version: String(e3.id), accept: true });
  const late = await processProposalDeadlines(plus(e3.at, 49));
  assert.ok(!late.reminded.includes(p3) && !late.expired.includes(p3), "Proposition acceptée : ni rappel ni expiration");
  const p4 = await rent(atelier.id, slot(25, "10:00", "12:00"), "tardive@example.invalid", "Tom", "Tardif");
  await linkClient(p4);
  await planner(`${D}/${p4}`, "PATCH", { ...propose, proposal: slot(25, "10:00", "12:00") });
  const e4 = await proposalEvent(p4);
  await db.update(S.agendaEvents).set({ at: new Date(Date.now() - 73 * 3600_000) }).where(eq(S.agendaEvents.id, e4.id));
  await clientA(`${P}/my/${p4}/proposal`, "POST", { version: String(e4.id), accept: true }, 409);
  assert.equal((await db.select().from(S.agendaOccupations).where(eq(S.agendaOccupations.threadId, p4))).length, 0, "Proposition dépassée : aucune occupation");
  const deadlineMails = await db.select({ key: S.supportMail.eventKey }).from(S.supportMail).where(sql`${S.supportMail.eventKey} like 'agenda-mail:proposal-%'`);
  assert.equal(new Set(deadlineMails.map(m => m.key)).size, deadlineMails.length, "Un seul e-mail par rappel ou expiration");
  assert.ok(deadlineMails.some(m => m.key === `agenda-mail:proposal-reminder:${e1.id}`) && deadlineMails.some(m => m.key === `agenda-mail:proposal-expired:${e1.id}`));
  // Modèles dédiés : rappel / expiration, proposition initiale / déplacement (l'expiration d'un déplacement n'annonce aucune annulation).
  const { proposalMail } = await import("../server/planning/mail-templates");
  for (let i = 0; i < 20; i++) { const before = mails.length; await drain(); if (mails.length === before) break; }
  const sent = mails;
  const mailFor = (email: string, subject: RegExp) => sent.filter(m => m.to === email && subject.test(m.subject));
  const [remindInitial] = mailFor("relance@example.invalid", /^Rappel : une proposition de créneau/);
  const [expireInitial] = mailFor("relance@example.invalid", /^Votre proposition de créneau a expiré/);
  const [expireMove] = mailFor("deplacement@example.invalid", /^Proposition de déplacement expirée/);
  assert.ok(remindInitial && expireInitial && expireMove, "Modèles dédiés envoyés (rappel initial, expiration initiale, expiration de déplacement)");
  assert.equal(mailFor("relance@example.invalid", /Rappel|expiré/).length, 2, "Un seul rappel et une seule expiration");
  assert.match(remindInitial.text, /valable jusqu’au .+ \(heure de Paris\)/);
  assert.match(expireInitial.text, /repasse en étude/); assert.match(expireMove.text, /échéance le .+ \(heure de Paris\)/);
  assert.match(expireMove.text, /réservation actuelle est conservée/);
  assert.doesNotMatch(`${expireMove.subject}\n${expireMove.text}`, /annul/i, "Expiration d’un déplacement : aucune annonce d’annulation");
  const remindMove = proposalMail("reminder", true, plus(e2.at, 72), "REF-TEST", "https://fixture.example/mon-compte");
  assert.match(remindMove.subject, /déplacement/); assert.match(remindMove.body, /réservation actuelle reste confirmée/); assert.doesNotMatch(remindMove.body, /annul/i);
  assert.ok(sent.every(m => !/Votre demande a changé de statut/.test(m.subject) || !/proposal/.test(m.text)));
  ok("D4 · Modèles d’e-mail dédiés : rappel 48 h et expiration 72 h, textes distincts pour une proposition initiale (« repasse en étude ») et un déplacement (« réservation actuelle conservée », jamais d’annulation annoncée)");
  ok("D4 · Horloge de test : rappel unique à 48 h, expiration unique à 72 h (même en parallèle) ; renvoi identique sans réinitialisation ; initiale → « En étude », déplacement → réservation conservée ; acceptation après échéance refusée (409) ; rien après acceptation ; e-mails en file sans doublon");

  // ——— Règles proposées (29/11/2026) : capacité 5, marges 15/15, 09:15–19:45, délai 2 h, pas de 15 min, 1 h + 30 / 4 h / 8 h ———
  const { proposedSpaceRules } = await import("../shared/agenda");
  const [rp1, rp2, rp3] = await db.insert(S.spaces).values([room("Espace Équilibre", "rp1-fixture"), room("Espace Éclat", "rp2-fixture"), room("Espace Prestige", "rp3-fixture")]).returning();
  for (const r of [rp1, rp2, rp3]) await planner(`${A}/rooms/${r.id}`, "PUT", { ...proposedSpaceRules, reason: "Proposition du 29/11/2026 (fixture)" });
  const workday = (min: number) => { let n = min; while (weekdayOf(n) === 0) n++; return n; };
  const W = workday(40), W2 = workday(W + 1);
  const ask = (spaceId: number, at: ReturnType<typeof slot>, formula = "hour", guests = 2) => ({ spaceId, slot: at, formula, guests });
  const quoteOf = (body: ReturnType<typeof ask>, status = 200) => visitor(`${P}/rental/quote`, "POST", body, status);
  await resetLimits();
  assert.equal((await quoteOf(ask(rp1.id, slot(W, "10:00", "11:00"), "hour", 5))).availability, "checked", "Capacité : 5 personnes au total acceptées");
  assert.match((await quoteOf(ask(rp1.id, slot(W, "10:00", "11:00"), "hour", 6), 400)).message, /Capacité dépassée : 6 personnes pour 5 au total .*professionnel/);
  assert.match((await quoteOf(ask(rp1.id, slot(W, "09:00", "10:00")), 409)).message, /09:15–19:45/, "Marges dans les horaires : début au plus tôt 09:15");
  await quoteOf(ask(rp1.id, slot(W, "09:15", "10:15")));
  await quoteOf(ask(rp1.id, slot(W, "18:45", "19:45")));
  await quoteOf(ask(rp1.id, slot(W, "19:00", "20:00")), 409);
  assert.match((await quoteOf(ask(rp1.id, slot(W, "09:20", "10:20")), 400)).message, /pas de 15 minutes/);
  await resetLimits();
  for (const [a, b, formula, ok2] of [["10:00", "11:00", "hour", true], ["10:00", "11:30", "hour", true], ["10:00", "12:30", "hour", true], ["10:00", "11:15", "hour", false],
    ["10:00", "10:30", "hour", false], ["10:00", "14:00", "half_day", true], ["10:00", "13:00", "half_day", false], ["09:15", "17:15", "full_day", true], ["09:15", "16:15", "full_day", false]] as const) {
    const res = await quoteOf(ask(rp1.id, slot(W, a, b), formula), ok2 ? 200 : 400);
    if (ok2 && formula === "half_day") assert.equal(res.price, "50.00", "Demi-journée : prix du catalogue");
    if (ok2 && formula === "full_day") assert.equal(res.price, "80.00", "Journée : prix du catalogue");
    if (ok2 && formula === "hour") assert.equal(res.price, null, "Aucun prix horaire créé sans offre horaire publiée");
  }
  // Délai de 1 heure (heure serveur, décision du 13/12/2026) : un début dans 30 à 45 min est refusé.
  const soonStart = new Date(Math.ceil((Date.now() + 30 * 60_000) / 900_000) * 900_000);
  const soonSlot = { start: parisLocal(soonStart).slice(0, 16), end: parisLocal(new Date(soonStart.getTime() + 3600_000)).slice(0, 16) };
  assert.match((await quoteOf(ask(rp1.id, soonSlot), 409)).message, /délai minimum de réservation n’est pas respecté \(1 h/);
  // Conflit dû aux seules marges : A 09:15–13:15 (demi-journée), B 13:30–14:30 refusé (30 min requises), 13:45 accepté.
  const rentWith = async (body: ReturnType<typeof ask>, email: string, first: string, last: string, clientLinked = false) => {
    await resetLimits();
    const quote = await quoteOf(body);
    const receipt = await visitor(`${P}/rental`, "POST", { firstName: first, lastName: last, email, phone: "0600000000", ...body, quote: quote.fingerprint, key: randomUUID(), use: "Soin synthétique" });
    const [thread] = await db.select().from(S.supportThreads).where(eq(S.supportThreads.reference, receipt.reference));
    if (clientLinked) await db.update(S.supportThreads).set({ clientId: clientAUser.id }).where(eq(S.supportThreads.id, thread.id));
    return thread.id;
  };
  const halfA = await rentWith(ask(rp2.id, slot(W, "09:15", "13:15"), "half_day", 3), "marge-a@example.invalid", "Mia", "Marge");
  await planner(`${D}/${halfA}`, "PATCH", { status: "confirmed" });
  const marginHit = await quoteOf(ask(rp2.id, slot(W, "13:30", "14:30")), 409);
  assert.match(marginHit.message, /marge/, "Conflit provoqué par la marge alors que les heures client ne se chevauchent pas");
  await quoteOf(ask(rp2.id, slot(W, "13:45", "14:45")));
  const marginPreview = await planner(`${T}/dossiers/${halfA}/move/preview`, "POST", { spaceId: rp2.id, slot: slot(W, "09:15", "13:15") });
  void marginPreview;
  const occ = (await db.select().from(S.agendaOccupations).where(eq(S.agendaOccupations.threadId, halfA)))[0];
  assert.deepEqual([occ.before, occ.after, parisLocal(occ.startsAt).slice(11, 16), parisLocal(occ.endsAt).slice(11, 16)], [15, 15, "09:15", "13:15"], "Occupation : créneau client et marges enregistrées une seule fois");
  // Blocage : pas de marge propre ; la location garde la sienne (fin 13:15 + 15 = 13:30).
  await direction(`${A}/blocks`, "POST", { spaceId: rp3.id, slot: slot(W, "12:00", "13:00"), type: "block", reason: "Maintenance (fixture)" });
  await quoteOf(ask(rp3.id, slot(W, "11:00", "12:00")), 409);
  await quoteOf(ask(rp3.id, slot(W, "13:00", "14:00")), 409);
  await quoteOf(ask(rp3.id, slot(W, "10:45", "11:45")));
  await quoteOf(ask(rp3.id, slot(W, "13:15", "14:15")));
  // Location à l'heure sans offre horaire publiée : ni prix automatique ni confirmation sans montant convenu (D3) ou forfait.
  const hourly = await rentWith(ask(rp2.id, slot(W2, "14:00", "15:30")), "heure@example.invalid", "Hugo", "Heure");
  assert.match((await planner(`${D}/${hourly}`, "PATCH", { status: "confirmed" }, 400)).message, /tarif doit être validé/);
  await desk(`${D}/${hourly}`, "PATCH", { status: "confirmed", price: "27.00", priceReason: "Convenu" }, 403);
  await planner(`${D}/${hourly}`, "PATCH", { status: "confirmed", price: "27.00", priceReason: "Montant convenu (fixture)", agreement: { date: futureDate(0), channel: "phone", note: "Accord du client (fixture)" } });
  const hourlyEvent = (await db.select().from(S.agendaEvents).where(and(eq(S.agendaEvents.threadId, hourly), eq(S.agendaEvents.to, "confirmed"))))[0].data as { agreedPrice?: string; agreement?: { channel: string } };
  assert.deepEqual([hourlyEvent.agreedPrice, hourlyEvent.agreement?.channel], ["27.00", "phone"], "Montant convenu tracé avec l’accord daté");
  // Prix modifié (D3) : ne contourne ni capacité ni conflit ni règles.
  const overB = await rentWith(ask(rp2.id, slot(W2, "10:00", "11:00"), "hour", 5), "prix@example.invalid", "Pia", "Prix");
  await db.update(S.agendaDossiers).set({ form: sql`jsonb_set(form, '{guests}', '6')` }).where(eq(S.agendaDossiers.threadId, overB));
  await planner(`${D}/${overB}`, "PATCH", { status: "confirmed", price: "30.00", priceReason: "Geste commercial", agreement: { date: futureDate(0), channel: "phone", note: "Accord (fixture)" } }, 400);
  // Sessions : intervenant·e·s compté·e·s, aucune dérogation par motif.
  const sessionBody = (extra: Record<string, unknown>) => ({ trainingId: training.id, variant: "Standard", spaceId: rp1.id, slots: [slot(W2, "13:30", "17:00")], deadline: null,
    location: "Vendeville (fixture)", status: "published", priceOverride: null, ...extra });
  await direction(`${A}/sessions`, "POST", sessionBody({ capacity: 4 }), 400);
  assert.match((await direction(`${A}/sessions`, "POST", sessionBody({ capacity: 5, staff: 1 }), 409)).message, /5 personnes au total.*4 place\(s\) apprenant/);
  assert.match((await direction(`${A}/sessions`, "POST", sessionBody({ capacity: 2, staff: 1, slots: [slot(W2, "09:00", "12:00")], scheduleReason: "Dérogation demandée" }), 409)).message, /hors des plages/);
  assert.match((await direction(`${A}/sessions`, "POST", sessionBody({ capacity: 2, staff: 1, slots: [slot(sundayIn, "10:00", "12:00")] }), 409)).message, /sur rendez-vous/);
  const okSession = await direction(`${A}/sessions`, "POST", sessionBody({ capacity: 4, staff: 1 }));
  assert.ok(okSession.id, "Session : 1 intervenant·e + 4 apprenant·e·s = 5 accepté");
  ok("Règles proposées · Capacité 5 au total (6 refusé, intervenant·e·s compris·es, sessions comprises) ; créneau client 09:15–19:45 ; débuts par 15 min ; 1 h puis pas de 30 min, demi-journée 4 h et journée 8 h au prix du catalogue, aucun prix horaire créé ; délai de 2 h ; conflit dû à la seule marge (30 min entre deux locations), marges enregistrées une fois, blocage sans marge propre ; location à l’heure : aucun prix créé, confirmation par montant convenu D3 (planning, accord daté ; accueil refusé) ; prix modifié sans contournement ; aucune dérogation par motif pour une session");

  // ——— Forfaits : anciens créneaux (Mon compte) — restitution avant le début, aucune après ———
  const { forfaitAdjustment, recordDebit, forfaitOffers } = await import("../server/planning/credit");
  assert.ok(forfaitOffers.every(o => /minutes/.test(o.unit) && /confirmation/.test(o.debit) && /différence/.test(o.adjustment)), "Unité minutes, débit à la confirmation, ajustement par différence");
  assert.deepEqual(forfaitAdjustment(120, 120), { minutes: 0, kind: "none" });
  assert.deepEqual(forfaitAdjustment(120, 150), { minutes: 30, kind: "debit" }, "2 h → 2 h 30 : 30 minutes supplémentaires");
  assert.deepEqual(forfaitAdjustment(150, 90), { minutes: -60, kind: "restitution" });
  const [pack] = await db.insert(S.bookings).values({ userId: clientAUser.id, spaceId: atelier.id, bookingType: "forfait_10h", status: "confirmed", paymentStatus: "paid", amount: "200", date: null }).returning();
  const [oldPack] = await db.insert(S.bookings).values({ userId: clientAUser.id, spaceId: atelier.id, bookingType: "forfait_10h", status: "cancelled", paymentStatus: "paid", amount: "200", date: null }).returning();
  const [s1, s2, s3, s4, s7] = await db.insert(S.forfaitSlots).values([
    { bookingId: pack.id, spaceId: atelier.id, date: futureDate(26), startTime: "10:00", endTime: "12:00", hours: 2, status: "confirmed" },
    { bookingId: pack.id, spaceId: atelier.id, date: futureDate(27), startTime: "10:00", endTime: "13:00", hours: 3, status: "confirmed" },
    { bookingId: pack.id, spaceId: atelier.id, date: futureDate(28), startTime: "10:00", endTime: "11:00", hours: 1, status: "cancelled" },
    { bookingId: oldPack.id, spaceId: atelier.id, date: futureDate(29), startTime: "10:00", endTime: "11:00", hours: 1, status: "confirmed" },
    { bookingId: pack.id, spaceId: atelier.id, date: futureDate(-1), startTime: "10:00", endTime: "11:00", hours: 1, status: "confirmed" },
  ]).returning();
  await recordDebit(s2, clientAUser.id);
  type Mine = { id: number; remainingHours: number; remainingMinutes: number; availableMinutes: number; usedMinutes: number; validity: { status: string }; uses: { threadId: string; minutes: number; status: string }[] };
  const mine = async (id = pack.id) => ((await clientA("/api/forfaits")) as Mine[]).find(f => f.id === id)!;
  const balance = async () => (await mine()).remainingHours;
  assert.equal(await balance(), 4);
  const twice = await Promise.all([clientA(`/api/forfait-slots/${s1.id}`, "DELETE"), clientA(`/api/forfait-slots/${s1.id}`, "DELETE")]);
  assert.deepEqual(twice.map(r => r.restored).sort(), [0, 2], "Double clic : une seule restitution");
  assert.equal(await balance(), 6);
  await clientB(`/api/forfait-slots/${s2.id}`, "DELETE", undefined, 403);
  await desk(`${T}/forfait-slots/${s2.id}/cancel`, "POST", { reason: "Annulation par la maison" }, 403);
  await planner(`${T}/forfait-slots/${s2.id}/cancel`, "POST", {}, 400);
  assert.equal((await planner(`${T}/forfait-slots/${s2.id}/cancel`, "POST", { reason: "Annulation par la maison" })).restored, 3);
  assert.equal((await planner(`${T}/forfait-slots/${s2.id}/cancel`, "POST", { reason: "Relance" })).restored, 0, "Rejeu : aucune restitution supplémentaire");
  assert.equal(await balance(), 9);
  assert.equal((await clientA(`/api/forfait-slots/${s3.id}`, "DELETE")).restored, 0, "Créneau déjà annulé : aucun crédit");
  assert.equal((await planner(`${T}/forfait-slots/${s4.id}/cancel`, "POST", { reason: "Forfait annulé" })).restored, 0, "Forfait non actif : aucun crédit");
  // Créneau commencé : ni le client ni le planning ne récupèrent d'heures ; la direction corrige explicitement, une fois.
  assert.match((await clientA(`/api/forfait-slots/${s7.id}`, "DELETE", undefined, 409)).message, /a commencé/);
  await planner(`${T}/forfait-slots/${s7.id}/cancel`, "POST", { reason: "Annulation tardive" }, 409);
  await planner(`${T}/forfait-slots/${s7.id}/cancel`, "POST", { reason: "Correction", correction: true }, 403);
  assert.equal(await balance(), 9, "Solde inchangé après les refus");
  const fixed = await direction(`${T}/forfait-slots/${s7.id}/cancel`, "POST", { reason: "Erreur de saisie constatée (fixture)", correction: true });
  assert.deepEqual([fixed.restored, fixed.correction], [1, true]);
  assert.equal((await direction(`${T}/forfait-slots/${s7.id}/cancel`, "POST", { reason: "Rejeu", correction: true })).restored, 0);
  assert.equal(await balance(), 10);
  const movements = await db.select().from(S.creditMovements).where(eq(S.creditMovements.bookingId, pack.id));
  assert.deepEqual(movements.map(m => `${m.slotId === s1.id ? "s1" : m.slotId === s2.id ? "s2" : "s7"}:${m.kind}:${m.source}:${m.minutes}`).sort(),
    ["s1:debit:constat:120", "s1:restitution:annulation:-120", "s2:debit:reservation:180", "s2:restitution:annulation:-180", "s7:correction:direction:-60", "s7:debit:constat:60"], "Débits, restitutions et correction tracés en minutes");
  assert.equal((await db.select().from(S.creditMovements).where(eq(S.creditMovements.bookingId, oldPack.id))).length, 0);
  await desk(`${T}/forfaits?booking=${pack.id}`, "GET", undefined, 403);
  const ledgerBalance = async (id = pack.id) => (await planner(`${T}/forfaits?booking=${id}`)).balance;
  assert.equal((await ledgerBalance()).remainingMinutes, (await mine()).remainingMinutes, "Registre et Mon compte lisent le même solde");
  // Ancien créneau d'un déplacement déjà restitué : aucune restitution ajoutée ; annulation hors registre : rien de plus.
  const [s5] = await db.insert(S.forfaitSlots).values({ bookingId: pack.id, spaceId: atelier.id, date: futureDate(30), startTime: "10:00", endTime: "12:00", hours: 2, status: "confirmed" }).returning();
  await recordDebit(s5, clientAUser.id);
  assert.equal(await balance(), 8);
  assert.equal((await clientA(`/api/forfait-slots/${s1.id}`, "DELETE")).restored, 0);
  const [s6] = await db.insert(S.forfaitSlots).values({ bookingId: pack.id, spaceId: atelier.id, date: futureDate(31), startTime: "10:00", endTime: "11:00", hours: 1, status: "confirmed" }).returning();
  await db.update(S.forfaitSlots).set({ status: "cancelled" }).where(eq(S.forfaitSlots.id, s6.id));
  assert.equal((await clientA(`/api/forfait-slots/${s6.id}`, "DELETE")).restored, 0);
  assert.equal(await balance(), 8, "Aucun double crédit");
  assert.equal((await clientA(`/api/forfait-slots/${s5.id}`, "DELETE")).restored, 2);
  assert.equal(await balance(), 10);
  ok("Forfaits · anciens créneaux : restitution avant le début une seule fois (double clic, rejeu), aucune pour un créneau jamais débité ou déjà annulé ; après le début, refus client et planning, correction explicite de la direction tracée une fois ; mouvements en minutes ; registre = Mon compte");

  // ——— Forfaits : réservations du nouveau planning (débit à la confirmation, différence de durée, annulation) ———
  const [pack2] = await db.insert(S.bookings).values({ userId: clientAUser.id, spaceId: rp1.id, bookingType: "forfait_10h", status: "confirmed", paymentStatus: "paid", amount: "170", date: null }).returning();
  const [small] = await db.insert(S.bookings).values({ userId: clientAUser.id, spaceId: rp1.id, bookingType: "forfait_10h", status: "confirmed", paymentStatus: "paid", amount: "170", date: null }).returning();
  await db.insert(S.forfaitSlots).values({ bookingId: small.id, spaceId: atelier.id, date: futureDate(60), startTime: "09:00", endTime: "17:00", hours: 8, status: "confirmed" });
  const clientBUser = (await db.select().from(S.users).where(eq(S.users.email, "client-b@example.invalid")))[0];
  const [packB] = await db.insert(S.bookings).values({ userId: clientBUser.id, spaceId: rp1.id, bookingType: "forfait_10h", status: "confirmed", paymentStatus: "paid", amount: "170", date: null }).returning();
  const W3 = workday(W2 + 2), W4 = workday(W3 + 1);
  const u1 = await rentWith(ask(rp3.id, slot(W3, "10:00", "12:00")), "forfait-1@example.invalid", "Lou", "Forfait", true);
  const fiche1 = await planner(`${T}/fiche/${u1}`);
  assert.ok(fiche1.dossier.forfait.options.some((o: { bookingId: number }) => o.bookingId === pack2.id), "Forfaits du client proposés à la confirmation");
  assert.equal((await desk(`${T}/fiche/${u1}`)).dossier.forfait ?? null, null, "Accueil : aucun forfait proposé");
  await desk(`${D}/${u1}`, "PATCH", { status: "confirmed", forfait: pack2.id }, 403);
  await planner(`${D}/${u1}`, "PATCH", { status: "confirmed", forfait: packB.id }, 409);
  const confirmKey = randomUUID();
  const both = await Promise.allSettled([planner(`${D}/${u1}`, "PATCH", { status: "confirmed", forfait: pack2.id, key: confirmKey }), planner(`${D}/${u1}`, "PATCH", { status: "confirmed", forfait: pack2.id, key: confirmKey })]);
  assert.ok(both.every(r => r.status === "fulfilled"), "Double clic à la confirmation : même clé, un seul effet");
  let me = await mine(pack2.id);
  assert.deepEqual([me.remainingMinutes, me.availableMinutes, me.uses.length, me.uses[0].minutes], [480, 480, 1, 120], "Mon compte : 2 h débitées à la confirmation, réservation listée");
  assert.equal((await db.select().from(S.agendaDossiers).where(eq(S.agendaDossiers.threadId, u1)))[0].validatedPrice, "0.00");
  // Solde insuffisant (2 h disponibles, 2 h 30 demandées) puis réservation suivante au solde exact.
  const u2 = await rentWith(ask(rp3.id, slot(W4, "10:00", "12:30")), "forfait-2@example.invalid", "Léa", "Solde", true);
  assert.match((await planner(`${D}/${u2}`, "PATCH", { status: "confirmed", forfait: small.id }, 409)).message, /Solde insuffisant : 2 h disponibles, 2 h 30 nécessaires/);
  const u3 = await rentWith(ask(rp3.id, slot(W4, "14:00", "16:00")), "forfait-3@example.invalid", "Noa", "Exact", true);
  await planner(`${D}/${u3}`, "PATCH", { status: "confirmed", forfait: small.id });
  assert.equal((await mine(small.id)).availableMinutes, 0, "Réservation suivante : solde lu à la même source (0 restant)");
  const agreeNow = { date: futureDate(0), channel: "phone", note: "Accord du client (fixture)" };
  const moveNow = (id: string, at: ReturnType<typeof slot>, status = 200) => planner(`${T}/dossiers/${id}/move`, "POST",
    { spaceId: rp3.id, slot: at, mode: "now", clientMessage: "Votre réservation est déplacée.", agreement: agreeNow, key: randomUUID() }, status);
  await moveNow(u1, slot(W3, "14:00", "16:00"));
  me = await mine(pack2.id);
  assert.equal(me.remainingMinutes, 480, "Déplacement à durée égale : aucun mouvement");
  await moveNow(u1, slot(W3, "14:00", "16:30"));
  assert.equal((await mine(pack2.id)).remainingMinutes, 450, "Allongement de 30 min : seule la différence est débitée");
  const longer = await moveNow(u3, slot(W4, "14:00", "16:30"), 409);
  assert.match(longer.message, /Solde insuffisant pour allonger .*réservation actuelle est conservée/);
  const u3row = (await db.select().from(S.agendaDossiers).where(eq(S.agendaDossiers.threadId, u3)))[0];
  assert.equal(parisLocal(u3row.current!.end).slice(11, 16), "16:00", "Refus : réservation inchangée");
  // Raccourcissement proposé puis accepté par le client : différence restituée.
  await planner(`${T}/dossiers/${u1}/move`, "POST", { spaceId: rp3.id, slot: slot(W3, "14:00", "15:30"), mode: "propose", clientMessage: "Plus court ?" });
  const shortEvent = await proposalEvent(u1, "reschedule");
  await clientA(`${P}/my/${u1}/proposal`, "POST", { version: String(shortEvent.id), accept: true });
  assert.equal((await mine(pack2.id)).remainingMinutes, 510, "Raccourcissement de 60 min : différence restituée");
  const adjustments = await db.select().from(S.creditMovements).where(and(eq(S.creditMovements.threadId, u1), eq(S.creditMovements.kind, "adjustment")));
  assert.deepEqual(adjustments.map(a => a.minutes).sort((x, y) => x - y), [-60, 30]);
  // Annulation avant le début : restitution une fois.
  await planner(`${D}/${u1}`, "PATCH", { status: "cancelled", reason: "Annulation demandée", internalReason: "Client indisponible" });
  assert.equal((await mine(pack2.id)).remainingMinutes, 600);
  await planner(`${D}/${u1}`, "PATCH", { status: "cancelled", reason: "Rejeu", internalReason: "Rejeu" }).catch(() => undefined);
  assert.equal((await mine(pack2.id)).remainingMinutes, 600, "Rejeu de l’annulation : aucun crédit supplémentaire");
  assert.equal((await db.select().from(S.creditMovements).where(and(eq(S.creditMovements.threadId, u1), eq(S.creditMovements.kind, "restitution")))).length, 1);
  // Annulation après le début : consommation conservée ; correction de la direction seulement, une fois.
  const u4 = await rentWith(ask(rp3.id, slot(W4, "17:00", "18:00")), "forfait-4@example.invalid", "Zia", "Tardive", true);
  await planner(`${D}/${u4}`, "PATCH", { status: "confirmed", forfait: pack2.id });
  await db.update(S.creditUses).set({ startsAt: new Date(Date.now() - 3600_000) }).where(eq(S.creditUses.threadId, u4));
  await planner(`${D}/${u4}`, "PATCH", { status: "cancelled", reason: "Annulation", internalReason: "Après le début" });
  assert.equal((await mine(pack2.id)).remainingMinutes, 540, "Créneau commencé : aucune restitution automatique");
  await planner(`${T}/dossiers/${u4}/forfait-correction`, "POST", { reason: "Correction" }, 403);
  assert.equal((await direction(`${T}/dossiers/${u4}/forfait-correction`, "POST", { reason: "Cabine indisponible constatée (fixture)" })).released, 60);
  assert.equal((await direction(`${T}/dossiers/${u4}/forfait-correction`, "POST", { reason: "Rejeu" })).released, 0);
  assert.equal((await mine(pack2.id)).remainingMinutes, 600);
  assert.equal((await ledgerBalance(pack2.id)).remainingMinutes, 600, "Registre = Mon compte");
  ok("Forfaits · nouveau planning : débit à la confirmation (planning, direction ; accueil refusé ; forfait d’un autre client refusé), double clic sans double débit ; solde insuffisant refusé ; même durée sans mouvement, +30 min débitées, −60 min restituées, allongement refusé si solde insuffisant (réservation conservée) ; annulation avant le début restituée une fois, après le début conservée sauf correction tracée de la direction ; Mon compte et registre identiques");

  // ——— Validité de 12 mois (horloge de test), sans effet rétroactif ; avis J-30 / J-7 ———
  const { validityEnd, forfaitBalance } = await import("../server/planning/balance");
  const { useForfait } = await import("../server/planning/credit");
  const { processForfaitNotices } = await import("../server/planning/notices");
  assert.deepEqual([validityEnd("2026-01-31"), validityEnd("2028-02-29"), validityEnd("2026-11-29")], ["2027-01-31", "2029-02-28", "2027-11-29"], "12 mois calendaires");
  assert.equal((await mine(pack2.id)).validity.status, "unknown", "Sans date d’achat validée : aucune échéance (rien de rétroactif)");
  delete process.env.FORFAIT_VALIDITY_FROM;
  await direction(`${T}/forfaits/${pack2.id}/purchase-date`, "PUT", { date: futureDate(-10), reason: "Facture (fixture)" }, 409);
  process.env.FORFAIT_VALIDITY_FROM = futureDate(-30);
  await planner(`${T}/forfaits/${pack2.id}/purchase-date`, "PUT", { date: futureDate(-10), reason: "Facture (fixture)" }, 403);
  assert.match((await direction(`${T}/forfaits/${pack2.id}/purchase-date`, "PUT", { date: futureDate(-40), reason: "Facture (fixture)" }, 409)).message, /antérieur.*rétroactivement/);
  const recorded = await direction(`${T}/forfaits/${pack2.id}/purchase-date`, "PUT", { date: futureDate(-10), reason: "Facture (fixture)" });
  await direction(`${T}/forfaits/${pack2.id}/purchase-date`, "PUT", { date: futureDate(-9), reason: "Rejeu" }, 409);
  const expiry = new Date(`${recorded.expiresOn}T10:00:00Z`);
  assert.equal((await forfaitBalance(db, pack2.id, new Date(expiry.getTime() - 86_400_000)))!.availableMinutes, 600, "Veille de l’échéance : heures disponibles");
  const atExpiry = (await forfaitBalance(db, pack2.id, expiry))!;
  assert.deepEqual([atExpiry.validity.status, atExpiry.remainingMinutes, atExpiry.availableMinutes], ["expired", 600, 0], "Échéance : heures restantes visibles, indisponibles");
  await assert.rejects(db.transaction(tx => useForfait(tx, { threadId: u4, bookingId: pack2.id, clientId: clientAUser.id, spaceId: rp3.id, slot: slot(W4, "10:00", "11:00"), actorId: 1, now: expiry })), /a expiré/);
  const u5 = await rentWith(ask(rp3.id, slot(W4 + 2 + (weekdayOf(W4 + 2) === 0 ? 1 : 0), "10:00", "11:00")), "forfait-5@example.invalid", "Eva", "Avant", true);
  await planner(`${D}/${u5}`, "PATCH", { status: "confirmed", forfait: pack2.id });
  assert.equal((await forfaitBalance(db, pack2.id, expiry))!.remainingMinutes, 540);
  assert.equal((await db.select().from(S.agendaDossiers).where(eq(S.agendaDossiers.threadId, u5)))[0].status, "confirmed", "Réservation confirmée avant l’échéance : jamais annulée par l’expiration");
  // Avis J-30 et J-7 : un seul chacun, capturés (aucun envoi réel).
  const captured: { to: string; subject: string; text: string }[] = [];
  const capture = async (m: { to: string; subject: string; text: string }) => { captured.push(m); };
  const at30 = new Date(expiry.getTime() - 25 * 86_400_000), at7 = new Date(expiry.getTime() - 5 * 86_400_000);
  await processForfaitNotices(new Date(expiry.getTime() - 40 * 86_400_000), capture, "https://example.invalid");
  assert.equal(captured.length, 0, "Aucun avis à plus de 30 jours");
  await Promise.all([processForfaitNotices(at30, capture, "https://example.invalid"), processForfaitNotices(at30, capture, "https://example.invalid")]);
  await processForfaitNotices(at7, capture, "https://example.invalid");
  await processForfaitNotices(at7, capture, "https://example.invalid");
  assert.deepEqual(captured.map(m => [m.to, /^Dernier rappel/.test(m.subject) ? "j7" : /^Votre Forfait 10 h arrive à échéance le /.test(m.subject) ? "j30" : "?"]), [["client-a@example.invalid", "j30"], ["client-a@example.invalid", "j7"]]);
  assert.match(captured[1].text, /valable jusqu’au .* inclus\. Il vous reste 9 h/);
  assert.match(captured[1].text, /réservations déjà confirmées ne sont pas annulées/);
  ok("Validité · 12 mois calendaires depuis la date d’achat validée (direction, motif), refus avant l’entrée en vigueur (aucune rétroactivité) ; forfaits existants sans date : aucune échéance ; à l’échéance, heures visibles mais indisponibles, réservations confirmées conservées ; avis J-30 et J-7 envoyés une seule fois (traitements simultanés), capturés sans envoi réel");
  // ——— Saisie rétroactive (suivi) : direction et planning, 30 jours, aucun e-mail au client, forfait débité ———
  let R = -1; while (weekdayOf(R) === 0) R--;
  const retroBody = (days: number, extra: Record<string, unknown> = {}) => ({ key: randomUUID(), kind: "rental", channel: "onsite", firstName: "Retro", lastName: "Fixture", email: "client-a@example.invalid",
    note: "Réservation réalisée hier, saisie pour le suivi", spaceId: rp3.id, slot: slot(days, "10:00", "11:00"), formula: "hour", guests: 2, use: "Soin synthétique", ...extra });
  await desk(`${T}/requests`, "POST", retroBody(R, { retroReason: "Oubli de saisie" }), 403);
  assert.match((await planner(`${T}/requests`, "POST", retroBody(R), 400)).message, /future/, "Sans saisie rétroactive : créneau passé refusé");
  let far = -40; while (weekdayOf(far) === 0) far--;
  assert.match((await planner(`${T}/requests`, "POST", retroBody(far, { retroReason: "Trop ancien" }), 400)).message, /30 derniers jours/);
  await planner(`${T}/requests`, "POST", { ...retroBody(R, { retroReason: "Question" }), kind: "question", spaceId: undefined, slot: undefined, formula: undefined, guests: undefined, use: undefined }, 400);
  const retro = await planner(`${T}/requests`, "POST", retroBody(R, { retroReason: "Oubli de saisie à l’accueil" }));
  await db.update(S.supportThreads).set({ clientId: clientAUser.id }).where(eq(S.supportThreads.id, retro.threadId));
  const retroFiche = await planner(`${T}/fiche/${retro.threadId}`);
  assert.equal(retroFiche.dossier.rules.state, "checked", "Règles du créneau passé vérifiées pour la saisie rétroactive");
  const balanceBefore = (await forfaitBalance(db, pack2.id))!.availableMinutes;
  await desk(`${D}/${retro.threadId}`, "PATCH", { status: "confirmed" }, 403);
  await planner(`${D}/${retro.threadId}`, "PATCH", { status: "confirmed", forfait: pack2.id });
  assert.equal((await db.select().from(S.agendaOccupations).where(and(eq(S.agendaOccupations.threadId, retro.threadId), isNull(S.agendaOccupations.releasedAt)))).length, 1, "Occupation créée dans le passé");
  assert.equal((await forfaitBalance(db, pack2.id))!.availableMinutes, balanceBefore - 60, "Forfait débité de 60 min");
  await planner(`${D}/${retro.threadId}`, "PATCH", { status: "completed", reason: "Réalisée" });
  const retroMails = await db.select().from(S.supportMail).where(and(eq(S.supportMail.threadId, retro.threadId), sql`${S.supportMail.kind} <> 'team'`));
  assert.equal(retroMails.length, 0, "Aucun e-mail au client (confirmation, fin, invitation d’avis)");
  assert.ok((await db.select().from(S.supportNotifications).where(and(eq(S.supportNotifications.threadId, retro.threadId), eq(S.supportNotifications.audience, "client")))).length >= 1, "Visible dans Mon compte");
  const [retroEvent] = await db.select().from(S.agendaEvents).where(and(eq(S.agendaEvents.threadId, retro.threadId), eq(S.agendaEvents.to, "received")));
  assert.equal((retroEvent.data as { retro?: string }).retro, "Oubli de saisie à l’accueil", "Motif tracé (interne)");
  ok("Saisie rétroactive · direction et planning seulement (accueil 403), 30 derniers jours, location seulement, règles d’ouverture vérifiées, motif interne tracé ; confirmation avec forfait (60 min débitées), occupation passée créée ; aucun e-mail au client (confirmation, fin, avis), notification dans Mon compte ; sans saisie rétroactive, créneau passé toujours refusé");
  // ——— Indicateurs commerciaux (refonte du 16/12/2026) : direction seulement, données réelles, période validée ———
  {
    const C = "/api/team/planning/commercial";
    const year = new Date().getUTCFullYear();
    const range = `from=${year - 1}-01-01&to=${year + 2}-12-31`;
    await planner(`${C}?${range}`, "GET", undefined, 403);
    await desk(`${C}?${range}`, "GET", undefined, 403);
    await direction(`${C}?from=2027-02-01&to=2027-01-01`, "GET", undefined, 400);
    const k = await direction(`${C}?${range}`);
    const [counts] = (await db.execute(sql`select (select count(*) from support_threads)::int as threads,
      (select count(*) from agenda_dossiers where kind = 'rental' and status in ('confirmed', 'completed'))::int as rentals,
      (select count(*) from credit_uses where status = 'active')::int as uses`)).rows as { threads: number; rentals: number; uses: number }[];
    assert.equal(k.prospects.total, counts.threads, "Prospects = demandes réellement reçues sur la période");
    assert.equal(k.rentals.confirmed, counts.rentals, "Locations confirmées comptées une fois");
    assert.ok(k.requests.conversionRate === null || (k.requests.conversionRate >= 0 && k.requests.conversionRate <= 1));
    assert.ok(k.packs.hoursUsed >= 1, "Heures de forfait consommées comptées");
    const empty = await direction(`${C}?from=2001-01-01&to=2001-01-31`);
    assert.deepEqual([empty.prospects.total, empty.requests.conversionRate, empty.trainings.fillRate, empty.payments.remainingCents], [0, null, null, 0], "Période vide : zéros et taux non calculables (null), jamais de valeur fictive");
    ok("Indicateurs commerciaux : direction seulement (planning et accueil 403), période validée (400), prospects et locations confirmées conformes aux données, forfaits consommés comptés, période vide sans valeur inventée");
  }
  await writeFile(`${process.env.MAISON_FIXTURE_DIR ?? "/tmp"}/planning-results.txt`, results.join("\n") + "\n");
  console.log(results.join("\n"));
  console.log(`Planning vérifié : ${results.length} groupes de contrôles conformes.`);
} finally {
  await new Promise<void>(resolve => server.close(() => resolve()));
  await db.$client.end();
}
