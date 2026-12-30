// « Devenir modèle » : rendez-vous ouverts pendant les formations, filtre par technique, réservation et liste d'attente.
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocation, useSearch } from "wouter";
import { Clock, Users } from "lucide-react";
import { parisLocal } from "@shared/agenda";
import { placeAlt, placeImage } from "@shared/images";
import type { PublicModeles, PublicModelSlot } from "@shared/modeles";
import { isTrainingCategory, trainingCategories, type TrainingCategory } from "@shared/training-categories";
import { ModelBooking } from "@/components/model-booking";
import { modelDay, modelTime } from "@/lib/modeles";
import { Banner, CenteredTitle, container, panel, primaryButton, secondaryButton } from "@/components/premium";
import { PageBreadcrumbs, PageFaq } from "@/lib/page-seo";
import { euros } from "@/lib/tarifs";

export function ModelPrice({ slot }: { slot: Pick<PublicModelSlot, "price" | "lastMinutePrice"> }) {
  return slot.lastMinutePrice ? <><span className="sr-only">Tarif de dernière minute : </span><strong className="text-lg text-mbl-ink">{euros(slot.lastMinutePrice)} TTC</strong> <span className="text-sm text-mbl-body"><span className="sr-only">au lieu de </span><s>{euros(slot.price)}</s></span></>
    : <strong className="text-lg text-mbl-ink">{euros(slot.price)} TTC</strong>;
}
const steps = [
  ["Choisissez une prestation", "Les rendez-vous ont lieu pendant nos formations, à Vendeville."],
  ["Répondez au questionnaire", "Quelques questions pour vérifier que la prestation vous convient."],
  ["Recevez votre e-mail", "Il contient toutes les informations et un lien pour annuler si besoin."],
];

