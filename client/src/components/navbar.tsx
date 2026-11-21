import { Link, useLocation } from "wouter";
import { rentalHref } from "@shared/agenda";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import { Menu, User } from "lucide-react";
import { useState, useEffect } from "react";
import { useAuth } from "@/lib/auth";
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

export function Navbar() {
  const [location] = useLocation();
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const { user } = useAuth();

  useEffect(() => {
    const handleScroll = () => setScrolled(window.scrollY > 20);
    window.addEventListener("scroll", handleScroll);
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  const isHome = location === "/";
  const showTransparent = isHome && !scrolled;

  return (
    <header
      className={`fixed top-0 z-50 w-full transition-all duration-500 ${
        showTransparent
          ? "bg-transparent"
          : "bg-white/95 backdrop-blur-md shadow-sm"
      }`}
      data-testid="navbar"
    >
      <div className="mx-auto flex h-20 max-w-7xl items-center justify-between gap-4 px-6 sm:px-8 lg:px-10">
        <Link href="/" data-testid="link-home-logo">
          <img
            src={logoMbl}
            alt="Maison Beauxlieux"
            className="h-16 w-auto object-contain rounded-lg"
            width={503}
            height={283}
          />
        </Link>

        <nav className="hidden items-center gap-1 xl:flex" data-testid="nav-desktop">
          {navLinks.map((link) => (
            <Link key={link.href} href={link.href}>
              <span
                className={`px-4 py-2 text-[13px] font-medium uppercase tracking-[0.15em] transition-colors duration-300 ${
                  showTransparent
                    ? location === link.href
                      ? "text-white"
                      : "text-white/80 hover:text-white"
                    : location === link.href
                      ? "text-primary"
                      : "text-[#666] hover:text-[#2c2c2c]"
                }`}
                data-testid={`link-nav-${link.href.replace("/", "") || "home"}`}
              >
                {link.label}
              </span>
            </Link>
          ))}
        </nav>

        <div className="hidden shrink-0 items-center gap-2 xl:flex">
          <Link href="/mon-compte?vue=messages" className="text-xs font-medium underline">Suivi</Link>
          {user ? (
            <Link href={user.role === "admin" ? "/admin" : "/mon-compte"}>
              <Button
                variant={showTransparent ? "outline" : "outline"}
                size="sm"
                className={`text-xs uppercase tracking-widest ${
                  showTransparent
                    ? "border-white/50 text-white no-default-hover-elevate hover:bg-white/10"
                    : ""
                }`}
                data-testid="button-account"
              >
                <User className="mr-1.5 h-3.5 w-3.5" />
                {user.firstName}
              </Button>
            </Link>
          ) : (
            <Link href="/connexion">
              <Button
                variant="outline"
                size="sm"
                className={`text-xs uppercase tracking-widest ${
                  showTransparent
                    ? "border-white/50 text-white no-default-hover-elevate hover:bg-white/10"
                    : ""
                }`}
                data-testid="button-login"
              >
                Connexion
              </Button>
            </Link>
          )}
          <Link href={rentalHref()}>
            <Button
              size="sm"
              className={`text-xs uppercase tracking-widest ${
                showTransparent
                  ? "bg-white text-[#2c2c2c] no-default-hover-elevate hover:bg-white/90"
                  : ""
              }`}
              data-testid="button-reserve-nav"
            >
              Demander un créneau
            </Button>
          </Link>
        </div>

        <Sheet open={open} onOpenChange={setOpen}>
          <SheetTrigger asChild className="xl:hidden">
            <Button
              size="icon"
              variant="ghost"
              className={showTransparent ? "text-white no-default-hover-elevate hover:bg-white/10" : ""}
              data-testid="button-mobile-menu"
            >
              <Menu className="h-5 w-5" />
            </Button>
          </SheetTrigger>
          <SheetContent side="right" className="w-80 bg-white pt-16">
            <nav className="flex flex-col gap-1">
              {navLinks.map((link) => (
                <Link key={link.href} href={link.href} onClick={() => setOpen(false)}>
                  <span
                    className={`block px-5 py-3 text-sm font-medium uppercase tracking-widest transition-colors ${
                      location === link.href
                        ? "text-primary"
                        : "text-[#666] hover:text-[#2c2c2c]"
                    }`}
                    data-testid={`link-mobile-${link.href.replace("/", "") || "home"}`}
                  >
                    {link.label}
                  </span>
                </Link>
              ))}
              <div className="my-4 mx-5 border-t border-[#eee]" />
              {user ? (
                <Link href={user.role === "admin" ? "/admin" : "/mon-compte"} onClick={() => setOpen(false)}>
                  <span className="block px-5 py-3 text-sm font-medium uppercase tracking-widest text-[#666]">
                    Mon compte
                  </span>
                </Link>
              ) : (
                <Link href="/connexion" onClick={() => setOpen(false)}>
                  <span className="block px-5 py-3 text-sm font-medium uppercase tracking-widest text-[#666]">
                    Connexion
                  </span>
                </Link>
              )}
              <div className="px-5 pt-3">
                <Link href={rentalHref()} onClick={() => setOpen(false)}>
                  <Button className="w-full uppercase tracking-widest text-xs" data-testid="button-reserve-mobile">
                    Demander un créneau
                  </Button>
                </Link>
              </div>
              <Link href="/mon-compte?vue=messages" onClick={() => setOpen(false)}>
                <span className="block px-5 py-3 text-sm font-medium uppercase tracking-widest text-[#666]">Suivre ma demande</span>
              </Link>
            </nav>
          </SheetContent>
        </Sheet>
      </div>
    </header>
  );
}
