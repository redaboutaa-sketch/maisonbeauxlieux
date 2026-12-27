import { useQuery } from "@tanstack/react-query";
import { Link, useRoute } from "wouter";
import type { PublicArticle, PublicSeo } from "@shared/visibility";
import { enrollmentHref, rentalHref } from "@shared/agenda";
import { OptimizedImage } from "@/components/optimized-image";
import { ArticleText } from "@/lib/article-text";
import { PageBreadcrumbs } from "@/lib/page-seo";
import { primaryButton, secondaryButton } from "@/components/premium";
import NotFound from "@/pages/not-found";

const day = (iso: string) => new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Paris" }).format(new Date(iso));

export default function Conseils() {
  const { data } = useQuery<PublicSeo>({ queryKey: ["/api/seo"] });
  return <div className="mx-auto max-w-7xl px-5 py-12 sm:px-8">
    <PageBreadcrumbs />
    <h1 className="font-serif text-4xl text-mbl-ink sm:text-5xl">Conseils et actualités</h1>
    <p className="mt-5 max-w-2xl text-lg text-mbl-body">Se former, s’installer et développer son activité dans les métiers de la beauté.</p>
    {!data?.articles.length ? <p className="mt-10 text-mbl-body">Les premiers articles arrivent bientôt. En attendant, consultez les <Link href="/formations" className="underline">formations</Link> et les <Link href="/espaces" className="underline">espaces</Link>.</p>
      : <ul className="mt-10 grid gap-6 md:grid-cols-2 lg:grid-cols-3">{data.articles.map(a => <li key={a.slug} className="overflow-hidden rounded-2xl border border-mbl-line bg-white">
        <Link href={`/conseils/${a.slug}`} className="block">
          {a.imageUrl && <OptimizedImage src={a.imageUrl} alt={a.imageAlt} loading="lazy" className="aspect-[16/9] w-full object-cover" sizes="(min-width: 1024px) 400px, 100vw" />}
          <div className="p-6"><h2 className="font-serif text-xl text-mbl-ink">{a.title}</h2><p className="mt-3 text-sm leading-relaxed text-mbl-body">{a.excerpt}</p>{a.publishedAt && <p className="mt-4 text-xs text-mbl-muted">{day(a.publishedAt)}</p>}</div>
        </Link>
      </li>)}</ul>}
  </div>;
}

export function Conseil() {
  const [, params] = useRoute("/conseils/:slug");
  const { data: article, isLoading } = useQuery<PublicArticle | null>({ queryKey: ["/api/seo/articles", params?.slug], enabled: !!params?.slug });
  if (isLoading) return <p role="status" className="py-24 text-center text-mbl-body">Chargement…</p>;
  if (!article) return <NotFound />;
  return <article className="mx-auto max-w-3xl px-5 py-12 text-mbl-body sm:px-8">
    <PageBreadcrumbs />
    <h1 className="text-balance font-serif text-4xl leading-tight text-mbl-ink sm:text-5xl">{article.title}</h1>
    {article.publishedAt && <p className="mt-4 text-sm text-mbl-muted">Publié le {day(article.publishedAt)}{article.updatedAt.slice(0, 10) > article.publishedAt.slice(0, 10) ? `, mis à jour le ${day(article.updatedAt)}` : ""}</p>}
    <p className="mt-6 text-lg leading-relaxed">{article.excerpt}</p>
    {article.imageUrl && <OptimizedImage src={article.imageUrl} alt={article.imageAlt} fetchPriority="high" className="mt-8 w-full rounded-2xl object-cover" sizes="(min-width: 768px) 720px, 100vw" />}
    <ArticleText text={article.body} />
    <aside className="mt-12 rounded-2xl bg-mbl-cream p-6">
      <h2 className="font-serif text-2xl text-mbl-ink">Formez-vous aujourd’hui. Lancez votre activité demain.</h2>
      <div className="mt-5 flex flex-col gap-3 sm:flex-row"><Link href={enrollmentHref()} className={primaryButton}>M’inscrire à une formation</Link><Link href={rentalHref()} className={secondaryButton}>Réserver mon espace</Link></div>
    </aside>
  </article>;
}
