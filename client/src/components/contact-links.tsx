import { MessageCircle, Phone, Smartphone, Star } from "lucide-react";
import { APP_URL, googleProfileHref, whatsappHref } from "@shared/visibility";
import { useSiteContent } from "@/lib/site-content";

/** Appel direct, WhatsApp, fiche Google et application. WhatsApp et Google n'apparaissent qu'une fois renseignés dans l'administration. */
export function ContactLinks({ app = false }: { app?: boolean }) {
  const { c } = useSiteContent();
  const phone = c("contact", "phone", "03.20.16.09.15");
  const whatsapp = whatsappHref(c("contact", "whatsapp", ""));
  const google = googleProfileHref(c("contact", "google_profile", ""));
  const style = "inline-flex min-h-11 items-center gap-2 rounded-lg border border-mbl-line bg-white px-4 text-sm font-medium text-mbl-ink hover:border-mbl-gold";
  return <div className="flex flex-wrap gap-2" data-testid="contact-links">
    <a href={`tel:${phone.replace(/[^\d+]/g, "")}`} className={style} data-audience-click="click_phone" data-audience-placement="contact"><Phone className="h-4 w-4 text-mbl-gold-dark" aria-hidden />Appeler le {phone}</a>
    {whatsapp && <a href={whatsapp} target="_blank" rel="noopener noreferrer" className={style} data-audience-click="click_whatsapp" data-audience-placement="contact"><MessageCircle className="h-4 w-4 text-mbl-gold-dark" aria-hidden />Écrire sur WhatsApp</a>}
    {google && <a href={google} target="_blank" rel="noopener noreferrer" className={style}><Star className="h-4 w-4 text-mbl-gold-dark" aria-hidden />Notre fiche Google</a>}
    {app && <a href={APP_URL} className={style}><Smartphone className="h-4 w-4 text-mbl-gold-dark" aria-hidden />Ouvrir l’application</a>}
  </div>;
}
