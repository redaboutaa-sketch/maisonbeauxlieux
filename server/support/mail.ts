import { and, asc, eq, gt, isNull, lt, lte, sql } from "drizzle-orm";
import { z } from "zod";
import { agendaEvents, supportClaims, supportLimits, supportMail, supportMailEvents, supportThreads } from "@shared/schema";
import { db } from "../db";
import { sendSupportEmail, smtpConfigured } from "../email";
import { claimCode, digest, SupportError } from "./service";
import { prepareReviewMail, reviewMailEnabled } from "../reviews/invitations";
import { proposalDelays, proposalMail, proposalMailKey } from "../planning/mail-templates";

export function publicOrigin() {
  const input = process.env.PUBLIC_APP_ORIGIN || (
    process.env.REPLIT_DEPLOYMENT !== "1" && process.env.NODE_ENV !== "production" && process.env.REPLIT_DEV_DOMAIN
      ? `https://${process.env.REPLIT_DEV_DOMAIN}` : ""
  );
  try {
    const url = new URL(input);
    if (url.protocol === "https:" && !url.username && !url.password) return url.origin;
  } catch { /* not configured */ }
  return null;
}

export function mailSettings() {
  const origin = publicOrigin();
  const parsed = z.string().email().safeParse(process.env.SUPPORT_TEAM_EMAIL?.trim());
  return {
    enabled: process.env.SUPPORT_MAIL_MODE === "smtp",
    smtp: smtpConfigured(),
    origin,
    team: parsed.success ? parsed.data : null,
  };
}

export function mailHealth() {
  const settings = mailSettings();
  return {
    enabled: settings.enabled,
    smtpConfigured: settings.smtp,
    siteConfigured: Boolean(settings.origin),
    teamConfigured: Boolean(settings.team),
  };
}

type Mail = { to: string; subject: string; text: string; messageId: string };
const maxAttempts = 4;
const timeoutToUncertain = 15 * 60_000;

export function failure(error: unknown) {
  const { code, responseCode } = (error ?? {}) as { code?: string; responseCode?: number };
  if (responseCode && responseCode >= 400 && responseCode < 500) return { reason: "smtp_temporary", retry: true };
  if (responseCode && responseCode >= 500) return { reason: "smtp_rejected", retry: false };
  if (code === "ECONNREFUSED" || code === "ENOTFOUND" || code === "EAI_AGAIN") return { reason: "smtp_unreachable", retry: true };
  if (code === "EAUTH" || code === "EENVELOPE") return { reason: "smtp_rejected", retry: false };
  // Timeouts / lost connection may happen after the SMTP server accepted DATA.
  // Do not resend automatically when delivery cannot be ruled out.
  return { reason: "delivery_unconfirmed", retry: false };
}

