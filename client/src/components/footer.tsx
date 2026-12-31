import { GoogleReviews } from "@/components/google-reviews";
import { ONLINE_PAYMENTS_ENABLED } from "@shared/payment-policy";
import { Link } from "wouter";
import { MapPin, Phone, Mail, Clock, ExternalLink } from "lucide-react";
import { SiInstagram, SiTiktok, SiSnapchat, SiFacebook } from "react-icons/si";
import logoMbl from "@assets/image_1776263779059.png";
import { useSiteContent } from "@/lib/site-content";
import { useQuery } from "@tanstack/react-query";
import { APP_URL, type PublicSeo } from "@shared/visibility";
import { landingPages } from "@shared/landing-pages";
import { openAudiencePreferences } from "@/components/audience-preferences";

export function Footer() {
  const { c } = useSiteContent();
  const { data: menu } = useQuery<{ models?: boolean }>({ queryKey: ["/api/navigation"], staleTime: 5 * 60 * 1000 });
  const { data: seo } = useQuery<PublicSeo>({ queryKey: ["/api/seo"], staleTime: 5 * 60 * 1000 });

  return (
    <footer className="bg-mbl-brown pb-14 text-white lg:pb-0" data-testid="footer">
      <div className="mx-auto max-w-7xl px-6 py-20 sm:px-8 lg:px-10">
        <div className="grid gap-12 md:grid-cols-2 lg:grid-cols-4">
          <div>
            <Link href="/">
              <img src={logoMbl} alt="Maison Beaux Lieux" loading="lazy" width={168} height={96} className="h-24 w-auto object-contain rounded-xl" />
            </Link>
            <p className="mt-4 text-sm text-mbl-sand leading-relaxed">
              Votre espace beauté professionnel à Vendeville, près de Lille. Location d'espaces et formations esthétiques.
            </p>
            <a
              href="/qualiopi-certificat.pdf"
              target="_blank"
              rel="noopener noreferrer"
              className="mt-5 inline-flex items-center gap-2 group"
              data-testid="link-qualiopi"
            >
              <img
                src="/images/qualiopi.jpeg"
                alt="Certificat Qualiopi de TECH FORMATION NORD – Actions de formation"
                className="h-14 w-auto object-contain rounded opacity-90 group-hover:opacity-100 transition-opacity"
                width={360}
                height={302}
                loading="lazy"
              />
              <ExternalLink className="h-3 w-3 text-mbl-gold group-hover:text-mbl-sand transition-colors" />
            </a>
            <p className="mt-2 text-xs text-mbl-sand">{c("contact", "certificate_note", "Titulaire du certificat : TECH FORMATION NORD — actions de formation.")}</p>
            <GoogleReviews variant="minimal" page="pied" />
          </div>

          <div>
            <h2 className="font-serif text-xl text-mbl-ivory">Navigation</h2>
            <ul className="mt-5 space-y-3">
              {[
                { href: "/espaces", label: "Espaces Coworking" },
                { href: "/formations", label: "Formations" },
                { href: "/tarifs", label: "Tarifs" },
                ...(ONLINE_PAYMENTS_ENABLED ? [{ href: "/reservation", label: "Réserver" }] : []),
                { href: "/a-propos", label: "À propos" },
                { href: "/contact", label: "Contact" },
                { href: "/calendrier", label: "Calendrier des formations" },
                { href: "/reconversion-esthetique-lille", label: "Reconversion esthétique" },
                { href: "/lancez-votre-activite-beaute", label: "Lancer mon activité" },
                ...(menu?.models ? [{ href: "/devenir-modele", label: "Devenir modèle" }] : []),
                { href: "/temoignages", label: "Témoignages" },
                ...(seo?.articles.length ? [{ href: "/conseils", label: "Conseils et actualités" }] : []),
                { href: "/mon-compte?vue=messages", label: "Suivre ma demande" },
                { href: "/contact#message", label: "Une question ?" },
                { href: "/confidentialite", label: "Confidentialité" },
              ].map((l) => (
                <li key={l.href}>
                  <Link href={l.href}>
                    <span className="text-sm text-mbl-sand hover:text-white transition-colors" data-testid={`link-footer-${l.href.slice(1)}`}>
                      {l.label}
                    </span>
                  </Link>
                </li>
              ))}
              <li><button type="button" className="text-left text-sm text-mbl-sand underline" onClick={openAudiencePreferences} data-testid="audience-preferences">Préférences de mesure</button></li>
            </ul>
          </div>

          <div>
            <h2 className="font-serif text-xl text-mbl-ivory">Contact</h2>
            <ul className="mt-5 space-y-4">
              <li className="flex items-start gap-3 text-sm text-mbl-sand">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-mbl-gold" />
                <span data-testid="text-footer-address">{c("contact", "address", "21 Bis Rue de Faches, 59175 Vendeville")}</span>
              </li>
              <li className="flex items-center gap-3 text-sm text-mbl-sand">
                <Phone className="h-4 w-4 shrink-0 text-mbl-gold" />
                <a className="break-all underline" href={`tel:${c("contact", "phone", "03.20.16.09.15").replace(/[^\d+]/g, "")}`} data-audience-click="click_phone" data-audience-placement="footer" data-testid="text-footer-phone">{c("contact", "phone", "03.20.16.09.15")}</a>
              </li>
              <li className="flex items-center gap-3 text-sm text-mbl-sand">
                <Mail className="h-4 w-4 shrink-0 text-mbl-gold" />
                <a className="break-all underline" href={`mailto:${c("contact", "email", "maison.beauxlieux@gmail.com")}`} data-audience-click="click_email" data-audience-placement="footer" data-testid="text-footer-email">{c("contact", "email", "maison.beauxlieux@gmail.com")}</a>
              </li>
            </ul>
          </div>

          <div>
            <h2 className="font-serif text-xl text-mbl-ivory">Horaires</h2>
            <ul className="mt-5 space-y-3">
              <li className="flex items-center gap-3 text-sm text-mbl-sand">
                <Clock className="h-4 w-4 shrink-0 text-mbl-gold" />
                <span data-testid="text-footer-hours-weekday">{c("contact", "hours_weekday", "Lun - Sam : 9h - 20h")}</span>
              </li>
              <li className="ml-7 text-sm text-mbl-sand" data-testid="text-footer-hours-weekend">
                {c("contact", "hours_weekend", "Dim : sur RDV")}
              </li>
            </ul>
          </div>
        </div>

        <nav aria-label="Location par activité" className="mt-12 border-t border-white/10 pt-8">
          <p className="font-serif text-xl font-semibold text-mbl-ivory">Louer selon votre activité, près de Lille</p>
          <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-3">
            {landingPages.map(p => <li key={p.path}><Link href={p.path} className="text-sm text-mbl-sand hover:text-white">{p.label}</Link></li>)}
            <li><a href={APP_URL} className="text-sm text-mbl-sand underline hover:text-white" data-testid="link-footer-app">Application de réservation</a></li>
          </ul>
        </nav>

        <div className="mt-10 border-t border-white/10 pt-8 flex flex-col sm:flex-row items-center justify-between gap-4">
          <p className="text-xs text-mbl-sand" data-testid="text-copyright">
            &copy; {new Date().getFullYear()} Maison Beaux Lieux. Tous droits réservés.
          </p>
          <div className="flex items-center gap-4">
            <a
              href="https://www.instagram.com/maison.beauxlieux?igsh=ZTUxZndsMDZ0dmpr"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Instagram"
              className="text-mbl-sand hover:text-white transition-colors"
              data-testid="link-instagram"
            >
              <SiInstagram aria-hidden className="h-4 w-4" />
            </a>
            <a
              href="https://www.tiktok.com/@maison.beaux.lieux?_r=1&_t=ZN-95KsP6UNLwE"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="TikTok"
              className="text-mbl-sand hover:text-white transition-colors"
              data-testid="link-tiktok"
            >
              <SiTiktok aria-hidden className="h-4 w-4" />
            </a>
            <a
              href="https://www.snapchat.com/@m.beauxlieux"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Snapchat"
              className="text-mbl-sand hover:text-white transition-colors"
              data-testid="link-snapchat"
            >
              <SiSnapchat aria-hidden className="h-4 w-4" />
            </a>
            <a
              href="https://www.facebook.com/profile.php?id=61573632094213"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Facebook"
              className="text-mbl-sand hover:text-white transition-colors"
              data-testid="link-facebook"
            >
              <SiFacebook aria-hidden className="h-4 w-4" />
            </a>
          </div>
        </div>
      </div>
    </footer>
  );
}
