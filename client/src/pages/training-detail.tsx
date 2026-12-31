import { GoogleReviews } from "@/components/google-reviews";
import { OfferStrip } from "@/components/offer";
import { TrainingPrice } from "@/components/training-price";
import { useQuery } from "@tanstack/react-query";
import { useRoute, Link } from "wouter";
import { questionHref } from "@shared/support";
import { enrollmentHref, shortSpaceName, trainingGroupMax } from "@shared/agenda";
import { UpcomingSessions } from "@/components/agenda/public-sessions";
import { ReviewExcerpt } from "@/components/reviews/public-reviews";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { Space, Training } from "@shared/schema";
import { trainingPhoto } from "@shared/images";
import { spaceImage, spaceImageAlt } from "@shared/seo";
import { Banner, container, ghostLightButton, GoldRule, lightButton, primaryButton, secondaryButton } from "@/components/premium";
import { PageBreadcrumbs, PageFaq } from "@/lib/page-seo";
import { OptimizedImage } from "@/components/optimized-image";

import { emitAudience, useAudienceView } from "@/lib/audience";
import { ArticleText } from "@/lib/article-text";
import { ContactLinks } from "@/components/contact-links";
import { ParcoursStrip } from "@/components/parcours-strip";
import { relatedTrainings } from "@shared/training-categories";
import { trainingPriceLabel } from "@shared/training-pricing";
import { landingForTraining, landingPage, landingSpaces } from "@shared/landing-pages";
import { trainingSearchNames, type PublicTrainingDetails } from "@shared/visibility";

