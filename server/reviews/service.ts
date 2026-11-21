import { randomUUID } from "node:crypto";
import { and, avg, count, desc, eq, gt, isNotNull, isNull, type SQL } from "drizzle-orm";
import { z } from "zod";
import { agendaDossiers, reviewEntries, reviewEvents, reviewInvites, supportThreads } from "@shared/schema";
import { type reviewForm, type reviewScope, type ReviewDecision, type ReviewStatus } from "@shared/reviews";
import { db } from "../db";
import { digest, SupportError, type Tx } from "../support/service";

export const publicReviewPageSize = 12;
export const adminReviewPageSize = 30;
const consentVersion = "publication-v1";
const invalidInvitation = () => new SupportError(404, "Ce lien est invalide, a expiré ou a déjà été utilisé.");
const activeInvitation = (token: string) => and(eq(reviewInvites.digest, digest(token)), gt(reviewInvites.expiresAt, new Date()),
  isNull(reviewInvites.usedAt), eq(agendaDossiers.status, "completed"), isNotNull(agendaDossiers.completedAt));

export async function invitationContext(token: string) {
  const [context] = await db.select({ kind: reviewInvites.kind, title: reviewInvites.title, experienceDate: reviewInvites.experienceDate })
    .from(reviewInvites).innerJoin(agendaDossiers, eq(agendaDossiers.threadId, reviewInvites.threadId)).where(activeInvitation(token));
  if (!context) throw invalidInvitation();
  return context;
}

export async function submitReview(input: z.infer<typeof reviewForm>) {
  await db.transaction(async tx => {
    // Lock only the invite. One review per invite is also enforced by a unique key.
    const [invite] = await tx.select({ id: reviewInvites.id }).from(reviewInvites)
      .innerJoin(agendaDossiers, eq(agendaDossiers.threadId, reviewInvites.threadId)).where(activeInvitation(input.token))
      .for("update", { of: reviewInvites });
    if (!invite) throw invalidInvitation();
    await tx.update(reviewInvites).set({ usedAt: new Date() }).where(eq(reviewInvites.id, invite.id));
    await tx.insert(reviewEntries).values({
      id: randomUUID(), inviteId: invite.id, note: input.note, comment: input.comment, displayName: input.displayName,
      profession: input.profession, consent: input.consent, consentVersion, status: input.consent ? "pending" : "internal",
    });
  });
  return { ok: true };
}

export async function publicReviews(scope: z.infer<typeof reviewScope>) {
  const filters = and(eq(reviewEntries.status, "published"), eq(reviewEntries.consent, true), isNull(reviewEntries.withdrawnAt),
    eq(agendaDossiers.status, "completed"), isNotNull(agendaDossiers.completedAt),
    scope.kind ? eq(reviewInvites.kind, scope.kind) : undefined,
    scope.item && scope.kind ? eq(scope.kind === "training" ? reviewInvites.trainingId : reviewInvites.spaceId, scope.item) : undefined);
  return db.transaction(async tx => {
    const rows = await tx.select({ id: reviewEntries.id, note: reviewEntries.note, comment: reviewEntries.comment,
      displayName: reviewEntries.displayName, profession: reviewEntries.profession, publishedAt: reviewEntries.publishedAt,
      kind: reviewInvites.kind, title: reviewInvites.title, experienceDate: reviewInvites.experienceDate })
      .from(reviewEntries).innerJoin(reviewInvites, eq(reviewInvites.id, reviewEntries.inviteId))
      .innerJoin(agendaDossiers, eq(agendaDossiers.threadId, reviewInvites.threadId)).where(filters)
      .orderBy(desc(reviewEntries.publishedAt), desc(reviewEntries.id)).limit(scope.excerpt ? 3 : publicReviewPageSize)
      .offset(scope.excerpt ? 0 : scope.page * publicReviewPageSize);
    const visible = rows.map(row => ({ ...row, experienceDate: row.experienceDate.toISOString(), publishedAt: row.publishedAt!.toISOString() }));
    if (scope.excerpt) return { rows: visible, count: visible.length, average: null };
    const [stats] = await tx.select({ count: count(), average: avg(reviewEntries.note) }).from(reviewEntries)
      .innerJoin(reviewInvites, eq(reviewInvites.id, reviewEntries.inviteId))
      .innerJoin(agendaDossiers, eq(agendaDossiers.threadId, reviewInvites.threadId)).where(filters);
    return { rows: visible, count: stats.count, average: stats.average === null ? null : Number(stats.average) };
  }, { accessMode: "read only", isolationLevel: "repeatable read" });
}

function adminRows(tx: typeof db | Tx, where?: SQL) {
  return tx.select({ id: reviewEntries.id, note: reviewEntries.note, comment: reviewEntries.comment,
    displayName: reviewEntries.displayName, profession: reviewEntries.profession, consent: reviewEntries.consent,
    createdAt: reviewEntries.createdAt, status: reviewEntries.status, version: reviewEntries.version,
    kind: reviewInvites.kind, title: reviewInvites.title, experienceDate: reviewInvites.experienceDate, reference: supportThreads.reference })
    .from(reviewEntries).innerJoin(reviewInvites, eq(reviewInvites.id, reviewEntries.inviteId))
    .innerJoin(supportThreads, eq(supportThreads.id, reviewInvites.threadId)).where(where);
}

