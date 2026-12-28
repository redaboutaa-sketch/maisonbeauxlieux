// Simulateur de location. Le calcul est fait par le serveur (/api/simulateur) avec la grille publiée ; rien n'est chiffré ici.
import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { ArrowRight } from "lucide-react";
import type { Space } from "@shared/schema";
import type { Simulation } from "@shared/simulator";
import { rentalHref, shortSpaceName } from "@shared/agenda";
import { landingPages, landingSpaces } from "@shared/landing-pages";
import { durationText } from "@shared/tarif";
import { rateLabel } from "@shared/vat";
import { emitAudience } from "@/lib/audience";
import { primaryButton } from "@/components/premium";
import { euros } from "@/lib/tarifs";

const durations = [60, 90, 120, 180, 240, 300, 360, 420, 480, 600];
const field = "mt-1.5 h-12 w-full rounded-md border border-mbl-beige bg-white px-3 text-base text-mbl-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-mbl-gold-dark";

export function Simulator({ spaceId }: { spaceId?: number }) {
  const { data: spaces = [] } = useQuery<Space[]>({ queryKey: ["/api/spaces"] });
  const activities = landingPages.filter(p => p.usage || p.equipment);
  const [activity, setActivity] = useState("");
  const [chosen, setChosen] = useState(spaceId ?? 0);
  const [minutes, setMinutes] = useState(120);
  const [visits, setVisits] = useState(4);
  const [formula, setFormula] = useState("");
  const [used, setUsed] = useState(false);
  const page = activities.find(p => p.path === activity);
  const rooms = (page ? landingSpaces(page, spaces) : spaces).filter(s => s.isActive).sort((a, b) => Number(a.hourlyPrice) - Number(b.hourlyPrice) || a.id - b.id);
  const space = rooms.find(s => s.id === chosen) ?? rooms[0];
  const url = `/api/simulateur?espace=${space?.id}&duree=${minutes}&venues=${visits}`;
  const { data, isError, isFetching } = useQuery<Simulation>({ queryKey: [url], enabled: used && !!space, placeholderData: keepPreviousData });
  const touch = () => { if (!used) { setUsed(true); emitAudience("use_simulator", { placement: "simulator" }); } };
  const change = (run: () => void) => { run(); setFormula(""); touch(); };
  const selected = data?.options.find(o => o.key === formula) ?? data?.options.find(o => o.key === data.best) ?? data?.options[0];
  const href = !selected || !data ? rentalHref(space?.id) : selected.formula === "pack" ? `/espaces/${data.slug}#packs` : `${rentalHref(data.spaceId)}&${new URLSearchParams({ formule: selected.formula, duree: String(selected.formula === "hour" ? data.minutes : "") }).toString().replace(/&duree=$/, "")}`;

  return <div className="grid overflow-hidden rounded-xl border border-mbl-line bg-white lg:grid-cols-[1fr_1.35fr]" data-testid="simulator">
    <form className="space-y-4 bg-mbl-cream p-5 sm:p-7" onSubmit={e => { e.preventDefault(); touch(); }}>
      <label className="block text-sm font-semibold text-mbl-ink">Votre activité
        <select className={field} value={activity} onChange={e => change(() => setActivity(e.target.value))} data-testid="sim-activity"><option value="">Toutes les activités</option>{activities.map(p => <option key={p.path} value={p.path}>{p.label}</option>)}</select></label>
      <label className="block text-sm font-semibold text-mbl-ink">Espace
        <select className={field} value={space?.id ?? ""} onChange={e => change(() => setChosen(Number(e.target.value)))} data-testid="sim-space">{rooms.map(s => <option key={s.id} value={s.id}>{shortSpaceName(s.name)} · {s.surface} m²</option>)}</select></label>
      <div className="grid grid-cols-2 gap-3">
        <label className="block text-sm font-semibold text-mbl-ink">Durée par venue
          <select className={field} value={minutes} onChange={e => change(() => setMinutes(Number(e.target.value)))} data-testid="sim-duration">{durations.map(d => <option key={d} value={d}>{durationText(d)}</option>)}</select></label>
        <label className="block text-sm font-semibold text-mbl-ink">Nombre de venues
          <input className={field} type="number" inputMode="numeric" min={1} max={60} value={visits || ""} onChange={e => change(() => setVisits(Math.min(60, Math.max(0, Math.trunc(Number(e.target.value))))))} data-testid="sim-visits" /></label>
      </div>
      <p className="text-xs leading-relaxed text-mbl-body">Comptez l’installation et le nettoyage dans la durée.</p>
      {!used && <button type="submit" className={`${primaryButton} w-full`} data-testid="sim-start">Comparer les formules</button>}
    </form>
    <div className="p-5 sm:p-7" aria-live="polite" aria-busy={isFetching}>
      {!used ? <div className="flex h-full flex-col justify-center"><p className="font-serif text-2xl font-semibold text-mbl-ink">Heure, demi-journée, journée ou pack ?</p><p className="mt-3 text-mbl-body">Indiquez votre rythme : le simulateur compare toutes les formules de l’espace avec les tarifs en vigueur.</p></div>
        : isError || !visits ? <p role="alert" className="text-mbl-body">{visits ? "La simulation est momentanément indisponible. Vous pouvez demander un créneau : l’équipe confirmera le tarif." : "Indiquez au moins une venue."}</p>
        : !data ? <p role="status" className="text-mbl-body">Calcul en cours…</p>
        : !data.options.length ? <p className="text-mbl-body">Aucune formule publiée ne correspond à cette durée. Contactez l’équipe pour une proposition.</p>
        : <>
          <p className="text-sm text-mbl-body">{shortSpaceName(data.name)} · {data.visits} venue{data.visits > 1 ? "s" : ""} de {durationText(data.minutes)}, soit {data.totalHours.toLocaleString("fr-FR")} h</p>
          <fieldset className="mt-4 space-y-2"><legend className="sr-only">Choisir une formule</legend>
            {data.options.map(o => <label key={o.key} className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 ${selected?.key === o.key ? "border-mbl-button bg-mbl-cream" : "border-mbl-line"}`} data-testid={`sim-option-${o.key}`}>
              <input type="radio" name="sim-formula" className="mt-1.5 accent-[#87634a]" checked={selected?.key === o.key} onChange={() => setFormula(o.key)} />
              <span className="min-w-0 flex-1"><span className="font-semibold text-mbl-ink">{o.label}</span>{data.best === o.key && data.options.length > 1 && <span className="ml-2 rounded bg-mbl-sand px-2 py-0.5 text-xs font-semibold text-mbl-ink">La moins chère</span>}
                <span className="block text-sm text-mbl-body">{o.detail}{o.unusedHours > 0 ? ` · ${o.unusedHours.toLocaleString("fr-FR")} h non utilisée${o.unusedHours >= 2 ? "s" : ""}` : ""}</span></span>
              <span className="text-right"><span className="block font-serif text-xl font-semibold text-mbl-ink">{euros(o.ttc)} TTC</span>{!data.perSeat && <span className="block text-xs text-mbl-body">{euros(o.hourly)} TTC/h utile</span>}</span>
            </label>)}
          </fieldset>
          {selected && <dl className="mt-4 grid grid-cols-3 gap-2 border-t border-mbl-line pt-4 text-sm" data-testid="sim-breakdown">
            <div><dt className="text-mbl-body">Montant HT</dt><dd className="font-semibold text-mbl-ink">{selected.ht ? euros(selected.ht) : "Voir ci-dessous"}</dd></div>
            <div><dt className="text-mbl-body">TVA{selected.vatRateBp ? ` (${rateLabel(selected.vatRateBp)})` : ""}</dt><dd className="font-semibold text-mbl-ink">{selected.vat ? euros(selected.vat) : "Incluse"}</dd></div>
            <div><dt className="text-mbl-body">Total TTC</dt><dd className="font-semibold text-mbl-ink" data-testid="sim-ttc">{euros(selected.ttc)}</dd></div>
          </dl>}
          {selected && !selected.ht && <p className="mt-2 text-xs text-mbl-body">Cette formule est publiée TTC : la TVA est comprise dans le montant.</p>}
          {data.saving && <p className="mt-3 text-sm font-semibold text-mbl-gold-dark" data-testid="sim-saving">{euros(data.saving)} TTC d’économie avec la formule la moins chère, par rapport à la {data.options.some(o => o.formula === "hour") ? "location à l’heure" : "formule la plus chère"}.</p>}
          {data.perSeat && <p className="mt-3 text-sm text-mbl-body">À l’heure, vous réservez un poste. La demi-journée, la journée et les packs réservent la salle entière : les montants ne se comparent donc pas directement.</p>}
          <Link href={href} className={`${primaryButton} mt-5 w-full sm:w-auto`} data-testid="sim-request">{selected?.formula === "pack" ? "Voir ce pack" : "Demander ce créneau"} <ArrowRight className="h-4 w-4" aria-hidden /></Link>
          <p className="mt-3 text-xs text-mbl-body">Estimation selon les tarifs en vigueur. L’équipe confirme le créneau et le montant.</p>
        </>}
    </div>
  </div>;
}
