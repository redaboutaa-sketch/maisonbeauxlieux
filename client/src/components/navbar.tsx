import { Link, useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import { Menu, X, User } from "lucide-react";
import { useState } from "react";
import { useAuth } from "@/lib/auth";

const navLinks = [
  { href: "/", label: "Accueil" },
  { href: "/espaces", label: "Nos espaces" },
  { href: "/formations", label: "Formations" },
  { href: "/tarifs", label: "Tarifs" },
  { href: "/a-propos", label: "À propos" },
  { href: "/contact", label: "Contact" },
];

export function Navbar() {
  const [location] = useLocation();
  const [open, setOpen] = useState(false);
  const { user } = useAuth();

  return (
    <header className="sticky top-0 z-50 w-full border-b bg-background/80 backdrop-blur-md" data-testid="navbar">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <Link href="/" data-testid="link-home-logo">
          <span className="font-serif text-xl font-bold tracking-tight text-foreground">
            Maison <span className="text-primary">Nass</span>
          </span>
        </Link>

        <nav className="hidden items-center gap-1 lg:flex" data-testid="nav-desktop">
          {navLinks.map((link) => (
            <Link key={link.href} href={link.href}>
              <span
                className={`px-3 py-2 text-sm font-medium rounded-md transition-colors ${
                  location === link.href
                    ? "text-primary"
                    : "text-muted-foreground"
                }`}
                data-testid={`link-nav-${link.href.replace("/", "") || "home"}`}
              >
                {link.label}
              </span>
            </Link>
          ))}
        </nav>

        <div className="hidden items-center gap-2 lg:flex">
          {user ? (
            <Link href={user.role === "admin" ? "/admin" : "/mon-compte"}>
              <Button variant="outline" size="sm" data-testid="button-account">
                <User className="mr-1.5 h-4 w-4" />
                {user.firstName}
              </Button>
            </Link>
          ) : (
            <Link href="/connexion">
              <Button variant="outline" size="sm" data-testid="button-login">
                Connexion
              </Button>
            </Link>
          )}
          <Link href="/reservation">
            <Button size="sm" data-testid="button-reserve-nav">
              Réserver
            </Button>
          </Link>
        </div>

        <Sheet open={open} onOpenChange={setOpen}>
          <SheetTrigger asChild className="lg:hidden">
            <Button size="icon" variant="ghost" data-testid="button-mobile-menu">
              <Menu className="h-5 w-5" />
            </Button>
          </SheetTrigger>
          <SheetContent side="right" className="w-72 pt-12">
            <nav className="flex flex-col gap-1">
              {navLinks.map((link) => (
                <Link key={link.href} href={link.href} onClick={() => setOpen(false)}>
                  <span
                    className={`block px-4 py-2.5 text-sm font-medium rounded-md ${
                      location === link.href
                        ? "bg-primary/10 text-primary"
                        : "text-muted-foreground"
                    }`}
                    data-testid={`link-mobile-${link.href.replace("/", "") || "home"}`}
                  >
                    {link.label}
                  </span>
                </Link>
              ))}
              <div className="my-3 border-t" />
              {user ? (
                <Link href={user.role === "admin" ? "/admin" : "/mon-compte"} onClick={() => setOpen(false)}>
                  <span className="block px-4 py-2.5 text-sm font-medium text-muted-foreground">
                    Mon compte
                  </span>
                </Link>
              ) : (
                <Link href="/connexion" onClick={() => setOpen(false)}>
                  <span className="block px-4 py-2.5 text-sm font-medium text-muted-foreground">
                    Connexion
                  </span>
                </Link>
              )}
              <div className="px-4 pt-2">
                <Link href="/reservation" onClick={() => setOpen(false)}>
                  <Button className="w-full" data-testid="button-reserve-mobile">
                    Réserver
                  </Button>
                </Link>
              </div>
            </nav>
          </SheetContent>
        </Sheet>
      </div>
    </header>
  );
}