export async function teamReviews(status: ReviewStatus | undefined, page: number) {
  return adminRows(db, status ? eq(reviewEntries.status, status) : undefined)
    .orderBy(desc(reviewEntries.createdAt), desc(reviewEntries.id)).limit(adminReviewPageSize + 1).offset(page * adminReviewPageSize);
}

export async function teamReview(id: string) {
  const [row] = await adminRows(db, eq(reviewEntries.id, id));
  if (!row) throw new SupportError(404, "Avis introuvable.");
  const events = await db.select().from(reviewEvents).where(eq(reviewEvents.entryId, id)).orderBy(desc(reviewEvents.id));
  return { row, events };
}

const containsContactDetails = (value: string) => {
  const text = value.normalize("NFKC").replace(/[\u200B-\u200F\u202A-\u202E\u2060\uFEFF]/g, "");
  return /@|https?:\/\/|www\.|(?:\+?\d[\s().-]*){9,}/i.test(text);
};

export async function moderateReview(id: string, actorId: number, decision: ReviewDecision) {
  await db.transaction(async tx => {
    const [current] = await tx.select({ entry: reviewEntries, status: agendaDossiers.status, completion: agendaDossiers.completedAt })
      .from(reviewEntries).innerJoin(reviewInvites, eq(reviewInvites.id, reviewEntries.inviteId))
      .innerJoin(agendaDossiers, eq(agendaDossiers.threadId, reviewInvites.threadId))
      .where(eq(reviewEntries.id, id)).for("update", { of: reviewEntries });
    if (!current) throw new SupportError(404, "Avis introuvable.");
    const { entry } = current;
    if (entry.version !== decision.version || entry.status === "withdrawn") throw new SupportError(409, "L’avis a changé. Actualisez la page avant de continuer.");
    const status = decision.action === "publish" ? "published" : decision.action === "hide" ? "hidden" : "withdrawn";
    if (status === entry.status) throw new SupportError(409, "Cet avis est déjà dans cet état.");
    if (decision.action === "publish") {
      if (decision.reason !== "policy") throw new SupportError(400, "Confirmez que l’avis respecte les règles de publication.");
      if (!entry.consent || current.status !== "completed" || !current.completion) {
        throw new SupportError(409, "La publication nécessite une autorisation et une expérience vérifiée.");
      }
      if ([entry.comment, entry.displayName, entry.profession].some(containsContactDetails)) {
        throw new SupportError(409, "L’original contient des coordonnées ou un lien. Masquez l’avis sans réécrire son texte.");
      }
    } else if (decision.action === "hide" && (decision.reason === "policy" || decision.reason === "withdrawal")) {
      throw new SupportError(400, "Choisissez un motif de modération prévu. La note seule n’est jamais un motif.");
    } else if (decision.action === "withdraw" && decision.reason !== "withdrawal") {
      throw new SupportError(400, "Le retrait est réservé à une demande de la personne.");
    }
    const now = new Date();
    await tx.update(reviewEntries).set({
      status, version: entry.version + 1, ...(status === "published" ? { publishedAt: now } : {}),
      ...(status === "withdrawn" ? { withdrawnAt: now } : {}),
    }).where(eq(reviewEntries.id, id));
    await tx.insert(reviewEvents).values({
      entryId: id, actorId, from: entry.status, to: status, reason: decision.reason, note: decision.note || null,
    });
  });
  return { ok: true };
}

export async function ownReview(threadId: string, clientId: number) {
  const [row] = await db.select({ status: reviewEntries.status, consent: reviewEntries.consent })
    .from(reviewEntries).innerJoin(reviewInvites, eq(reviewInvites.id, reviewEntries.inviteId))
    .innerJoin(supportThreads, eq(supportThreads.id, reviewInvites.threadId))
    .where(and(eq(supportThreads.id, threadId), eq(supportThreads.clientId, clientId)));
  return { review: row ?? null };
}

export async function withdrawOwnReview(threadId: string, clientId: number) {
  await db.transaction(async tx => {
    const [entry] = await tx.select({ id: reviewEntries.id, status: reviewEntries.status, version: reviewEntries.version,
      consent: reviewEntries.consent }).from(reviewEntries)
      .innerJoin(reviewInvites, eq(reviewInvites.id, reviewEntries.inviteId))
      .innerJoin(supportThreads, eq(supportThreads.id, reviewInvites.threadId))
      .where(and(eq(supportThreads.id, threadId), eq(supportThreads.clientId, clientId))).for("update", { of: reviewEntries });
    if (!entry) throw new SupportError(404, "Avis introuvable.");
    if (entry.status === "withdrawn") return;
    if (!entry.consent) throw new SupportError(409, "Cet avis ne dispose pas d’une autorisation de publication.");
    await tx.update(reviewEntries).set({ status: "withdrawn", version: entry.version + 1, withdrawnAt: new Date() }).where(eq(reviewEntries.id, entry.id));
    await tx.insert(reviewEvents).values({ entryId: entry.id, actorId: clientId, from: entry.status, to: "withdrawn", reason: "withdrawal" });
  });
  return { ok: true };
}
