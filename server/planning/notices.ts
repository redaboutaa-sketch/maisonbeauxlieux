// Forfaits · avis d'échéance J-30 et J-7 (validité proposée de 12 mois). Un avis au plus par forfait, échéance et type
// (clé unique, insérée avant l'envoi). Aucun minuteur sans FORFAIT_EXPIRY_NOTICES=enabled (préproduction : Mailpit).
import { and, eq, gt } from "drizzle-orm";
import { bookings, creditNotices, creditValidity, users } from "@shared/schema";
import { formatParis } from "@shared/agenda";
import { db } from "../db";
import { sendSupportEmail, smtpConfigured } from "../email";
import { publicOrigin } from "../support/mail";
import { forfaitBalance, hoursText, lastValidDay, today } from "./balance";

type Send = (mail: { to: string; subject: string; text: string; messageId: string }) => Promise<void>;

export function expiryNotice(kind: "j30" | "j7", input: { type: string; validUntil: string; remainingMinutes: number; origin: string }) {
  const until = formatParis(`${input.validUntil}T12:00:00Z`, "date");
  const label = input.type.replace("forfait_", "Forfait ").replace("h", " h");
  return {
    subject: `${kind === "j7" ? "Dernier rappel : votre" : "Votre"} ${label} arrive à échéance le ${until} — Maison Beaux Lieux`,
    text: `Bonjour,\n\nVotre ${label} est valable jusqu’au ${until} inclus. Il vous reste ${hoursText(input.remainingMinutes)} à utiliser.\n\n`
      + `Après cette date, les heures restantes ne pourront plus être utilisées pour une nouvelle réservation ; elles resteront visibles dans votre historique. `
      + `Vos réservations déjà confirmées ne sont pas annulées.\n\nVos forfaits : ${input.origin}/mon-compte\n\n`
      + `Pour échanger avec nous, utilisez le fil sur le site. Ne répondez pas à cet e-mail automatique.`,
  };
}

/** Traite les avis dus à la date donnée (horloge de test possible). Renvoie les avis envoyés. */
export async function processForfaitNotices(now = new Date(), send: Send = sendSupportEmail, origin = publicOrigin() ?? "https://example.invalid") {
  const day = today(now);
  const rows = await db.select({ v: creditValidity, email: users.email, type: bookings.bookingType }).from(creditValidity)
    .innerJoin(bookings, eq(bookings.id, creditValidity.bookingId)).innerJoin(users, eq(users.id, bookings.userId))
    .where(and(eq(bookings.status, "confirmed"), eq(bookings.paymentStatus, "paid"), gt(creditValidity.expiresOn, day)));
  const sent: { bookingId: number; kind: "j30" | "j7" }[] = [];
  for (const { v, email, type } of rows) {
    const daysLeft = Math.round((Date.parse(`${v.expiresOn}T12:00:00Z`) - Date.parse(`${day}T12:00:00Z`)) / 86_400_000);
    if (daysLeft > 30) continue;
    const kind = daysLeft <= 7 ? "j7" as const : "j30" as const;
    const balance = await forfaitBalance(db, v.bookingId, now);
    if (!balance || balance.remainingMinutes <= 0) continue;
    const [notice] = await db.insert(creditNotices).values({ bookingId: v.bookingId, kind, eventKey: `${v.bookingId}:${kind}:${v.expiresOn}` }).onConflictDoNothing().returning();
    if (!notice) continue;
    const mail = expiryNotice(kind, { type, validUntil: lastValidDay(v.expiresOn), remainingMinutes: balance.remainingMinutes, origin });
    try {
      await send({ to: email, ...mail, messageId: `<maison-forfait-${notice.id}@${new URL(origin).hostname}>` });
      await db.update(creditNotices).set({ status: "sent", sentAt: new Date() }).where(eq(creditNotices.id, notice.id));
      sent.push({ bookingId: v.bookingId, kind });
    } catch (error) {
      await db.update(creditNotices).set({ status: "failed", error: error instanceof Error ? error.message.slice(0, 200) : "échec" }).where(eq(creditNotices.id, notice.id));
    }
  }
  return sent;
}

/** Minuteur explicitement activé (préproduction) ; absent par défaut, production comprise. */
export function startForfaitNotices() {
  if (process.env.FORFAIT_EXPIRY_NOTICES !== "enabled" || process.env.SUPPORT_MAIL_MODE !== "smtp" || !smtpConfigured()) return null;
  const tick = () => processForfaitNotices().catch(error => console.error("Avis d’échéance des forfaits :", error instanceof Error ? error.message : ""));
  const timer = setInterval(tick, 60 * 60_000);
  timer.unref();
  void tick();
  return timer;
}
