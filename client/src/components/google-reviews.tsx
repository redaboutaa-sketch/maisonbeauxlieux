// Avis Google de l'établissement : trois variantes (full, compact, minimal). Rien n'est inventé : sans réponse de Google, seuls les liens restent.
// Les avis concernent la maison entière ; ils ne sont jamais rattachés à une formation ou à un espace.
import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { GoogleReview, GoogleReviewsAnswer, GoogleReviewsConfig, GoogleReviewsData, ReviewLinks, ReviewPage } from "@shared/google-reviews";
import { container, eyebrow, GoldRule, paragraph, primaryButton, secondaryButton, sectionTitle } from "@/components/premium";

const decimal = (n: number) => n.toLocaleString("fr-FR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const dayText = (iso: string) => new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeZone: "Europe/Paris" }).format(new Date(iso));
const monthText = (month: string) => new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${month}-15T12:00:00Z`));
const external = { target: "_blank", rel: "noopener noreferrer" } as const;
const textLink = "underline decoration-mbl-gold underline-offset-4 hover:text-mbl-ink";

function useGoogleReviews(page: ReviewPage, box?: RefObject<HTMLElement | null>) {
  const { data: config } = useQuery<GoogleReviewsConfig | null>({ queryKey: ["/api/avis-google/config"], staleTime: 5 * 60_000 });
  const shown = Boolean(config?.pages[page]);
  const [near, setNear] = useState(false);
  // Google n'est interrogé que si le bloc approche de l'écran, une seule fois par visite.
  useEffect(() => {
    if (!shown || !config?.source || !box?.current) return;
    const observer = new IntersectionObserver(entries => { if (entries.some(e => e.isIntersecting)) { setNear(true); observer.disconnect(); } }, { rootMargin: "500px" });
    observer.observe(box.current);
    return () => observer.disconnect();
  }, [shown, config?.source]);
  const answer = useQuery<GoogleReviewsAnswer>({ queryKey: ["/api/avis-google"], enabled: near, staleTime: Infinity, retry: false, refetchOnWindowFocus: false });
  const links = config && { ...config.links, ...answer.data?.links } as ReviewLinks | null;
  return { config: shown ? config : null, links, data: answer.data?.data ?? null, waiting: Boolean(config?.source) && !answer.data && !answer.isError };
}

function Stars({ value, className = "h-4" }: { value: number; className?: string }) {
  const row = (color: string) => <span className={`flex w-max gap-0.5 ${color}`}>{[0, 1, 2, 3, 4].map(i => <svg key={i} viewBox="0 0 20 20" className={`${className} w-auto shrink-0 fill-current`}><path d="M10 1.6l2.6 5.3 5.8.8-4.2 4.1 1 5.8L10 14.9l-5.2 2.7 1-5.8L1.6 7.7l5.8-.8z" /></svg>)}</span>;
  return <span role="img" aria-label={`${value.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} sur 5`} className="relative inline-block align-middle">
    {row("text-mbl-beige")}<span aria-hidden className="absolute inset-y-0 left-0 overflow-hidden" style={{ width: `${(value / 5) * 100}%` }}>{row("text-mbl-gold")}</span></span>;
}
/** Logo officiel fourni par Google (16 à 19 px de haut, non modifié). */
const MapsLogo = ({ light = false }: { light?: boolean }) => <img src={`/images/google-maps-${light ? "blanc" : "gris"}.svg`} alt="Google Maps" translate="no" width={98} height={18} className="h-[18px] w-[98px] shrink-0" />;

function Card({ review, links }: { review: GoogleReview; links: ReviewLinks }) {
  const [open, setOpen] = useState(false), [broken, setBroken] = useState(false);
  const long = review.text.length > 230;
  const initial = review.author.trim().charAt(0).toUpperCase() || "?";
  return <article className="relative flex h-full flex-col rounded-2xl border border-mbl-line bg-white p-6 shadow-[0_10px_30px_-18px_rgba(63,44,34,.35)] transition-shadow duration-300 hover:shadow-[0_16px_38px_-18px_rgba(63,44,34,.45)] sm:p-7" data-testid="google-review">
    <div className="flex items-start justify-between gap-3"><Stars value={review.rating} className="h-[18px]" /><span aria-hidden className="-mt-2 h-9 font-serif text-[4.2rem] leading-none text-mbl-gold/50">”</span></div>
    {review.text ? <blockquote className="mt-4 flex-1"><p className={`whitespace-pre-line break-words font-serif text-[1.18rem] leading-relaxed text-mbl-ink ${long && !open ? "line-clamp-6" : ""}`}>{review.text}</p>
      {long && <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className={`mt-2 min-h-11 text-sm font-semibold text-mbl-ink ${textLink}`}>{open ? "Réduire" : "Lire la suite"}<span className="sr-only"> de l’avis de {review.author}</span></button>}</blockquote>
      : <p className="mt-4 flex-1 text-sm text-mbl-body">Note laissée sans commentaire.</p>}
    <footer className="mt-5 flex items-center gap-3 border-t border-mbl-line pt-5">
      {review.photo && !broken ? <img src={review.photo} alt="" width={44} height={44} loading="lazy" decoding="async" onError={() => setBroken(true)} className="h-11 w-11 shrink-0 rounded-full object-cover" /> : <span aria-hidden className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-mbl-sand font-serif text-xl text-mbl-ink">{initial}</span>}
      <div className="min-w-0 text-sm leading-snug text-mbl-body"><p className="break-words font-semibold text-mbl-ink">{review.authorUrl ? <a href={review.authorUrl} {...external} className="hover:underline">{review.author}</a> : review.author}</p>
        <p>Publié le <time dateTime={review.publishedAt}>{dayText(review.publishedAt)}</time></p>{review.visit && <p>Visite en {monthText(review.visit)}</p>}</div>
    </footer>
    <p className="mt-3 flex flex-wrap gap-x-4 text-xs text-mbl-body"><a href={review.url ?? links.all} {...external} className={`inline-flex min-h-8 items-center ${textLink}`}>{review.url ? "Voir cet avis sur Google" : "Voir sur Google"}<span className="sr-only">, avis de {review.author}</span></a>
      {review.reportUrl && <a href={review.reportUrl} {...external} className={`inline-flex min-h-8 items-center ${textLink}`}>Signaler</a>}</p>
  </article>;
}

function Carousel({ reviews, links }: { reviews: GoogleReview[]; links: ReviewLinks }) {
  const track = useRef<HTMLUListElement>(null), [at, setAt] = useState(0), [stops, setStops] = useState(reviews.length);
  const step = () => { const [a, b] = Array.from(track.current?.children ?? []) as HTMLElement[]; return a && b ? b.offsetLeft - a.offsetLeft : track.current?.clientWidth || 1; };
  const measure = useCallback(() => { const el = track.current; if (!el) return; const last = Math.round((el.scrollWidth - el.clientWidth) / step()); setStops(last + 1); setAt(Math.min(last, Math.round(el.scrollLeft / step()))); }, []);
  useEffect(() => { measure(); const observer = new ResizeObserver(measure); if (track.current) observer.observe(track.current); return () => observer.disconnect(); }, [measure, reviews.length]);
  const go = (i: number) => track.current?.scrollTo({ left: i * step(), behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  const arrow = "hidden h-12 w-12 items-center justify-center rounded-full border border-mbl-taupe bg-white text-mbl-ink transition-colors hover:border-mbl-gold-dark focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-mbl-gold-dark disabled:opacity-35 sm:inline-flex";
  return <div role="group" aria-roledescription="carrousel" aria-label="Avis Google">
    <ul ref={track} tabIndex={0} aria-label="Avis, défilement avec les flèches du clavier" onScroll={measure} onKeyDown={e => { if (e.target !== e.currentTarget) return; const move = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (move) { e.preventDefault(); go(Math.max(0, Math.min(stops - 1, at + move))); } }}
      className="relative -mx-5 flex snap-x snap-mandatory scroll-px-5 gap-5 overflow-x-auto overscroll-x-contain px-5 pb-8 pt-2 [scrollbar-width:none] focus-visible:outline focus-visible:outline-2 focus-visible:outline-mbl-gold-dark sm:mx-0 sm:scroll-px-0 sm:px-0 [&::-webkit-scrollbar]:hidden">
      {reviews.map(r => <li key={r.id} className="w-full shrink-0 snap-start md:w-[calc((100%-1.25rem)/2)] lg:w-[calc((100%-2.5rem)/3)]"><Card review={r} links={links} /></li>)}
    </ul>
    {stops > 1 && <div className="flex items-center justify-center gap-4">
      <button type="button" className={arrow} aria-label="Avis précédents" disabled={at === 0} onClick={() => go(at - 1)}><ChevronLeft className="h-5 w-5" strokeWidth={1.5} aria-hidden /></button>
      <div className="flex">{Array.from({ length: stops }, (_, i) => <button key={i} type="button" aria-label={`Aller à l’avis ${i + 1}`} aria-current={i === at ? "true" : undefined} onClick={() => go(i)} className="flex h-11 w-8 items-center justify-center rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-mbl-gold-dark"><span className={`h-2 rounded-full transition-all ${i === at ? "w-6 bg-mbl-gold-dark" : "w-2 bg-mbl-taupe"}`} /></button>)}</div>
      <button type="button" className={arrow} aria-label="Avis suivants" disabled={at >= stops - 1} onClick={() => go(at + 1)}><ChevronRight className="h-5 w-5" strokeWidth={1.5} aria-hidden /></button>
    </div>}
  </div>;
}

function Notice({ data, shown }: { data: GoogleReviewsData; shown: number }) {
  return <p className="mx-auto mt-6 max-w-3xl text-center text-xs leading-relaxed text-mbl-body">{shown < data.count ? `${shown} avis affichés sur ${data.count}. ` : ""}{data.order === "relevance" ? "Avis choisis et classés par Google selon leur pertinence." : "Avis classés du plus récent au plus ancien."} Affichés tels quels, sans tri selon la note. Google ne vérifie pas les avis, mais recherche et retire les faux contenus lorsqu’il les repère. Maison Beaux Lieux ne contrôle pas l’identité des auteurs.</p>;
}
const Sample = () => <p role="note" className="mx-auto mb-6 max-w-2xl rounded-lg border border-mbl-gold bg-white px-4 py-3 text-center text-sm font-semibold text-mbl-ink" data-testid="google-reviews-sample">Aperçu de préproduction : textes, noms et notes d’exemple. Ce ne sont pas de vrais avis.</p>;

/** Section complète. `extract` : version courte (deux avis, à partir du quatrième) pour ne pas répéter ceux de l'accueil. */
function Full({ page, extract = false }: { page: ReviewPage; extract?: boolean }) {
  const box = useRef<HTMLElement>(null), { config, links, data, waiting } = useGoogleReviews(page, box);
  if (!config || !links) return null;
  const list = extract ? (data?.reviews ?? []).slice(3, 5) : data?.reviews ?? [];
  return <section ref={box} className="border-t border-mbl-line bg-mbl-cream py-14 sm:py-20" aria-labelledby={`avis-google-${page}`} data-testid="google-reviews-full"><div className={container}>
    <div className="mx-auto max-w-3xl text-center"><p className={eyebrow}>Vos témoignages</p><h2 id={`avis-google-${page}`} className={`${sectionTitle} mt-3`}>Votre expérience chez Maison Beaux Lieux</h2><GoldRule className="mx-auto mt-4" />
      <p className={`mt-5 ${paragraph}`}>Découvrez les expériences partagées par celles et ceux qui ont franchi les portes de notre Maison.</p></div>
    <div className={`mt-9 ${waiting ? (extract ? "min-h-[24rem]" : "min-h-[34rem]") : ""}`} aria-busy={waiting || undefined}>
      {config.source === "demo" && <Sample />}
      {data && data.rating !== null && <div className="mb-8 flex flex-wrap items-center justify-center gap-x-5 gap-y-2" data-testid="google-reviews-summary"><span className="font-serif text-[3.2rem] leading-none text-mbl-ink">{decimal(data.rating)}<span className="text-2xl text-mbl-body"> / 5</span></span>
        <span className="flex flex-col gap-1.5"><Stars value={data.rating} className="h-6" /><span className="text-sm text-mbl-body">{data.count.toLocaleString("fr-FR")} avis Google</span></span><a href={links.profile} {...external} className="px-2.5 py-2"><MapsLogo /></a></div>}
      {list.length > 0 && data && (extract ? <ul className="mx-auto grid max-w-4xl gap-5 md:grid-cols-2">{list.map(r => <li key={r.id}><Card review={r} links={links} /></li>)}</ul> : <Carousel reviews={list} links={links} />)}
      {data && list.length > 0 && <Notice data={data} shown={list.length} />}
      {!data && !waiting && <p className="text-center text-mbl-body" data-testid="google-reviews-links-only">Nos avis sont publiés sur la fiche Google Maps de l’établissement.</p>}
    </div>
    <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row"><a href={links.all} {...external} className={secondaryButton} data-testid="link-google-all">Lire tous les avis Google</a><a href={links.write} {...external} className={primaryButton} data-testid="link-google-write">Partager mon expérience</a></div>
  </div></section>;
}

/** Une ligne, hauteur constante : aucun décalage quand la note arrive. */
function Compact({ page, className = "", centered = false }: { page: ReviewPage; className?: string; centered?: boolean }) {
  const box = useRef<HTMLDivElement>(null), { config, links, data } = useGoogleReviews(page, box);
  if (!config || !links) return null;
  return <div ref={box} className={`flex min-h-[4.25rem] items-center sm:min-h-11 ${centered ? "justify-center" : ""} ${className}`} data-testid={`google-reviews-compact-${page}`}>
    <a href={links.profile} {...external} className="inline-flex flex-wrap items-center gap-x-3 gap-y-1 py-1 text-sm text-mbl-body hover:text-mbl-ink">
      {data && data.rating !== null ? <><span>{config.source === "demo" ? "Exemple" : "Note de l’établissement"}</span><strong className="text-base text-mbl-ink">{decimal(data.rating)}/5</strong><Stars value={data.rating} /><span>{data.count.toLocaleString("fr-FR")} avis</span></> : <span className={textLink}>Voir les avis sur l’établissement</span>}
      <MapsLogo /></a></div>;
}
function Minimal({ page }: { page: ReviewPage }) {
  const { config, links } = useGoogleReviews(page);
  if (!config || !links) return null;
  return <a href={links.profile} {...external} className="mt-6 inline-flex min-h-11 flex-wrap items-center gap-x-3 text-sm text-mbl-sand hover:text-white" data-testid="google-reviews-minimal">Nos avis <MapsLogo light /></a>;
}

type Props = { page: ReviewPage } & ({ variant: "full"; extract?: boolean } | { variant: "compact"; className?: string; centered?: boolean } | { variant: "minimal" });
export function GoogleReviews(props: Props) {
  return props.variant === "full" ? <Full page={props.page} extract={props.extract} /> : props.variant === "compact" ? <Compact page={props.page} className={props.className} centered={props.centered} /> : <Minimal page={props.page} />;
}
