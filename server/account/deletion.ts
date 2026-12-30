// Suppression du compte client depuis l'application ou le site (exigence App Store 5.1.1(v), RGPD art. 17).
// Le compte est supprimé immédiatement : identité, coordonnées et accès effacés, sessions fermées. Les enregistrements que la
// loi impose de conserver (réservations réglées, paiements, remboursements, packs achetés : pièces comptables, 10 ans) restent,
// rattachés à un compte anonyme qui ne permet plus d'identifier la personne. Aucun appel Stripe : Stripe conserve ses propres
// pièces de paiement selon ses obligations.
import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { and, eq, gt, inArray, isNull, or, sql } from "drizzle-orm";
import {
  agendaDossiers, commercialActions, elearningAccess, elearningVisits, paymentAttempts, planningRoles, supportAgents, paymentOrders, reviewEntries, reviewInvites, supportMessages, supportNotifications, supportThreads, users,
} from "@shared/schema";
import { db } from "../db";
import { SupportError } from "../support/service";

export const DELETED_NAME = "Compte supprimé";
/** Adresse technique non routable (domaine réservé .invalid, RFC 2606) : unique, jamais utilisable pour se connecter. */
const deletedEmail = (id: number) => `compte-supprime-${id}-${randomBytes(6).toString("hex")}@compte-supprime.invalid`;

/** Ce qui empêche une suppression immédiate (engagements en cours) ; liste vide = suppression possible. */
export async function deletionBlockers(userId: number, now = new Date()) {
  const blockers: string[] = [];
  const dossiers = await db.select({ status: agendaDossiers.status, current: agendaDossiers.current, kind: agendaDossiers.kind })
    .from(agendaDossiers).innerJoin(supportThreads, eq(supportThreads.id, agendaDossiers.threadId)).where(eq(supportThreads.clientId, userId));
  if (dossiers.some(d => d.status === "confirmed" && (!d.current || Date.parse(d.current.end) > now.getTime())))
    blockers.push("Une réservation ou une inscription confirmée est à venir : demandez d’abord son annulation à l’équipe (Réservations › Écrire à l’équipe).");
  if (dossiers.some(d => d.status === "payment"))
    blockers.push("Une réservation attend votre paiement : réglez-la ou laissez l’option expirer avant de supprimer votre compte.");
  const live = await db.select({ id: paymentAttempts.id }).from(paymentAttempts).innerJoin(paymentOrders, eq(paymentOrders.id, paymentAttempts.orderId))
    .where(and(eq(paymentOrders.userId, userId), or(eq(paymentAttempts.status, "creating"), and(eq(paymentAttempts.status, "open"), gt(paymentAttempts.expiresAt, now)))));
  if (live.length) blockers.push("Un paiement est en cours sur la page Stripe : terminez-le ou attendez son expiration (au plus une heure).");
  return blockers;
}

/**
 * Supprime le compte d'un client après confirmation de son mot de passe. Idempotent pour un compte déjà supprimé (401 : plus de
 * session). Les comptes de l'équipe ne se suppriment pas ainsi (rôles et traces d'administration) : la direction s'en charge.
 */
export async function deleteOwnAccount(userId: number, password: string) {
  const [user] = await db.select().from(users).where(eq(users.id, userId));
  if (!user || user.email.endsWith("@compte-supprime.invalid")) throw new SupportError(401, "Session expirée. Connectez-vous de nouveau.");
  // Équipe : rôle d'administration, ou rôle planning / accueil / messagerie non révoqué (le compte garde alors role = client).
  const [staffPlanning] = await db.select({ id: planningRoles.userId }).from(planningRoles).where(and(eq(planningRoles.userId, userId), isNull(planningRoles.revokedAt)));
  const [staffSupport] = await db.select({ id: supportAgents.userId }).from(supportAgents).where(and(eq(supportAgents.userId, userId), isNull(supportAgents.revokedAt)));
  if (user.role !== "client" || staffPlanning || staffSupport) throw new SupportError(403, "Les comptes de l’équipe sont supprimés par la direction.");
  if (!(await bcrypt.compare(password, user.password))) throw new SupportError(400, "Mot de passe incorrect.");
  const blockers = await deletionBlockers(userId);
  if (blockers.length) throw new SupportError(409, blockers.join(" "));

  const unusable = await bcrypt.hash(randomBytes(32).toString("hex"), 10);
  const email = deletedEmail(userId);
  await db.transaction(async tx => {
    // Verrou du compte : une seule suppression, aucune demande concurrente pendant l'effacement.
    await tx.execute(sql`select id from users where id = ${userId} for update`);
    await tx.update(users).set({ firstName: DELETED_NAME, lastName: "", email, phone: null, password: unusable }).where(eq(users.id, userId));
    const threads = await tx.select({ id: supportThreads.id }).from(supportThreads).where(eq(supportThreads.clientId, userId));
    const ids = threads.map(t => t.id);
    if (ids.length) {
      // Demandes et échanges : coordonnées effacées ; messages du client remplacés (contenu libre, potentiellement personnel).
      await tx.update(supportThreads).set({ name: DELETED_NAME, email, phone: null }).where(inArray(supportThreads.id, ids));
      await tx.update(supportMessages).set({ body: "[Message supprimé avec le compte]" }).where(and(inArray(supportMessages.threadId, ids), eq(supportMessages.author, "client")));
      await tx.update(agendaDossiers).set({ form: sql`${agendaDossiers.form} - 'organisation' - 'needs' - 'firstName' - 'lastName' - 'email' - 'phone'` })
        .where(inArray(agendaDossiers.threadId, ids));
      // Notes de relance : texte libre de l'équipe, effacé avec le compte.
      await tx.update(commercialActions).set({ note: "" }).where(inArray(commercialActions.threadId, ids));
      // Avis publiés : conservés sans nom (contenu public déjà consenti) ; non publiés : retirés.
      const invites = await tx.select({ id: reviewInvites.id }).from(reviewInvites).where(inArray(reviewInvites.threadId, ids));
      if (invites.length) await tx.update(reviewEntries).set({ displayName: "Avis anonyme", profession: "" }).where(inArray(reviewEntries.inviteId, invites.map(i => i.id)));
    }
    // E-learning : accès fermé, historique de connexion et attestation effacés.
    const learning = await tx.update(elearningAccess).set({ revokedAt: new Date(), certificateName: null, certificateData: null }).where(eq(elearningAccess.userId, userId)).returning({ id: elearningAccess.id });
    if (learning.length) await tx.delete(elearningVisits).where(inArray(elearningVisits.accessId, learning.map(a => a.id)));
    await tx.delete(supportNotifications).where(eq(supportNotifications.recipientId, userId));
    // Toutes les sessions du compte (autres appareils compris).
    await tx.execute(sql`delete from session where (sess::jsonb ->> 'userId') = ${String(userId)}`);
  });
  return { deleted: true };
}
