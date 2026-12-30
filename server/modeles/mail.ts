// E-mails « Devenir modèle » : file durable, contenu relu à l'envoi, jamais deux fois le même message.
import { and, asc, eq, lt, lte, sql } from "drizzle-orm";
import { agendaSessions, modelesCreneaux as slots, modelesMails as mails, modelesPrestations as services, modelesReservations as bookings } from "@shared/schema";
import { formatParis, priceEUR } from "@shared/agenda";
import { RENDEZVOUS_PATH, type BookingState } from "@shared/modeles";
import { db } from "../db";
import { storage } from "../storage";
import { sendSupportEmail } from "../email";
import { failure, mailSettings } from "../support/mail";
import { bookingToken, modelesUpkeep, modelSettings } from "./service";

type Mail = { to: string; subject: string; text: string; messageId: string };
type Kind = typeof mails.$inferSelect["kind"];
/** Un message n'est envoyé que si la réservation est encore dans l'état qu'il annonce. */
const expected: Partial<Record<Kind, BookingState[]>> = { confirmed: ["confirmed"], review: ["review"], waitlist: ["waitlist"], offer: ["offered"], reminder: ["confirmed"], cancelled: ["cancelled"], moved: ["confirmed", "review", "waitlist", "offered"] };
const when = (d: Date) => new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", weekday: "long", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(d).replace(/ à |, /g, m => m === ", " ? " à " : m);

export async function modelMail(job: { bookingId: string; kind: Kind }, origin: string, team: string | null, now = new Date()): Promise<{ to: string; subject: string; body: string } | { skip: string }> {
  const [row] = await db.select({ b: bookings, slot: slots, s: services, location: agendaSessions.location }).from(bookings).innerJoin(slots, eq(slots.id, bookings.slotId))
    .innerJoin(services, eq(services.id, slots.serviceId)).innerJoin(agendaSessions, eq(agendaSessions.id, slots.sessionId)).where(eq(bookings.id, job.bookingId));
  if (!row) return { skip: "missing" };
  const { b, slot, s } = row;
  if (job.kind === "team") return team ? { to: team, subject: "Une réservation de modèle est à vérifier", body: `Un rendez-vous modèle demande votre attention : ${s.title}, ${when(slot.startAt)}.\n\nOuvrez l’administration, rubrique Formations › Modèles : ${origin}/admin?section=formations&sous=modeles` } : { skip: "no_team" };
  if (!b.email.includes("@")) return { skip: "erased" };
  if (!expected[job.kind]!.includes(b.status)) return { skip: "state_changed" };
  if (job.kind !== "cancelled" && slot.startAt <= now) return { skip: "past" };
  const { practical } = await modelSettings();
  const address = (await storage.getSiteContent()).find(i => i.section === "contact" && i.key === "address")?.value || "21 Bis Rue de Faches, 59175 Vendeville";
  const link = `${origin}${RENDEZVOUS_PATH}#${b.id}.${bookingToken(b.id)}`;
  const details = `${s.title}\n${when(slot.startAt)} (environ ${s.duration} minutes)\n${row.location}, ${address}\nTarif modèle : ${priceEUR(b.price)} TTC`;
  const care = "La prestation est réalisée par une personne en formation, sous la supervision de la formatrice.";
  const notes = [s.conditions, practical].filter(Boolean).join("\n\n");
  const cancel = `Un empêchement ? Annulez dès que possible, votre place sera proposée à une autre personne :\n${link}`;
  const hello = `Bonjour ${b.firstName},\n\n`;
  const full = (intro: string) => `${hello}${intro}\n\n${details}\n\n${care}${notes ? `\n\n${notes}` : ""}\n\n${cancel}`;
  const texts: Record<Exclude<Kind, "team">, () => [string, string]> = {
    confirmed: () => ["Votre rendez-vous modèle est confirmé", full("Votre rendez-vous est confirmé.")],
    review: () => ["Votre demande de rendez-vous modèle est reçue", `${hello}Votre place est réservée, mais le rendez-vous n’est pas encore confirmé : la formatrice doit d’abord relire vos réponses. Vous recevrez un nouvel e-mail.\n\n${details}\n\nSuivre ou annuler votre demande :\n${link}`],
    waitlist: () => ["Vous êtes sur la liste d’attente", `${hello}Ce rendez-vous est complet. Vous êtes sur la liste d’attente : si une place se libère, vous recevrez un e-mail pour l’accepter.\n\n${details}\n\nQuitter la liste d’attente :\n${link}`],
    offer: () => ["Une place s’est libérée", `${hello}Une place s’est libérée. Elle vous est réservée jusqu’au ${formatParis(b.offeredUntil!.toISOString())} : acceptez-la pour confirmer votre venue, sinon elle sera proposée à la personne suivante.\n\n${details}\n\nAccepter ou refuser la place :\n${link}`],
    reminder: () => ["Rappel de votre rendez-vous modèle", full("Votre rendez-vous approche.")],
    moved: () => ["Votre rendez-vous modèle a changé", `${hello}Votre rendez-vous a été modifié par l’équipe. Voici les nouvelles informations :\n\n${details}\n\nSi cette date ne vous convient pas, annulez ici :\n${link}`],
    cancelled: () => ["Votre rendez-vous modèle est annulé", `${hello}${b.cancelledBy === "client" ? "Votre annulation est enregistrée." : b.cancelledBy === "delay" ? "Le délai pour accepter la place est dépassé : elle est proposée à une autre personne." : "Nous sommes désolés : l’équipe a dû annuler ce rendez-vous."}\n\n${s.title}\n${when(slot.startAt)}${b.reason ? `\n\nMessage de l’équipe : ${b.reason}` : ""}\n\nLes autres dates sont sur ${origin}/devenir-modele`],
  };
  const [subject, body] = texts[job.kind]();
  return { to: b.email, subject, body };
}

