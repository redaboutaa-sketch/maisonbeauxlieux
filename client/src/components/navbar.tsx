import { useState } from "react";
import { Link, useLocation } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { Menu, MessageSquareText, Sparkles, UserRound } from "lucide-react";
import { rentalHref } from "@shared/agenda";
import { MODELES_PATH } from "@shared/modeles";
import { LAUNCH_OFFER_KEY, launchOfferHidden } from "@shared/tarif";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { useAuth } from "@/lib/auth";
import { useSiteContent } from "@/lib/site-content";

type SiteMenu = { trainings: { slug: string; title: string }[]; spaces: { slug: string; name: string }[]; models?: boolean };
type Item = { href: string; label: string; children?: { href: string; label: string }[] };
const followHref = "/mon-compte?vue=messages";
const outline = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-mbl-gold-dark";

export function Wordmark() {
  return <span className="flex items-center gap-3">
    <img src="/images/monogramme.webp" alt="" width={144} height={144} className="h-12 w-12 mix-blend-multiply" />
    <span className="font-serif text-[1.12rem] font-medium uppercase leading-[1.12] tracking-[.16em] text-mbl-ink sm:text-[1.3rem]">Maison<br />Beaux Lieux</span>
  </span>;
}

export function Navbar() {
  const [location] = useLocation();
  const [open, setOpen] = useState(false);
  const { user } = useAuth();
  const { c } = useSiteContent();
  const { data: menu } = useQuery<SiteMenu>({ queryKey: ["/api/navigation"], staleTime: 5 * 60 * 1000 });
  const items: Item[] = [
    { href: "/", label: "Accueil" },
    { href: "/formations", label: "Formations", children: menu && [...menu.trainings.map(t => ({ href: `/formations/${t.slug}`, label: t.title })), ...(menu.models ? [{ href: MODELES_PATH, label: "Devenir modèle" }] : [])] },
    { href: "/espaces", label: "Espaces coworking", children: menu?.spaces.map(s => ({ href: `/espaces/${s.slug}`, label: s.name })) },
    { href: "/calendrier", label: "Calendrier" },
    { href: "/lancez-votre-activite-beaute", label: "Se lancer" },
    { href: "/tarifs", label: "Tarifs" },
    ...(launchOfferHidden(c(LAUNCH_OFFER_KEY.section, LAUNCH_OFFER_KEY.key, "visible")) ? [] : [{ href: "/offre-lancement", label: "Offre de lancement" }]),
    { href: "/contact", label: "Contact" },
  ];
  const account = { href: user ? user.role === "admin" ? "/admin" : "/mon-compte" : "/connexion", label: user ? user.role === "admin" ? "Administration" : "Mon compte" : "Connexion" };
  const active = (href: string) => href === "/" ? location === "/" : location === href || location.startsWith(`${href}/`);
  const testId = (href: string) => href.replace("/", "") || "home";

  return (
    <header className="fixed inset-x-0 top-0 z-50 border-b border-mbl-line bg-mbl-cream" data-testid="navbar">
      <div className="mx-auto flex h-[4.75rem] max-w-[90rem] items-center justify-between gap-4 px-4 sm:px-8">
        <Link href="/" aria-label="Maison Beaux Lieux, accueil" data-testid="link-home-logo" className={`shrink-0 rounded ${outline}`}><Wordmark /></Link>

        <nav className="hidden min-[1160px]:block" aria-label="Navigation principale" data-testid="nav-desktop">
          <ul className="flex items-center">
            {items.map((item, i) => <li key={item.href} className={`group relative items-center ${item.href === "/" ? "hidden min-[1340px]:flex" : "flex"} ${i > 1 ? "before:h-5 before:w-px before:bg-mbl-gold/70 before:content-['']" : i ? "min-[1340px]:before:h-5 min-[1340px]:before:w-px min-[1340px]:before:bg-mbl-gold/70 min-[1340px]:before:content-['']" : ""}`}>
              <Link href={item.href} aria-current={location === item.href ? "page" : undefined} data-testid={`link-nav-${testId(item.href)}`}
                className={`mx-2 inline-flex h-10 min-[1340px]:mx-3.5 items-center whitespace-nowrap border-b-2 font-serif text-[1.08rem] font-semibold text-mbl-ink transition-colors hover:border-mbl-gold ${outline} ${active(item.href) ? "border-mbl-gold" : "border-transparent"}`}>{item.label}</Link>
              {!!item.children?.length && <div className="invisible absolute left-0 top-full pt-3 opacity-0 transition-opacity duration-150 group-focus-within:visible group-focus-within:opacity-100 group-hover:visible group-hover:opacity-100">
                <ul className="min-w-[17rem] rounded-lg border border-mbl-line bg-mbl-ivory p-2 shadow-md shadow-stone-900/5">
                  {item.children.map(child => <li key={child.href}><Link href={child.href} aria-current={location === child.href ? "page" : undefined} className={`block rounded px-3 py-2 text-sm text-mbl-ink hover:bg-mbl-sand ${outline}`}>{child.label}</Link></li>)}
                </ul>
              </div>}
            </li>)}
          </ul>
        </nav>

        <div className="ml-auto flex shrink-0 items-center gap-2 min-[1160px]:ml-0">
          <Link href={followHref} aria-label="Suivre ma demande" title="Suivre ma demande" data-testid="link-nav-follow" className={`hidden h-11 w-11 place-items-center rounded-md text-mbl-ink hover:bg-mbl-sand sm:grid ${outline}`}><MessageSquareText className="h-5 w-5" strokeWidth={1.5} aria-hidden /></Link>
          <Link href={account.href} aria-label={account.label} title={account.label} data-testid={user ? "button-account" : "button-login"} className={`hidden h-11 w-11 place-items-center rounded-md text-mbl-ink hover:bg-mbl-sand sm:grid ${outline}`}><UserRound className="h-5 w-5" strokeWidth={1.5} aria-hidden /></Link>
          <Link href={rentalHref()} data-testid="button-reserve-nav" className={`hidden h-11 items-center rounded-md bg-mbl-button px-6 font-serif text-[1.08rem] font-semibold text-white hover:bg-mbl-button-dark sm:inline-flex ${outline}`}>Réserver</Link>
          <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger asChild className="min-[1160px]:hidden">
              <Button variant="ghost" aria-label="Ouvrir le menu" className="h-11 w-11 shrink-0 text-mbl-ink" data-testid="button-mobile-menu"><Menu className="!h-6 !w-6" strokeWidth={1.5} aria-hidden /></Button>
            </SheetTrigger>
            <SheetContent side="right" className="w-full max-w-[24rem] overflow-y-auto overscroll-contain bg-mbl-ivory px-5 pb-8 pt-12">
              <SheetTitle className="font-serif text-2xl font-semibold text-mbl-ink">Menu</SheetTitle>
              <SheetDescription className="sr-only">Parcourir le site ou accéder à votre compte.</SheetDescription>
              <nav aria-label="Navigation principale" className="mt-4 divide-y divide-mbl-line border-y border-mbl-line">
                {items.map(item => <div key={item.href} className="py-1">
                  <Link href={item.href} onClick={() => setOpen(false)} aria-current={location === item.href ? "page" : undefined} data-testid={`link-mobile-${testId(item.href)}`}
                    className={`flex min-h-11 items-center font-serif text-xl font-semibold text-mbl-ink ${active(item.href) ? "underline decoration-mbl-gold decoration-2 underline-offset-8" : ""}`}>{item.label}</Link>
                  {!!item.children?.length && <details className="pb-2"><summary className="cursor-pointer py-2 text-sm text-mbl-body">{item.href === "/formations" ? "Toutes les formations" : "Tous les espaces"}</summary>
                    <ul>{item.children.map(child => <li key={child.href}><Link href={child.href} onClick={() => setOpen(false)} className="flex min-h-11 items-center pl-3 text-sm text-mbl-ink">{child.label}</Link></li>)}</ul></details>}
                </div>)}
              </nav>
              <div className="mt-4 grid gap-1">
                {menu?.models && <Link href={MODELES_PATH} onClick={() => setOpen(false)} data-testid="link-mobile-modeles" className="flex min-h-11 items-center gap-2.5 text-sm font-semibold text-mbl-ink"><Sparkles className="h-4 w-4 text-mbl-gold-dark" aria-hidden />Devenir modèle</Link>}
                <Link href={followHref} onClick={() => setOpen(false)} data-testid="link-mobile-follow" className="flex min-h-11 items-center gap-2.5 text-sm font-semibold text-mbl-ink"><MessageSquareText className="h-4 w-4 text-mbl-gold-dark" aria-hidden />Suivre ma demande</Link>
                <Link href={account.href} onClick={() => setOpen(false)} className="flex min-h-11 items-center gap-2.5 text-sm font-semibold text-mbl-ink"><UserRound className="h-4 w-4 text-mbl-gold-dark" aria-hidden />{account.label}</Link>
                <Link href={rentalHref()} onClick={() => setOpen(false)} data-testid="button-reserve-mobile" className="mt-2 inline-flex min-h-12 items-center justify-center rounded-md bg-mbl-button font-serif text-lg font-semibold text-white">Réserver</Link>
              </div>
            </SheetContent>
          </Sheet>
        </div>
      </div>
    </header>
  );
}
