// E-learning : modules préparés par la direction, suivis par les comptes inscrits. Règles : docs/e-learning.md.
import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { agendaDossiers, agendaSessions, elearningAccess, elearningLessons, elearningModules, elearningProgress, elearningVisits, supportThreads, trainings, users } from "@shared/schema";
import { lessonKinds, PDF_MAX, quizScore, videoPlayer, type LessonKind } from "@shared/elearning";
import { db } from "../db";
import { createSupportThread, digest, limit, SupportError, type Actor } from "../support/service";

const VISIT_GAP = 30 * 60_000;
const id = z.string().uuid();
export const moduleInput = z.object({ trainingId: z.number().int().positive(), title: z.string().trim().min(3, "Indiquez un titre.").max(160), description: z.string().trim().max(1500), open: z.boolean(), practical: z.boolean() }).strict();
const question = z.object({ id, label: z.string().trim().min(3, "Écrivez chaque question.").max(400), choices: z.array(z.string().trim().min(1, "Complétez chaque réponse.").max(300)).min(2).max(6), answer: z.number().int().min(0) }).strict()
  .refine(q => q.answer < q.choices.length, "Choisissez la bonne réponse de chaque question.");
const pdf = z.object({ name: z.string().trim().min(1).max(200), data: z.string().max(Math.ceil(PDF_MAX / 3) * 4 + 100, "Le PDF dépasse 5 Mo.") }).strict();
export const lessonInput = z.object({
  kind: z.enum(Object.keys(lessonKinds) as [LessonKind, ...LessonKind[]]), title: z.string().trim().min(3, "Indiquez un titre.").max(160), body: z.string().trim().max(20_000),
  videoUrl: z.string().trim().max(500).nullable(), file: pdf.nullable(), questions: z.array(question).max(50), passMark: z.number().int().min(1).max(100),
}).strict();
export const answersInput = z.object({ answers: z.record(id, z.number().int().min(0).max(5)).optional() }).strict();
export const messageInput = z.object({ key: id, message: z.string().trim().min(5, "Écrivez votre question.").max(3000) }).strict();
export const certificateInput = pdf;

/** Vérifie le contenu réel du fichier (en-tête PDF), pas seulement son nom. */
function readPdf(file: z.infer<typeof pdf>) {
  const bytes = Buffer.from(file.data.replace(/^data:[^,]*,/, ""), "base64");
  if (bytes.length > PDF_MAX) throw new SupportError(400, "Le PDF dépasse 5 Mo.");
  if (!bytes.subarray(0, 1024).includes("%PDF-")) throw new SupportError(400, "Ce fichier n’est pas un PDF.");
  return { name: file.name, data: bytes.toString("base64") };
}
const lessonsOf = (moduleIds: string[]) => moduleIds.length ? db.select({ id: elearningLessons.id, moduleId: elearningLessons.moduleId, position: elearningLessons.position, kind: elearningLessons.kind, title: elearningLessons.title,
  body: elearningLessons.body, videoUrl: elearningLessons.videoUrl, fileName: elearningLessons.fileName, questions: elearningLessons.questions, passMark: elearningLessons.passMark })
  .from(elearningLessons).where(and(inArray(elearningLessons.moduleId, moduleIds), isNull(elearningLessons.removedAt))).orderBy(asc(elearningLessons.position)) : Promise.resolve([]);

