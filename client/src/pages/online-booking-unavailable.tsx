import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { PAYMENTS_UNAVAILABLE_MESSAGE } from "@shared/payment-policy";

export default function OnlineBookingUnavailable() {
  return (
    <section className="mx-auto max-w-2xl px-5 py-20 text-center" data-testid="online-booking-unavailable">
      <h1 className="font-serif text-3xl font-bold text-foreground">Réservations en ligne temporairement suspendues</h1>
      <p className="mt-6 leading-relaxed text-muted-foreground">{PAYMENTS_UNAVAILABLE_MESSAGE}</p>
      <p className="mt-3 text-sm text-muted-foreground">Aucune réservation ni aucun paiement n’est enregistré depuis cet écran.</p>
      <div className="mt-8 flex flex-wrap justify-center gap-4">
        <Link href="/contact"><Button data-testid="button-booking-contact">Nous contacter</Button></Link>
        <Link href="/espaces"><Button variant="outline">Consulter les espaces</Button></Link>
      </div>
    </section>
  );
}
