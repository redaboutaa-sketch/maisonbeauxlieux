import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import express from "express";
import { createServer } from "node:http";
import { eq } from "drizzle-orm";

if (!/^postgresql:\/\/maison_fixture@127\.0\.0\.1:\d+\/maison_support_fixture$/.test(process.env.DATABASE_URL ?? "")
    || process.env.NODE_ENV !== "test" || process.env.SUPPORT_MAIL_MODE !== "disabled" || process.env.SMTP_HOST) {
  throw new Error("Utiliser uniquement la base de test locale isolée.");
}
const { registerRoutes } = await import("../server/routes");
const { db } = await import("../server/db");
const { agendaDossiers, agendaOccupations, bookings, planningSettings, trainings, spaces, users } = await import("../shared/schema");
const { parseParis, parisLocal } = await import("../shared/agenda");
const { slotsOverlap } = await import("../server/agenda/rooms");
const { drainSupportMail } = await import("../server/support/mail");
const app = express();
app.use(express.json());
const server = createServer(app);
await registerRoutes(server, app);
await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
const serverAddress = server.address();
assert.ok(serverAddress && typeof serverAddress === "object");
const origin = `http://127.0.0.1:${serverAddress.port}`;
const password = "FixtureUser-A19-NotReal";
const root = "/api/admin/agenda";
const pub = "/api/agenda";
const dossiers = "/api/team/agenda/dossiers";
function browser() {
  let cookie = "";
  return async (path: string, method = "GET", body?: unknown, status = 200, headers: Record<string, string> = {}) => {
    const r = await fetch(origin + path, {
      method, headers: { cookie, "Content-Type": "application/json", "X-Site-Request": "1", ...headers },
      body: method === "GET" ? undefined : JSON.stringify(body ?? {}),
    });
    if (r.headers.has("set-cookie")) cookie = r.headers.get("set-cookie")!.split(";")[0];
    const data = await r.json();
    assert.equal(r.status, status, `${method} ${path}: ${data.message || ""}`);
    assert.match(r.headers.get("x-robots-tag") || "", /noindex/);
    if (!path.startsWith(`${pub}/calendar`) && !/^\/api\/agenda\/training\/\d+$/.test(path)) assert.match(r.headers.get("cache-control") || "", /no-store/);
    return data;
  };
}
const visitor = browser();
const admin = browser();
const client = browser();
const outsider = browser();
const coordinates = { firstName: "Client", lastName: "Fixture", email: "client-agenda@example.invalid", phone: "0600000000" };
const roomFixture = (name: string, slug: string) => ({ name, slug, description: "Matériel de test", surface: 20, capacity: "Valeur commerciale non utilisée", hourlyPrice: "20.10", halfDayPrice: "50.00", dayPrice: "80.00", equipment: [], usageTypes: [] });
// Respect Europe/Paris regardless of the date or timezone used to run the suite.
const futureDate = (days: number) => parisLocal(new Date(Date.now() + days * 86_400_000)).slice(0, 10);
const slot = (days: number, start: string, end: string) => ({ start: `${futureDate(days)}T${start}`, end: `${futureDate(days)}T${end}` });

