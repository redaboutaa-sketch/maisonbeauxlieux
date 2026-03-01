import { Link } from "wouter";
import { MapPin, Phone, Mail, Clock } from "lucide-react";

export function Footer() {
  return (
    <footer className="border-t bg-card" data-testid="footer">
      <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="grid gap-10 md:grid-cols-2 lg:grid-cols-4">
          <div>
            <h3 className="font-serif text-lg font-bold">
              Maison <span className="text-primary">Nass</span>
            </h3>
            <p className="mt-3 text-sm text-muted-foreground leading-relaxed">
              Votre espace beauté professionnel à Vendeville, près de Lille. Location de cabines et formations esthétiques.
            </p>
          </div>

          <div>
            <h4 className="text-sm font-semibold uppercase tracking-wider text-foreground">Navigation</h4>
            <ul className="mt-4 space-y-2.5">
              {[
                { href: "/espaces", label: "Nos espaces" },
                { href: "/formations", label: "Formations" },
                { href: "/tarifs", label: "Tarifs" },
                { href: "/reservation", label: "Réserver" },
                { href: "/a-propos", label: "À propos" },
                { href: "/contact", label: "Contact" },
              ].map((l) => (
                <li key={l.href}>
                  <Link href={l.href}>
                    <span className="text-sm text-muted-foreground" data-testid={`link-footer-${l.href.slice(1)}`}>
                      {l.label}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h4 className="text-sm font-semibold uppercase tracking-wider text-foreground">Contact</h4>
            <ul className="mt-4 space-y-3">
              <li className="flex items-start gap-2.5 text-sm text-muted-foreground">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                <span>Vendeville, près de Lille</span>
              </li>
              <li className="flex items-center gap-2.5 text-sm text-muted-foreground">
                <Phone className="h-4 w-4 shrink-0 text-primary" />
                <span>06 00 00 00 00</span>
              </li>
              <li className="flex items-center gap-2.5 text-sm text-muted-foreground">
                <Mail className="h-4 w-4 shrink-0 text-primary" />
                <span>contact@maisonnass.fr</span>
              </li>
            </ul>
          </div>

          <div>
            <h4 className="text-sm font-semibold uppercase tracking-wider text-foreground">Horaires</h4>
            <ul className="mt-4 space-y-2.5">
              <li className="flex items-center gap-2.5 text-sm text-muted-foreground">
                <Clock className="h-4 w-4 shrink-0 text-primary" />
                <span>Lun - Ven : 9h - 19h</span>
              </li>
              <li className="ml-6.5 text-sm text-muted-foreground">Sam : 9h - 17h</li>
              <li className="ml-6.5 text-sm text-muted-foreground">Dim : Fermé</li>
            </ul>
          </div>
        </div>

        <div className="mt-12 border-t pt-8 text-center">
          <p className="text-xs text-muted-foreground" data-testid="text-copyright">
            &copy; {new Date().getFullYear()} Maison Nass Coworking. Tous droits réservés.
          </p>
        </div>
      </div>
    </footer>
  );
}