export async function drainSupportMail(send: (mail: Mail) => Promise<void>, config: { origin: string; team: string | null; reviews?: boolean }) {
  await db.transaction(async tx => {
    const interrupted = await tx.update(supportMail).set({ status: "uncertain", errorKind: "worker_interrupted" })
      .where(and(eq(supportMail.status, "sending"), lt(supportMail.startedAt, new Date(Date.now() - timeoutToUncertain))))
      .returning({ id: supportMail.id });
    if (interrupted.length) await tx.insert(supportMailEvents).values(interrupted.map(m => ({
      mailId: m.id, status: "uncertain", reason: "worker_interrupted",
    })));
  });
  for (let i = 0; i < 15; i++) {
    const job = await db.transaction(async tx => {
      const [next] = await tx.select().from(supportMail)
        .where(and(eq(supportMail.status, "queued"), lte(supportMail.nextAt, new Date()),
          config.team ? undefined : sql`${supportMail.kind} <> 'team'`,
          config.reviews ? undefined : sql`${supportMail.kind} <> 'review'`))
        .orderBy(asc(supportMail.nextAt), asc(supportMail.id)).limit(1).for("update", { skipLocked: true });
      if (!next) return null;
      const [claimed] = await tx.update(supportMail).set({
        status: "sending", startedAt: new Date(), attempts: sql`${supportMail.attempts} + 1`,
      }).where(eq(supportMail.id, next.id)).returning();
      return claimed;
    });
    if (!job) return;
    const finish = async (status: "sent" | "queued" | "failed" | "uncertain" | "expired", reason: string | null = null) => {
      await db.transaction(async tx => {
        const changed = await tx.update(supportMail).set({
          status, errorKind: reason, sentAt: status === "sent" ? new Date() : null,
          nextAt: status === "queued" ? new Date(Date.now() + 60_000 * 4 ** (job.attempts - 1)) : job.nextAt,
        }).where(and(eq(supportMail.id, job.id), eq(supportMail.status, "sending"))).returning({ id: supportMail.id });
        if (changed.length) await tx.insert(supportMailEvents).values({ mailId: job.id, status, reason });
      });
    };
    const [thread] = await db.select({ reference: supportThreads.reference, email: supportThreads.email })
      .from(supportThreads).where(eq(supportThreads.id, job.threadId));
    const follow = `${config.origin}/mon-compte?vue=messages`;
    let body = "";
    let subject = "";
    if (job.kind === "payment" || job.kind === "payment_link") {
      // Règlement d'une réservation confirmée : reçu de paiement, ou lien vers l'espace client (montant relu à l'envoi).
      const { paymentMail } = await import("../payment/mail");
      const mail = await paymentMail(job, thread.reference, config.origin).catch(() => null);
      if (!mail || "skip" in mail) {
        await finish(mail ? "expired" : "failed", mail && "skip" in mail ? mail.skip : "payment_mail_preparation");
        continue;
      }
      ({ subject, body } = mail);
    } else if (job.kind === "review") {
      try {
        const mail = await prepareReviewMail(job.threadId, config.origin);
        if (mail.expired) {
          await finish("expired", mail.expired);
          continue;
        }
        subject = mail.subject;
        body = mail.body;
      } catch {
        await finish("failed", "review_preparation");
        continue;
      }
    } else if (job.claimId) {
      const [claim] = await db.select({ id: supportClaims.id, digest: supportClaims.digest }).from(supportClaims)
        .where(and(eq(supportClaims.id, job.claimId), isNull(supportClaims.revokedAt), gt(supportClaims.expiresAt, new Date())));
      if (!claim) {
        await finish("expired", "code_expired");
        continue;
      }
      const code = claimCode(claim.id);
      if (digest(code) !== claim.digest) {
        await finish("expired", "code_rotated");
        continue;
      }
      subject = job.kind === "receipt" ? "Votre demande a été enregistrée" : "Votre nouveau code de suivi";
      body = `Référence : ${thread.reference}\n\nConnectez-vous ou créez un compte avec cette adresse e-mail. Dans Mon compte → Mes messages, saisissez la référence et ce code personnel valable 24 heures :\n\n${code}\n\n${follow}`;
      if (job.kind === "receipt") {
        const details = await (await import("../agenda/mail-details")).trainingMailDetails(job.threadId, "receipt").catch(() => null);
        if (details) body = `${details}\n\n${body}`;
      }
    } else if (job.kind === "team") {
      subject = "Une demande ou un message est à traiter";
      body = `Un dossier attend votre attention : ${thread.reference}.\n\nConnectez-vous à la messagerie d’équipe pour le consulter : ${config.origin}/mon-compte?vue=equipe`;
    } else if (job.kind === "status" && /^regul:\d+$/.test(job.eventKey)) {
      // Régularisation administrative d'une prestation passée (option explicite de l'équipe) : jamais d'invitation à payer.
      const { regularizationMail } = await import("../planning/retro");
      const mail = await regularizationMail(job.threadId, Number(job.eventKey.slice(6)), thread.reference, follow).catch(() => null);
      if (!mail) {
        await finish("failed", "regularization_event_missing");
        continue;
      }
      ({ subject, body } = mail);
    } else if (job.kind === "status" && proposalMailKey(job.eventKey)) {
      // D4 : rappel ou expiration d'une proposition (modèle dédié, initiale ou déplacement selon l'événement d'émission).
      const { kind, proposalEvent } = proposalMailKey(job.eventKey)!;
      const [issued] = await db.select({ at: agendaEvents.at, field: agendaEvents.field }).from(agendaEvents)
        .where(and(eq(agendaEvents.id, proposalEvent), eq(agendaEvents.threadId, job.threadId)));
      if (!issued) {
        await finish("failed", "proposal_event_missing");
        continue;
      }
      ({ subject, body } = proposalMail(kind, issued.field === "reschedule", new Date(issued.at.getTime() + proposalDelays.expiryHours * 3600_000), thread.reference, follow));
    } else {
      subject = job.kind === "reply" ? "Une réponse à votre demande est disponible" : "Votre demande a changé de statut";
      body = `Référence : ${thread.reference}\n\nConnectez-vous à Mon compte → Mes messages pour consulter le dossier : ${follow}\n\nSi vous ne l’avez pas encore rattaché, utilisez le code de l’accusé de réception ou demandez un nouveau code.`;
      if (job.kind === "status") {
        // Réservation confirmée et payable en ligne : invitation à régler (aucun lien Stripe figé, montant relu à l'ouverture).
        const { payableNotice } = await import("../payment/mail");
        const notice = await payableNotice(job.threadId, config.origin).catch(() => null);
        if (notice) body = `${notice}\n\n${body}`;
        const details = await (await import("../agenda/mail-details")).trainingMailDetails(job.threadId, "status").catch(() => null);
        if (details) body = `${details}\n\n${body}`;
      }
    }
    try {
      await send({
        to: job.kind === "team" ? config.team! : thread.email,
        subject: `${subject} — Maison Beaux Lieux`,
        text: `${body}\n\nPour échanger avec nous, utilisez le fil sur le site. Ne répondez pas à cet e-mail automatique.`,
        messageId: `<maison-support-${job.id}@${new URL(config.origin).hostname}>`,
      });
    } catch (error) {
      const outcome = failure(error);
      await finish(outcome.reason === "delivery_unconfirmed" ? "uncertain" : outcome.retry && job.attempts < maxAttempts ? "queued" : "failed", outcome.reason);
      continue;
    }
    await finish("sent");
  }
}