export default function DevenirModele() {
  const { data, isLoading, isError } = useQuery<PublicModeles | null>({ queryKey: ["/api/modeles"], staleTime: 0 });
  const params = new URLSearchParams(useSearch()), [, navigate] = useLocation();
  const [booking, setBooking] = useState<PublicModelSlot | null>(null);
  const slots = data?.slots ?? [], asked = params.get("technique");
  const technique = isTrainingCategory(asked) ? asked : null, late = params.get("derniere-minute") === "1", month = params.get("mois");
  const present = (Object.keys(trainingCategories) as TrainingCategory[]).filter(k => slots.some(s => s.technique === k));
  const months = Array.from(new Set(slots.map(s => parisLocal(s.startAt).slice(0, 7))));
  const shown = slots.filter(s => (!technique || s.technique === technique) && (!late || s.lastMinutePrice) && (!month || parisLocal(s.startAt).startsWith(month)));
  const days = Array.from(new Set(shown.map(s => parisLocal(s.startAt).slice(0, 10))));
  const set = (key: string, value: string | null) => { const next = new URLSearchParams(params); value ? next.set(key, value) : next.delete(key); const q = next.toString(); navigate(`/devenir-modele${q ? `?${q}` : ""}`, { replace: true }); };
  const chip = (on: boolean) => `inline-flex min-h-11 items-center rounded-md border px-4 text-sm font-medium transition-colors ${on ? "border-mbl-button bg-mbl-button text-white" : "border-mbl-line bg-white text-mbl-body hover:border-mbl-gold"}`;
  const filtered = !!technique || late || !!month;
  return <div className="bg-mbl-ivory text-mbl-ink">
    <Banner image={placeImage("equilibre")} alt={placeAlt("equilibre")} above={<PageBreadcrumbs />} title="Devenez modèle beauté près de Lille">
      <p className="mt-5 max-w-xl text-lg leading-relaxed text-mbl-body">{data?.intro || "Profitez de prestations à tarif modèle, réalisées par nos stagiaires sous la supervision des formatrices, à Vendeville."}</p>
      <div className="mt-7"><a href="#rendez-vous" className={primaryButton}>Voir les rendez-vous</a></div>
    </Banner>
    <section className="border-y border-mbl-line bg-mbl-cream py-8" aria-label="Comment ça se passe"><ol className={`${container} grid gap-6 md:grid-cols-3`}>
      {steps.map(([title, text], i) => <li key={title} className="flex gap-4"><span aria-hidden className="font-serif text-4xl leading-none text-mbl-gold-dark">{i + 1}</span><div><p className="font-serif text-xl font-semibold">{title}</p><p className="mt-1 text-sm leading-relaxed text-mbl-body">{text}</p></div></li>)}
    </ol></section>
    <section id="rendez-vous" className="scroll-mt-20 py-14 sm:py-16" aria-labelledby="models-title"><div className={container}>
      <CenteredTitle id="models-title">Prochains rendez-vous</CenteredTitle>
      {slots.length > 0 && <div className="mt-8 flex flex-wrap items-center justify-center gap-2" role="group" aria-label="Filtrer les rendez-vous">
        <button type="button" className={chip(!technique)} aria-pressed={!technique} onClick={() => set("technique", null)}>Toutes les techniques</button>
        {present.map(k => <button key={k} type="button" className={chip(technique === k)} aria-pressed={technique === k} onClick={() => set("technique", technique === k ? null : k)}>{trainingCategories[k]}</button>)}
        {slots.some(s => s.lastMinutePrice) && <button type="button" className={chip(late)} aria-pressed={late} onClick={() => set("derniere-minute", late ? null : "1")}>Dernière minute</button>}
        {months.length > 1 && <label className="text-sm"><span className="sr-only">Mois</span><select className="min-h-11 rounded-md border border-mbl-line bg-white px-3 text-mbl-body" value={month ?? ""} onChange={e => set("mois", e.target.value || null)}>
          <option value="">Tous les mois</option>{months.map(m => <option key={m} value={m}>{new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${m}-15T12:00:00Z`))}</option>)}</select></label>}
      </div>}
      <p role="status" className="mt-6 text-center text-sm text-mbl-body">{isLoading ? "Chargement des rendez-vous…" : isError ? "Les rendez-vous sont momentanément indisponibles. Réessayez dans quelques instants." : !slots.length ? "Aucun rendez-vous n’est ouvert pour le moment. Les prochaines dates seront affichées ici." : !shown.length ? "Aucun rendez-vous ne correspond à votre choix." : `${shown.length} rendez-vous`}</p>
      {filtered && !shown.length && slots.length > 0 && <p className="mt-4 text-center"><button type="button" className={secondaryButton} onClick={() => navigate("/devenir-modele", { replace: true })}>Voir tous les rendez-vous</button></p>}
      <div className="mx-auto mt-6 max-w-6xl">{days.map(day => <section key={day} aria-labelledby={`jour-${day}`} className="border-t border-mbl-beige py-6 lg:grid lg:grid-cols-[13rem_1fr] lg:gap-8">
        <h3 id={`jour-${day}`} className="font-serif text-2xl leading-tight first-letter:uppercase">{modelDay(`${day}T12:00:00Z`)}</h3>
        <ul className="mt-4 grid gap-4 lg:mt-0">{shown.filter(s => parisLocal(s.startAt).startsWith(day)).map(s => <li key={s.id} className={`${panel} flex flex-col p-5 lg:flex-row lg:items-center lg:justify-between lg:gap-8`} data-testid="model-slot"><div className="min-w-0">
          <div className="flex items-start justify-between gap-3 lg:justify-start"><p className="text-xs font-semibold uppercase tracking-[.14em] text-mbl-gold-dark">{trainingCategories[s.technique]}</p>{s.lastMinutePrice && <span className="shrink-0 rounded bg-mbl-brown px-2 py-1 text-xs font-semibold text-mbl-ivory">Dernière minute</span>}</div>
          <h4 className="mt-2 font-serif text-2xl leading-tight">{s.title}</h4>
          {s.description && <p className="mt-2 text-sm leading-relaxed text-mbl-body">{s.description}</p>}
          <ul className="mt-3 space-y-1.5 text-sm text-mbl-body lg:flex lg:gap-6 lg:space-y-0"><li className="flex items-center gap-2"><Clock className="h-4 w-4 shrink-0 text-mbl-gold-dark" aria-hidden />{modelTime(s.startAt)}, environ {s.duration} min</li>
            <li className="flex items-center gap-2"><Users className="h-4 w-4 shrink-0 text-mbl-gold-dark" aria-hidden />{s.places ? `${s.places} place${s.places > 1 ? "s" : ""} disponible${s.places > 1 ? "s" : ""}` : "Complet"}</li></ul>
          {s.conditions && <p className="mt-3 whitespace-pre-line text-xs leading-relaxed text-mbl-body">{s.conditions}</p>}
          </div><div className="mt-auto flex shrink-0 flex-wrap items-center justify-between gap-3 pt-5 lg:mt-0 lg:gap-6 lg:pt-0"><p><ModelPrice slot={s} /></p>
            <button type="button" className={`${s.places ? primaryButton : secondaryButton} !px-4 !text-base`} onClick={() => setBooking(s)} aria-label={`${s.places ? "Réserver" : "Rejoindre la liste d’attente"} : ${s.title}, ${modelDay(s.startAt)} à ${modelTime(s.startAt)}`}>{s.places ? "Réserver" : "Liste d’attente"}</button></div>
        </li>)}</ul></section>)}</div>
      {data?.practical && <div className={`${panel} mx-auto mt-10 max-w-3xl p-6`}><h3 className="font-serif text-2xl">Avant de venir</h3><p className="mt-2 whitespace-pre-line text-mbl-body">{data.practical}</p></div>}
    </div></section>
    <PageFaq />
    {booking && <ModelBooking slot={booking} onClose={() => setBooking(null)} />}
  </div>;
}
