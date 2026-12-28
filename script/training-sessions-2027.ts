export {};
// Intégration idempotente des 18 sessions de formation de janvier et février 2027 (liste du client, 13/12/2026).
//   npx tsx script/training-sessions-2027.ts                  simulation : compare et affiche les écarts, n'écrit rien
//   npx tsx script/training-sessions-2027.ts --appliquer      applique (plafond formations 6 par salle, capacité 6, publication)
//   … --creer-manquantes                                      crée une session absente (horaires internes 09:00–17:00, non affichés)
// Règles : une formation de plusieurs jours = une session ; aucune inscription n'est modifiée ; un tarif divergent est signalé,
// jamais écrasé ; aucune notification n'est envoyée (saveSession ne prévient que si dates, lieu ou annulation changent).
const SESSIONS: [string, string, string, number][] = [
  ["2027-01-04", "2027-01-04", "blanchiment-dentaire", 690], ["2027-01-06", "2027-01-08", "extensions-de-cils", 690],
  ["2027-01-13", "2027-01-13", "head-spa", 690], ["2027-01-14", "2027-01-14", "rehaussement-cils-browlift", 690],
  ["2027-01-15", "2027-01-15", "lissage-bresilien-botox-capillaire", 450], ["2027-01-18", "2027-01-20", "pose-gel-capsules", 750],
  ["2027-01-21", "2027-01-22", "hydra-face-peeling-nano", 935], ["2027-01-26", "2027-01-26", "blanchiment-dentaire", 690],
  ["2027-01-27", "2027-01-29", "extensions-de-cils", 690],
  ["2027-02-01", "2027-02-01", "blanchiment-dentaire", 690], ["2027-02-03", "2027-02-05", "extensions-de-cils", 690],
  ["2027-02-10", "2027-02-10", "head-spa", 690], ["2027-02-11", "2027-02-11", "rehaussement-cils-browlift", 690],
  ["2027-02-12", "2027-02-12", "lissage-bresilien-botox-capillaire", 450], ["2027-02-15", "2027-02-17", "pose-gel-capsules", 750],
  ["2027-02-18", "2027-02-19", "hydra-face-peeling-nano", 935], ["2027-02-23", "2027-02-23", "blanchiment-dentaire", 690],
  ["2027-02-24", "2027-02-26", "extensions-de-cils", 690],
];
const CAPACITY = 4; // décision du 28/12/2026 (6 auparavant)
/** Décision du 13/12/2026 : une location peut être demandée et confirmée jusqu'à 1 heure avant son début. */
const LEAD_MINUTES = 60;
const apply = process.argv.includes("--appliquer");
const createMissing = process.argv.includes("--creer-manquantes");
const { and, eq, ne, asc, inArray } = await import("drizzle-orm");
const { db } = await import("../server/db");
const S = await import("../shared/schema");
const { parisLocal } = await import("../shared/agenda");
const { trainingPriceOptions } = await import("../shared/training-pricing");
const { saveSession } = await import("../server/agenda/sessions");
const { savePolicy, roomConfiguration } = await import("../server/agenda/rooms");

const day = (iso: Date | string) => parisLocal(iso).slice(0, 10);
const [actor] = await db.select({ id: S.users.id }).from(S.users).where(eq(S.users.role, "admin")).orderBy(asc(S.users.id)).limit(1);
if (!actor) throw new Error("Aucun compte de direction : intégration impossible.");
const report: Record<string, unknown>[] = [];
const rooms = new Set<number>();
const plans: { id: string | null; values: Parameters<typeof saveSession>[1]; label: string }[] = [];

