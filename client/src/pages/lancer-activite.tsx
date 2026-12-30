// « Lancez votre activité beauté » : accompagnement confirmé par la direction le 30/12/2026 (coworking, formation, marketing digital),
// sujets abordés en entretien et demande d'entretien. Le contenu et le prix du marketing digital ne sont pas encore fixés.
import { Link } from "wouter";
import { ArrowRight, Calculator, CalendarCheck, Globe, GraduationCap, Megaphone, Rocket, Sofa, Tags, Users } from "lucide-react";
import { rentalHref } from "@shared/agenda";
import { placeAlt, placeImage } from "@shared/images";
import { LazyContactForm } from "@/components/lazy-contact-form";
import { OfferStrip } from "@/components/offer";
import { Banner, CenteredTitle, container, panel, paragraph, primaryButton, secondaryButton, sectionTitle, GoldRule } from "@/components/premium";
import { PageBreadcrumbs, PageFaq } from "@/lib/page-seo";

const services = [
  { Icon: Sofa, title: "Coworking", text: "Recevez vos clientes dans un espace équipé, loué selon vos besoins, sans bail commercial.", href: "/espaces", link: "Voir les espaces" },
  { Icon: GraduationCap, title: "Formation", text: "Apprenez une technique ou élargissez votre carte de prestations.", href: "/formations", link: "Voir les formations" },
  { Icon: Megaphone, title: "Marketing digital", text: "Rendez votre activité visible en ligne. Le contenu et le tarif sont définis avec vous, selon votre projet.", href: "#entretien", link: "En parler avec l’équipe" },
];
const topics = [
  { Icon: Rocket, title: "Lancement de l’activité", text: "Faire le point sur votre projet, vos prestations et les étapes à prévoir." },
  { Icon: Tags, title: "Tarifs des prestations", text: "Construire une grille de prix cohérente avec votre temps et votre clientèle." },
  { Icon: Calculator, title: "Coût de revient", text: "Additionner le temps, les produits, la location et les charges d’une prestation." },
  { Icon: Users, title: "Développement de la clientèle", text: "Trouver vos premières clientes et leur donner envie de revenir." },
  { Icon: Megaphone, title: "Réseaux sociaux", text: "Choisir quoi montrer, où et à quel rythme." },
  { Icon: Globe, title: "Site internet", text: "Définir ce dont vous avez besoin pour être trouvée et contactée." },
];
const costs = ["Votre temps, préparation et nettoyage compris", "Les produits et consommables utilisés", "La location de l’espace pour ce créneau", "Vos cotisations, assurances et frais fixes, répartis par prestation", "Votre marge"];

export default function LancerActivite() {
  return <div className="bg-mbl-ivory text-mbl-ink">
    <Banner image={placeImage("prestige")} alt={placeAlt("prestige")} above={<PageBreadcrumbs />} title="Lancez votre activité beauté" titleTestId="text-launch-title">
      <p className="mt-5 max-w-xl text-lg leading-relaxed text-mbl-body">Préparez votre installation, recevez vos premières clientes dans un espace équipé et avancez à votre rythme, sans bail commercial.</p>
      <div className="mt-7 flex flex-col gap-3 sm:flex-row"><a href="#entretien" className={primaryButton}>Demander un entretien</a><Link href="/espaces" className={secondaryButton}>Voir les espaces</Link></div>
    </Banner>
    <OfferStrip />
    <section className="pt-14 sm:pt-16" aria-labelledby="services" data-testid="section-services"><div className={container}>
      <CenteredTitle id="services" lead="Trois appuis pour développer votre entreprise, ensemble ou séparément.">Un accompagnement au développement de votre entreprise</CenteredTitle>
      <ul className="mt-9 grid gap-6 md:grid-cols-3">{services.map(({ Icon, title, text, href, link }) => <li key={title} className={`${panel} flex flex-col p-6`}><Icon className="h-7 w-7 text-mbl-gold-dark" strokeWidth={1.5} aria-hidden /><h3 className="mt-3 font-serif text-2xl">{title}</h3><p className="mt-2 flex-1 text-mbl-body">{text}</p>
        <a href={href} className="mt-4 inline-flex min-h-11 items-center gap-2 font-semibold underline decoration-mbl-gold underline-offset-4">{link}<ArrowRight className="h-4 w-4" aria-hidden /></a></li>)}</ul>
    </div></section>
    <section className="py-14 sm:py-16" aria-labelledby="topics"><div className={container}>
      <CenteredTitle id="topics" lead="Dites-nous où vous en êtes : l’entretien sert à choisir les sujets utiles à votre projet.">Les sujets à préparer ensemble</CenteredTitle>
      <ul className="mt-9 grid gap-x-8 gap-y-7 sm:grid-cols-2 lg:grid-cols-3">{topics.map(({ Icon, title, text }) => <li key={title} className="border-t border-mbl-taupe pt-5"><Icon className="h-6 w-6 text-mbl-gold-dark" strokeWidth={1.5} aria-hidden /><h3 className="mt-3 font-serif text-2xl">{title}</h3><p className="mt-1.5 text-mbl-body">{text}</p></li>)}</ul>
    </div></section>
    <section className="border-y border-mbl-line bg-mbl-cream py-14 sm:py-16"><div className={`${container} grid gap-10 lg:grid-cols-2 lg:gap-16`}>
      <div><h2 className={sectionTitle}>Calculer le coût d’une prestation</h2><GoldRule className="mt-3" /><p className={`mt-5 ${paragraph}`}>Avant de fixer un prix, additionnez ces cinq éléments.</p>
        <ol className="mt-4 list-decimal space-y-2 pl-5 marker:font-semibold marker:text-mbl-gold-dark">{costs.map(c => <li key={c}>{c}</li>)}</ol></div>
      <div className={`${panel} self-start p-6 sm:p-8`}><CalendarCheck className="h-7 w-7 text-mbl-gold-dark" strokeWidth={1.5} aria-hidden /><h3 className="mt-3 font-serif text-2xl">Réserver un espace professionnel</h3>
        <p className="mt-2 text-mbl-body">Service disponible. Des espaces équipés, à louer à l’heure, à la demi-journée, à la journée ou avec un pack d’heures.</p>
        <div className="mt-5 flex flex-col gap-3 sm:flex-row"><Link href={rentalHref()} className={primaryButton}>Demander un créneau</Link><Link href="/#simulateur" className={secondaryButton}>Estimer le coût</Link></div></div>
    </div></section>
    <section id="entretien" className="scroll-mt-20 bg-white py-14 sm:py-16"><div className="mx-auto max-w-3xl px-5 sm:px-6"><LazyContactForm category="projet" callback title="Demander un entretien personnalisé" /></div></section>
    <PageFaq />
  </div>;
}
