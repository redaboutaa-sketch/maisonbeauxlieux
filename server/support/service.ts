import { createHash, createHmac, randomBytes, randomUUID } from "node:crypto";
import { and, asc, desc, eq, gt, isNull, lt, lte, ne, or, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db";
import {
  spaces, trainings, users, supportAgents, supportClaims, supportHistory, supportLimits,
  supportMail, supportMessages, supportNotifications, supportThreads, planningRoles, commercialSuivi,
} from "@shared/schema";
import { shortSpaceName } from "@shared/agenda";
import type { Source } from "@shared/commercial";
import { contactRequest } from "@shared/contact-request";
import { categories, type RequestKind, type SupportCategory, type SupportContext, type SupportStatus } from "@shared/support";

export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Thread = typeof supportThreads.$inferSelect;
type Contact = z.infer<typeof contactRequest>;
// role : « direction » (administrateur), « planning » et « accueil » (rôles explicites),
// « agent » (accès messagerie sans rôle : uniquement les fils attribués, comportement historique).
export type TeamRole = "direction" | "planning" | "accueil" | "agent";
export type Actor = { id: number; mode: "admin" | "agent" | "client"; role?: TeamRole };
const claimLifetime = 24 * 3600_000;

export class SupportError extends Error {
  constructor(readonly status: number, message: string, readonly details?: Record<string, unknown>) { super(message); }
}

export function digest(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

export function claimCode(id: string) {
  if (!process.env.SESSION_SECRET) throw new Error("SESSION_SECRET requis pour les codes de suivi");
  return createHmac("sha256", process.env.SESSION_SECRET).update(`support-claim:v1:${id}`).digest("base64url");
}

export async function limit(store: Tx | typeof db, scope: string, identifier: string, max: number, ms: number) {
  const key = createHmac("sha256", process.env.SESSION_SECRET || "development-only").update(`${scope}:${identifier}`).digest("hex");
  const [row] = await store.insert(supportLimits).values({ key, expiresAt: new Date(Date.now() + ms) })
    .onConflictDoUpdate({
      target: supportLimits.key,
      set: {
        hits: sql`case when ${supportLimits.expiresAt} <= now() then 1 else least(${supportLimits.hits} + 1, ${max + 1}) end`,
        expiresAt: sql`case when ${supportLimits.expiresAt} <= now() then excluded.expires_at else ${supportLimits.expiresAt} end`,
      },
    }).returning({ hits: supportLimits.hits });
  if (row.hits > max) throw new SupportError(429, "Trop de tentatives. Réessayez dans quelques minutes.");
}

export async function queueSupportMail(tx: Tx, threadId: string, kind: typeof supportMail.$inferInsert["kind"], eventKey: string, claimId?: string) {
  await tx.insert(supportMail).values({ id: randomUUID(), threadId, kind, eventKey, claimId }).onConflictDoNothing({ target: supportMail.eventKey });
}

/** Nouveau code de rattachement (24 h) ; les codes précédents de la demande sont révoqués. */
export async function createClaim(tx: Tx, threadId: string) {
  const id = randomUUID();
  await tx.update(supportClaims).set({ revokedAt: new Date() })
    .where(and(eq(supportClaims.threadId, threadId), isNull(supportClaims.revokedAt)));
  await tx.insert(supportClaims).values({ id, threadId, digest: digest(claimCode(id)), expiresAt: new Date(Date.now() + claimLifetime) });
  return id;
}

async function issueClaim(tx: Tx, threadId: string, kind: "receipt" | "claim") {
  const id = await createClaim(tx, threadId);
  await queueSupportMail(tx, threadId, kind, `claim:${id}`, id);
}

export async function notifyTeam(tx: Tx, thread: Thread, kind: "created" | "message" | "assignment", key: string) {
  const admins = kind === "assignment" ? [] : await tx.select({ id: users.id }).from(users).where(eq(users.role, "admin"));
  const recipients = new Set(admins.map(a => a.id));
  if (thread.assigneeId) recipients.add(thread.assigneeId);
  if (recipients.size) await tx.insert(supportNotifications).values(Array.from(recipients, id => ({
    threadId: thread.id, audience: "team" as const, recipientId: id, kind, eventKey: `${key}:${id}`,
  }))).onConflictDoNothing({ target: supportNotifications.eventKey });
}

export async function notifyClient(tx: Tx, thread: Thread, kind: "message" | "status", key: string) {
  await tx.insert(supportNotifications).values({ threadId: thread.id, audience: "client", kind, eventKey: key });
}

// Shared entry point: the caller validates catalogue/session or rental rules
// and writes its own domain row in this same transaction using the returned thread ID.
export async function createSupportThread(tx: Tx, input: {
  key: string; fingerprint: string; kind: RequestKind; category: SupportCategory;
  subject: string; name: string; email: string; phone?: string | null;
  message: string; context: SupportContext;
  /** Saisie par l'équipe (téléphone, accueil) : premier message en note interne, signé. */
  enteredBy?: number;
  /** Saisie rétroactive (suivi interne) : aucun accusé de réception envoyé au client. */
  silent?: boolean;
  /** Demande déposée par un compte connecté (application coworking) : rattachée à ce compte dès sa création. */
  clientId?: number;
  /** Provenance déclarée par le demandeur (facultative). */
  source?: Source;
}) {
  const [thread] = await tx.insert(supportThreads).values({
    id: randomUUID(), submissionKey: input.key, submissionHash: input.fingerprint,
    reference: `MB-${randomBytes(8).toString("hex").toUpperCase()}`,
    kind: input.kind, category: input.category, subject: input.subject,
    name: input.name, email: input.email, phone: input.phone, clientId: input.clientId ?? null,
    spaceId: input.context.spaceId, trainingId: input.context.trainingId, sessionId: input.context.sessionId, contextLabel: input.context.label,
  }).onConflictDoNothing({ target: supportThreads.submissionKey }).returning();
  if (!thread) {
    const [existing] = await tx.select().from(supportThreads).where(eq(supportThreads.submissionKey, input.key));
    if (!existing || existing.submissionHash !== input.fingerprint || existing.kind !== input.kind) {
      throw new SupportError(409, "Cette référence d’envoi est déjà utilisée.");
    }
    return { thread: existing, created: false };
  }
  await tx.insert(supportMessages).values({ threadId: thread.id, key: input.key, author: input.enteredBy ? "note" : "client",
    authorId: input.enteredBy ?? null, body: input.message });
  if (input.source) await tx.insert(commercialSuivi).values({ threadId: thread.id, source: input.source });
  await tx.insert(supportHistory).values({ threadId: thread.id, action: "created", toValue: "new", actorId: input.enteredBy ?? null });
  await notifyTeam(tx, thread, "created", `new:${thread.id}`);
  await queueSupportMail(tx, thread.id, "team", `team:new:${thread.id}`);
  if (!input.silent) await issueClaim(tx, thread.id, "receipt");
  return { thread, created: true };
}

export async function createContact(input: Contact, ip: string) {
  const { key, website: _website, ...payload } = input;
  const fingerprint = digest(JSON.stringify(payload));
  const result = await db.transaction(async tx => {
    const [existing] = await tx.select().from(supportThreads).where(eq(supportThreads.submissionKey, key));
    if (existing) {
      if (existing.submissionHash !== fingerprint || existing.kind !== "question") throw new SupportError(409, "Cet envoi a déjà été utilisé.");
      return { thread: existing, created: false };
    }
    let context: SupportContext = {};
    if (input.training) {
      const [item] = await tx.select({ id: trainings.id, label: trainings.title }).from(trainings)
        .where(and(eq(trainings.slug, input.training), eq(trainings.isActive, true)));
      if (!item) throw new SupportError(400, "Cette formation n’est plus disponible.");
      context = { trainingId: item.id, label: item.label };
    } else if (input.space) {
      const [item] = await tx.select({ id: spaces.id, label: spaces.name }).from(spaces)
        .where(and(eq(spaces.slug, input.space), eq(spaces.isActive, true)));
      if (!item) throw new SupportError(400, "Cet espace n’est plus disponible.");
      context = { spaceId: item.id, label: shortSpaceName(item.label) };
    }
    const created = await createSupportThread(tx, {
      ...input, fingerprint, kind: "question", subject: input.subject || categories[input.category],
      phone: input.phone || null, context,
    });
    if (created.created) {
      await limit(tx, "contact-network", ip, 12, 30 * 60_000);
      await limit(tx, "contact-address", input.email, 4, 60 * 60_000);
    }
    return created;
  });
  return { reference: result.thread.reference, created: result.created };
}

export async function getActor(id: number, team: boolean): Promise<Actor | null> {
  const [row] = await db.select({ id: users.id, role: users.role, member: supportAgents.userId, teamRole: planningRoles.role }).from(users)
    .leftJoin(supportAgents, and(eq(supportAgents.userId, users.id), isNull(supportAgents.revokedAt)))
    .leftJoin(planningRoles, and(eq(planningRoles.userId, users.id), isNull(planningRoles.revokedAt))).where(eq(users.id, id));
  if (!row) return null;
  if (!team) return { id, mode: "client" };
  if (row.role === "admin") return { id, mode: "admin", role: "direction" };
  // Un rôle planning/accueil n'est effectif qu'avec un accès messagerie actif : aucun élargissement par déduction.
  return row.member ? { id, mode: "agent", role: row.teamRole === "planning" || row.teamRole === "accueil" ? row.teamRole : "agent" } : null;
}

/** Périmètre des fils : client = les siens ; agent historique = attribués ; rôles d'équipe = tous. */
export function threadScopeFor(actor: Actor) {
  return actor.mode === "client" ? eq(supportThreads.clientId, actor.id)
    : actor.mode === "agent" && (actor.role ?? "agent") === "agent" ? eq(supportThreads.assigneeId, actor.id) : undefined;
}
const scope = threadScopeFor;

function notificationsFor(actor: Actor) {
  return actor.mode === "client" ? eq(supportNotifications.audience, "client")
    : and(eq(supportNotifications.audience, "team"), eq(supportNotifications.recipientId, actor.id));
}

function summary(thread: Thread, unread: number, unreadThrough: number | null) {
  const { id, reference, kind, category, status, subject, createdAt, updatedAt } = thread;
  const context = { label: thread.contextLabel, trainingId: thread.trainingId, spaceId: thread.spaceId, sessionId: thread.sessionId };
  return { id, reference, kind, category, status, subject, context, createdAt, updatedAt, unread, unreadThrough };
}

const notificationCount = sql<number>`count(${supportNotifications.id})::int`;
const notificationMax = sql<number | null>`max(${supportNotifications.id})`;

export async function listThreads(actor: Actor, filters: {
  search?: string; category?: SupportCategory; status?: SupportStatus; assignee?: number | "none"; page: number;
}) {
  const where: (SQL | undefined)[] = [scope(actor)];
  if (actor.mode !== "client") {
    if (filters.category) where.push(eq(supportThreads.category, filters.category));
    if (filters.status) where.push(eq(supportThreads.status, filters.status));
    if (filters.assignee === "none") where.push(isNull(supportThreads.assigneeId));
    else if (filters.assignee) where.push(eq(supportThreads.assigneeId, filters.assignee));
    if (filters.search) {
      const needle = filters.search.toLowerCase();
      where.push(or(...[supportThreads.name, supportThreads.email, supportThreads.subject, supportThreads.reference]
        .map(col => sql`strpos(lower(${col}), ${needle}) > 0`)));
    }
  }
  const rows = await db.select({ thread: supportThreads, unread: notificationCount, mark: notificationMax }).from(supportThreads)
    .leftJoin(supportNotifications, and(eq(supportNotifications.threadId, supportThreads.id), notificationsFor(actor), isNull(supportNotifications.readAt)))
    .where(and(...where)).groupBy(supportThreads.id).orderBy(desc(supportThreads.updatedAt), desc(supportThreads.id))
    .limit(31).offset(filters.page * 30);
  const [total] = await db.select({ count: notificationCount,
    threads: sql<number>`count(distinct ${supportNotifications.threadId}) filter (where ${supportNotifications.kind} in ('created', 'message'))::int` })
    .from(supportNotifications)
    .innerJoin(supportThreads, eq(supportThreads.id, supportNotifications.threadId))
    .where(and(scope(actor), notificationsFor(actor), isNull(supportNotifications.readAt)));
  return {
    rows: rows.slice(0, 30).map(({ thread, unread, mark }) => {
      const row = summary(thread, unread, mark);
      return actor.mode === "client" ? row : { ...row, name: thread.name, email: thread.email, assigneeId: thread.assigneeId };
    }), hasMore: rows.length > 30, unread: total.count, unreadThreads: total.threads,
  };
}

async function threadFor(tx: Tx, id: string, actor: Actor, lock = false) {
  const query = tx.select().from(supportThreads).where(and(eq(supportThreads.id, id), scope(actor)));
  const [thread] = lock ? await query.for("update") : await query;
  if (!thread) throw new SupportError(404, "Conversation introuvable.");
  return thread;
}

export async function getThread(id: string, actor: Actor, before?: number) {
  return db.transaction(async tx => {
    const thread = await threadFor(tx, id, actor);
    const historyFilter = actor.mode === "client" ? eq(supportHistory.action, "status") : undefined;
    const [counter] = await tx.select({ count: notificationCount, mark: notificationMax }).from(supportNotifications)
      .where(and(eq(supportNotifications.threadId, id), notificationsFor(actor), isNull(supportNotifications.readAt)));
    const messages = await tx.select({
      id: supportMessages.id, author: supportMessages.author, body: supportMessages.body, createdAt: supportMessages.createdAt,
      authorName: sql<string | null>`case when ${supportMessages.author} = 'client' then null else ${users.firstName} end`,
    }).from(supportMessages).leftJoin(users, eq(users.id, supportMessages.authorId))
      .where(and(eq(supportMessages.threadId, id), before ? lt(supportMessages.id, before) : undefined,
        actor.mode === "client" ? ne(supportMessages.author, "note") : undefined))
      .orderBy(desc(supportMessages.id)).limit(51);
    const history = await tx.select({
      id: supportHistory.id, action: supportHistory.action, from: supportHistory.fromValue,
      to: supportHistory.toValue, at: supportHistory.createdAt, actorName: users.firstName, actorLastName: users.lastName,
    }).from(supportHistory).leftJoin(users, eq(users.id, supportHistory.actorId))
      .where(and(eq(supportHistory.threadId, id), historyFilter)).orderBy(desc(supportHistory.id)).limit(100);
    const result = {
      ...summary(thread, counter.count, counter.mark),
      messages: messages.slice(0, 50).reverse(),
      older: messages.length > 50 ? messages[49].id : null,
      history: actor.mode === "client" ? history.map(({ id, action, from, to, at }) => ({ id, action, from, to, at })) : history,
    };
    if (actor.mode === "client") return result;
    const mail = await tx.select({
      id: supportMail.id, kind: supportMail.kind, status: supportMail.status, attempts: supportMail.attempts,
      errorKind: supportMail.errorKind, createdAt: supportMail.createdAt, sentAt: supportMail.sentAt,
    }).from(supportMail).where(eq(supportMail.threadId, id)).orderBy(desc(supportMail.createdAt)).limit(100);
    return { ...result, name: thread.name, email: thread.email, phone: thread.phone, assigneeId: thread.assigneeId, mail };
  }, { isolationLevel: "repeatable read", accessMode: "read only" });
}

export async function markRead(id: string, actor: Actor, through: number) {
  await db.transaction(async tx => {
    await threadFor(tx, id, actor, true);
    await tx.update(supportNotifications).set({ readAt: new Date() })
      .where(and(eq(supportNotifications.threadId, id), notificationsFor(actor), isNull(supportNotifications.readAt), lte(supportNotifications.id, through)));
  });
}

export async function changeStatus(tx: Tx, thread: Thread, status: SupportStatus, actorId: number) {
  if (thread.status === status) return;
  await tx.update(supportThreads).set({ status, updatedAt: new Date() }).where(eq(supportThreads.id, thread.id));
  const [event] = await tx.insert(supportHistory).values({
    threadId: thread.id, actorId, action: "status", fromValue: thread.status, toValue: status,
  }).returning({ id: supportHistory.id });
  if (status === "waiting" || status === "resolved") {
    const key = `status:${event.id}`;
    await notifyClient(tx, thread, "status", key);
    await queueSupportMail(tx, thread.id, "status", key);
  }
}

export async function sendReply(id: string, actor: Actor, reply: { key: string; message: string }, note: boolean) {
  return db.transaction(async tx => {
    const thread = await threadFor(tx, id, actor, true);
    const author = actor.mode === "client" ? "client" : note ? "note" : "team";
    const [existing] = await tx.select().from(supportMessages).where(and(eq(supportMessages.threadId, id), eq(supportMessages.key, reply.key)));
    if (existing) {
      if (existing.authorId !== actor.id || existing.body !== reply.message || existing.author !== author) throw new SupportError(409, "Cet envoi a déjà été utilisé.");
      return { created: false };
    }
    if (thread.status === "archived" && !note) throw new SupportError(409, "Cette conversation est archivée.");
    await limit(tx, "reply-account", String(actor.id), 30, 30 * 60_000);
    const [message] = await tx.insert(supportMessages).values({
      threadId: id, key: reply.key, author, authorId: actor.id, body: reply.message,
    }).returning({ id: supportMessages.id });
    if (author === "client") {
      if (thread.status === "waiting" || thread.status === "resolved") await changeStatus(tx, thread, "active", actor.id);
      await notifyTeam(tx, thread, "message", `message:${message.id}`);
      await queueSupportMail(tx, id, "team", `team:message:${message.id}`);
    } else if (author === "team") {
      // Première réponse de l'équipe : la conversation passe automatiquement « En cours » (aucun e-mail de statut).
      if (thread.status === "new") await changeStatus(tx, thread, "active", actor.id);
      await notifyClient(tx, thread, "message", `message:${message.id}`);
      await queueSupportMail(tx, id, "reply", `reply:${message.id}`);
    }
    if (!note) await tx.update(supportThreads).set({ updatedAt: new Date() }).where(eq(supportThreads.id, id));
    return { created: true };
  });
}

export async function editThread(id: string, actor: Actor, change: { status?: SupportStatus; assigneeId?: number | null }) {
  await db.transaction(async tx => {
    const thread = await threadFor(tx, id, actor, true);
    if (change.assigneeId !== undefined && change.assigneeId !== thread.assigneeId) {
      const takeForSelf = actor.role === "accueil" && change.assigneeId === actor.id && thread.assigneeId === null;
      if (actor.mode !== "admin" && actor.role !== "planning" && !takeForSelf) throw new SupportError(403, "Seuls la direction et le responsable planning peuvent attribuer une demande ; l’accueil peut prendre une demande non attribuée.");
      if (change.assigneeId !== null) {
        const [member] = await tx.select({ id: users.id }).from(users)
          .leftJoin(supportAgents, and(eq(supportAgents.userId, users.id), isNull(supportAgents.revokedAt)))
          .where(and(eq(users.id, change.assigneeId), or(eq(users.role, "admin"), eq(users.id, supportAgents.userId))));
        if (!member) throw new SupportError(400, "Cette personne n’appartient pas à l’équipe.");
      }
      await tx.update(supportThreads).set({ assigneeId: change.assigneeId, updatedAt: new Date() }).where(eq(supportThreads.id, id));
      const [event] = await tx.insert(supportHistory).values({
        threadId: id, actorId: actor.id, action: "assignment",
        fromValue: thread.assigneeId?.toString(), toValue: change.assigneeId?.toString(),
      }).returning({ id: supportHistory.id });
      await notifyTeam(tx, { ...thread, assigneeId: change.assigneeId }, "assignment", `assignment:${event.id}`);
    }
    if (change.status) await changeStatus(tx, thread, change.status, actor.id);
  });
}

export async function claimThread(actorId: number, reference: string, code: string) {
  await limit(db, "claim-account", String(actorId), 12, 30 * 60_000);
  const invalid = () => new SupportError(400, "Code invalide ou expiré. Vérifiez la référence et l’adresse de votre compte, ou demandez un nouveau code.");
  return db.transaction(async tx => {
    const [user] = await tx.select({ email: users.email }).from(users).where(eq(users.id, actorId));
    const [thread] = await tx.select().from(supportThreads).where(eq(supportThreads.reference, reference)).for("update");
    if (!user || !thread || user.email.toLowerCase() !== thread.email || thread.clientId !== null) throw invalid();
    const [claim] = await tx.select({ id: supportClaims.id }).from(supportClaims)
      .where(and(eq(supportClaims.threadId, thread.id), eq(supportClaims.digest, digest(code)),
        isNull(supportClaims.revokedAt), gt(supportClaims.expiresAt, new Date())));
    if (!claim) throw invalid();
    await tx.update(supportThreads).set({ clientId: actorId }).where(eq(supportThreads.id, thread.id));
    await tx.update(supportClaims).set({ revokedAt: new Date() }).where(and(eq(supportClaims.threadId, thread.id), isNull(supportClaims.revokedAt)));
    await tx.insert(supportHistory).values({ threadId: thread.id, actorId, action: "claimed" });
    return { id: thread.id };
  });
}

export async function reissueClaim(actorId: number, reference: string) {
  await limit(db, "claim-reissue-account", String(actorId), 3, 60 * 60_000);
  await db.transaction(async tx => {
    const [user] = await tx.select({ email: users.email }).from(users).where(eq(users.id, actorId));
    const [thread] = await tx.select().from(supportThreads).where(eq(supportThreads.reference, reference)).for("update");
    if (!user || !thread || user.email.toLowerCase() !== thread.email || thread.clientId !== null) return;
    const [recent] = await tx.select({ id: supportClaims.id }).from(supportClaims)
      .where(and(eq(supportClaims.threadId, thread.id), gt(supportClaims.createdAt, new Date(Date.now() - 120_000))))
      .orderBy(asc(supportClaims.createdAt)).limit(1);
    if (!recent) await issueClaim(tx, thread.id, "claim");
  });
}
