import { createHmac, randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { agendaDossiers, agendaSessions, reviewInvites, spaces, trainings } from "@shared/schema";
import { shortSpaceName } from "@shared/agenda";
import { db } from "../db";
import { digest, queueSupportMail, type Tx } from "../support/service";

const lifetime = 14 * 24 * 60 * 60_000;
export const reviewInvitationDays = 14;

// Only the atomic confirmed -> completed transition calls this. Historical
// booking records and sessions completed without individual attendance do not.
export async function queueReviewInvitation(tx: Tx, dossier: typeof agendaDossiers.$inferSelect, completedAt: Date) {
  if (dossier.kind === "training" && dossier.trainingId && dossier.sessionId) {
    const [context] = await tx.select({ title: trainings.title, date: agendaSessions.lastAt, status: agendaSessions.status })
      .from(agendaSessions).innerJoin(trainings, eq(trainings.id, agendaSessions.trainingId)).where(eq(agendaSessions.id, dossier.sessionId));
    if (!context || context.status !== "completed" || context.date > completedAt) return;
    await tx.insert(reviewInvites).values({ id: randomUUID(), threadId: dossier.threadId, kind: "training",
      trainingId: dossier.trainingId, title: context.title, experienceDate: context.date }).onConflictDoNothing({ target: reviewInvites.threadId });
  } else if (dossier.kind === "rental" && dossier.spaceId && dossier.current) {
    const experienceDate = new Date(dossier.current.end);
    if (!Number.isFinite(+experienceDate) || experienceDate > completedAt) return;
    const [context] = await tx.select({ title: spaces.name }).from(spaces).where(eq(spaces.id, dossier.spaceId));
    if (!context) return;
    await tx.insert(reviewInvites).values({ id: randomUUID(), threadId: dossier.threadId, kind: "rental",
      spaceId: dossier.spaceId, title: shortSpaceName(context.title), experienceDate }).onConflictDoNothing({ target: reviewInvites.threadId });
  } else return;
  await queueSupportMail(tx, dossier.threadId, "review", `review-invite:${dossier.threadId}`);
}

export function reviewMailEnabled() {
  return process.env.REVIEW_INVITES_MODE === "enabled" && Boolean(process.env.SESSION_SECRET);
}

export async function prepareReviewMail(threadId: string, origin: string) {
  if (!process.env.SESSION_SECRET) throw new Error("Configuration sécurisée des invitations manquante.");
  const secret = process.env.SESSION_SECRET;
  return db.transaction(async tx => {
    const [invite] = await tx.select().from(reviewInvites).where(eq(reviewInvites.threadId, threadId)).for("update");
    if (!invite || invite.usedAt) return { expired: "review_unavailable" } as const;
    const now = Date.now();
    if (invite.expiresAt && +invite.expiresAt <= now) return { expired: "review_expired" } as const;
    const token = createHmac("sha256", secret).update(`experience-review:v1:${invite.id}`).digest("base64url");
    const hashed = digest(token);
    if (invite.digest && invite.digest !== hashed) return { expired: "review_rotated" } as const;
    if (!invite.digest) {
      await tx.update(reviewInvites).set({ digest: hashed, expiresAt: new Date(now + lifetime) }).where(eq(reviewInvites.id, invite.id));
    }
    return { subject: "Votre retour sur votre expérience", body:
      `Vous avez récemment terminé une expérience avec Maison Beaux Lieux. Si vous le souhaitez, vous pouvez laisser votre avis, qu’il soit positif, mitigé ou négatif.\n\nVotre lien personnel, valable ${reviewInvitationDays} jours et utilisable une fois :\n${origin}/donner-un-avis#invitation=${token}\n\nVotre retour est facultatif. Vous pouvez le transmettre à l’équipe sans autoriser sa publication.` } as const;
  });
}
