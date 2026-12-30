// Barre d'actions mobile : appeler, demander (selon la page), écrire. Absente des formulaires, du compte et de l'administration.
import { Link, useLocation } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { CalendarCheck, Mail, MessageCircle, Phone } from "lucide-react";
import type { Space, Training } from "@shared/schema";
import { enrollmentHref, rentalHref } from "@shared/agenda";
import { measureRoute } from "@shared/measurement";
import { questionHref } from "@shared/support";
import { pagePole, whatsappHref } from "@shared/visibility";
import { useSiteContent } from "@/lib/site-content";

export function MobileActions() {
  const [location] = useLocation();
  const { c } = useSiteContent();
  const trainingSlug = /^\/formations\/([a-z0-9-]+)$/.exec(location)?.[1], spaceSlug = /^\/espaces\/([a-z0-9-]+)$/.exec(location)?.[1];
  const { data: training } = useQuery<Training>({ queryKey: ["/api/trainings", trainingSlug], enabled: !!trainingSlug });
  const { data: space } = useQuery<Space>({ queryKey: ["/api/spaces", spaceSlug], enabled: !!spaceSlug });
  const route = measureRoute(location);
  if (!route || ["enrollment", "rental", "contact", "models"].includes(route)) return null;
  const phone = c("contact", "phone", "03.20.16.09.15"), whatsapp = whatsappHref(c("contact", "whatsapp", ""));
  const learn = pagePole(location) === "formation";
  const cell = "flex min-h-14 flex-col items-center justify-center gap-0.5 text-xs font-semibold";
  return <nav aria-label="Actions rapides" className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-3 border-t border-mbl-line bg-mbl-ivory pb-[env(safe-area-inset-bottom)] text-mbl-ink lg:hidden" data-testid="mobile-actions">
    <a href={`tel:${phone.replace(/[^\d+]/g, "")}`} className={cell} data-audience-click="click_phone" data-audience-placement="mobile_bar"><Phone className="h-5 w-5" strokeWidth={1.5} aria-hidden />Appeler</a>
    <Link href={learn ? enrollmentHref(training?.id) : rentalHref(space?.id)} className={`${cell} bg-mbl-button text-white`} data-testid="mobile-action-main"><CalendarCheck className="h-5 w-5" strokeWidth={1.5} aria-hidden />{learn ? "S’inscrire" : "Réserver"}</Link>
    {whatsapp ? <a href={whatsapp} target="_blank" rel="noopener noreferrer" className={cell} data-audience-click="click_whatsapp" data-audience-placement="mobile_bar"><MessageCircle className="h-5 w-5" strokeWidth={1.5} aria-hidden />WhatsApp</a>
      : <Link href={questionHref({ ...(trainingSlug && { training: trainingSlug }), ...(spaceSlug && { space: spaceSlug }) })} className={cell}><Mail className="h-5 w-5" strokeWidth={1.5} aria-hidden />Écrire</Link>}
  </nav>;
}
