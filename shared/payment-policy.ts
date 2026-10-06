// Temporary catalogue mode, explicitly chosen by the owner.
// Enable only after reconnecting Stripe Live and validating the payment flow.
export const ONLINE_PAYMENTS_ENABLED: boolean = false;
export const PAYMENTS_UNAVAILABLE_MESSAGE =
  "Les réservations et paiements en ligne sont temporairement suspendus. Contactez-nous pour connaître les disponibilités et les modalités.";

export function bookingHref(path = "/reservation") {
  return ONLINE_PAYMENTS_ENABLED ? path : "/contact";
}

export function bookingLabel(label: string, offlineLabel = "Nous contacter") {
  return ONLINE_PAYMENTS_ENABLED ? label : offlineLabel;
}
