// Parcours ongulaire : comparatif des trois niveaux, entièrement réglé dans l'administration.
import { Link } from "wouter";
import { enrollmentHref, trainingGroupMax } from "@shared/agenda";
import { placeAlt, placeImage } from "@shared/images";
import type { PublicLevel } from "@shared/parcours";
import { questionHref } from "@shared/support";
import { OfferStrip } from "@/components/offer";
import { useParcours } from "@/components/parcours-strip";
import { Banner, CenteredTitle, container, panel, primaryButton, secondaryButton } from "@/components/premium";
import { PageBreadcrumbs, PageFaq } from "@/lib/page-seo";

const Skills = ({ level }: { level: PublicLevel }) => <ul className="list-disc space-y-1 pl-5">{level.skills.map(s => <li key={s}>{s}</li>)}</ul>;
const price = (l: PublicLevel) => l.prices.map(p => `${Number(p).toLocaleString("fr-FR")} €`).join(" / ") + " TTC";
const rows: [string, (l: PublicLevel) => React.ReactNode][] = [
  ["Durée", l => l.duration], ["Tarif en fonds propres", price], ["Compétences", l => <Skills level={l} />], ["Kit", l => l.kit], ["Prérequis", l => l.prerequisites],
];
function Actions({ level }: { level: PublicLevel }) {
  return <div className="flex flex-col gap-2">
    <Link href={level.training ? enrollmentHref(level.training.id) : questionHref()} className={`${primaryButton} !px-4 !text-base`}>{level.training ? "Demander mon inscription" : "Demander des renseignements"}</Link>
    {level.training && <Link href={`/formations/${level.training.slug}`} className="inline-flex min-h-11 items-center justify-center text-sm font-semibold underline decoration-mbl-gold underline-offset-4">Voir la fiche<span className="sr-only"> {level.training.title}</span></Link>}
  </div>;
}

export default function ParcoursOnglerie() {
  const { data, isLoading } = useParcours();
  return <div className="bg-mbl-ivory text-mbl-ink">
    <Banner image={placeImage("elegance")} alt={placeAlt("elegance")} above={<PageBreadcrumbs />} title="Formation prothésiste ongulaire près de Lille">
      <p className="mt-5 max-w-xl text-lg leading-relaxed text-mbl-body">{data?.intro || `Trois niveaux pour apprendre la prothésie ongulaire puis vous perfectionner, à Vendeville, en groupe de ${trainingGroupMax} participants maximum.`}</p>
      <div className="mt-7 flex flex-col gap-3 sm:flex-row"><a href="#niveaux" className={primaryButton}>Comparer les niveaux</a><Link href="/calendrier" className={secondaryButton}>Voir les dates</Link></div>
    </Banner>
    <OfferStrip />
    <section id="niveaux" className="scroll-mt-20 py-14 sm:py-16" aria-labelledby="levels"><div className={container}>
      <CenteredTitle id="levels" lead="Commencez par les prérequis : ils indiquent le niveau adapté à votre expérience.">Quel niveau choisir ?</CenteredTitle>
      {!data ? <p role="status" className="mt-8 text-center text-mbl-body">{isLoading ? "Chargement…" : "Ce parcours est en préparation."}</p> : <>
        <div className={`${panel} mt-9 hidden overflow-hidden lg:block`}><table className="w-full table-fixed text-left align-top" data-testid="parcours-table">
          <caption className="sr-only">Comparatif des trois niveaux du parcours onglerie</caption>
          <thead><tr className="border-b border-mbl-line bg-mbl-cream"><td className="w-[15%] p-5" />{data.levels.map((l, i) => <th key={i} scope="col" className="p-5 align-top font-normal"><span className="text-xs font-semibold uppercase tracking-[.16em] text-mbl-gold-dark">Niveau {i + 1}</span><span className="mt-1 block font-serif text-2xl font-semibold">{l.name}</span>{l.summary && <span className="mt-1 block text-sm text-mbl-body">{l.summary}</span>}</th>)}</tr></thead>
          <tbody>{rows.map(([label, value]) => <tr key={label} className="border-b border-mbl-line"><th scope="row" className="p-5 align-top text-sm font-semibold">{label}</th>{data.levels.map((l, i) => <td key={i} className="p-5 align-top text-mbl-body">{value(l)}</td>)}</tr>)}
            <tr><td className="p-5" />{data.levels.map((l, i) => <td key={i} className="p-5 align-top"><Actions level={l} /></td>)}</tr></tbody>
        </table></div>
        <ol className="mt-9 grid gap-6 lg:hidden">{data.levels.map((l, i) => <li key={i} className={`${panel} p-6`}><p className="text-xs font-semibold uppercase tracking-[.16em] text-mbl-gold-dark">Niveau {i + 1}</p><h3 className="mt-1 font-serif text-2xl">{l.name}</h3>{l.summary && <p className="mt-1 text-mbl-body">{l.summary}</p>}
          <dl className="my-5 divide-y divide-mbl-line border-y border-mbl-line">{rows.map(([label, value]) => <div key={label} className="py-3"><dt className="text-sm font-semibold">{label}</dt><dd className="mt-1 text-mbl-body">{value(l)}</dd></div>)}</dl><Actions level={l} /></li>)}</ol>
        {data.note && <p className="mx-auto mt-6 max-w-3xl whitespace-pre-line text-center text-sm text-mbl-body">{data.note}</p>}
      </>}
    </div></section>
    <section className="bg-mbl-brown py-14 text-center text-mbl-ivory"><div className="mx-auto max-w-2xl px-5"><h2 className="font-serif text-3xl">Et après la formation ?</h2><p className="mt-4 text-mbl-sand">Louez un poste d’onglerie équipé pour recevoir vos premières clientes, sans ouvrir votre propre local.</p><Link href="/location-espace-onglerie-lille" className="mt-6 inline-flex min-h-12 items-center rounded-md bg-mbl-ivory px-6 font-serif text-lg font-semibold text-mbl-ink hover:bg-white">Voir l’espace onglerie</Link></div></section>
    <PageFaq />
  </div>;
}