export async function drainModelMail(send: (mail: Mail) => Promise<void>, config: { origin: string; team: string | null }) {
  // Envoi interrompu (redémarrage) : le message est peut-être parti, il n'est pas renvoyé.
  await db.update(mails).set({ status: "uncertain", errorKind: "worker_interrupted" }).where(and(eq(mails.status, "sending"), lt(mails.startedAt, new Date(Date.now() - 15 * 60_000))));
  for (let i = 0; i < 25; i++) {
    const job = await db.transaction(async tx => {
      const [next] = await tx.select().from(mails).where(and(eq(mails.status, "queued"), lte(mails.nextAt, new Date()))).orderBy(asc(mails.nextAt), asc(mails.id)).limit(1).for("update", { skipLocked: true });
      return next ? (await tx.update(mails).set({ status: "sending", startedAt: new Date(), attempts: sql`${mails.attempts} + 1` }).where(eq(mails.id, next.id)).returning())[0] : null;
    });
    if (!job) return;
    const finish = (status: typeof mails.$inferSelect["status"], errorKind: string | null = null) => db.update(mails).set({ status, errorKind, sentAt: status === "sent" ? new Date() : null,
      nextAt: status === "queued" ? new Date(Date.now() + 60_000 * 4 ** (job.attempts - 1)) : job.nextAt }).where(and(eq(mails.id, job.id), eq(mails.status, "sending")));
    let mail: Awaited<ReturnType<typeof modelMail>>;
    try { mail = await modelMail(job, config.origin, config.team); } catch { await finish(job.attempts < 4 ? "queued" : "failed", "preparation"); continue; }
    if ("skip" in mail) { await finish("skipped", mail.skip); continue; }
    try {
      await send({ to: mail.to, subject: `${mail.subject} — Maison Beaux Lieux`, text: `${mail.body}\n\nMaison Beaux Lieux — ${config.origin}/contact\nNe répondez pas à cet e-mail automatique.`, messageId: `<maison-modele-${job.id}@${new URL(config.origin).hostname}>` });
    } catch (error) {
      const outcome = failure(error);
      await finish(outcome.reason === "delivery_unconfirmed" ? "uncertain" : outcome.retry && job.attempts < 4 ? "queued" : "failed", outcome.reason);
      continue;
    }
    await finish("sent");
  }
}

export function startModeles() {
  let busy = false;
  const tick = async () => {
    if (busy) return;
    busy = true;
    try {
      await modelesUpkeep();
      const settings = mailSettings();
      if (settings.enabled && settings.smtp && settings.origin) await drainModelMail(sendSupportEmail, { origin: settings.origin, team: settings.team });
    } catch { console.error("Modèles : cycle automatique indisponible"); } finally { busy = false; }
  };
  setInterval(() => { void tick(); }, 45_000).unref();
}
