// Demandes d'avis Google après une prestation réelle. Désactivées par défaut : il faut GOOGLE_REVIEW_REQUESTS_MODE=enabled sur le serveur,
// l'activation dans l'administration et la messagerie du site. Toutes les personnes reçoivent la même demande : aucun tri selon la satisfaction.
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { and, asc, eq, gte, inArray, isNotNull, lt, lte, ne, sql } from "drizzle-orm";
import { agendaDossiers, googleOptouts, googleRequests, modelesCreneaux, modelesReservations, reviewInvites, supportThreads } from "@shared/schema";
import { mailPreview, reviewLinks, type RequestKind } from "@shared/google-reviews";
import { db } from "../db";
import { sendSupportEmail } from "../email";
import { reviewMailEnabled } from "../reviews/invitations";
import { failure, mailSettings } from "../support/mail";
import { currentSettings } from "./service";

const day = 86400_000, quiet = 180 * day, tooOld = 45 * day;
export const requestsHostEnabled = () => process.env.GOOGLE_REVIEW_REQUESTS_MODE === "enabled" && Boolean(process.env.SESSION_SECRET);
const mac = (purpose: string, value: string) => createHmac("sha256", process.env.SESSION_SECRET ?? "").update(`${purpose}:${value}`).digest("base64url");
export const personHash = (email: string) => mac("avis-google-personne", email.trim().toLowerCase());
export const optoutToken = (id: string) => `${id}.${mac("avis-google-refus", id)}`;

/** Prestations réellement terminées depuis l'activation : dossiers passés à « terminé » (présence vérifiée) et rendez-vous modèles honorés. */
export async function queueRequests(since: Date, delayHours: number) {
  // review_invites n'existe que pour une formation suivie ou une location effectuée : ni annulation, ni simple demande.
  const dossiers = await db.select({ id: reviewInvites.threadId, kind: reviewInvites.kind, email: supportThreads.email, at: agendaDossiers.completedAt }).from(reviewInvites)
    .innerJoin(agendaDossiers, eq(agendaDossiers.threadId, reviewInvites.threadId)).innerJoin(supportThreads, eq(supportThreads.id, reviewInvites.threadId))
    .where(and(eq(agendaDossiers.status, "completed"), isNotNull(agendaDossiers.completedAt), gte(agendaDossiers.completedAt, since)));
  const models = await db.select({ id: modelesReservations.id, email: modelesReservations.email, at: modelesReservations.updatedAt }).from(modelesReservations)
    .innerJoin(modelesCreneaux, eq(modelesCreneaux.id, modelesReservations.slotId))
    .where(and(eq(modelesReservations.status, "attended"), gte(modelesCreneaux.endAt, since), lte(modelesCreneaux.endAt, new Date())));
  const rows = [...dossiers, ...models.map(m => ({ ...m, kind: "model" as RequestKind }))].filter(r => r.at && r.email.includes("@"))
    .map(r => ({ id: randomUUID(), kind: r.kind as RequestKind, subjectId: r.id, personHash: personHash(r.email), dueAt: new Date(+r.at! + delayHours * 3600_000) }));
  if (rows.length) await db.insert(googleRequests).values(rows).onConflictDoNothing({ target: googleRequests.subjectId });
  return rows.length;
}

type Job = typeof googleRequests.$inferSelect;
/** Tout est relu au moment d'envoyer : une annulation, un refus ou un doublon arrête la demande. */
async function recipient(job: Job): Promise<{ email: string; name: string } | { skip: string }> {
  let person: { email: string; name: string; valid: boolean } | undefined;
  if (job.kind === "model") {
    const [row] = await db.select().from(modelesReservations).where(eq(modelesReservations.id, job.subjectId));
    if (row) person = { email: row.email, name: row.firstName, valid: row.status === "attended" };
  } else {
    const [row] = await db.select({ email: supportThreads.email, name: supportThreads.name, status: agendaDossiers.status }).from(supportThreads)
      .innerJoin(agendaDossiers, eq(agendaDossiers.threadId, supportThreads.id)).where(eq(supportThreads.id, job.subjectId));
    if (row) person = { email: row.email, name: row.name.trim().split(/\s+/)[0], valid: row.status === "completed" };
  }
  if (!person || !person.email.includes("@")) return { skip: "erased" };
  if (!person.valid) return { skip: "state_changed" };
  if (Date.now() - +job.dueAt > tooOld) return { skip: "too_old" };
  if (job.kind !== "model" && reviewMailEnabled()) return { skip: "other_invitation" };
  const hash = personHash(person.email);
  if ((await db.select().from(googleOptouts).where(eq(googleOptouts.personHash, hash))).length) return { skip: "opted_out" };
  const [previous] = await db.select({ id: googleRequests.id }).from(googleRequests).where(and(eq(googleRequests.personHash, hash), ne(googleRequests.id, job.id),
    inArray(googleRequests.status, ["sent", "sending", "uncertain"]), gte(googleRequests.startedAt, new Date(Date.now() - quiet)))).limit(1);
  return previous ? { skip: "recent" } : person;
}

