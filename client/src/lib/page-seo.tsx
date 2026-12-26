import { useEffect } from "react";
import { useLocation, useSearch, Link } from "wouter";
import type { PublicTarifs } from "@shared/tarif";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown } from "lucide-react";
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
  const { data: tarifs } = useQuery<PublicTarifs>({ queryKey: ["/api/tarifs"], enabled: path === "/espaces" || path === "/tarifs" || !!spaceSlug });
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
  if (path === "/") return (
    <section id="faq" className="bg-[#fffcf8] py-12 sm:py-16" data-testid="section-page-faq" aria-labelledby="home-faq-title">
      <div className="mx-auto max-w-5xl px-5 sm:px-6">
        <h2 id="home-faq-title" className="font-serif text-3xl font-semibold leading-tight text-[#362820] sm:text-4xl">Questions fréquentes</h2>
        <div className="mt-5 grid gap-2.5">
          {faq.map(item => (
            <details key={item.question} className="group rounded-xl border border-[#e6d9cc] bg-white">
              <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 rounded-xl px-4 py-3 font-sans text-sm font-semibold text-[#362820] hover:bg-[#f9f2eb] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#875442] sm:px-5 [&::-webkit-details-marker]:hidden">
                {item.question}
                <ChevronDown className="h-4 w-4 shrink-0 text-[#875442] transition-transform group-open:rotate-180" aria-hidden="true" />
              </summary>
              <p className="px-4 pb-4 text-sm leading-relaxed text-[#67564e] sm:px-5">{item.answer}</p>
            </details>
          ))}
        </div>
        <nav aria-label="Liens utiles" className="mt-5 flex flex-wrap gap-2">
          {[
            ["/espaces", "Voir les espaces"], ["/formations", "Consulter les formations"], ["/calendrier", "Voir le calendrier des sessions"],
            ["/tarifs", "Tarifs"], ["/contact", "Demander une visite ou des renseignements"],
          ].map(([href, label]) => <Link key={href} href={href} className="inline-flex min-h-11 items-center rounded-lg border border-[#e6d9cc] px-3 py-2 text-center text-sm font-medium text-[#744937] hover:bg-[#f6ede4] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#875442]">{label}</Link>)}
        </nav>
      </div>
    </section>
  );
  return (
    <section id="faq" className="py-16 bg-[#f9f6f2]" data-testid="section-page-faq">
      <div className="mx-auto max-w-3xl px-6">
        <h2 className="font-serif text-2xl font-bold text-[#2c2c2c] mb-8">Questions fréquentes</h2>
        <div className="space-y-3">
          {faq.map(item => (
            <details key={item.question} className="border border-[#e8e0d8] rounded-sm px-6 bg-white">
              <summary className="cursor-pointer font-serif text-base font-semibold text-[#2c2c2c] py-5">{item.question}</summary>
              <p className="text-sm text-[#666] leading-relaxed pb-5">{item.answer}</p>
            </details>
          ))}
        </div>
        <p className="mt-8 text-sm text-[#666]">
          <Link href="/espaces" className="text-primary underline underline-offset-2">Voir les espaces</Link>
          {" · "}<Link href="/formations" className="text-primary underline underline-offset-2">Consulter les formations</Link>
          {" · "}<Link href="/calendrier" className="text-primary underline underline-offset-2">Voir le calendrier des sessions</Link>
          {" · "}<Link href="/tarifs" className="text-primary underline underline-offset-2">Tarifs</Link>
          {" · "}<Link href="/contact" className="text-primary underline underline-offset-2">Demander une visite ou des renseignements</Link>
        </p>
      </div>
    </section>
  );
}

export function PageBreadcrumbs() {
  const { path, data } = useSeoData();
  const { breadcrumbs } = pageSeo(path, data);
  return (
    <nav aria-label="Fil d’Ariane" className="mb-8 flex flex-wrap items-center gap-2 text-xs text-[#888]">
      {breadcrumbs.map((item, i) => (
        <span key={item.url}>
          {i > 0 && <span aria-hidden="true" className="mr-2">/</span>}
          {i === breadcrumbs.length - 1 ? <span aria-current="page">{item.name}</span> : <Link href={new URL(item.url).pathname} className="hover:text-primary underline underline-offset-2">{item.name}</Link>}
        </span>
      ))}
    </nav>
  );
}
