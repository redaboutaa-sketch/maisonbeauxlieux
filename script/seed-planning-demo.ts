// Jeu de démonstration synthétique du planning d'accueil.
// Cibles autorisées : base jetable des tests isolés (maison_support_fixture), base de démonstration partageable (mbl_demo,
// uniquement des données fictives) ou base de recette (mbl_recette, copie : le jeu s'ajoute sans modifier l'existant).
// Jamais la production. Identités fictives @example.test, espaces de démonstration marqués « (fictif) ».
// Écrit sur la sortie standard un JSON { accounts, threads, rooms } pour les tests navigateur ; les mots de passe
// sont générés aléatoirement et ne doivent être conservés que dans un fichier local protégé.
import { randomBytes, randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";

const target = process.env.PLANNING_DEMO_TARGET;
const url = process.env.DATABASE_URL ?? "";
const database = url.split("/").pop()?.split("?")[0];
if (!((target === "fixture" && database === "maison_support_fixture") || (target === "demo" && database === "mbl_demo") || (target === "recette" && database === "mbl_recette"))) {
  throw new Error("Jeu de démonstration réservé à la base jetable, à mbl_demo ou à mbl_recette (PLANNING_DEMO_TARGET).");
}
if (/mbl_prod/.test(url)) throw new Error("Production refusée.");
const { db } = await import("../server/db");
const S = await import("../shared/schema");
const { parisLocal, parseParis, proposedSpaceRules, spaceCapacityText } = await import("../shared/agenda");
const { validityEnd } = await import("../server/planning/balance");
const { default: bcrypt } = await import("bcryptjs");

const marker = "demo-planning-salle-a";
if (process.env.PLANNING_DEMO_RESET === "1") {
  // Retire uniquement les données fictives créées par ce script (comptes demo-*@example.test, espaces et formation demo-planning-*).
  const n = await db.transaction(async tx => {
    const { sql } = await import("drizzle-orm");
    const demoThreads = sql`(select id from support_threads where email like 'demo-%@example.test')`;
    const demoUsers = sql`(select id from users where email like 'demo-%@example.test')`;
    const demoSpaces = sql`(select id from spaces where slug like 'demo-planning-%')`;
    const demoSessions = sql`(select s.id from agenda_sessions s join trainings t on t.id = s.training_id where t.slug = 'demo-planning-cils')`;
    const demoForfaits = sql`(select id from bookings where user_id in ${demoUsers})`;
    const steps = [
      sql`delete from credit_notices where booking_id in ${demoForfaits}`, sql`delete from credit_validity where booking_id in ${demoForfaits}`,
      sql`delete from credit_movements where booking_id in ${demoForfaits} or thread_id in ${demoThreads}`,
      sql`delete from credit_uses where booking_id in ${demoForfaits} or thread_id in ${demoThreads}`,
      sql`delete from planning_decisions where thread_id in ${demoThreads}`, sql`delete from planning_alerts where thread_id in ${demoThreads}`,
      sql`delete from support_mail_events where mail_id in (select id from support_mail where thread_id in ${demoThreads})`,
      sql`delete from support_mail where thread_id in ${demoThreads}`, sql`delete from support_notifications where thread_id in ${demoThreads}`,
      sql`delete from support_history where thread_id in ${demoThreads}`, sql`delete from support_claims where thread_id in ${demoThreads}`,
      sql`delete from review_invites where thread_id in ${demoThreads} or space_id in ${demoSpaces}`,
      sql`delete from agenda_events where thread_id in ${demoThreads} or space_id in ${demoSpaces} or session_id in ${demoSessions}`,
      sql`delete from agenda_occupations where space_id in ${demoSpaces}`, sql`delete from agenda_dossiers where thread_id in ${demoThreads}`,
      sql`delete from support_messages where thread_id in ${demoThreads}`, sql`delete from support_threads where id in ${demoThreads}`,
      sql`delete from agenda_sessions where id in ${demoSessions}`, sql`delete from agenda_policies where space_id in ${demoSpaces}`,
      sql`delete from forfait_slots where booking_id in (select id from bookings where user_id in ${demoUsers})`, sql`delete from bookings where user_id in ${demoUsers}`,
      sql`delete from contact_messages where email like 'demo-%@example.test'`,
      // Les comptes fictifs et leurs rôles sont conservés (leurs mots de passe sont renouvelés au réensemencement).
      sql`delete from spaces where slug like 'demo-planning-%'`, sql`delete from trainings where slug = 'demo-planning-cils'`,
    ];
    let total = 0;
    for (const step of steps) total += (await tx.execute(step)).rowCount ?? 0;
    return total;
  });
  console.error(`Données de démonstration retirées : ${n} ligne(s).`);
}
const [existing] = await db.select().from(S.spaces).where(eq(S.spaces.slug, marker));
if (existing) {
  console.error("Jeu de démonstration déjà présent : aucune écriture.");
  await db.$client.end();
  process.exit(3);
}
const tag = target === "fixture" ? "" : " (fictif)";
const day = (n: number) => parisLocal(new Date(Date.now() + n * 86_400_000)).slice(0, 10);
const at = (n: number, hm: string) => parseParis(`${day(n)}T${hm}`);
// Jour ouvré (lundi–samedi) à partir de J+n, pour les données qui ne doivent pas tomber un dimanche (sur rendez-vous).
const wd = (n: number) => new Date(`${day(n)}T12:00:00Z`).getUTCDay() === 0 ? n + 1 : n;
const slot = (n: number, a: string, b: string) => ({ start: at(n, a).toISOString(), end: at(n, b).toISOString() });
const pass = () => `Demo-${randomBytes(9).toString("base64url")}`;
const hash = (p: string) => bcrypt.hash(p, 10);

const accounts: Record<string, { email: string; password: string; id?: number }> = {
  direction: { email: "demo-direction@example.test", password: pass() },
  planning: { email: "demo-planning@example.test", password: pass() },
  accueil: { email: "demo-accueil@example.test", password: pass() },
  ambre: { email: "demo-ambre@example.test", password: pass() },
  chloe: { email: "demo-chloe@example.test", password: pass() },
};
const names: Record<string, [string, string]> = { direction: ["Diane", "Direction"], planning: ["Paul", "Planning"], accueil: ["Alice", "Accueil"], ambre: ["Ambre", "Lefèvre"], chloe: ["Chloé", "Bernard"] };

const out = await db.transaction(async tx => {
  for (const [key, account] of Object.entries(accounts)) {
    const [user] = await tx.insert(S.users).values({ firstName: names[key][0], lastName: names[key][1], email: account.email, password: await hash(account.password),
      role: key === "direction" ? "admin" : "client", phone: "0600000000" })
      .onConflictDoUpdate({ target: S.users.email, set: { password: await hash(account.password) } }).returning({ id: S.users.id });
    account.id = user.id;
  }
  const directionId = accounts.direction.id!;
  for (const key of ["planning", "accueil"] as const) {
    await tx.insert(S.supportAgents).values({ userId: accounts[key].id!, grantedBy: directionId }).onConflictDoNothing();
    await tx.insert(S.planningRoles).values({ userId: accounts[key].id!, role: key, grantedBy: directionId }).onConflictDoNothing();
  }
  const room = (name: string, slug: string, half = "35.00", full = "55.00") => ({ name: `${name}${tag}`, slug, description: "Espace de démonstration du planning (données fictives).", surface: 15,
    capacity: spaceCapacityText, hourlyPrice: "18.00", halfDayPrice: half, dayPrice: full, equipment: [], usageTypes: [] });
  // Six équivalents fictifs des espaces réels, plus un espace laissé « à compléter » pour montrer le blocage.
  const [a, b, c, d, e, f, g] = await tx.insert(S.spaces).values([
    room("Espace Essentiel", marker), room("Espace Équilibre", "demo-planning-salle-b"), room("Salon (règles à compléter)", "demo-planning-salle-c"),
    room("Espace Éclat", "demo-planning-salle-d", "40.00", "65.00"), room("Espace Signature", "demo-planning-salle-e", "45.00", "85.00"),
    room("Espace Élégance", "demo-planning-salle-f", "55.00", "95.00"), room("Espace Prestige", "demo-planning-salle-g", "65.00", "110.00"),
  ]).returning();
  // Règles proposées le 29/11/2026 (capacité 5 fixée par l'utilisateur ; marges 15/15, délai 2 h, durées 1 h + 30 min / 4 h / 8 h).
  const rules = { ...proposedSpaceRules, reason: "Proposition du 29/11/2026 (configuration de préproduction, données fictives)" };
  const d1 = { openings: proposedSpaceRules.openings, appointmentDays: [0] };
  const partial = { capacity: null, before: null, after: null, lead: null, ...d1, rates: [], reason: "Espace de démonstration laissé à compléter" };
  await tx.insert(S.agendaPolicies).values([...[a, b, d, e, f, g].map(r => ({ spaceId: r.id, data: rules, editorId: directionId })), { spaceId: c.id, data: partial, editorId: directionId }]);
  const [training] = await tx.insert(S.trainings).values({ title: `Extension de cils${tag}`, slug: "demo-planning-cils", duration: "2 jours", description: "Formation de démonstration (fictive).",
    audience: "Professionnels", price: "390.00", priceOptions: [{ label: "Standard", price: "390.00" }], isActive: true }).returning();

  const threadIds: Record<string, string> = {};
  let refs = 0;
  const thread = async (key: string, kind: "space_request" | "question" | "training_date_interest" | "training_application", name: string, email: string, subject: string, message: string,
    context: { spaceId?: number; trainingId?: number; label?: string } = {}, clientId?: number, ageHours = 2) => {
    const id = randomUUID();
    const created = new Date(Date.now() - ageHours * 3600_000);
    await tx.insert(S.supportThreads).values({ id, submissionKey: randomUUID(), submissionHash: "demo", reference: `MB-DE${String(++refs).padStart(2, "0")}${randomBytes(6).toString("hex").toUpperCase()}`,
      kind, category: kind === "space_request" ? "location" : kind === "question" ? "autre" : "formation", subject, name, email, phone: "0600000000",
      spaceId: context.spaceId, trainingId: context.trainingId, contextLabel: context.label, clientId, createdAt: created, updatedAt: created });
    await tx.insert(S.supportMessages).values({ threadId: id, key: randomUUID(), author: "client", body: message, createdAt: created });
    await tx.insert(S.supportHistory).values({ threadId: id, action: "created", toValue: "new", createdAt: created });
    for (const recipient of [directionId, accounts.planning.id!, accounts.accueil.id!]) {
      await tx.insert(S.supportNotifications).values({ threadId: id, audience: "team", recipientId: recipient, kind: "created", eventKey: `demo:new:${id}:${recipient}` });
    }
    threadIds[key] = id;
    return id;
  };
  const quote = (title: string, s: { start: string; end: string } | null, price: string | null, availability = "checked") =>
    ({ price, currency: "EUR" as const, availability, title, duration: s ? `${(Date.parse(s.end) - Date.parse(s.start)) / 3600_000} h` : "", dateSlots: s ? [s] : [], variant: "À l’heure" });
  const rental = async (key: string, who: [string, string], email: string, space: typeof a, s: { start: string; end: string }, status: "received" | "confirmed" | "proposed",
    opts: { clientId?: number; ageHours?: number; proposal?: { start: string; end: string }; price?: string; issuedHoursAgo?: number } = {}) => {
    const id = await thread(key, "space_request", `${who[0]} ${who[1]}`, email, `Demande de location · ${space.name}`, `Bonjour, je souhaite louer ${space.name} pour un soin.`,
      { spaceId: space.id, label: space.name }, opts.clientId, opts.ageHours);
    const hours = (Date.parse(s.end) - Date.parse(s.start)) / 3600_000;
    const price = space.id === c.id ? null : (opts.price ?? (18 * hours).toFixed(2));
    await tx.insert(S.agendaDossiers).values({ threadId: id, kind: "rental", spaceId: space.id, status, current: s, snapshot: quote(space.name, s, price, space.id === c.id ? "unknown" : "checked"),
      form: { formula: "hour", offer: null, use: "Soin de démonstration", guests: 1, needs: null, organisation: null },
      validatedPrice: status === "confirmed" ? price : null, proposal: opts.proposal ?? null, proposalQuote: opts.proposal ? quote(space.name, opts.proposal, price) : null });
    await tx.insert(S.agendaEvents).values({ threadId: id, spaceId: space.id, field: "status", to: "received" });
    if (status === "confirmed") {
      await tx.insert(S.agendaOccupations).values({ id: randomUUID(), type: "rental", threadId: id, spaceId: space.id, startsAt: new Date(s.start), endsAt: new Date(s.end), before: 15, after: 15 });
      await tx.insert(S.agendaEvents).values({ threadId: id, spaceId: space.id, actorId: accounts.planning.id!, field: "status", from: "received", to: "confirmed", data: { price } });
    }
    if (status === "proposed") await tx.insert(S.agendaEvents).values({ threadId: id, spaceId: space.id, actorId: accounts.planning.id!, field: "status", from: "received", to: "proposed",
      reason: "Ce créneau vous convient-il ?", data: { proposal: opts.proposal }, ...(opts.issuedHoursAgo ? { at: new Date(Date.now() - opts.issuedHoursAgo * 3600_000) } : {}) });
    return id;
  };

  // Session de formation sur deux jours (J+1 et J+2, 13:30–17:00) dans l'Espace Essentiel.
  const sessionId = randomUUID();
  const sessionSlots = [slot(1, "13:30", "17:00"), slot(2, "13:30", "17:00")];
  await tx.insert(S.agendaSessions).values({ id: sessionId, trainingId: training.id, spaceId: a.id, variant: "Standard", capacity: 4, staff: 1, slots: sessionSlots,
    firstAt: new Date(sessionSlots[0].start), lastAt: new Date(sessionSlots[1].end), location: "Vendeville (démonstration)", status: "published" });
  for (const s of sessionSlots) await tx.insert(S.agendaOccupations).values({ id: randomUUID(), type: "training", sessionId, spaceId: a.id, startsAt: new Date(s.start), endsAt: new Date(s.end), before: 15, after: 15 });
  for (const [i, who] of [["Inès", "Roux"], ["Jade", "Petit"]].entries()) {
    const id = await thread(`stagiaire${i}`, "training_application", `${who[0]} ${who[1]}`, `demo-stagiaire${i}@example.test`, `Demande d’inscription · ${training.title}`, "Inscription.", { trainingId: training.id, label: training.title }, undefined, 72);
    await tx.insert(S.agendaDossiers).values({ threadId: id, kind: "training", sessionId, trainingId: training.id, status: "confirmed", snapshot: { ...quote(training.title, null, "390.00", "open"), dateSlots: sessionSlots },
      funding: "personal", fundingStatus: "not_needed", form: { situation: "professional", organisation: null } });
  }

  // Demandes à traiter : location d'Ambre (J+2 10:00–12:00), question sans date, intérêt sans date.
  await rental("ambre", ["Ambre", "Lefèvre"], accounts.ambre.email, a, slot(2, "10:00", "12:00"), "received", { clientId: accounts.ambre.id, ageHours: 20 });
  // Demande dans l'espace aux règles incomplètes : confirmation et proposition bloquées tant que les règles manquent (un motif ne suffit pas).
  await rental("ines", ["Inès", "Roux"], "demo-ines@example.test", c, slot(2, "14:00", "16:00"), "received", { ageHours: 10 });
  await thread("question", "question", "Quentin Garnier", "demo-quentin@example.test", "Location un samedi ?", "Bonjour, est-il possible de louer une cabine un samedi matin, et à quel tarif ?", {}, undefined, 30);
  const interest = await thread("interest", "training_date_interest", "Iris Moreau", "demo-iris@example.test", `Intérêt pour les prochaines dates · ${training.title}`, "Quelles sont les prochaines dates ?", { trainingId: training.id, label: training.title }, undefined, 50);
  await tx.insert(S.agendaDossiers).values({ threadId: interest, kind: "interest", trainingId: training.id, status: "received", snapshot: quote(training.title, null, "390.00", "interest"), funding: "personal", fundingStatus: "pending", form: { situation: "professional", organisation: null } });
  await tx.insert(S.agendaEvents).values({ threadId: interest, field: "status", to: "received" });
  // Réservations confirmées : arrivée aujourd'hui, journée dense (J+3), réservation de Chloé (compte client lié) pour la proposition de déplacement.
  await rental("basile", ["Basile", "Martin"], "demo-basile@example.test", b, slot(0, "09:30", "11:30"), "confirmed", { ageHours: 96 });
  await rental("basile2", ["Basile", "Martin"], "demo-basile@example.test", b, slot(0, "16:00", "18:00"), "confirmed", { ageHours: 96 });
  for (const [i, [h1, h2]] of [["09:15", "10:15"], ["10:45", "11:45"], ["12:15", "13:15"], ["13:45", "14:45"], ["15:15", "16:15"]].entries()) {
    await rental(`dense${i}`, [["Lina", "Noé", "Maya", "Rose", "Zoé"][i], "Dupont"], `demo-dense${i}@example.test`, a, slot(3, h1, h2), "confirmed", { ageHours: 120 });
  }
  await rental("chloe", ["Chloé", "Bernard"], accounts.chloe.email, b, slot(4, "10:00", "12:00"), "confirmed", { clientId: accounts.chloe.id, ageHours: 100 });
  // Deux propositions concurrentes non bloquantes sur le même créneau (J+5).
  await rental("prop1", ["Élise", "Faure"], "demo-elise@example.test", b, slot(5, "14:00", "16:00"), "proposed", { proposal: slot(5, "14:00", "16:00"), ageHours: 40 });
  await rental("prop2", ["Hugo", "Lambert"], "demo-hugo@example.test", b, slot(5, "14:00", "16:00"), "proposed", { proposal: slot(5, "14:30", "16:30"), ageHours: 30 });
  // D4 : une proposition émise il y a 50 h (rappel dû) et une autre il y a 74 h (expiration due), traitées par le minuteur de préproduction.
  await rental("relance", ["Gaspard", "Roy"], "demo-gaspard@example.test", b, slot(wd(7), "10:00", "12:00"), "proposed", { proposal: slot(wd(7), "10:00", "12:00"), ageHours: 60, issuedHoursAgo: 50 });
  await rental("echeance", ["Yanis", "Perrin"], "demo-yanis@example.test", b, slot(wd(7), "14:00", "16:00"), "proposed", { proposal: slot(wd(7), "14:00", "16:00"), ageHours: 80, issuedHoursAgo: 74 });
  // D4 · Déplacements proposés (réservation actuelle conservée) : l'un émis il y a 50 h (rappel), l'autre il y a 74 h (expiration).
  for (const [key, who, space, current, proposal, ago] of [
    ["move_relance", ["Nina", "Caron"], b, slot(wd(8), "14:00", "15:00"), slot(wd(8), "17:00", "18:00"), 50],
    ["move_echeance", ["Omar", "Lefort"], a, slot(wd(8), "10:00", "11:00"), slot(wd(8), "18:00", "19:00"), 74],
  ] as const) {
    const id = await rental(key, [who[0], who[1]], `demo-${key.replace("_", "-")}@example.test`, space, current, "confirmed", { proposal, ageHours: ago + 30 });
    await tx.insert(S.agendaEvents).values({ threadId: id, spaceId: space.id, actorId: accounts.planning.id!, field: "reschedule", from: `${current.start}/${current.end}`, to: "proposed",
      reason: "Ce nouvel horaire vous conviendrait-il ?", data: { mode: "propose", previous: current, previousSpace: space.id, next: proposal, nextSpace: space.id }, at: new Date(Date.now() - ago * 3600_000) });
  }
  // Conflit réel : une fermeture saisie par-dessus une location confirmée (J+6).
  const victim = await rental("conflict", ["Nora", "Blanc"], "demo-nora@example.test", a, slot(6, "10:00", "11:00"), "confirmed", { ageHours: 140 });
  await tx.insert(S.agendaOccupations).values({ id: randomUUID(), type: "closure", spaceId: a.id, startsAt: at(6, "09:00"), endsAt: at(6, "12:00"), note: "Intervention technique (démonstration)" });
  void victim;
  // Historique : forfait annulé avec un créneau resté « confirmé » (J+1, Atelier) et ancienne réservation sans horaire (J+2, Salon).
  const [forfait] = await tx.insert(S.bookings).values({ userId: accounts.ambre.id!, spaceId: b.id, bookingType: "forfait_10h", status: "cancelled", amount: "180", date: null }).returning();
  await tx.insert(S.forfaitSlots).values({ bookingId: forfait.id, spaceId: b.id, date: day(1), startTime: "09:00", endTime: "11:00", hours: 2, status: "confirmed" });
  await tx.insert(S.bookings).values({ userId: accounts.chloe.id!, spaceId: c.id, bookingType: "half_day", status: "confirmed", amount: "60", date: new Date(`${day(2)}T00:00:00Z`), startTime: null, endTime: null });
  // D7 : forfait actif de Chloé (10 h, payé), deux créneaux : l'un débité avant le registre (constat), l'autre tracé à la réservation.
  const [pack] = await tx.insert(S.bookings).values({ userId: accounts.chloe.id!, spaceId: b.id, bookingType: "forfait_10h", status: "confirmed", paymentStatus: "paid", amount: "180", date: null }).returning();
  await tx.insert(S.forfaitSlots).values({ bookingId: pack.id, spaceId: b.id, date: day(3), startTime: "14:00", endTime: "16:00", hours: 2, status: "confirmed" });
  const [traced] = await tx.insert(S.forfaitSlots).values({ bookingId: pack.id, spaceId: b.id, date: day(8), startTime: "10:00", endTime: "13:00", hours: 3, status: "confirmed" }).returning();
  await tx.insert(S.creditMovements).values({ bookingId: pack.id, slotId: traced.id, kind: "debit", minutes: 180, source: "reservation", eventKey: `slot:${traced.id}:debit`, actorId: accounts.chloe.id! });
  // Forfaits du nouveau planning : demande de Chloé à régler par forfait (J+9, 2 h) et réservation déjà réglée (J+10, 2 h 30, Signature).
  await rental("chloe_forfait", ["Chloé", "Bernard"], accounts.chloe.email, b, slot(wd(9), "10:00", "12:00"), "received", { clientId: accounts.chloe.id, ageHours: 6 });
  const used = await rental("chloe_use", ["Chloé", "Bernard"], accounts.chloe.email, e, slot(wd(10), "14:00", "16:30"), "confirmed", { clientId: accounts.chloe.id, ageHours: 30, price: "0.00" });
  await tx.insert(S.creditUses).values({ threadId: used, bookingId: pack.id, spaceId: e.id, minutes: 150, startsAt: at(wd(10), "14:00") });
  await tx.insert(S.creditMovements).values({ bookingId: pack.id, threadId: used, kind: "debit", minutes: 150, source: "reservation", eventKey: `use:${used}:debit`, actorId: accounts.planning.id! });
  // Validité proposée (12 mois) : dates d'achat fictives choisies pour montrer J-30 (Chloé), J-7 et l'échéance (Ambre).
  const purchasedFor = (daysLeft: number) => { const [y, m, dd] = day(daysLeft).split("-").map(Number); const last = new Date(Date.UTC(y - 1, m, 0)).getUTCDate();
    return `${y - 1}-${String(m).padStart(2, "0")}-${String(Math.min(dd, last)).padStart(2, "0")}`; };
  const [soon] = await tx.insert(S.bookings).values({ userId: accounts.ambre.id!, spaceId: a.id, bookingType: "forfait_30h", status: "confirmed", paymentStatus: "paid", amount: "430", date: null }).returning();
  const [expired] = await tx.insert(S.bookings).values({ userId: accounts.ambre.id!, spaceId: a.id, bookingType: "forfait_10h", status: "confirmed", paymentStatus: "paid", amount: "170", date: null }).returning();
  for (const [bookingId, left] of [[pack.id, 25], [soon.id, 5], [expired.id, -10]] as const) {
    const purchasedOn = purchasedFor(left);
    await tx.insert(S.creditValidity).values({ bookingId, purchasedOn, expiresOn: validityEnd(purchasedOn), source: "démonstration", recordedBy: directionId, reason: "Date d’achat fictive (démonstration)" });
  }
  // Ancien message (avant le nouveau module), retrouvable par la recherche en lecture seule.
  await tx.insert(S.contactMessages).values({ name: "Ancienne Cliente Démo", email: "demo-ancien@example.test", subject: "Ancien message de démonstration", message: "Bonjour, ceci est un ancien message (démonstration)." });
  return { rooms: { essentiel: a.id, atelier: b.id, equilibre: b.id, salon: c.id, eclat: d.id, signature: e.id, elegance: f.id, prestige: g.id }, sessionId, threads: threadIds, trainingId: training.id,
    forfait: pack.id, forfaits: { chloe: pack.id, ambreSoon: soon.id, ambreExpired: expired.id } };
});
console.log(JSON.stringify({ target, accounts, ...out }));
await db.$client.end();
