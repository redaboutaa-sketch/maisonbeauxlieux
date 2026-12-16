import { Link, useLocation } from "wouter";
import { rentalHref } from "@shared/agenda";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Menu, MessageSquareText, UserRound } from "lucide-react";
import { useState, useEffect } from "react";
import { useAuth } from "@/lib/auth";
import { useSiteContent } from "@/lib/site-content";
import { LAUNCH_OFFER_KEY, launchOfferHidden } from "@shared/tarif";
import logoMbl from "@assets/image_1776263779059.png";

const navLinks = [
  { href: "/", label: "Accueil" },
  { href: "/espaces", label: "Espaces Coworking" },
  { href: "/formations", label: "Formations" },
  { href: "/calendrier", label: "Calendrier" },
  { href: "/tarifs", label: "Tarifs" },
  { href: "/offre-lancement", label: "Offre de lancement" },
  { href: "/a-propos", label: "À propos" },
  { href: "/contact", label: "Contact" },
];
const followHref = "/mon-compte?vue=messages";
const navType = "font-sans text-[11px] font-semibold uppercase tracking-[.075em]";

export function Navbar() {
  const [location] = useLocation();
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const { user } = useAuth();
  const { c } = useSiteContent();
  const links = launchOfferHidden(c(LAUNCH_OFFER_KEY.section, LAUNCH_OFFER_KEY.key, "visible")) ? navLinks.filter(l => l.href !== "/offre-lancement") : navLinks;

  useEffect(() => {
    const handleScroll = () => setScrolled(window.scrollY > 20);
    handleScroll();
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  const isHome = location === "/";
  // Refonte premium : le hero de l’accueil est clair (fond ivoire), la barre reste opaque partout.
  const showTransparent = false && isHome && !scrolled;
  const account = { href: user ? user.role === "admin" ? "/admin" : "/mon-compte" : "/connexion", label: user ? user.role === "admin" ? "Administration" : "Mon compte" : "Connexion" };
  const quiet = showTransparent
    ? "text-white hover:bg-white/15"
    : "text-[#493831] hover:bg-[#f4ece4]";
  const accountStyle = showTransparent
    ? "[--button-outline:rgba(255,255,255,.6)] bg-transparent text-white hover:bg-white/15"
    : "[--button-outline:#e3d7cc] bg-transparent text-[#493831] hover:bg-[#f4ece4]";
  const primary = showTransparent
    ? "border-transparent bg-[#fffaf5] text-[#423027] hover:bg-white"
    : "border-transparent bg-mbl-gold text-white hover:bg-mbl-gold-dark";

  return (
    <header
      className={`fixed inset-x-0 top-0 z-50 transition-colors duration-300 ${
        showTransparent
          ? "bg-gradient-to-b from-[#2b1f19]/80 to-[#2b1f19]/5"
          : "border-b border-[#e8ddd2] bg-[#fffdf9]/95 shadow-sm backdrop-blur-md"
      }`}
      data-testid="navbar"
    >
      <div className="mx-auto flex h-20 max-w-[94rem] items-center justify-between gap-2 px-4 sm:gap-3 sm:px-6">
        <Link href="/" data-testid="link-home-logo" className="shrink-0 rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c4997b]">
          <img
            src={logoMbl}
            alt="Maison Beaux Lieux"
            className="h-14 w-auto rounded-lg object-contain min-[1440px]:h-12 2xl:h-14"
            width={503}
            height={283}
          />
        </Link>

        <nav className="hidden items-center gap-0.5 min-[1440px]:flex 2xl:gap-1" aria-label="Navigation principale" data-testid="nav-desktop">
          {links.map((link) => (
            <Link
              key={link.href} href={link.href} aria-current={location === link.href ? "page" : undefined}
              className={`${navType} inline-flex min-h-10 items-center whitespace-nowrap rounded-md px-2 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c4997b] ${quiet} ${
                location === link.href ? (showTransparent ? "bg-white/15" : "bg-[#f4e9df] text-[#784735]") : ""
              }`}
              data-testid={`link-nav-${link.href.replace("/", "") || "home"}`}
            >
              {link.label}
            </Link>
          ))}
        </nav>

        <div className="ml-auto flex shrink-0 items-center gap-1.5 min-[1440px]:ml-0">
          <Button asChild variant="ghost" className={`${navType} hidden h-10 gap-1.5 px-2.5 no-default-hover-elevate sm:inline-flex ${quiet}`}>
            <Link href={followHref} data-testid="link-nav-follow"><MessageSquareText aria-hidden="true" /> Suivre ma demande</Link>
          </Button>
          <Button asChild variant="outline" className={`${navType} hidden h-10 px-2.5 no-default-hover-elevate lg:inline-flex ${accountStyle}`}>
            <Link href={account.href} data-testid={user ? "button-account" : "button-login"}>{account.label}</Link>
          </Button>
          <Button asChild className={`${navType} hidden h-10 px-3 no-default-hover-elevate lg:inline-flex ${primary}`}>
            <Link href={rentalHref()} data-testid="button-reserve-nav">Demander un créneau</Link>
          </Button>
        </div>

        <Sheet open={open} onOpenChange={setOpen}>
          <SheetTrigger asChild className="min-[1440px]:hidden">
            <Button
              variant="ghost"
              aria-label="Ouvrir le menu"
              className={`${navType} h-11 w-11 shrink-0 px-2.5 no-default-hover-elevate md:w-auto ${quiet}`}
              data-testid="button-mobile-menu"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
              <span className="hidden md:inline">Menu</span>
            </Button>
          </SheetTrigger>
          <SheetContent side="right" className="w-full max-w-[23rem] overflow-y-auto overscroll-contain bg-[#fffdf9] px-5 pb-6 pt-12">
            <SheetTitle className="mb-3 font-sans text-sm font-semibold uppercase tracking-[.12em] text-[#493831]">Navigation</SheetTitle>
            <SheetDescription className="sr-only">Parcourir le site ou accéder à votre compte.</SheetDescription>
            <nav aria-label="Navigation principale" className="grid gap-0.5">
              {links.map((link) => (
                <Link key={link.href} href={link.href} onClick={() => setOpen(false)} aria-current={location === link.href ? "page" : undefined}
                  className={`flex min-h-11 items-center rounded-md px-3 text-sm font-semibold transition-colors ${location === link.href ? "bg-[#f4e9df] text-[#784735]" : "text-[#493831] hover:bg-[#f4ece4]"}`}
                  data-testid={`link-mobile-${link.href.replace("/", "") || "home"}`}
                >
                  {link.label}
                </Link>
              ))}
              <div className="mt-2 grid gap-1 border-t border-[#e8ddd2] pt-3">
                <Link href={followHref} onClick={() => setOpen(false)} data-testid="link-mobile-follow" className="flex min-h-11 items-center gap-2.5 rounded-md px-3 text-sm font-semibold text-[#493831] hover:bg-[#f4ece4]"><MessageSquareText className="h-4 w-4 text-[#875442]" aria-hidden="true" />Suivre ma demande</Link>
                <Link href={account.href} onClick={() => setOpen(false)} className="flex min-h-11 items-center gap-2.5 rounded-md px-3 text-sm font-semibold text-[#493831] hover:bg-[#f4ece4]"><UserRound className="h-4 w-4 text-[#875442]" aria-hidden="true" />{account.label}</Link>
                <Button asChild className="mt-2 min-h-11 bg-mbl-gold text-white hover:bg-mbl-gold-dark">
                  <Link href={rentalHref()} onClick={() => setOpen(false)} data-testid="button-reserve-mobile">Demander un créneau</Link>
                </Button>
              </div>
            </nav>
          </SheetContent>
        </Sheet>
      </div>
    </header>
  );
}
