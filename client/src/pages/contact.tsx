import { Link } from "wouter";
import { MapPin, Phone, Mail, Clock } from "lucide-react";
import { useSiteContent } from "@/lib/site-content";
import { OptimizedImage } from "@/components/optimized-image";
import { ContactRequestForm } from "@/components/contact-request-form";

export default function Contact() {
  const { c } = useSiteContent();

  return (
    <div>
      <section className="relative h-[60vh] min-h-[400px] overflow-hidden">
        <div className="absolute inset-0">
          <OptimizedImage
            src="/images/section-beauty-products.png"
            alt="Contacter Maison Beaux Lieux — coworking beauté Vendeville, près de Lille"
            className="h-full w-full object-cover"
            fetchPriority="high"
          />
          <div className="absolute inset-0 bg-black/40" />
        </div>
        <div className="relative flex h-full items-center justify-center text-center">
          <div className="max-w-3xl px-6">
            <h1 className="font-serif text-4xl font-bold tracking-wide text-white uppercase sm:text-5xl lg:text-6xl" data-testid="text-contact-title">
              Contactez-nous
            </h1>
            <p className="mt-6 text-lg text-white/80">
              Une question, un projet ? N'hésitez pas à nous écrire.
            </p>
          </div>
        </div>
      </section>

      <section className="py-24 bg-white">
        <div className="mx-auto max-w-6xl px-6">
          <div className="grid gap-16 lg:grid-cols-5">
            <div className="lg:col-span-3">
              <ContactRequestForm />
            </div>

            <div className="lg:col-span-2">
              <h2 className="font-serif text-2xl font-bold text-[#2c2c2c] mb-3">Informations</h2>
              <Link href="/mon-compte?vue=messages" className="mb-6 inline-block text-sm font-medium underline">Suivre une demande existante</Link>
              <div className="space-y-6">
                <div className="flex items-start gap-4">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#f9f6f2]">
                    <MapPin className="h-4 w-4 text-primary" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-[#2c2c2c] uppercase tracking-wider">Adresse</p>
                    <p className="mt-1 text-sm text-[#888]" data-testid="text-contact-address">
                      {c("contact", "address", "21 Bis Rue de Faches, 59175 Vendeville")} (près de Lille)
                    </p>
                    <a className="text-sm font-medium underline" data-audience-click="click_directions" data-audience-placement="contact"
                      href={`https://www.google.com/maps/dir/?${new URLSearchParams({ api: "1", destination: c("contact", "address", "21 Bis Rue de Faches, 59175 Vendeville") })}`}
                      target="_blank" rel="noreferrer">Itinéraire sur Google Maps (nouvel onglet)</a>
                  </div>
                </div>
                <div className="flex items-start gap-4">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#f9f6f2]">
                    <Phone className="h-4 w-4 text-primary" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-[#2c2c2c] uppercase tracking-wider">Téléphone</p>
                    <p className="mt-1 text-sm text-[#888]" data-testid="text-contact-phone">
                      <a className="underline" data-audience-click="click_phone" data-audience-placement="contact" href={`tel:${c("contact", "phone", "03.20.16.09.15").replace(/[^\d+]/g, "")}`}>{c("contact", "phone", "03.20.16.09.15")}</a>
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-4">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#f9f6f2]">
                    <Mail className="h-4 w-4 text-primary" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-[#2c2c2c] uppercase tracking-wider">E-mail</p>
                    <p className="mt-1 text-sm text-[#888]" data-testid="text-contact-email">
                      <a className="break-all underline" data-audience-click="click_email" data-audience-placement="contact" href={`mailto:${c("contact", "email", "maison.beauxlieux@gmail.com")}`}>{c("contact", "email", "maison.beauxlieux@gmail.com")}</a>
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-4">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#f9f6f2]">
                    <Clock className="h-4 w-4 text-primary" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-[#2c2c2c] uppercase tracking-wider">Horaires</p>
                    <p className="mt-1 text-sm text-[#888]" data-testid="text-contact-hours-weekday">
                      {c("contact", "hours_weekday", "Lun - Sam : 9h - 20h")}
                    </p>
                    <p className="text-sm text-[#888]" data-testid="text-contact-hours-weekend">
                      {c("contact", "hours_weekend", "Dim : sur RDV")}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