try {
  assert.equal(parseParis("2030-01-15T10:00").toISOString(), "2030-01-15T09:00:00.000Z");
  assert.equal(parseParis("2030-07-15T10:00").toISOString(), "2030-07-15T08:00:00.000Z");
  assert.throws(() => parseParis("2030-03-31T02:30"), /changement d’heure/);
  assert.throws(() => parseParis("2030-10-27T02:30"), /changement d’heure/);
  assert.equal(slotsOverlap(slot(15, "09:00", "11:00"), slot(15, "11:00", "12:00")), false);
  assert.equal(slotsOverlap(slot(15, "09:00", "11:00"), slot(15, "11:00", "12:00"), { before: 0, after: 5 }), true);

  const adminUser = await admin("/api/auth/register", "POST", { ...coordinates, email: "admin-agenda@example.invalid", password });
  await db.update(users).set({ role: "admin" }).where(eq(users.id, adminUser.id));
  const clientUser = await client("/api/auth/register", "POST", { ...coordinates, password });
  await outsider("/api/auth/register", "POST", { ...coordinates, email: "other-agenda@example.invalid", password });
  const [training] = await db.insert(trainings).values({ title: "Formation Agenda Fixture", slug: "agenda-fixture", duration: "2 jours (non consécutifs)",
    description: "Catalogue synthétique local", audience: "Professionnels", price: "690.00",
    priceOptions: [{ label: "Option A", price: "690.00" }, { label: "Option B", price: "850.00" }],
  }).returning();
  const [room, unknown] = await db.insert(spaces).values([roomFixture("Salle Agenda Fixture", "salle-agenda-fixture"), roomFixture("Salle non configurée", "salle-non-configuree")]).returning();
  const schedule = { capacity: 5, before: 0, after: 0, lead: 0, openings: Array.from({ length: 7 }, (_, day) => ({ day, start: "08:00", end: "20:00" })),
    rates: [{ formula: "hour", min: 60, max: 180 }], hourlyOffer: true, reason: "Règles synthétiques vérifiées" };
  await outsider(`${root}/rooms/${room.id}`, "PUT", schedule, 403);
  await admin(`${root}/rooms/${room.id}`, "PUT", schedule);
  await visitor(`${pub}/calendar?upcoming=1`);
  assert.deepEqual(await visitor(`${pub}/training/${training.id}`), []);
  const definition = { trainingId: training.id, variant: "Option A", spaceId: room.id, capacity: 1,
    slots: [slot(16, "10:00", "12:00"), slot(19, "10:00", "12:00")], deadline: slot(15, "10:00", "11:00").start, location: "Vendeville – lieu fixture",
    status: "draft", priceOverride: null, staff: 1 };
  const { id: sessionId } = await admin(`${root}/sessions`, "POST", definition);
  assert.deepEqual(await visitor(`${pub}/training/${training.id}`), []);
  await outsider(`${root}/sessions/${sessionId}`, "PATCH", {}, 403);
  await admin(`${root}/sessions/${sessionId}`, "PATCH", { ...definition, status: "published" });
  const initial = (await visitor(`${pub}/training/${training.id}`))[0];
  assert.equal(initial.slots.length, 2);
  assert.equal(initial.seats, 1);
  assert.ok(!("scheduleReason" in initial) && !("room" in initial));
  assert.deepEqual(await visitor(`${pub}/calendar?month=${futureDate(16).slice(0, 7)}&training=${training.slug}&availability=waitlist`), []);
  await visitor(`${pub}/training/quote`, "POST", { trainingId: training.id, sessionId, variant: "Option B" }, 400);
  const trainingSelection = { trainingId: training.id, sessionId, variant: "Option A" };
  const courseQuote = await visitor(`${pub}/training/quote`, "POST", trainingSelection);
  assert.equal(courseQuote.price, "690.00");
  const enrollment = { ...coordinates, ...trainingSelection, quote: courseQuote.fingerprint, situation: "professional", funding: "cpf" };
  const first = { ...enrollment, key: randomUUID() };
  await visitor(`${pub}/training`, "POST", first, 403, { origin: "https://third-party.invalid" });
  const same = await Promise.all([visitor(`${pub}/training`, "POST", first), visitor(`${pub}/training`, "POST", first)]);
  assert.equal(same[0].reference, same[1].reference);
  assert.equal(same.filter(r => r.created).length, 1);
  await visitor(`${pub}/training`, "POST", { ...enrollment, key: randomUUID(), email: "second@example.invalid" });
  const two = (await admin(`${dossiers}?kind=training&session=${sessionId}&funding=cpf`)).rows;
  assert.equal(two.length, 2);
  assert.equal((await visitor(`${pub}/training/${training.id}`))[0].seats, 1);
  const concurrent = await Promise.allSettled(two.map(row => admin(`${dossiers}/${row.id}`, "PATCH", { status: "confirmed" })));
  assert.equal(concurrent.filter(r => r.status === "fulfilled").length, 1);
  assert.match(String(concurrent.find(r => r.status === "rejected")?.reason), /complète/);
  const nowFull = (await visitor(`${pub}/training/${training.id}`))[0];
  assert.equal(nowFull.availability, "waitlist");
  assert.equal(nowFull.seats, 0);
  // Décision du 13/12/2026 : session complète = aucune nouvelle demande (pas de liste d'attente).
  const fullQuote = await visitor(`${pub}/training/quote`, "POST", trainingSelection, 409);
  assert.match(fullQuote.message, /complète/);
  const confirmed = (await admin(`${dossiers}?status=confirmed`)).rows[0];
  await admin(`${dossiers}/${confirmed.id}`, "PATCH", { status: "cancelled", reason: "Demande annulée en test" });
  assert.equal((await visitor(`${pub}/training/${training.id}`))[0].seats, 1);
  assert.equal((await admin(`${dossiers}?status=waitlist`)).rows.length, 0, "Aucune demande en liste d’attente");
  // Une place libérée : une nouvelle demande est de nouveau acceptée.
  const freedQuote = await visitor(`${pub}/training/quote`, "POST", trainingSelection);
  await visitor(`${pub}/training`, "POST", { ...enrollment, email: "after-cancel@example.invalid", key: randomUUID(), quote: freedQuote.fingerprint });
  const remaining = (await admin(`${dossiers}?kind=training`)).rows.filter(r => r.status === "received" || r.status === "waitlist");
  await admin(`${root}/sessions/${sessionId}`, "PATCH", { ...definition, capacity: 2, status: "published" });
  for (const row of remaining) await admin(`${dossiers}/${row.id}`, "PATCH", { status: "confirmed" });
  await admin(`${root}/sessions/${sessionId}`, "PATCH", { ...definition, status: "published" }, 409);
  assert.equal((await admin(`${root}/sessions`))[0].confirmed, 2);
  for (const row of remaining) await admin(`${dossiers}/${row.id}`, "PATCH", { status: "cancelled", reason: "Libération de place de test" });
  await admin(`${root}/sessions/${sessionId}`, "PATCH", { ...definition, status: "published" });

  const interest = { trainingId: training.id, variant: "Option B", sessionId: null };
  const interestPrice = await visitor(`${pub}/training/quote`, "POST", interest);
  assert.equal(interestPrice.price, "850.00");
  await visitor(`${pub}/training`, "POST", { ...coordinates, ...interest, quote: interestPrice.fingerprint, key: randomUUID(), situation: "other", funding: "help" });
  assert.equal((await admin(`${dossiers}?kind=interest`)).rows.length, 1);
  assert.equal((await db.select().from(trainings).where(eq(trainings.id, training.id)))[0].price, "690.00");

  const opening = (spaceId: number, at: ReturnType<typeof slot>, offer?: "lancement") => ({ spaceId, slot: at, formula: "hour", guests: 2, offer });
  const rental = async (selection: ReturnType<typeof opening>, email = coordinates.email) => {
    const quote = await visitor(`${pub}/rental/quote`, "POST", selection);
    return visitor(`${pub}/rental`, "POST", { ...coordinates, ...selection, email, quote: quote.fingerprint, key: randomUUID(), use: "Atelier synthétique" });
  };
  await visitor(`${pub}/rental/quote`, "POST", opening(room.id, slot(16, "11:00", "12:00")), 409);
  const adjacent = await visitor(`${pub}/rental/quote`, "POST", opening(room.id, slot(16, "12:00", "13:00")));
  assert.equal(adjacent.price, "20.10");
  await admin(`${root}/rooms/${room.id}`, "PUT", { ...schedule, before: 10 });
  await visitor(`${pub}/rental/quote`, "POST", opening(room.id, slot(16, "12:00", "13:00")), 409);
  await admin(`${root}/rooms/${room.id}`, "PUT", schedule);
  const siteUnknown = await visitor(`${pub}/rental/quote`, "POST", opening(unknown.id, slot(20, "10:00", "11:00")));
  assert.equal(siteUnknown.availability, "unknown"); assert.equal(siteUnknown.price, null);
  assert.equal((await visitor(`${pub}/rental/quote`, "POST", opening(room.id, slot(21, "10:00", "11:00"), "lancement"))).price, null);
  await visitor(`${pub}/rental/quote`, "POST", opening(room.id, slot(21, "06:00", "07:00")), 409);
  await visitor(`${pub}/rental/quote`, "POST", { ...opening(room.id, slot(21, "10:00", "11:00")), guests: 6 }, 400);
  const { id: blockId } = await admin(`${root}/blocks`, "POST", { spaceId: room.id, slot: slot(22, "14:00", "15:30"), type: "closure", reason: "Fermeture synthétique" });
  await visitor(`${pub}/rental/quote`, "POST", opening(room.id, slot(22, "14:30", "15:30")), 409);
  await admin(`${root}/sessions/${sessionId}`, "PATCH", { ...definition, status: "published", slots: [slot(22, "14:15", "15:30")] }, 409);
  assert.equal((await visitor(`${pub}/training/${training.id}`))[0].slots.length, 2);
  await admin(`${root}/blocks/${blockId}/release`, "POST", { reason: "Réouverture synthétique" });
  await admin(`${root}/sessions/${sessionId}`, "PATCH", { ...definition, status: "published", slots: [slot(22, "14:15", "15:30")] });
  assert.equal((await visitor(`${pub}/training/${training.id}`))[0].slots.length, 1);
  await db.insert(bookings).values({ userId: clientUser.id, spaceId: room.id, bookingType: "half_day", status: "confirmed", amount: "50", date: new Date(`${futureDate(24)}T00:00:00Z`), startTime: "14:00", endTime: "16:00" });
  await visitor(`${pub}/rental/quote`, "POST", opening(room.id, slot(24, "14:15", "15:15")), 409);
  const plan = await admin(`${root}/planning?from=${futureDate(21)}&to=${futureDate(27)}&space=${room.id}`);
  assert.ok(plan.entries.some(r => r.type === "training") && plan.entries.some(r => r.type === "legacy"));

  await rental(opening(room.id, slot(26, "11:00", "12:00")));
  await rental(opening(room.id, slot(26, "11:00", "12:00")), "rental-other@example.invalid");
  const waitingRentals = (await admin(`${dossiers}?kind=rental`)).rows;
  assert.equal(waitingRentals.length, 2, "Deux demandes en attente peuvent coexister.");
  const concurrentRooms = await Promise.allSettled(waitingRentals.map(r => admin(`${dossiers}/${r.id}`, "PATCH", { status: "confirmed" })));
  assert.equal(concurrentRooms.filter(r => r.status === "fulfilled").length, 1);
  assert.match(String(concurrentRooms.find(r => r.status === "rejected")?.reason), /chevauche/);
  const occupied = (await admin(`${dossiers}?kind=rental&status=confirmed`)).rows[0];
  await admin(`${dossiers}/${occupied.id}`, "PATCH", { status: "cancelled", reason: "Libération du créneau" });
  assert.equal((await visitor(`${pub}/rental/quote`, "POST", opening(room.id, slot(26, "11:00", "12:00")))).price, "20.10");

  const special = await rental(opening(unknown.id, slot(28, "10:00", "11:00")));
  const specialRow = (await admin(`${dossiers}?kind=rental&id=${unknown.id}`)).rows[0];
  await admin(`${dossiers}/${specialRow.id}`, "PATCH", { status: "confirmed", price: "49.25", priceReason: "Forfait validé à la main", scheduleReason: "Capacité et accueil vérifiés" }, 409);
  const proposed = { status: "proposed", reason: "Autre créneau disponible", proposal: slot(29, "10:00", "11:00"), price: "49.25",
    priceReason: "Tarif validé par l’équipe", scheduleReason: "Capacité et accueil vérifiés" };
  // Espace sans règles : un motif seul ne permet ni confirmation ni proposition tant que la dérogation n'est pas validée.
  await admin(`${dossiers}/${specialRow.id}`, "PATCH", proposed, 409);
  await db.insert(planningSettings).values({ key: "rules_derogation", enabled: true, reason: "Fixture : dérogation explicitement activée", updatedBy: adminUser.id });
  await admin(`${dossiers}/${specialRow.id}`, "PATCH", proposed);
  const awaiting = await admin(`${dossiers}/${specialRow.id}`);
  const event = awaiting.events.find(e => e.to === "proposed");
  assert.equal(awaiting.proposalQuote.price, "49.25");
  assert.equal((await db.select().from(agendaOccupations).where(eq(agendaOccupations.threadId, specialRow.id))).length, 0);
  await client(`${pub}/my/${specialRow.id}`, "GET", undefined, 404);
  let claimCode: string | undefined;
  const simulatedTransport: Parameters<typeof drainSupportMail>[0] = async email => {
    assert.ok(email.to.endsWith("@example.invalid"));
    if (email.to === coordinates.email && email.text.includes(special.reference)) claimCode = email.text.match(/^[a-zA-Z0-9_-]{43}$/m)?.[0] ?? claimCode;
  };
  for (let batch = 0; batch < 3; batch++) await drainSupportMail(simulatedTransport, { origin: "https://example.invalid", team: "staff@example.invalid" });
  assert.ok(claimCode);
  await client("/api/support/claim", "POST", { reference: special.reference, code: claimCode });
  await outsider(`${pub}/my/${specialRow.id}/proposal`, "POST", { version: String(event.id), accept: true }, 404);
  await admin(`${dossiers}/${specialRow.id}`, "PATCH", { ...proposed, reason: "Nouvelle proposition à confirmer" });
  await client(`${pub}/my/${specialRow.id}/proposal`, "POST", { version: String(event.id), accept: true }, 409);
  const owned = await client(`${pub}/my/${specialRow.id}`);
  assert.ok(!owned.events.some((e: object) => "actorId" in e || "data" in e));
  await client(`${pub}/my/${specialRow.id}/proposal`, "POST", { version: String(owned.events[0].id), accept: true });
  assert.equal((await client(`${pub}/my/${specialRow.id}`)).status, "confirmed");
  assert.ok((await db.select().from(agendaOccupations).where(eq(agendaOccupations.threadId, specialRow.id))).length === 1);
  assert.equal((await db.select().from(agendaDossiers).where(eq(agendaDossiers.threadId, specialRow.id)))[0].snapshot.price, null);
  await admin(`${root}/sessions/${sessionId}`, "PATCH", { ...definition, status: "cancelled", slots: [slot(22, "14:15", "15:30")] });
  assert.equal((await visitor(`${pub}/training/${training.id}`))[0].availability, "cancelled");
  await visitor(`${pub}/training/quote`, "POST", trainingSelection, 409);
  assert.equal((await visitor("/api/payments/publishable-key", "GET", undefined, 503)).code, "ONLINE_PAYMENTS_DISABLED");
  console.log("Agenda vérifié : capacité concurrente, annulations, variantes, historique, partage de salle, marges, fermeture, dates Paris, offre, contre-proposition et SMTP simulé.");
} finally {
  await new Promise<void>(resolve => server.close(() => resolve()));
  await db.$client.end();
}
