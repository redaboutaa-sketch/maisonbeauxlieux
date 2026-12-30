// Accès au comparatif du parcours ongulaire ; rien ne s'affiche tant qu'il n'est pas publié.
import { useQuery } from "@tanstack/react-query";
import { ArrowRight } from "lucide-react";
import { Link } from "wouter";
import { PARCOURS_PATH, type PublicParcours } from "@shared/parcours";
import { container } from "@/components/premium";

export const useParcours = () => useQuery<PublicParcours | null>({ queryKey: ["/api/parcours"], staleTime: 5 * 60 * 1000 });
export function ParcoursStrip() {
  const { data } = useParcours();
  if (!data) return null;
  return <aside aria-label="Parcours onglerie" className="border-y border-mbl-line bg-white" data-testid="parcours-strip"><div className={`${container} flex flex-col items-start justify-between gap-2 py-5 sm:flex-row sm:items-center`}>
    <p className="text-mbl-body"><strong className="font-serif text-xl text-mbl-ink">Parcours onglerie en trois niveaux</strong><span className="block text-sm">{data.levels.map(l => l.name).join(", ")}</span></p>
    <Link href={PARCOURS_PATH} className="inline-flex min-h-11 items-center gap-2 font-semibold text-mbl-ink underline decoration-mbl-gold underline-offset-4">Comparer les niveaux<ArrowRight className="h-4 w-4" aria-hidden /></Link>
  </div></aside>;
}