// ——— Équipe ———
export async function teamOverview() {
  const modules = await db.select({ m: elearningModules, training: trainings.title }).from(elearningModules).innerJoin(trainings, eq(trainings.id, elearningModules.trainingId)).orderBy(asc(elearningModules.title));
  const lessons = await lessonsOf(modules.map(m => m.m.id));
  const access = await db.select({ id: elearningAccess.id, moduleId: elearningAccess.moduleId, firstName: users.firstName, lastName: users.lastName, email: users.email, grantedAt: elearningAccess.grantedAt, revokedAt: elearningAccess.revokedAt,
    practicalAt: elearningAccess.practicalAt, certificateName: elearningAccess.certificateName, certificateAt: elearningAccess.certificateAt,
    done: sql<string[]>`coalesce((select json_agg(p.lesson_id) from elearning_progress p where p.access_id = ${elearningAccess.id} and p.done_at is not null), '[]'::json)`,
    visits: sql<{ from: string; to: string }[]>`coalesce((select json_agg(json_build_object('from', v.started_at, 'to', v.last_at) order by v.last_at desc) from (select * from elearning_visits w where w.access_id = ${elearningAccess.id} order by w.last_at desc limit 20) v), '[]'::json)` })
    .from(elearningAccess).innerJoin(users, eq(users.id, elearningAccess.userId)).orderBy(desc(elearningAccess.grantedAt));
  return { trainings: await db.select({ id: trainings.id, title: trainings.title }).from(trainings).orderBy(asc(trainings.title)),
    modules: modules.map(({ m, training }) => {
      const own = lessons.filter(l => l.moduleId === m.id);
      return { ...m, training, lessons: own, learners: access.filter(a => a.moduleId === m.id).map(a => ({ ...a, done: own.filter(l => a.done.includes(l.id)).length })) };
    }) };
}
export async function saveModule(actor: Actor, input: z.infer<typeof moduleInput>, moduleId?: string) {
  const [training] = await db.select({ id: trainings.id }).from(trainings).where(eq(trainings.id, input.trainingId));
  if (!training) throw new SupportError(400, "Choisissez une formation du catalogue.");
  if (input.open && !(moduleId && (await lessonsOf([moduleId])).length)) throw new SupportError(409, "Ajoutez au moins une leçon avant d’ouvrir le module.");
  const values = { ...input, updatedBy: actor.id, updatedAt: new Date() };
  const [row] = moduleId ? await db.update(elearningModules).set(values).where(eq(elearningModules.id, moduleId)).returning({ id: elearningModules.id })
    : await db.insert(elearningModules).values({ id: randomUUID(), ...values }).returning({ id: elearningModules.id });
  if (!row) throw new SupportError(404, "Module introuvable.");
  return row;
}
export async function saveLesson(moduleId: string, input: z.infer<typeof lessonInput>, lessonId?: string) {
  const { file, ...rest } = input, stored = file ? readPdf(file) : null;
  const [current] = lessonId ? await db.select({ kind: elearningLessons.kind, fileName: elearningLessons.fileName }).from(elearningLessons).where(and(eq(elearningLessons.id, lessonId), eq(elearningLessons.moduleId, moduleId), isNull(elearningLessons.removedAt))) : [];
  if (lessonId && !current) throw new SupportError(404, "Leçon introuvable.");
  if (input.kind === "text" && !input.body) throw new SupportError(400, "Écrivez le texte de la leçon.");
  if (input.kind === "video" && !videoPlayer(input.videoUrl ?? "")) throw new SupportError(400, "Lien vidéo non reconnu : YouTube, Vimeo ou fichier .mp4 en https.");
  if (input.kind === "pdf" && !stored && !current?.fileName) throw new SupportError(400, "Ajoutez le fichier PDF.");
  if (input.kind === "quiz" && !input.questions.length) throw new SupportError(400, "Ajoutez au moins une question.");
  const values = { kind: rest.kind, title: rest.title, body: rest.body, videoUrl: rest.kind === "video" ? rest.videoUrl : null, questions: rest.kind === "quiz" ? rest.questions : [], passMark: rest.passMark,
    ...(rest.kind !== "pdf" ? { fileName: null, fileData: null } : stored && { fileName: stored.name, fileData: stored.data }) };
  if (lessonId) { await db.update(elearningLessons).set(values).where(eq(elearningLessons.id, lessonId)); return { id: lessonId }; }
  return db.transaction(async tx => {
    const [module] = await tx.select({ id: elearningModules.id }).from(elearningModules).where(eq(elearningModules.id, moduleId)).for("update");
    if (!module) throw new SupportError(404, "Module introuvable.");
    const [last] = await tx.select({ n: sql<number>`coalesce(max(${elearningLessons.position}), 0)::int` }).from(elearningLessons).where(eq(elearningLessons.moduleId, moduleId));
    const [row] = await tx.insert(elearningLessons).values({ id: randomUUID(), moduleId, position: last.n + 1, ...values }).returning({ id: elearningLessons.id });
    return row;
  });
}
export async function orderLessons(moduleId: string, ids: string[]) {
  return db.transaction(async tx => {
    const current = await tx.select({ id: elearningLessons.id }).from(elearningLessons).where(and(eq(elearningLessons.moduleId, moduleId), isNull(elearningLessons.removedAt))).for("update");
    if (current.length !== ids.length || new Set(ids).size !== ids.length || current.some(l => !ids.includes(l.id))) throw new SupportError(409, "La liste des leçons a changé. Actualisez la page.");
    for (const [i, lessonId] of Array.from(ids.entries())) await tx.update(elearningLessons).set({ position: i + 1 }).where(eq(elearningLessons.id, lessonId));
    return { ok: true };
  });
}
/** Retirée du module mais conservée : la progression déjà enregistrée reste lisible. */
export async function removeLesson(moduleId: string, lessonId: string) {
  return db.transaction(async tx => {
    const [module] = await tx.select({ open: elearningModules.open }).from(elearningModules).where(eq(elearningModules.id, moduleId)).for("update");
    const left = await tx.select({ id: elearningLessons.id }).from(elearningLessons).where(and(eq(elearningLessons.moduleId, moduleId), isNull(elearningLessons.removedAt)));
    if (!module || !left.some(l => l.id === lessonId)) throw new SupportError(404, "Leçon introuvable.");
    if (module.open && left.length === 1) throw new SupportError(409, "Fermez le module avant de retirer sa dernière leçon.");
    await tx.update(elearningLessons).set({ removedAt: new Date() }).where(eq(elearningLessons.id, lessonId));
    return { ok: true };
  });
}
export async function enrol(actor: Actor, moduleId: string, email: string) {
  const [user] = await db.select({ id: users.id }).from(users).where(sql`lower(${users.email}) = ${email.trim().toLowerCase()}`);
  if (!user) throw new SupportError(404, "Aucun compte client avec cette adresse : la personne doit d’abord créer son compte.");
  const [module] = await db.select({ id: elearningModules.id }).from(elearningModules).where(eq(elearningModules.id, moduleId));
  if (!module) throw new SupportError(404, "Module introuvable.");
  await db.insert(elearningAccess).values({ id: randomUUID(), moduleId, userId: user.id, grantedBy: actor.id })
    .onConflictDoUpdate({ target: [elearningAccess.moduleId, elearningAccess.userId], set: { revokedAt: null } });
  return { ok: true };
}
export async function setAccess(accessId: string, revoked: boolean) {
  const [row] = await db.update(elearningAccess).set({ revokedAt: revoked ? new Date() : null }).where(eq(elearningAccess.id, accessId)).returning({ id: elearningAccess.id });
  if (!row) throw new SupportError(404, "Accès introuvable.");
  return { ok: true };
}
export async function validatePractical(actor: Actor, accessId: string, done: boolean) {
  const [row] = await db.update(elearningAccess).set(done ? { practicalAt: new Date(), practicalBy: actor.id } : { practicalAt: null, practicalBy: null })
    .where(and(eq(elearningAccess.id, accessId), isNull(elearningAccess.certificateAt))).returning({ id: elearningAccess.id });
  if (!row) throw new SupportError(409, "Accès introuvable ou attestation déjà remise.");
  return { ok: true };
}
/** Conditions de l'attestation : toutes les leçons faites (quiz réussis) et pratique validée si le module en comporte. */
async function missing(accessId: string) {
  const [a] = await db.select({ a: elearningAccess, practical: elearningModules.practical }).from(elearningAccess).innerJoin(elearningModules, eq(elearningModules.id, elearningAccess.moduleId)).where(eq(elearningAccess.id, accessId));
  if (!a) throw new SupportError(404, "Accès introuvable.");
  const lessons = await lessonsOf([a.a.moduleId]), done = await db.select({ id: elearningProgress.lessonId }).from(elearningProgress).where(and(eq(elearningProgress.accessId, accessId), sql`${elearningProgress.doneAt} is not null`));
  const left = lessons.filter(l => !done.some(d => d.id === l.id)).length;
  return [...(!lessons.length ? ["un module avec des leçons"] : []), ...(left ? [`${left} leçon${left > 1 ? "s" : ""} à terminer`] : []), ...(a.practical && !a.a.practicalAt ? ["la pratique à valider"] : [])];
}
export async function deliverCertificate(actor: Actor, accessId: string, input: z.infer<typeof certificateInput>) {
  const gaps = await missing(accessId);
  if (gaps.length) throw new SupportError(409, `Attestation impossible pour le moment : ${gaps.join(", ")}.`);
  const file = readPdf(input);
  await db.update(elearningAccess).set({ certificateName: file.name, certificateData: file.data, certificateAt: new Date(), certificateBy: actor.id }).where(eq(elearningAccess.id, accessId));
  return { ok: true };
}

