// Administration › Formations › E-learning : modules en préparation, leçons, personnes inscrites, attestations.
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { formatParis } from "@shared/agenda";
import { lessonKinds, PDF_MAX, type LessonKind, type QuizQuestion } from "@shared/elearning";
import { supportApi, supportError } from "@/lib/support-api";

const T = "/api/team/elearning";
type Lesson = { id: string; kind: LessonKind; title: string; body: string; videoUrl: string | null; fileName: string | null; questions: QuizQuestion[]; passMark: number };
type Learner = { id: string; firstName: string; lastName: string; email: string; revokedAt: string | null; practicalAt: string | null; certificateName: string | null; certificateAt: string | null; done: number; visits: { from: string; to: string }[] };
type Module = { id: string; trainingId: number; training: string; title: string; description: string; open: boolean; practical: boolean; lessons: Lesson[]; learners: Learner[] };
type Data = { direction: boolean; trainings: { id: number; title: string }[]; modules: Module[] };

function useAct(done?: () => void) {
  const cache = useQueryClient();
  return useMutation({ mutationFn: ({ url, method = "POST", body }: { url: string; method?: string; body?: unknown }) => supportApi<any>(`${T}${url}`, method, body ?? {}),
    onSuccess: () => { void cache.invalidateQueries({ queryKey: [T] }); done?.(); } });
}
const Failure = ({ error }: { error: unknown }) => error ? <p className="pl-alert" role="alert">{supportError(error)}</p> : null;
async function readFile(file: File) {
  if (file.size > PDF_MAX) throw new Error("Le PDF dépasse 5 Mo.");
  const data = await new Promise<string>((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(String(r.result)); r.onerror = () => reject(new Error("Fichier illisible.")); r.readAsDataURL(file); });
  return { name: file.name, data };
}

function ModuleForm({ data, module, close }: { data: Data; module?: Module; close: () => void }) {
  const [v, setV] = useState({ trainingId: module?.trainingId ?? 0, title: module?.title ?? "", description: module?.description ?? "", open: module?.open ?? false, practical: module?.practical ?? true }), act = useAct(close);
  return <form className="pl-card space-y-3 p-4" onSubmit={e => { e.preventDefault(); act.mutate({ url: module ? `/modules/${module.id}` : "/modules", method: module ? "PUT" : "POST", body: v }); }}>
    <h2 className="pl-h2">{module ? "Modifier le module" : "Nouveau module"}</h2>
    <label className="pl-field"><span>Formation *</span><select required value={v.trainingId || ""} onChange={e => setV({ ...v, trainingId: Number(e.target.value) })}><option value="">Choisir</option>{data.trainings.map(t => <option key={t.id} value={t.id}>{t.title}</option>)}</select></label>
    <label className="pl-field"><span>Titre *</span><input required minLength={3} maxLength={160} value={v.title} onChange={e => setV({ ...v, title: e.target.value })} /></label>
    <label className="pl-field"><span>Présentation</span><textarea rows={3} maxLength={1500} value={v.description} onChange={e => setV({ ...v, description: e.target.value })} /></label>
    <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={v.practical} onChange={e => setV({ ...v, practical: e.target.checked })} />Pratique en présentiel à valider avant l’attestation</label>
    {module && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={v.open} onChange={e => setV({ ...v, open: e.target.checked })} />Ouvrir le module aux personnes inscrites</label>}
    <Failure error={act.error} /><div className="flex gap-2"><button type="submit" className="pl-btn pl-btn-primary" disabled={act.isPending}>Enregistrer</button><button type="button" className="pl-btn" onClick={close}>Fermer</button></div>
  </form>;
}