export async function retrySupportMail(id: string, actorId: number) {
  await db.transaction(async tx => {
    const [job] = await tx.update(supportMail).set({
      status: "queued", attempts: 0, nextAt: new Date(), startedAt: null, errorKind: null,
    }).where(and(eq(supportMail.id, id), eq(supportMail.status, "failed"))).returning({ id: supportMail.id });
    if (!job) throw new SupportError(409, "Seul un envoi dont l’échec est confirmé peut être relancé.");
    await tx.insert(supportMailEvents).values({ mailId: job.id, status: "manual_retry", actorId });
  });
}

export function startSupportMail() {
  let busy = false;
  let nextCleanup = 0;
  const tick = async () => {
    if (busy) return;
    busy = true;
    try {
      if (Date.now() > nextCleanup) {
        await db.delete(supportLimits).where(lt(supportLimits.expiresAt, new Date()));
        nextCleanup = Date.now() + 60 * 60_000;
      }
      const settings = mailSettings();
      if (settings.enabled && settings.smtp && settings.origin) {
        await drainSupportMail(sendSupportEmail, { origin: settings.origin, team: settings.team, reviews: reviewMailEnabled() });
      }
    } catch {
      console.error("Messagerie : cycle de notifications indisponible");
    } finally {
      busy = false;
    }
  };
  const timer = setInterval(() => { void tick(); }, 30_000);
  timer.unref();
}