const escape = (v: string) => v.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
export function requestMail(name: string, write: string, optout: string, origin: string) {
  const intro = mailPreview.body(name);
  const small = "Tous les avis sont les bienvenus, positifs ou non. Votre réponse est facultative.";
  const p = (t: string) => `<p style="margin:0 0 16px;font-size:16px;line-height:1.6;color:#574a40;">${escape(t)}</p>`;
  return { subject: mailPreview.subject,
    text: `${intro.join("\n\n")}\n\n${mailPreview.button} :\n${write}\n\n${mailPreview.end.join("\n\n")}\n\n—\n${small}\nNe plus recevoir ces demandes : ${optout}`,
    html: `<!doctype html><html lang="fr"><body style="margin:0;background:#f8f5f0;font-family:Georgia,serif;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:32px 12px;"><tr><td align="center"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fcfaf6;border:1px solid #e4d8ca;border-radius:12px;"><tr><td style="padding:36px 32px;"><p style="margin:0 0 24px;font-size:22px;color:#3f2c22;">Maison Beaux Lieux</p>${intro.map(p).join("")}<p style="margin:28px 0;text-align:center;"><a href="${escape(write)}" style="display:inline-block;background:#80603a;color:#ffffff;text-decoration:none;padding:14px 28px;border-radius:6px;font-size:17px;">${mailPreview.button}</a></p>${mailPreview.end.map(p).join("")}<p style="margin:28px 0 0;border-top:1px solid #e4d8ca;padding-top:16px;font-size:13px;line-height:1.5;color:#574a40;">${small}<br><a href="${escape(optout)}" style="color:#574a40;">Ne plus recevoir ces demandes</a> · <a href="${escape(origin)}/confidentialite" style="color:#574a40;">Confidentialité</a></p></td></tr></table></td></tr></table></body></html>` };
}

export async function runReviewRequests(send: typeof sendSupportEmail, origin: string) {
  const { value, since } = await currentSettings(true);
  if (!requestsHostEnabled() || !value.requestsEnabled || !since) return 0;
  await queueRequests(since, value.delayHours);
  // Envoi interrompu : le message est peut-être parti, il n'est pas renvoyé.
  await db.update(googleRequests).set({ status: "uncertain", reason: "worker_interrupted" }).where(and(eq(googleRequests.status, "sending"), lt(googleRequests.startedAt, new Date(Date.now() - 15 * 60_000))));
  let sent = 0;
  for (let i = 0; i < 20; i++) {
    const job = await db.transaction(async tx => {
      const [next] = await tx.select().from(googleRequests).where(and(eq(googleRequests.status, "queued"), lte(googleRequests.dueAt, new Date()))).orderBy(asc(googleRequests.dueAt)).limit(1).for("update", { skipLocked: true });
      return next ? (await tx.update(googleRequests).set({ status: "sending", startedAt: new Date(), attempts: sql`${googleRequests.attempts} + 1` }).where(eq(googleRequests.id, next.id)).returning())[0] : null;
    });
    if (!job) break;
    const finish = (set: Partial<Job>) => db.update(googleRequests).set(set).where(and(eq(googleRequests.id, job.id), eq(googleRequests.status, "sending")));
    const person = await recipient(job);
    if ("skip" in person) { await finish({ status: "skipped", reason: person.skip }); continue; }
    const optout = `${origin}/api/avis-google/refus?j=${optoutToken(job.id)}`;
    const mail = requestMail(person.name, reviewLinks(value).write, optout, origin);
    try {
      await send({ to: person.email, ...mail, messageId: `<maison-avis-${job.id}@${new URL(origin).hostname}>`, headers: { "List-Unsubscribe": `<${optout}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } });
      await finish({ status: "sent", sentAt: new Date(), reason: null }); sent++;
    } catch (error) {
      const outcome = failure(error), again = outcome.retry && job.attempts < 4;
      await finish({ status: outcome.reason === "delivery_unconfirmed" ? "uncertain" : again ? "queued" : "failed", reason: outcome.reason, ...(again && { dueAt: new Date(Date.now() + 10 * 60_000 * 4 ** (job.attempts - 1)) }) });
    }
  }
  return sent;
}
export async function optOut(token: string) {
  const [id, given = ""] = token.split(".");
  const expected = Buffer.from(mac("avis-google-refus", id)), actual = Buffer.from(given);
  if (!process.env.SESSION_SECRET || !/^[0-9a-f-]{36}$/.test(id) || expected.length !== actual.length || !timingSafeEqual(expected, actual)) return false;
  const [row] = await db.select({ hash: googleRequests.personHash }).from(googleRequests).where(eq(googleRequests.id, id));
  if (!row) return false;
  await db.insert(googleOptouts).values({ personHash: row.hash }).onConflictDoNothing();
  return true;
}

export function startReviewRequests() {
  if (!requestsHostEnabled()) return;
  let busy = false;
  setInterval(async () => {
    const mail = mailSettings();
    if (busy || !mail.enabled || !mail.smtp || !mail.origin) return;
    busy = true;
    try { await runReviewRequests(sendSupportEmail, mail.origin); } catch { console.error("Avis Google : demandes indisponibles"); } finally { busy = false; }
  }, 5 * 60_000).unref();
}