const emptyQuestion = (): QuizQuestion => ({ id: crypto.randomUUID(), label: "", choices: ["", ""], answer: 0 });
function LessonForm({ moduleId, lesson, close }: { moduleId: string; lesson?: Lesson; close: () => void }) {
  const [v, setV] = useState({ kind: lesson?.kind ?? "text" as LessonKind, title: lesson?.title ?? "", body: lesson?.body ?? "", videoUrl: lesson?.videoUrl ?? "", passMark: lesson?.passMark ?? 70, questions: lesson?.questions.length ? lesson.questions : [emptyQuestion()] });
  const [file, setFile] = useState<{ name: string; data: string } | null>(null), [fileError, setFileError] = useState(""), act = useAct(close);
  const question = (i: number, patch: Partial<QuizQuestion>) => setV({ ...v, questions: v.questions.map((q, j) => j === i ? { ...q, ...patch } : q) });
  return <form className="space-y-3 rounded-lg border border-[color:var(--pl-line)] p-3" data-testid="lesson-form" onSubmit={e => { e.preventDefault(); act.mutate({ url: `/modules/${moduleId}/lecons${lesson ? `/${lesson.id}` : ""}`, method: lesson ? "PUT" : "POST",
    body: { ...v, videoUrl: v.kind === "video" ? v.videoUrl : null, questions: v.kind === "quiz" ? v.questions : [], file: v.kind === "pdf" ? file : null } }); }}>
    <div className="grid gap-3 sm:grid-cols-2"><label className="pl-field"><span>Type</span><select value={v.kind} onChange={e => setV({ ...v, kind: e.target.value as LessonKind })}>{Object.entries(lessonKinds).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
      <label className="pl-field"><span>Titre *</span><input required minLength={3} maxLength={160} value={v.title} onChange={e => setV({ ...v, title: e.target.value })} /></label></div>
    {v.kind === "video" && <label className="pl-field"><span>Lien de la vidéo (YouTube, Vimeo ou .mp4) *</span><input type="url" required maxLength={500} value={v.videoUrl} onChange={e => setV({ ...v, videoUrl: e.target.value })} /></label>}
    {v.kind === "pdf" && <label className="pl-field"><span>Fichier PDF, 5 Mo au plus{lesson?.fileName ? ` (actuel : ${lesson.fileName})` : " *"}</span><input type="file" accept="application/pdf" onChange={async e => { const f = e.target.files?.[0]; setFile(null); setFileError(""); if (f) try { setFile(await readFile(f)); } catch (x) { setFileError((x as Error).message); } }} /></label>}
    <label className="pl-field"><span>{v.kind === "text" ? "Texte *" : "Consigne (facultatif)"}</span><textarea rows={v.kind === "text" ? 8 : 2} maxLength={20000} required={v.kind === "text"} value={v.body} onChange={e => setV({ ...v, body: e.target.value })} /></label>
    {v.kind === "quiz" && <><label className="pl-field"><span>Score à atteindre (%)</span><input type="number" min={1} max={100} required value={v.passMark} onChange={e => setV({ ...v, passMark: Number(e.target.value) })} /></label>
      {v.questions.map((q, i) => <fieldset key={q.id} className="space-y-2 rounded-lg border border-[color:var(--pl-line)] p-3"><legend className="px-1 text-sm font-medium">Question {i + 1}</legend>
        <input className="w-full rounded-md border p-2 text-sm" aria-label={`Question ${i + 1}`} required maxLength={400} value={q.label} onChange={e => question(i, { label: e.target.value })} />
        <p className="text-xs text-[color:var(--pl-muted)]">Cochez la bonne réponse.</p>
        {q.choices.map((c, j) => <div key={j} className="flex items-center gap-2"><input type="radio" name={q.id} aria-label={`Réponse ${j + 1} correcte`} checked={q.answer === j} onChange={() => question(i, { answer: j })} />
          <input className="min-w-0 flex-1 rounded-md border p-2 text-sm" aria-label={`Réponse ${j + 1}`} required maxLength={300} value={c} onChange={e => question(i, { choices: q.choices.map((x, k) => k === j ? e.target.value : x) })} /></div>)}
        <div className="flex flex-wrap gap-2">{q.choices.length < 6 && <button type="button" className="pl-btn" onClick={() => question(i, { choices: [...q.choices, ""] })}>Ajouter une réponse</button>}
          {q.choices.length > 2 && <button type="button" className="pl-btn" onClick={() => question(i, { choices: q.choices.slice(0, -1), answer: Math.min(q.answer, q.choices.length - 2) })}>Retirer la dernière</button>}
          {v.questions.length > 1 && <button type="button" className="pl-btn" onClick={() => setV({ ...v, questions: v.questions.filter((_, k) => k !== i) })}>Supprimer la question</button>}</div></fieldset>)}
      {v.questions.length < 50 && <button type="button" className="pl-btn" onClick={() => setV({ ...v, questions: [...v.questions, emptyQuestion()] })}>Ajouter une question</button>}</>}
    {fileError && <p className="pl-alert" role="alert">{fileError}</p>}<Failure error={act.error} />
    <div className="flex gap-2"><button type="submit" className="pl-btn pl-btn-primary" disabled={act.isPending}>Enregistrer la leçon</button><button type="button" className="pl-btn" onClick={close}>Fermer</button></div>
  </form>;
}

function LearnerRow({ l, module, direction }: { l: Learner; module: Module; direction: boolean }) {
  const act = useAct(), [fileError, setFileError] = useState(""), ready = module.lessons.length > 0 && l.done === module.lessons.length && (!module.practical || !!l.practicalAt);
  return <li className="space-y-2 border-t border-[color:var(--pl-line2)] py-3 text-sm" data-testid="learner">
    <p><strong>{l.firstName} {l.lastName}</strong> · {l.email} · {l.done}/{module.lessons.length} leçons{l.revokedAt ? " · accès suspendu" : ""}{l.certificateAt ? ` · attestation remise le ${formatParis(l.certificateAt)}` : ""}</p>
    <details><summary className="cursor-pointer">Connexions ({l.visits.length}{l.visits.length === 20 ? " dernières" : ""})</summary>{l.visits.length ? <ul className="mt-1">{l.visits.map((v, i) => <li key={i}>{formatParis(v.from)} → {formatParis(v.to)}</li>)}</ul> : <p>Aucune connexion.</p>}</details>
    <div className="flex flex-wrap items-center gap-2">
      {module.practical && !l.certificateAt && <button type="button" className="pl-btn" aria-pressed={!!l.practicalAt} disabled={act.isPending} onClick={() => act.mutate({ url: `/acces/${l.id}/pratique`, body: { done: !l.practicalAt } })}>{l.practicalAt ? "Pratique validée" : "Valider la pratique"}</button>}
      {direction && ready && <label className="pl-btn cursor-pointer">{l.certificateAt ? "Remplacer l’attestation" : "Remettre l’attestation (PDF)"}<input type="file" accept="application/pdf" className="sr-only" onChange={async e => { const f = e.target.files?.[0]; e.target.value = ""; setFileError(""); if (f) try { act.mutate({ url: `/acces/${l.id}/attestation`, body: await readFile(f) }); } catch (x) { setFileError((x as Error).message); } }} /></label>}
      <button type="button" className="pl-btn" disabled={act.isPending} onClick={() => act.mutate({ url: `/acces/${l.id}`, body: { revoked: !l.revokedAt } })}>{l.revokedAt ? "Rétablir l’accès" : "Suspendre l’accès"}</button></div>
    {fileError && <p className="pl-alert" role="alert">{fileError}</p>}<Failure error={act.error} />
  </li>;
}

function ModuleCard({ m, data }: { m: Module; data: Data }) {
  const [edit, setEdit] = useState<string | null>(null), [email, setEmail] = useState(""), act = useAct(), enrol = useAct(() => setEmail(""));
  const move = (i: number, by: number) => { const ids = m.lessons.map(l => l.id); [ids[i], ids[i + by]] = [ids[i + by], ids[i]]; act.mutate({ url: `/modules/${m.id}/ordre`, body: { ids } }); };
  if (edit === "module") return <li><ModuleForm data={data} module={m} close={() => setEdit(null)} /></li>;
  return <li className="pl-card space-y-4 p-4" data-testid="module">
    <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="pl-h2">{m.title}</h2><p className="text-sm">{m.training} <span className="pl-chip ml-1" data-tone={m.open ? "ok" : undefined}>{m.open ? "Ouvert aux inscrits" : "En préparation"}</span></p></div>
      {data.direction && <button type="button" className="pl-btn" onClick={() => setEdit("module")}>Modifier</button>}</div>
    <ol className="space-y-2">{m.lessons.map((l, i) => <li key={l.id}>{edit === l.id ? <LessonForm moduleId={m.id} lesson={l} close={() => setEdit(null)} /> : <div className="flex flex-wrap items-center gap-2 text-sm"><span className="min-w-0 flex-1">{i + 1}. {l.title} <span className="pl-chip">{lessonKinds[l.kind]}</span>
      {l.kind === "pdf" && <a className="ml-2 underline" href={`${T}/lecons/${l.id}/fichier`} target="_blank" rel="noopener">Voir</a>}</span>
      {data.direction && <><button type="button" className="pl-btn" aria-label={`Monter ${l.title}`} disabled={!i || act.isPending} onClick={() => move(i, -1)}>↑</button><button type="button" className="pl-btn" aria-label={`Descendre ${l.title}`} disabled={i === m.lessons.length - 1 || act.isPending} onClick={() => move(i, 1)}>↓</button>
        <button type="button" className="pl-btn" onClick={() => setEdit(l.id)}>Modifier</button><button type="button" className="pl-btn" disabled={act.isPending} onClick={() => window.confirm(`Retirer « ${l.title} » du module ?`) && act.mutate({ url: `/modules/${m.id}/lecons/${l.id}/retrait` })}>Retirer</button></>}</div>}</li>)}</ol>
    {!m.lessons.length && <p className="text-sm">Aucune leçon.</p>}<Failure error={act.error} />
    {data.direction && (edit === "new" ? <LessonForm moduleId={m.id} close={() => setEdit(null)} /> : <button type="button" className="pl-btn" onClick={() => setEdit("new")}>Ajouter une leçon</button>)}
    <section className="space-y-2"><h3 className="font-semibold">Personnes inscrites ({m.learners.length})</h3>
      <form className="flex flex-wrap items-end gap-2" onSubmit={e => { e.preventDefault(); enrol.mutate({ url: `/modules/${m.id}/inscriptions`, body: { email } }); }}><label className="pl-field min-w-0 flex-1"><span>E-mail du compte client</span><input type="email" required maxLength={254} value={email} onChange={e => setEmail(e.target.value)} /></label><button type="submit" className="pl-btn" disabled={enrol.isPending}>Inscrire</button></form>
      <Failure error={enrol.error} /><ul>{m.learners.map(l => <LearnerRow key={l.id} l={l} module={m} direction={data.direction} />)}</ul></section>
  </li>;
}

export function AdminElearning() {
  const query = useQuery<Data>({ queryKey: [T], staleTime: 0 }), [adding, setAdding] = useState(false), data = query.data;
  if (!data) return query.isError ? <Failure error={query.error} /> : <p role="status">Chargement…</p>;
  return <div className="space-y-5"><div className="flex flex-wrap items-center justify-between gap-3"><h1 className="pl-h1">E-learning</h1>{data.direction && !adding && <button type="button" className="pl-btn pl-btn-primary" onClick={() => setAdding(true)}>Nouveau module</button>}</div>
    <p className="text-sm text-[color:var(--pl-muted)]">Les modules n’apparaissent jamais sur le site public. Une fois ouverts, ils sont visibles des seules personnes inscrites, dans leur compte.</p>
    {adding && <ModuleForm data={data} close={() => setAdding(false)} />}
    {!data.modules.length && !adding && <p className="pl-card p-4">Aucun module pour l’instant.</p>}
    <ul className="space-y-4">{data.modules.map(m => <ModuleCard key={m.id} m={m} data={data} />)}</ul></div>;
}