export default function TrainingDetail() {
  const [, params] = useRoute("/formations/:slug");
  const { data: training, isLoading } = useQuery<Training>({
    queryKey: ["/api/trainings", params?.slug],
    enabled: !!params?.slug,
  });

  // Informations pédagogiques validées par la direction ; une rubrique vide n'est jamais remplie d'office.
  const { data: details } = useQuery<PublicTrainingDetails | null>({ queryKey: ["/api/seo/formations", String(training?.id)], enabled: !!training?.id });
  const spaces = useQuery<Space[]>({ queryKey: ["/api/spaces"] });
  const catalogue = useQuery<Training[]>({ queryKey: ["/api/trainings"] });
  useAudienceView("view_formation", training?.id, { trainingId: training?.id });
  useAudienceView("page_view", training?.id, { trainingId: training?.id });
  if (isLoading) {
    return (
      <div className="pt-20">
        <Skeleton className="h-[50vh]" />
        <div className="mx-auto max-w-5xl px-6 py-16">
          <Skeleton className="h-10 w-64 mb-4" />
          <Skeleton className="h-24 w-full" />
        </div>
      </div>
    );
  }

  if (!training) {
    return (
      <div className="pt-32 pb-20 text-center">
        <h1 className="font-serif text-2xl font-bold text-[#2c2c2c]">Formation non trouvée</h1>
        <Link href="/formations">
          <Button variant="outline" className="mt-6 uppercase tracking-widest text-xs">Retour aux formations</Button>
        </Link>
      </div>
    );
  }

  const after = landingPage(landingForTraining(training.slug))!;
  const rooms = landingSpaces(after, spaces.data ?? []);
  const photo = trainingPhoto(training), related = relatedTrainings(training.slug, catalogue.data ?? []);
  const known = training.duration && training.duration !== "À définir";
  const heading = "font-serif text-[1.75rem] leading-tight text-mbl-ink";
  const sections = ([["Objectifs pédagogiques", details?.objectives], ["Prérequis", details?.prerequisites], ["Méthodes pédagogiques", details?.methods], ["Matériel fourni", details?.materials],
    ["Modalités d’évaluation", details?.evaluation], ["Modalités et délais d’accès", details?.access], ["Accessibilité aux personnes en situation de handicap", details?.accessibility], ["Votre formatrice ou formateur", details?.trainer]] as [string, string | undefined][]).filter(([, text]) => text);
  return (
    <div className="bg-mbl-ivory">
      <Banner image={photo.src} alt={photo.alt} titleTestId="text-training-detail-title" title={details?.heading || `Formation ${trainingSearchNames[training.slug] ?? training.title}`} above={<PageBreadcrumbs />}>
        <p className="mt-5 font-serif text-xl font-medium text-mbl-body">{[known && training.duration, "À Vendeville, près de Lille"].filter(Boolean).join(" · ")}</p>
        <div className="mt-7 flex flex-col gap-3 sm:flex-row">
          <Link href={enrollmentHref(training.id)} className={primaryButton} data-testid="button-reserve-training-top">Demander mon inscription</Link>
          {details?.programUrl ? <a href={details.programUrl} target="_blank" rel="noopener" className={secondaryButton} data-testid="link-training-program" onClick={() => emitAudience("download_program", { trainingId: training.id })}>Télécharger le programme</a>
            : <a href="#programme" className={secondaryButton}>Voir le programme</a>}
        </div>
        <GoogleReviews variant="compact" page="fiches" className="mt-4" />
      </Banner>
      <OfferStrip />
      {training.slug === "pose-gel-capsules" && <ParcoursStrip />}

      <section className="border-t border-mbl-line bg-white py-14 sm:py-16">
        <div className={`${container} grid gap-12 lg:grid-cols-[1.45fr_1fr] lg:gap-16`}>
          <div className="space-y-11">
            <div>
              <p className="text-lg leading-relaxed text-mbl-body" data-testid="text-training-detail-description">{training.description}</p>
              <dl className="mt-7 grid gap-x-8 border-t border-mbl-line text-sm sm:grid-cols-2">
                {([["Public et prérequis publiés", training.audience], known && ["Durée", training.duration], ["Format", `Présentiel, ${trainingGroupMax} participants maximum`], ["Lieu", "Maison Beaux Lieux, Vendeville"]] as (false | [string, string])[]).filter((r): r is [string, string] => !!r && !!r[1]).map(([k, v]) =>
                  <div key={k} className="border-b border-mbl-line py-3"><dt className="text-mbl-body">{k}</dt><dd className="mt-0.5 font-semibold text-mbl-ink">{v}</dd></div>)}
              </dl>
            </div>
            {!!training.program?.length && <div id="programme" className="scroll-mt-24">
              <h2 className={heading}>Compétences et programme</h2><GoldRule className="mt-3" />
              <ol className="mt-5">{training.program.map((item, i) => <li key={i} className="border-b border-mbl-line py-3 leading-relaxed text-mbl-body">{item}</li>)}</ol>
            </div>}
            {sections.map(([title, text]) => <div key={title} className="text-mbl-body"><h2 className={heading}>{title}</h2><GoldRule className="mb-5 mt-3" /><ArticleText text={text!} /></div>)}
            {(!details?.prerequisites || !details?.evaluation || !details?.accessibility) && <p className="rounded-xl bg-mbl-cream p-5 text-sm leading-relaxed text-mbl-body">Prérequis, évaluation, délais d’accès, accessibilité en cas de handicap : l’équipe vous communique les informations applicables avant toute inscription. <Link href={questionHref({ training: training.slug })} className="font-semibold text-mbl-ink underline decoration-mbl-gold underline-offset-4">Poser ma question</Link></p>}
            <UpcomingSessions trainingId={training.id} slug={training.slug} />
          </div>
          <aside className="self-start rounded-xl border border-mbl-line bg-mbl-cream p-6 sm:p-8 lg:sticky lg:top-24">
            <h2 className={heading}>Tarif</h2>
            <p className="mt-4 text-sm text-mbl-body">Fonds propres, TTC</p>
            <p className="font-serif text-[2rem] font-semibold leading-tight text-mbl-ink"><TrainingPrice training={training} /></p>
            <Link href={enrollmentHref(training.id)} className={`${primaryButton} mt-6 w-full`} data-testid="button-reserve-training">Demander mon inscription</Link>
            <Link href={questionHref({ training: training.slug, category: "financement" })} className={`${secondaryButton} mt-3 w-full`} data-testid="button-training-funding" onClick={() => emitAudience("request_financing", { trainingId: training.id })}>Vérifier mes possibilités de financement</Link>
            <p className="mt-4 text-sm leading-relaxed text-mbl-body">La prise en charge dépend de votre situation et de l’étude du dossier. Elle n’est jamais automatique.</p>
            <p className="mt-4 border-t border-mbl-beige pt-4 text-sm leading-relaxed text-mbl-body">Tech Formation Nord est titulaire de la certification Qualiopi au titre des actions de formation. <a href="/qualiopi-certificat.pdf" target="_blank" rel="noopener" className="font-semibold text-mbl-ink underline decoration-mbl-gold underline-offset-4">Voir le certificat</a></p>
          </aside>
        </div>
      </section>
      {related.length > 0 && <section className="border-t border-mbl-line bg-mbl-cream py-14" aria-labelledby="related" data-testid="section-related"><div className={container}>
        <h2 id="related" className={heading}>Formations complémentaires</h2><GoldRule className="mt-3" />
        <ul className="mt-6 grid gap-5 md:grid-cols-3">{related.map(t => <li key={t.id} className="rounded-xl border border-mbl-line bg-white p-5"><Link href={`/formations/${t.slug}`} className="font-serif text-xl font-semibold leading-snug text-mbl-ink underline decoration-mbl-gold underline-offset-4">{t.title}</Link>
          <p className="mt-2 text-sm text-mbl-body">{[t.duration !== "À définir" && t.duration, trainingPriceLabel(t)].filter(Boolean).join(" · ")}</p></li>)}</ul>
      </div></section>}
      <section className="bg-mbl-brown py-14 text-mbl-ivory" data-testid="section-after-training">
        <div className={container}>
          <h2 className="font-serif text-[2rem] leading-tight sm:text-[2.4rem]">Après la formation, installez-vous</h2><GoldRule className="mt-3" />
          <p className="mt-5 max-w-2xl leading-relaxed text-mbl-sand">Vous pouvez louer un espace équipé à l’heure, à la demi-journée ou à la journée pour recevoir vos premières clientes.</p>
          {rooms.length > 0 && <ul className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{rooms.slice(0, 3).map(r => <li key={r.id}><Link href={`/espaces/${r.slug}`} className="group block"><OptimizedImage src={spaceImage(r)} alt={spaceImageAlt(r, `${shortSpaceName(r.name)} à Vendeville`)} loading="lazy" sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw" className="aspect-[1.7/1] w-full rounded-xl object-cover" /><span className="mt-3 block font-serif text-xl font-semibold group-hover:underline">{shortSpaceName(r.name)} · {r.surface} m²</span></Link></li>)}</ul>}
          <div className="mt-8 flex flex-col gap-3 sm:flex-row"><Link href={after.path} className={lightButton}>{after.h1}</Link><Link href="/tarifs#simulateur" className={ghostLightButton}>Estimer le coût d’une location</Link></div>
        </div>
      </section>
      <div className={`${container} py-12`}><ContactLinks /></div>
      <ReviewExcerpt kind="training" item={training.id} />
      <PageFaq />
    </div>
  );
}
