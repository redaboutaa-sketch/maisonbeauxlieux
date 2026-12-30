// Espace e-learning : modules hybrides en préparation, réservés aux comptes inscrits par l'équipe. Rien n'est public.
export const LEARNING_PATH = "/mon-espace-formation";
export const lessonKinds = { text: "Texte", video: "Vidéo", pdf: "Support PDF", quiz: "Quiz" } as const;
export type LessonKind = keyof typeof lessonKinds;
export type QuizQuestion = { id: string; label: string; choices: string[]; answer: number };
/** Taille des PDF : même limite que les documents clients. */
export const PDF_MAX = 5 * 1024 * 1024;

/** Vidéo hébergée : lecteur intégré sans suivi publicitaire quand il existe, sinon fichier vidéo lu directement. */
export function videoPlayer(url: string): { kind: "frame" | "file"; src: string } | null {
  let u: URL;
  try { u = new URL(url); } catch { return null; }
  if (u.protocol !== "https:") return null;
  const host = u.hostname.replace(/^www\./, "");
  const youtube = host === "youtu.be" ? u.pathname.slice(1) : host === "youtube.com" || host === "youtube-nocookie.com" ? u.searchParams.get("v") ?? /^\/(?:embed|shorts)\/([\w-]+)/.exec(u.pathname)?.[1] : null;
  if (youtube && /^[\w-]{6,20}$/.test(youtube)) return { kind: "frame", src: `https://www.youtube-nocookie.com/embed/${youtube}` };
  const vimeo = host === "vimeo.com" || host === "player.vimeo.com" ? /^\/(?:video\/)?(\d+)(?:\/([\da-f]+))?/.exec(u.pathname) : null;
  if (vimeo) { const h = vimeo[2] ?? u.searchParams.get("h"); return { kind: "frame", src: `https://player.vimeo.com/video/${vimeo[1]}?dnt=1${h && /^[\da-f]+$/.test(h) ? `&h=${h}` : ""}` }; }
  return /\.(mp4|webm)$/i.test(u.pathname) ? { kind: "file", src: u.href } : null;
}
export const quizScore = (questions: QuizQuestion[], answers: Record<string, number>) => questions.length ? Math.round(questions.filter(q => answers[q.id] === q.answer).length / questions.length * 100) : 0;
