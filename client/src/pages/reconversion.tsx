// « Reconversion esthétique » : étapes concrètes, sans promesse d'emploi, de revenu ni de financement.
import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import type { Training } from "@shared/schema";
import { trainingGroupMax } from "@shared/agenda";
import { placeAlt, placeImage } from "@shared/images";
import { questionHref } from "@shared/support";
import { trainingCategories, trainingCategory, type TrainingCategory } from "@shared/training-categories";
import { OfferStrip } from "@/components/offer";
import { ParcoursStrip } from "@/components/parcours-strip";
import { Banner, CenteredTitle, container, panel, primaryButton, secondaryButton } from "@/components/premium";
import { PageBreadcrumbs, PageFaq } from "@/lib/page-seo";

const link = "font-semibold text-mbl-ink underline decoration-mbl-gold underline-offset-4";
const steps: { title: string; text: React.ReactNode }[] = [
  { title: "Choisir une spécialité", text: <>Regard, ongles, visage, corps ou cheveux : commencez par une technique qui vous plaît et que vous pourrez pratiquer souvent. Comparez les programmes, les durées et le public de chaque formation.</> },
  { title: "Vérifier les obligations", text: <>Certaines prestations, comme les soins esthétiques à la personne et la coiffure, exigent un diplôme ou une expérience reconnue. La chambre de métiers et de l’artisanat vous indique ce qui s’applique à votre projet.</> },
  { title: "Étudier le financement", text: <>Selon votre situation, une prise en charge peut être examinée. Elle n’est jamais acquise d’avance : <Link href={questionHref({ category: "financement" })} className={link}>demandez une étude</Link> avant de vous inscrire.</> },
  { title: "Se former", text: <>Les formations ont lieu en présentiel à Vendeville, avec {trainingGroupMax} participants maximum. Les dates sont publiées dans le <Link href="/calendrier" className={link}>calendrier</Link>.</> },
  { title: "Installer son activité", text: <>Recevez vos premières clientes dans un espace équipé, loué selon vos besoins, puis <Link href="/lancez-votre-activite-beaute" className={link}>préparez votre lancement</Link> avec l’équipe.</> },
];

export default function Reconversion() {
  const { data: trainings = [] } = useQuery<Training[]>({ queryKey: ["/api/trainings"] });
  const groups = (Object.keys(trainingCategories) as TrainingCategory[]).map(key => ({ key, items: trainings.filter(t => t.isActive && trainingCategory(t.slug) === key) })).filter(g => g.items.length);
  return <div className="bg-mbl-ivory text-mbl-ink">
    <Banner image={placeImage("signature")} alt={placeAlt("signature")} above={<PageBreadcrumbs />} title="Reconversion esthétique près de Lille">
      <p className="mt-5 max-w-xl text-lg leading-relaxed text-mbl-body">Vous voulez changer de métier et travailler dans la beauté ? Voici les étapes à préparer, du choix de la spécialité à vos premières clientes.</p>
      <div className="mt-7 flex flex-col gap-3 sm:flex-row"><Link href="/contact?rappel=1#message" className={primaryButton}>Parler de mon projet</Link><a href="#formations" className={secondaryButton}>Voir les formations</a></div>
    </Banner>
    <OfferStrip />
    <section className="py-14 sm:py-16" aria-labelledby="steps"><div className={container}>
      <CenteredTitle id="steps">Cinq étapes pour vous reconvertir</CenteredTitle>
      <ol className="mx-auto mt-9 max-w-4xl divide-y divide-mbl-line border-y border-mbl-line">{steps.map(({ title, text }, i) => <li key={title} className="grid gap-2 py-6 sm:grid-cols-[3.5rem_15rem_1fr] sm:gap-6"><span aria-hidden className="font-serif text-4xl leading-none text-mbl-gold-dark">{i + 1}</span><h3 className="font-serif text-2xl leading-tight">{title}</h3><p className="leading-relaxed text-mbl-body">{text}</p></li>)}</ol>
    </div></section>
    <section id="formations" className="scroll-mt-20 border-y border-mbl-line bg-mbl-cream py-14 sm:py-16" aria-labelledby="by-field"><div className={container}>
      <CenteredTitle id="by-field" lead="Chaque fiche indique le programme, le public, la durée, le tarif et les prochaines dates.">Les formations par univers</CenteredTitle>
      <ul className="mt-9 grid gap-5 md:grid-cols-2 lg:grid-cols-3">{groups.map(g => <li key={g.key} className={`${panel} p-6`}><h3 className="font-serif text-2xl">{trainingCategories[g.key]}</h3><ul className="mt-2">{g.items.map(t => <li key={t.id}><Link href={`/formations/${t.slug}`} className="inline-flex min-h-11 items-center text-mbl-body underline decoration-mbl-gold underline-offset-4">{t.title}</Link></li>)}</ul></li>)}</ul>
    </div></section>
    <ParcoursStrip />
    <PageFaq />
  </div>;
}
