import { useState, useEffect } from "react";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { X, ArrowRight, Gift, Users, GraduationCap } from "lucide-react";

const STORAGE_KEY = "beauxlieux_launch_offer_seen";

const packs = [
  {
    name: "Pack Découverte",
    hours: "10h",
    bonus: "+ 2h offertes",
    price: "150",
    tag: "Idéal pour tester sans engagement",
    highlight: false,
  },
  {
    name: "Pack Pro",
    hours: "30h",
    bonus: "+ 6h offertes",
    price: "420",
    tag: "Le plus populaire",
    highlight: true,
  },
  {
    name: "Pack Elite",
    hours: "60h",
    bonus: "+ 15h offertes",
    price: "750",
    tag: "Meilleur rapport qualité / prix",
    highlight: false,
  },
];

export function LaunchOfferModal() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const alreadySeen = sessionStorage.getItem(STORAGE_KEY);
    if (!alreadySeen) {
      const timer = setTimeout(() => setOpen(true), 800);
      return () => clearTimeout(timer);
    }
  }, []);

  function close() {
    sessionStorage.setItem(STORAGE_KEY, "true");
    setOpen(false);
  }

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center p-4">
      <div
        className="absolute inset-0 bg-black/60 backdrop-blur-sm"
        onClick={close}
      />

      <div className="relative w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-white shadow-2xl" data-testid="modal-launch-offer">
        <div className="relative bg-[#2c2c2c] px-8 py-8 text-center">
          <button
            onClick={close}
            className="absolute right-4 top-4 text-white/50 hover:text-white transition-colors"
            data-testid="button-close-modal"
            aria-label="Fermer"
          >
            <X className="h-5 w-5" />
          </button>
          <p className="text-xs font-semibold uppercase tracking-[0.3em] text-primary mb-3">
            Offre de lancement
          </p>
          <h2 className="font-serif text-2xl font-bold text-white sm:text-3xl leading-tight">
            Coworking Beauxlieux
          </h2>
          <p className="mt-2 text-sm text-white/60 uppercase tracking-wider">
            Places limitées — Offre valable uniquement pour le lancement
          </p>
        </div>

        <div className="px-8 py-8">
          <div className="mb-6 text-center">
            <p className="text-xs font-semibold uppercase tracking-[0.25em] text-[#aaa]">
              Packs disponibles
            </p>
            <div className="mx-auto mt-3 h-px w-12 bg-primary" />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 mb-8">
            {packs.map((pack) => (
              <div
                key={pack.name}
                className={`relative flex flex-col p-5 text-center border transition-all ${
                  pack.highlight
                    ? "border-primary bg-primary/5"
                    : "border-[#ece8e2] bg-[#fafafa]"
                }`}
                data-testid={`card-pack-${pack.name.toLowerCase().replace(/\s/g, "-")}`}
              >
                {pack.highlight && (
                  <span className="absolute -top-2.5 left-1/2 -translate-x-1/2 bg-primary px-3 py-0.5 text-[9px] font-bold uppercase tracking-widest text-white">
                    Populaire
                  </span>
                )}
                <h3 className="font-serif text-base font-bold text-[#2c2c2c] mb-3">
                  {pack.name}
                </h3>
                <div className="mb-1">
                  <span className="text-3xl font-bold text-[#2c2c2c]">
                    {pack.hours}
                  </span>
                </div>
                <span className="text-xs font-semibold text-primary mb-4">
                  {pack.bonus}
                </span>
                <div className="mt-auto">
                  <p className="text-2xl font-bold text-[#2c2c2c] mb-1">
                    {pack.price} €
                  </p>
                  <p className="text-[10px] text-[#aaa] leading-tight">
                    {pack.tag}
                  </p>
                </div>
              </div>
            ))}
          </div>

          <div className="border-t border-[#ece8e2] pt-7 mb-7">
            <div className="flex items-center gap-2 mb-5">
              <Gift className="h-4 w-4 text-primary shrink-0" />
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#2c2c2c]">
                Offre parrainage — Formation CPF
              </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="bg-[#f9f6f2] p-4">
                <div className="flex items-center gap-2 mb-2">
                  <Users className="h-3.5 w-3.5 text-primary shrink-0" />
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[#2c2c2c]">
                    Apporteurs d'affaires
                  </p>
                </div>
                <p className="text-xs text-[#666] leading-relaxed">
                  Vous recommandez une personne qui s'inscrit en formation CPF :
                </p>
                <p className="mt-2 text-sm font-bold text-primary">
                  🎁 2h offertes en espace coworking
                </p>
                <p className="text-[10px] text-[#aaa] mt-0.5">
                  Pour vos prestations clients
                </p>
              </div>

              <div className="bg-[#f9f6f2] p-4">
                <div className="flex items-center gap-2 mb-2">
                  <GraduationCap className="h-3.5 w-3.5 text-primary shrink-0" />
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[#2c2c2c]">
                    Stagiaires CPF
                  </p>
                </div>
                <p className="text-xs text-[#666] leading-relaxed">
                  À la fin de votre formation CPF :
                </p>
                <p className="mt-2 text-sm font-bold text-primary">
                  🎁 1 semaine offerte d'espace de travail
                </p>
                <p className="text-[10px] text-[#aaa] mt-0.5">
                  Pour démarrer votre activité
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-3">
            <Link href="/contact" className="flex-1">
              <Button
                className="w-full uppercase tracking-widest text-xs"
                onClick={close}
                data-testid="button-modal-contact"
              >
                Profiter de l'offre
                <ArrowRight className="ml-2 h-3.5 w-3.5" />
              </Button>
            </Link>
            <Button
              variant="outline"
              className="flex-1 uppercase tracking-widest text-xs"
              onClick={close}
              data-testid="button-modal-close"
            >
              Continuer sans l'offre
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
