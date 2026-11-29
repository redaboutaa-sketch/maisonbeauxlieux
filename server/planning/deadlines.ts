// D4 · Propositions valables 72 heures, rappel à 48 heures, calculés depuis l'émission de la proposition applicable
// (événement qui l'a émise ; un renvoi strictement identique n'en crée pas et ne réinitialise donc pas le délai).
// Traitement idempotent : verrou du fil, puis contrôle des traces existantes ; e-mails par la file (clé unique).
// Aucun minuteur n'est démarré sans PLANNING_PROPOSAL_DEADLINES=enabled (préproduction uniquement).
import { and, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { agendaDossiers, agendaEvents, supportThreads } from "@shared/schema";
import { formatParis } from "@shared/agenda";
import { db } from "../db";
import { notifyTeam, type Tx } from "../support/service";
import { activeProposalEvent } from "../agenda/dossiers";
import { notifyAgendaClient } from "../agenda/sessions";

export const proposalDelays = { reminderHours: 48, expiryHours: 72 } as const;
const hours = (h: number) => h * 3600_000;

export function proposalDeadlines(issuedAt: Date) {
  return { issuedAt, remindAt: new Date(issuedAt.getTime() + hours(proposalDelays.reminderHours)), expiresAt: new Date(issuedAt.getTime() + hours(proposalDelays.expiryHours)) };
}

/** Échéances de la proposition active d'un dossier (null si aucune). */
export async function activeDeadlines(store: typeof db | Tx, threadId: string, move: boolean) {
  const event = await activeProposalEvent(store, threadId, move);
  return event ? { eventId: event.id, ...proposalDeadlines(event.at) } : null;
}

const traced = async (tx: Tx, threadId: string, field: string, proposalEvent: number) =>
  (await tx.select({ id: agendaEvents.id }).from(agendaEvents).where(and(eq(agendaEvents.threadId, threadId), eq(agendaEvents.field, field),
    sql`(${agendaEvents.data}->>'proposalEvent')::int = ${proposalEvent}`)).limit(1)).length > 0;

export async function processProposalDeadlines(now = new Date()) {
  const candidates = await db.select({ threadId: agendaDossiers.threadId }).from(agendaDossiers)
    .where(and(eq(agendaDossiers.kind, "rental"), isNotNull(agendaDossiers.proposal), inArray(agendaDossiers.status, ["proposed", "confirmed"])));
  const result = { reminded: [] as string[], expired: [] as string[] };
  for (const { threadId } of candidates) {
    const outcome = await db.transaction(async tx => {
      // Même ordre de verrouillage que les décisions : fil, puis dossier.
      const [thread] = await tx.select().from(supportThreads).where(eq(supportThreads.id, threadId)).for("update");
      const [row] = await tx.select().from(agendaDossiers).where(eq(agendaDossiers.threadId, threadId)).for("update");
      // Proposition déjà acceptée, refusée, retirée ou expirée : plus rien à rappeler ni à expirer.
      if (!thread || !row?.proposal || !["proposed", "confirmed"].includes(row.status)) return null;
      const move = row.status === "confirmed";
      const deadline = await activeDeadlines(tx, threadId, move);
      if (!deadline) return null;
      const until = formatParis(deadline.expiresAt.toISOString());
      if (now >= deadline.expiresAt) {
        if (await traced(tx, threadId, "proposal_expired", deadline.eventId)) return null;
        const message = move
          ? `La proposition de déplacement est arrivée à échéance le ${until} sans réponse : votre réservation actuelle est conservée.`
          : `La proposition de créneau est arrivée à échéance le ${until} sans réponse : votre demande repasse en étude. L’équipe revient vers vous.`;
        await tx.update(agendaDossiers).set({ updatedAt: now, proposal: null, proposalQuote: null, ...(move ? {} : { status: "review", validatedPrice: null }) })
          .where(eq(agendaDossiers.threadId, threadId));
        const [event] = await tx.insert(agendaEvents).values({ threadId, spaceId: row.spaceId, field: move ? "reschedule" : "status", from: "proposed", to: move ? "expired" : "review",
          reason: message, data: { expired: true, proposalEvent: deadline.eventId, proposal: row.proposal, expiresAt: deadline.expiresAt.toISOString() }, at: now }).returning();
        await tx.insert(agendaEvents).values({ threadId, spaceId: row.spaceId, field: "proposal_expired", to: move ? "move" : "initial",
          data: { proposalEvent: deadline.eventId, event: event.id }, at: now });
        await notifyTeam(tx, thread, "message", `proposal-expired:${deadline.eventId}`);
        await notifyAgendaClient(tx, threadId, `proposal-expired:${deadline.eventId}`);
        return "expired" as const;
      }
      if (now >= deadline.remindAt) {
        if (await traced(tx, threadId, "proposal_reminder", deadline.eventId)) return null;
        await tx.insert(agendaEvents).values({ threadId, spaceId: row.spaceId, field: "proposal_reminder", to: move ? "move" : "initial",
          reason: `Rappel : la proposition reste valable jusqu’au ${until}.`, data: { proposalEvent: deadline.eventId, expiresAt: deadline.expiresAt.toISOString() }, at: now });
        await notifyAgendaClient(tx, threadId, `proposal-reminder:${deadline.eventId}`);
        return "reminded" as const;
      }
      return null;
    });
    if (outcome) result[outcome].push(threadId);
  }
  return result;
}

/** Minuteur de préproduction, explicitement activé ; absent par défaut (production comprise). */
export function startProposalDeadlines() {
  if (process.env.PLANNING_PROPOSAL_DEADLINES !== "enabled") return null;
  const tick = () => processProposalDeadlines().catch(error => console.error("Échéances des propositions :", error instanceof Error ? error.message : ""));
  const timer = setInterval(tick, 10 * 60_000);
  timer.unref();
  void tick();
  return timer;
}