for (const [start, end, slug, price] of SESSIONS) {
  const label = `${start}${end !== start ? `→${end}` : ""} ${slug}`;
  const [training] = await db.select().from(S.trainings).where(eq(S.trainings.slug, slug));
  if (!training?.isActive) { report.push({ session: label, état: "FORMATION INTROUVABLE OU INACTIVE (à signaler)" }); continue; }
  const options = trainingPriceOptions(training);
  const lowest = Math.min(...options.map(o => Number(o.price)));
  const candidates = (await db.select().from(S.agendaSessions).where(and(eq(S.agendaSessions.trainingId, training.id), ne(S.agendaSessions.status, "cancelled"))))
    .filter(s => day(s.firstAt) === start && day(new Date(s.lastAt.getTime() - 1)) === end);
  const priceNote = Number(price) === lowest && options.length === 1 ? "conforme" : Number(price) === lowest ? `conforme au plus bas (${options.map(o => `${o.label} ${Number(o.price)} €`).join(", ")} : variante au choix du client)` : `ÉCART : liste ${price} € / catalogue ${options.map(o => `${o.label} ${Number(o.price)} €`).join(", ")} (non modifié)`;
  if (candidates.length > 1) { report.push({ session: label, état: `DOUBLON (${candidates.length} sessions) : à arbitrer, rien n'est modifié` }); continue; }
  const old = candidates[0];
  if (!old) {
    if (!createMissing) { report.push({ session: label, état: "ABSENTE (non créée : relancer avec --creer-manquantes)", tarif: priceNote }); continue; }
    const [usual] = await db.select({ spaceId: S.agendaSessions.spaceId }).from(S.agendaSessions).where(eq(S.agendaSessions.trainingId, training.id)).limit(1);
    const dates: string[] = [];
    for (let d = start; d <= end; d = new Date(Date.parse(`${d}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10)) dates.push(d);
    plans.push({ id: null, label, values: { trainingId: training.id, variant: null, spaceId: usual?.spaceId ?? null, capacity: CAPACITY, staff: 1, location: "Maison Beaux Lieux",
      slots: dates.map(d => ({ start: `${d}T09:00`, end: `${d}T17:00` })), deadline: null, status: "published", priceOverride: null, trainer: "" } as never });
    if (usual?.spaceId) rooms.add(usual.spaceId);
    report.push({ session: label, état: "À CRÉER (horaires internes 09:00–17:00, non affichés)", tarif: priceNote });
    continue;
  }
  const [{ n }] = await db.select({ n: S.agendaDossiers.threadId }).from(S.agendaDossiers).where(eq(S.agendaDossiers.sessionId, old.id)).limit(1).then(r => r.length ? r : [{ n: null }]);
  const changes = [old.capacity !== CAPACITY && `capacité ${old.capacity} → ${CAPACITY}`, old.status === "draft" && "publication (brouillon → publiée)",
    old.priceOverride && `tarif dérogatoire ${old.priceOverride} € conservé`].filter(Boolean);
  if (old.spaceId) rooms.add(old.spaceId);
  report.push({ session: label, id: old.id, état: changes.length ? changes.join(" ; ") : "à jour", tarif: priceNote, inscriptions: n ? "présentes (préservées)" : "aucune" });
  if (old.capacity !== CAPACITY || old.status === "draft") {
    plans.push({ id: old.id, label, values: { trainingId: old.trainingId, variant: old.variant, spaceId: old.spaceId, capacity: CAPACITY, staff: old.staff ?? 1,
      location: old.location, trainer: old.trainer ?? "", deadline: old.deadline ? parisLocal(old.deadline) : null, status: "published",
      priceOverride: old.priceOverride, overrideReason: old.overrideReason ?? undefined,
      slots: old.slots.map(s => ({ start: parisLocal(s.start), end: parisLocal(s.end) })) } as never });
  }
}

// Règles des salles (décisions du 13/12/2026) : plafond formations 4 apprenantes depuis le 28/12/2026 (intervenant·e·s en plus) pour les salles qui
// accueillent ces sessions ; délai minimum de réservation 60 min pour toutes les salles. Capacité des locations inchangée.
const roomPlans: number[] = [];
const roomChanges: Record<number, string[]> = {};
for (const { spaceId } of await db.select({ spaceId: S.agendaPolicies.spaceId }).from(S.agendaPolicies)) {
  const { policy } = await roomConfiguration(db, spaceId);
  if (!policy) continue;
  const changes = [rooms.has(spaceId) && policy.trainingSeats !== CAPACITY && `plafond formations → ${CAPACITY}`, policy.lead !== LEAD_MINUTES && `délai minimum ${policy.lead ?? "—"} → ${LEAD_MINUTES} min`].filter(Boolean) as string[];
  if (changes.length) { roomPlans.push(spaceId); roomChanges[spaceId] = changes; }
}
console.log(JSON.stringify({ mode: apply ? "application" : "simulation", sessions: report, salles: roomChanges, sessionsAModifier: plans.map(p => p.label) }, null, 2));

if (apply) {
  for (const id of roomPlans) {
    const { policy } = await roomConfiguration(db, id);
    await savePolicy(id, { ...policy!, ...(rooms.has(id) ? { trainingSeats: CAPACITY } : {}), lead: LEAD_MINUTES,
      reason: "Décisions de la direction des 13/12 et 28/12/2026 : formations à 4 places apprenant (intervenant·e·s en plus) ; réservation jusqu’à 1 h avant le début" }, actor.id);
  }
  const done: string[] = [];
  for (const plan of plans) { await saveSession(plan.id, plan.values, actor.id); done.push(plan.label); }
  console.log(JSON.stringify({ appliqué: { salles: roomPlans.length, sessions: done } }, null, 2));
}
void inArray;
process.exit(0);
