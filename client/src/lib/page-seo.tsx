import { useEffect } from "react";
import { useLocation, useSearch, Link } from "wouter";
import type { PublicTarifs } from "@shared/tarif";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown } from "lucide-react";
import { CenteredTitle } from "@/components/premium";
import type { SiteContent, Space, Training } from "@shared/schema";
import { pageSeo, normalizePath, type SeoData } from "@shared/seo";
import { landingPage } from "@shared/landing-pages";
import type { PublicArticle, PublicSeo, PublicTrainingDetails } from "@shared/visibility";
import { calendarFilterKeys, type PublicSession } from "@shared/agenda";

export function useSeoData(): { path: string; data: SeoData } {
  const [location] = useLocation();
  const path = normalizePath(location);
  const spaceSlug = /^\/espaces\/([^/]+)$/.exec(path)?.[1];
  const trainingSlug = /^\/formations\/([^/]+)$/.exec(path)?.[1];
  const { data: content } = useQuery<SiteContent[]>({ queryKey: ["/api/content"], staleTime: 5 * 60 * 1000 });
  const { data: space } = useQuery<Space>({ queryKey: ["/api/spaces", spaceSlug], enabled: !!spaceSlug });
  const { data: training } = useQuery<Training>({ queryKey: ["/api/trainings", trainingSlug], enabled: !!trainingSlug });
  const { data: trainings } = useQuery<Training[]>({ queryKey: ["/api/trainings"], enabled: path === "/formations" });
  const { data: sessions } = useQuery<PublicSession[]>({ queryKey: [`/api/agenda/training/${training?.id}`], enabled: !!training?.id, staleTime: 0 });
  const { data: tarifs } = useQuery<PublicTarifs>({ queryKey: ["/api/tarifs"], enabled: path === "/" || path === "/espaces" || path === "/tarifs" || !!spaceSlug });
  const articleSlug = /^\/conseils\/([^/]+)$/.exec(path)?.[1];
  const { data: seo } = useQuery<PublicSeo>({ queryKey: ["/api/seo"], staleTime: 5 * 60 * 1000 });
  const { data: article } = useQuery<PublicArticle>({ queryKey: ["/api/seo/articles", articleSlug], enabled: !!articleSlug });
  const { data: details } = useQuery<PublicTrainingDetails | null>({ queryKey: ["/api/seo/formations", String(training?.id)], enabled: !!training?.id });
  const { data: spaces } = useQuery<Space[]>({ queryKey: ["/api/spaces"], enabled: !!landingPage(path) });
  return { path, data: { content, space, tarifs, training, trainings, sessions, seo, article, details, spaces } };
}

export function PageSeo() {
  const { path, data } = useSeoData();
  const seo = pageSeo(path, data);
  const params = new URLSearchParams(useSearch());
  const filteredCalendar = path === "/calendrier" && calendarFilterKeys.some(key => params.has(key));
  const filteredReviews = path === "/temoignages" && (params.has("type") || params.has("page"));
  const schema = JSON.stringify(seo.schema);
  useEffect(() => {
    document.title = seo.title;
    const metas = [
      ["name", "description", seo.description],
      ["name", "robots", filteredCalendar || filteredReviews ? "noindex, follow" : seo.indexable ? "index, follow" : "noindex, nofollow"],
      ["property", "og:title", seo.title],
      ["property", "og:description", seo.description],
      ["property", "og:url", seo.canonical],
      ["property", "og:image", seo.image],
      ["name", "twitter:title", seo.title],
      ["name", "twitter:description", seo.description],
      ["name", "twitter:image", seo.image],
    ];
    for (const [attribute, name, value] of metas) {
      let element = document.head.querySelector<HTMLMetaElement>(`meta[${attribute}="${name}"]`);
      if (!element) {
        element = document.createElement("meta");
        element.setAttribute(attribute, name);
        document.head.appendChild(element);
      }
      element.content = value;
    }
    let canonical = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement("link");
      canonical.rel = "canonical";
      document.head.appendChild(canonical);
    }
    canonical.href = seo.canonical;
    let structured = document.getElementById("page-schema") as HTMLScriptElement | null;
    if (!structured) {
      structured = document.createElement("script");
      structured.id = "page-schema";
      structured.type = "application/ld+json";
      document.head.appendChild(structured);
    }
    structured.textContent = schema;
  }, [seo.title, seo.description, seo.canonical, seo.image, seo.indexable, filteredCalendar, filteredReviews, schema]);
  return null;
}

export function PageFaq() {
  const { path, data } = useSeoData();
  const { faq } = pageSeo(path, data);
  if (!faq.length) return null;
  return (
    <section id="faq" className="border-t border-mbl-line bg-mbl-cream py-14 sm:py-16" data-testid="section-page-faq" aria-labelledby="faq-title">
      <div className="mx-auto max-w-4xl px-5 sm:px-6">
        <CenteredTitle id="faq-title">Questions fréquentes</CenteredTitle>
        <div className="mt-8 border-t border-mbl-beige">
          {faq.map(item => (
            <details key={item.question} className="group border-b border-mbl-beige">
              <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 py-3 font-serif text-xl font-semibold leading-snug text-mbl-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-mbl-gold-dark [&::-webkit-details-marker]:hidden">
                {item.question}
                <ChevronDown className="h-5 w-5 shrink-0 text-mbl-gold-dark transition-transform group-open:rotate-180" strokeWidth={1.5} aria-hidden="true" />
              </summary>
              <p className="pb-5 pr-9 leading-relaxed text-mbl-body">{item.answer}</p>
            </details>
          ))}
        </div>
        <nav aria-label="Liens utiles" className="mt-6 flex flex-wrap justify-center gap-x-6 gap-y-1">
          {[["/espaces", "Voir les espaces"], ["/formations", "Consulter les formations"], ["/calendrier", "Voir le calendrier des sessions"], ["/tarifs", "Tarifs"], ["/contact", "Demander une visite ou des renseignements"]]
            .map(([href, label]) => <Link key={href} href={href} className="inline-flex min-h-11 items-center text-sm font-semibold text-mbl-ink underline decoration-mbl-gold underline-offset-4">{label}</Link>)}
        </nav>
      </div>
    </section>
  );
}

export function PageBreadcrumbs() {
  const { path, data } = useSeoData();
  const { breadcrumbs } = pageSeo(path, data);
  return (
    <nav aria-label="Fil d’Ariane" className="mb-5 flex flex-wrap items-center gap-2 text-xs text-mbl-body">
      {breadcrumbs.map((item, i) => (
        <span key={item.url}>
          {i > 0 && <span aria-hidden="true" className="mr-2">/</span>}
          {i === breadcrumbs.length - 1 ? <span aria-current="page">{item.name}</span> : <Link href={new URL(item.url).pathname} className="hover:text-primary underline underline-offset-2">{item.name}</Link>}
        </span>
      ))}
    </nav>
  );
}
