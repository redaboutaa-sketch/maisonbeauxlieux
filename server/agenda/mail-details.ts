// Détails d'une inscription à une formation pour les e-mails existants (accusé de réception, changement de statut) :
// formation, dates (sans horaire, décision du 13/12/2026), lieu, tarif ou montant validé, statut. Aucune donnée inventée.
import { eq } from "drizzle-orm";
import { agendaDossiers, agendaSessions } from "@shared/schema";
import { parisLocal, trainingStates } from "@shared/agenda";
import { db } from "../db";

const day = (d: string) => new Intl.DateTimeFormat("fr-FR", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date(`${d}T12:00:00Z`));
const euros = (v: string) => `${Number(v).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} € TTC`;

export async function trainingMailDetails(threadId: string, kind: "receipt" | "status") {
  const [dossier] = await db.select().from(agendaDossiers).where(eq(agendaDossiers.threadId, threadId));
  if (!dossier || dossier.kind !== "training") return null;
  const [session] = dossier.sessionId ? await db.select().from(agendaSessions).where(eq(agendaSessions.id, dossier.sessionId)) : [];
  const days = Array.from(new Set((session?.slots ?? dossier.snapshot.dateSlots ?? []).map(s => parisLocal(s.start).slice(0, 10)))).sort();
  const amount = dossier.validatedPrice ?? dossier.snapshot.price;
  const lines = [
    `Formation : ${dossier.snapshot.title}${dossier.snapshot.variant && dossier.snapshot.variant !== "Fonds propres" ? ` (${dossier.snapshot.variant})` : ""}`,
    days.length ? `Dates : ${days.length > 1 ? `du ${day(days[0])} au ${day(days[days.length - 1])}` : day(days[0])}` : "Dates : à annoncer",
    session?.location || dossier.snapshot.location ? `Lieu : ${session?.location || dossier.snapshot.location}` : "",
    amount ? `${kind === "status" && dossier.status === "confirmed" ? "Montant validé" : "Tarif"} : ${euros(amount)}` : "",
    kind === "receipt" ? "Votre demande reste soumise à confirmation par l’équipe : elle ne réserve pas encore de place."
      : `Statut de l’inscription : ${(trainingStates as Record<string, string>)[dossier.status] ?? dossier.status}`,
  ].filter(Boolean);
  return lines.join("\n");
}
