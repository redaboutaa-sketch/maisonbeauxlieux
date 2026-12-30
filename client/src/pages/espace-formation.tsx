// Espace apprenant : modules ouverts par l'équipe, progression, quiz, questions, journées pratiques et attestation.
import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useLocation, useSearch } from "wouter";
import { CheckCircle2, Circle } from "lucide-react";
import { formatParis } from "@shared/agenda";
import { LEARNING_PATH, lessonKinds, type LessonKind } from "@shared/elearning";
import { DayList } from "@/components/agenda/forms";
import { GoldRule, panel, primaryButton, secondaryButton } from "@/components/premium";
import { useAuth } from "@/lib/auth";
import { supportApi, supportError } from "@/lib/support-api";

const L = "/api/elearning";
type Summary = { id: string; title: string; description: string; training: string; lessons: number; done: number };
type Lesson = { id: string; kind: LessonKind; title: string; body: string; video: { kind: "frame" | "file"; src: string } | null; fileName: string | null; passMark: number; questions: { id: string; label: string; choices: string[] }[]; done: boolean; bestScore: number | null; attempts: number };
type Module = { id: string; title: string; description: string; training: { title: string; slug: string }; practical: boolean; practicalAt: string | null; certificateAt: string | null; practice: { slots: { start: string; end: string }[]; location: string }[]; visits: { from: string; to: string }[]; lessons: Lesson[] };

function Progress({ done, total }: { done: number; total: number }) {
  return <div><p className="text-sm">{done} leçon{done > 1 ? "s" : ""} terminée{done > 1 ? "s" : ""} sur {total}</p><div className="mt-2 h-2 overflow-hidden rounded-full bg-mbl-sand" role="progressbar" aria-label="Progression" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done}><div className="h-full bg-mbl-button" style={{ width: `${total ? done / total * 100 : 0}%` }} /></div></div>;
}

function LessonView({ moduleId, lesson }: { moduleId: string; lesson: Lesson }) {
  const cache = useQueryClient(), [answers, setAnswers] = useState<Record<string, number>>({}), title = useRef<HTMLHeadingElement>(null);
  const act = useMutation({ mutationFn: () => supportApi<{ passed: boolean; score: number | null; wrong: string[] }>(`${L}/${moduleId}/lecons/${lesson.id}`, "POST", lesson.kind === "quiz" ? { answers } : {}), onSuccess: () => { void cache.invalidateQueries({ predicate: q => String(q.queryKey[0]).startsWith(L) }); } });
  useEffect(() => { title.current?.focus(); }, []);
  const result = act.data;
  return <article className={`${panel} space-y-5 p-5 sm:p-7`}>
    <h2 ref={title} tabIndex={-1} className="font-serif text-3xl leading-tight outline-none" data-testid="lesson-title">{lesson.title}</h2>
    {lesson.video?.kind === "frame" && <iframe className="aspect-video w-full rounded-lg" src={lesson.video.src} title={lesson.title} allow="fullscreen; picture-in-picture" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />}
    {lesson.video?.kind === "file" && <video className="aspect-video w-full rounded-lg bg-black" src={lesson.video.src} controls preload="metadata" />}
    {lesson.body && <p className="whitespace-pre-line leading-relaxed text-mbl-body">{lesson.body}</p>}
    {lesson.fileName && <a className={secondaryButton} href={`${L}/lecons/${lesson.id}/fichier`} target="_blank" rel="noopener">Ouvrir le PDF</a>}
    {lesson.kind === "quiz" ? <form className="space-y-6" onSubmit={e => { e.preventDefault(); act.mutate(); }}>
      {lesson.questions.map((q, i) => <fieldset key={q.id} className="space-y-2"><legend className="font-medium">{i + 1}. {q.label}</legend>{q.choices.map((c, j) => <label key={j} className="flex min-h-11 items-center gap-3"><input type="radio" required name={q.id} className="h-5 w-5 accent-mbl-button" checked={answers[q.id] === j} onChange={() => { act.reset(); setAnswers({ ...answers, [q.id]: j }); }} />{c}</label>)}
        {result && result.wrong.includes(q.id) && <p className="text-sm font-medium text-red-800">Réponse à revoir.</p>}</fieldset>)}
      {result && <p role="status" className="font-medium" data-testid="quiz-result">{result.score} % de bonnes réponses. {result.passed ? "Quiz réussi." : `Il faut ${lesson.passMark} %. Vous pouvez recommencer.`}</p>}
      {!result && lesson.bestScore !== null && <p className="text-sm">Meilleur score : {lesson.bestScore} %</p>}
      <button type="submit" className={primaryButton} disabled={act.isPending}>Valider mes réponses</button>
    </form> : lesson.done ? <p role="status" className="flex items-center gap-2 font-medium"><CheckCircle2 aria-hidden className="h-5 w-5" />Leçon terminée</p>
      : <button type="button" className={primaryButton} disabled={act.isPending} onClick={() => act.mutate()} data-testid="lesson-done">J’ai terminé cette leçon</button>}
    {act.isError && <p role="alert" className="font-medium text-red-800">{supportError(act.error)}</p>}
  </article>;
}

