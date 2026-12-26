import { Link } from "wouter";
import { landingPages } from "@shared/landing-pages";

export function LandingLinks({ paths, title }: { paths?: string[]; title: string }) {
  const pages = paths ? landingPages.filter(p => paths.includes(p.path)) : landingPages;
  return <nav aria-label={title} data-testid="landing-links">
    <h2 className="font-serif text-2xl text-mbl-ink">{title}</h2>
    <ul className="mt-5 flex flex-wrap gap-2">
      {pages.map(p => <li key={p.path}><Link href={p.path} className="inline-flex min-h-11 items-center rounded-lg border border-mbl-line bg-white px-4 text-sm font-medium text-mbl-ink hover:border-mbl-gold">{p.label}</Link></li>)}
    </ul>
  </nav>;
}