// ——— Apprenant ———
const mine = (userId: number) => and(eq(elearningAccess.userId, userId), isNull(elearningAccess.revokedAt), eq(elearningModules.open, true));
async function own(userId: number, accessId: string) {
  const [row] = await db.select({ a: elearningAccess, m: elearningModules }).from(elearningAccess).innerJoin(elearningModules, eq(elearningModules.id, elearningAccess.moduleId)).where(and(eq(elearningAccess.id, accessId), mine(userId)));
  if (!row) throw new SupportError(404, "Module indisponible.");
  return row;
}
export async function learnerModules(userId: number) {
  const list = await db.select({ id: elearningAccess.id, title: elearningModules.title, description: elearningModules.description, training: trainings.title,
    lessons: sql<number>`(select count(*)::int from elearning_lessons l where l.module_id = ${elearningModules.id} and l.removed_at is null)`,
    done: sql<number>`(select count(*)::int from elearning_progress p join elearning_lessons l on l.id = p.lesson_id where p.access_id = ${elearningAccess.id} and p.done_at is not null and l.removed_at is null)` })
    .from(elearningAccess).innerJoin(elearningModules, eq(elearningModules.id, elearningAccess.moduleId)).innerJoin(trainings, eq(trainings.id, elearningModules.trainingId)).where(mine(userId)).orderBy(asc(elearningModules.title));
  return { modules: list };
}
export async function learnerModule(userId: number, accessId: string) {
  const { a, m } = await own(userId, accessId), now = new Date();
  await db.transaction(async tx => {
    await tx.select({ id: elearningAccess.id }).from(elearningAccess).where(eq(elearningAccess.id, accessId)).for("update");
    const [visit] = await tx.select().from(elearningVisits).where(eq(elearningVisits.accessId, accessId)).orderBy(desc(elearningVisits.lastAt)).limit(1);
    if (visit && now.getTime() - visit.lastAt.getTime() < VISIT_GAP) await tx.update(elearningVisits).set({ lastAt: now }).where(eq(elearningVisits.id, visit.id));
    else await tx.insert(elearningVisits).values({ accessId });
  });
  const [lessons, progress, [training], practice, visits] = await Promise.all([
    lessonsOf([m.id]), db.select().from(elearningProgress).where(eq(elearningProgress.accessId, accessId)), db.select({ title: trainings.title, slug: trainings.slug }).from(trainings).where(eq(trainings.id, m.trainingId)),
    // Journées pratiques : inscriptions confirmées de la personne à une session de la même formation.
    db.select({ slots: agendaSessions.slots, location: agendaSessions.location }).from(agendaDossiers).innerJoin(supportThreads, eq(supportThreads.id, agendaDossiers.threadId)).innerJoin(agendaSessions, eq(agendaSessions.id, agendaDossiers.sessionId))
      .where(and(eq(supportThreads.clientId, userId), eq(agendaSessions.trainingId, m.trainingId), inArray(agendaDossiers.status, ["confirmed", "completed"]))).orderBy(asc(agendaSessions.firstAt)),
    db.select({ from: elearningVisits.startedAt, to: elearningVisits.lastAt }).from(elearningVisits).where(eq(elearningVisits.accessId, accessId)).orderBy(desc(elearningVisits.lastAt)).limit(20),
  ]);
  return { id: a.id, title: m.title, description: m.description, training, practical: m.practical, practicalAt: a.practicalAt, certificateAt: a.certificateAt, practice, visits,
    lessons: lessons.map(l => { const p = progress.find(x => x.lessonId === l.id); return { id: l.id, kind: l.kind, title: l.title, body: l.body, video: l.videoUrl ? videoPlayer(l.videoUrl) : null, fileName: l.fileName, passMark: l.passMark,
      // Les bonnes réponses ne quittent jamais le serveur.
      questions: l.questions.map(({ answer: _answer, ...q }) => q), done: !!p?.doneAt, bestScore: p?.bestScore ?? null, attempts: p?.attempts ?? 0 }; }) };
}
export async function completeLesson(userId: number, accessId: string, lessonId: string, input: z.infer<typeof answersInput>) {
  const { m } = await own(userId, accessId), lesson = (await lessonsOf([m.id])).find(l => l.id === lessonId);
  if (!lesson) throw new SupportError(404, "Leçon indisponible.");
  let score: number | null = null, wrong: string[] = [];
  if (lesson.kind === "quiz") {
    const answers = input.answers ?? {};
    if (lesson.questions.some(q => answers[q.id] === undefined)) throw new SupportError(400, "Répondez à toutes les questions.");
    await limit(db, "elearning-quiz", `${userId}:${lessonId}`, 20, 3600_000);
    score = quizScore(lesson.questions, answers); wrong = lesson.questions.filter(q => answers[q.id] !== q.answer).map(q => q.id);
  }
  const passed = score === null || score >= lesson.passMark, now = new Date();
  await db.insert(elearningProgress).values({ accessId, lessonId, doneAt: passed ? now : null, bestScore: score, attempts: 1 }).onConflictDoUpdate({ target: [elearningProgress.accessId, elearningProgress.lessonId],
    set: { doneAt: passed ? sql`coalesce(${elearningProgress.doneAt}, now())` : elearningProgress.doneAt, bestScore: sql`greatest(${elearningProgress.bestScore}, excluded.best_score)`, attempts: sql`${elearningProgress.attempts} + 1`, updatedAt: now } });
  return { passed, score, wrong };
}
/** Question pédagogique : un message dans la messagerie existante, suivi dans Mon compte. */
export async function askTrainer(userId: number, accessId: string, input: z.infer<typeof messageInput>) {
  const { m } = await own(userId, accessId), [user] = await db.select().from(users).where(eq(users.id, userId)), [training] = await db.select({ title: trainings.title }).from(trainings).where(eq(trainings.id, m.trainingId));
  return db.transaction(async tx => {
    const { thread, created } = await createSupportThread(tx, { key: input.key, fingerprint: digest(JSON.stringify(["elearning", accessId, input.message])), kind: "question", category: "formation", subject: `Question sur le module « ${m.title} »`.slice(0, 160),
      name: `${user.firstName} ${user.lastName}`, email: user.email, phone: user.phone, message: input.message, context: { trainingId: m.trainingId, label: training.title }, clientId: userId, silent: true });
    if (created) await limit(tx, "elearning-question", String(userId), 10, 3600_000);
    return { reference: thread.reference };
  });
}
export async function lessonFile(lessonId: string, userId: number | null) {
  const [l] = await db.select({ name: elearningLessons.fileName, data: elearningLessons.fileData, moduleId: elearningLessons.moduleId }).from(elearningLessons).where(and(eq(elearningLessons.id, lessonId), isNull(elearningLessons.removedAt)));
  const allowed = l && (userId === null || (await db.select({ id: elearningAccess.id }).from(elearningAccess).innerJoin(elearningModules, eq(elearningModules.id, elearningAccess.moduleId)).where(and(mine(userId), eq(elearningAccess.moduleId, l.moduleId)))).length);
  if (!allowed || !l.data) throw new SupportError(404, "Document indisponible.");
  return { name: l.name!, data: l.data };
}
/** Une attestation remise reste accessible à son titulaire, même si le module est ensuite fermé. */
export async function certificateFile(accessId: string, userId: number | null) {
  const [a] = await db.select().from(elearningAccess).where(eq(elearningAccess.id, accessId));
  if (!a?.certificateData || (userId !== null && a.userId !== userId)) throw new SupportError(404, "Document indisponible.");
  return { name: a.certificateName!, data: a.certificateData };
}