function Question({ moduleId }: { moduleId: string }) {
  const [message, setMessage] = useState(""), key = useRef(crypto.randomUUID());
  const act = useMutation({ mutationFn: () => supportApi<{ reference: string }>(`${L}/${moduleId}/question`, "POST", { key: key.current, message }), onSuccess: () => { key.current = crypto.randomUUID(); setMessage(""); } });
  return <form className="space-y-3" onSubmit={e => { e.preventDefault(); act.mutate(); }}><label className="block space-y-2"><span className="font-serif text-2xl">Une question ?</span><textarea className="block w-full rounded-md border bg-white p-3" rows={3} minLength={5} maxLength={3000} required value={message} onChange={e => { setMessage(e.target.value); if (act.isSuccess) act.reset(); }} /></label>
    {act.isSuccess && <p role="status">Question envoyée. La réponse arrivera dans <Link className="underline" href="/mon-compte?vue=messages">Mes messages</Link>.</p>}{act.isError && <p role="alert" className="text-red-800">{supportError(act.error)}</p>}
    <button type="submit" className={secondaryButton} disabled={act.isPending}>Envoyer ma question</button></form>;
}

function ModuleView({ id }: { id: string }) {
  const query = useQuery<Module>({ queryKey: [`${L}/${id}`], staleTime: 60_000 }), [selected, setSelected] = useState<string | null>(null), m = query.data;
  if (!m) return query.isError ? <p role="alert" className="mt-6">{supportError(query.error)}</p> : <p role="status" className="mt-6">Chargement…</p>;
  const lesson = m.lessons.find(l => l.id === selected) ?? m.lessons.find(l => !l.done) ?? m.lessons[0], done = m.lessons.filter(l => l.done).length;
  return <div className="mt-8 grid gap-8 lg:grid-cols-[18rem_1fr]">
    <div className="space-y-6"><Progress done={done} total={m.lessons.length} />
      <nav aria-label="Leçons"><ol className="space-y-1">{m.lessons.map(l => <li key={l.id}><button type="button" aria-current={l.id === lesson?.id ? "step" : undefined} onClick={() => setSelected(l.id)} className="flex min-h-11 w-full items-center gap-3 rounded-lg px-3 py-2 text-left hover:bg-mbl-sand aria-[current=step]:bg-mbl-sand aria-[current=step]:font-semibold">
        {l.done ? <CheckCircle2 className="h-5 w-5 shrink-0 text-mbl-gold-dark" aria-hidden /> : <Circle className="h-5 w-5 shrink-0" aria-hidden />}<span>{l.title}<span className="block text-xs font-normal">{lessonKinds[l.kind]}{l.done ? ", terminé" : ""}</span></span></button></li>)}</ol></nav></div>
    <div className="min-w-0 space-y-8">{lesson && <LessonView key={lesson.id} moduleId={m.id} lesson={lesson} />}
      {m.practical && <section className="space-y-3"><h2 className="font-serif text-2xl">Journées pratiques</h2>{m.practicalAt ? <p>Votre pratique est validée.</p> : m.practice.length ? m.practice.map((p, i) => <div key={i}><DayList slots={p.slots} /><p className="text-sm">{p.location}</p></div>)
        : <p>Aucune journée pratique réservée. <Link className="underline" href={`/calendrier?formation=${m.training.slug}`}>Voir les dates</Link></p>}</section>}
      <section className="space-y-3"><h2 className="font-serif text-2xl">Attestation</h2>{m.certificateAt ? <a className={primaryButton} href={`${L}/${m.id}/attestation`} target="_blank" rel="noopener">Télécharger mon attestation</a> : <p>Elle est remise par l’équipe quand toutes les leçons sont terminées{m.practical ? " et la pratique validée" : ""}.</p>}</section>
      <Question moduleId={m.id} />
      <details><summary className="min-h-11 cursor-pointer py-2">Mes connexions</summary><ul className="text-sm">{m.visits.map((v, i) => <li key={i}>{formatParis(v.from)} → {formatParis(v.to)}</li>)}</ul></details>
    </div></div>;
}

export default function EspaceFormation() {
  const { user, isLoading } = useAuth(), [, go] = useLocation(), id = new URLSearchParams(useSearch()).get("module");
  const list = useQuery<{ modules: Summary[] }>({ queryKey: [L], enabled: !!user, staleTime: 0 });
  useEffect(() => { if (!isLoading && !user) go("/connexion"); }, [isLoading, user, go]);
  if (!user) return <p role="status" className="p-10 text-center">Chargement…</p>;
  const current = list.data?.modules.find(m => m.id === id);
  return <section className="mx-auto max-w-6xl px-5 py-12 text-mbl-ink sm:py-16">
    {id && <Link href={LEARNING_PATH} className="text-sm underline">Tous mes modules</Link>}
    <h1 className="mt-2 font-serif text-4xl leading-tight">{current?.title ?? "Mon espace formation"}</h1><GoldRule className="mt-4" />
    {id ? <ModuleView key={id} id={id} /> : <>{list.isPending && <p role="status" className="mt-6">Chargement…</p>}{list.isError && <p role="alert" className="mt-6">{supportError(list.error)}</p>}
      {list.data && !list.data.modules.length && <p className="mt-6">Aucun module n’est ouvert sur votre compte.</p>}
      <ul className="mt-8 grid gap-5 md:grid-cols-2">{list.data?.modules.map(m => <li key={m.id} className={`${panel} flex flex-col gap-4 p-6`}><div><p className="text-sm">{m.training}</p><h2 className="font-serif text-2xl">{m.title}</h2></div>{m.description && <p className="text-mbl-body">{m.description}</p>}<Progress done={m.done} total={m.lessons} />
        <Link href={`${LEARNING_PATH}?module=${m.id}`} className={`${primaryButton} mt-auto self-start`}>{m.done === m.lessons ? "Revoir" : m.done ? "Continuer" : "Commencer"}</Link></li>)}</ul></>}
  </section>;
}
