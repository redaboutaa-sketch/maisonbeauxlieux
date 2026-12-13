import { PaymentReturnView } from "@/components/payment";

/** Retour de la page Stripe Checkout (site). L'état est relu auprès du serveur ; la page n'enregistre rien. */
export default function PaiementRetour() {
  const params = new URLSearchParams(window.location.search);
  return <main className="mx-auto max-w-2xl px-4 py-16" id="contenu">
    <h1 className="mb-6 font-serif text-3xl font-bold">Paiement</h1>
    <PaymentReturnView id={params.get("commande") ?? ""} abandoned={params.get("abandon") === "1"} />
  </main>;
}
