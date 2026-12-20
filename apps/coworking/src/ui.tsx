import { useEffect, useRef, type ReactNode } from "react";
import { Link, useLocation } from "wouter";
import { AlertCircle, Armchair, CalendarDays, CheckCircle2, ChevronLeft, Coffee, Droplets, Heart, Home, Info, LayoutGrid, ShowerHead, Sparkles, Tag, User, Wifi, X } from "lucide-react";
import { ApiError, asset, type Space } from "./api";
import { euro, formulaNames, unitNames, useFavorites, useMe, useOnline } from "./lib";
import { optimizedImageSource } from "@shared/images";

/** Logo officiel (docs/MBLlogo.jpg recadré sur ses marges blanches, sans retouche), intégré au bundle (web et natif) :
 *  toujours local, jamais chargé depuis le serveur. Ressource unique pour tous les emplacements ; le nom du fichier
 *  change à chaque nouveau logo, car /coworking-assets/ est servi en cache immuable. */
export const LOGO = "/coworking-assets/logo-officiel-maison-beaux-lieux.jpg";
export const LOGO_SIZE = { width: 982, height: 792 } as const;
export const LOGO_ALT = "Maison Beauxlieux";
export const icon = { size: 22, strokeWidth: 1.5 } as const;

export function Logo({ height = 64 }: { height?: number }) {
  return <img className="brand-logo" src={LOGO} alt={LOGO_ALT} {...LOGO_SIZE} style={{ height, width: "auto" }} />;
}
export const photo = (space: Pick<Space, "image">) => asset(optimizedImageSource(space.image));

const tabs = [
  { href: "/", label: "Accueil", Icon: Home },
  { href: "/reservations", label: "Réservations", Icon: CalendarDays },
  { href: "/espaces", label: "Espaces", Icon: LayoutGrid },
  { href: "/forfaits", label: "Forfaits", Icon: Tag },
  { href: "/compte", label: "Compte", Icon: User },
];
const activeTab = (loc: string) => tabs.slice(1).find(t => loc === t.href || loc.startsWith(`${t.href}/`))?.href ?? (loc === "/" || loc.startsWith("/recherche") ? "/" : null);

export function Shell({ children, flush = false }: { children: ReactNode; flush?: boolean }) {
  const [loc] = useLocation();
  const online = useOnline();
  const me = useMe();
  const unreachable = me.error instanceof ApiError && me.error.status === 0;
  const current = activeTab(loc);
  return <div className="app">
    <a className="skip" href="#contenu">Aller au contenu</a>
    {(!online || unreachable) && <div className="offline" role="status">Hors connexion : les disponibilités et l’envoi d’une demande nécessitent une connexion.</div>}
    <header className="deskbar"><div className="in">
      <Link href="/" aria-label="Accueil Maison Beaux Lieux"><Logo height={54} /></Link>
      <nav aria-label="Navigation principale"><ul>{tabs.map(({ href, label, Icon }) =>
        <li key={href}><Link href={href} aria-current={current === href ? "page" : undefined}><Icon {...icon} aria-hidden />{label}</Link></li>)}</ul></nav>
    </div></header>
    <main id="contenu" className={`main${flush ? " flush" : ""}`} tabIndex={-1}>{children}</main>
    <nav className="nav" aria-label="Navigation principale"><ul>{tabs.map(({ href, label, Icon }) =>
      <li key={href}><Link href={href} aria-current={current === href ? "page" : undefined}><Icon {...icon} aria-hidden />{label}</Link></li>)}</ul></nav>
  </div>;
}

export function PageHead({ title, back }: { title: string; back?: string | true }) {
  return <div className="pagehead">
    {back && <BackButton to={back === true ? undefined : back} />}
    <h1 className="h1">{title}</h1>
  </div>;
}
export function BackButton({ to, onPhoto = false }: { to?: string; onPhoto?: boolean }) {
  const [, navigate] = useLocation();
  return <button type="button" className={`icon-btn${onPhoto ? " on-photo" : ""}`} aria-label="Retour"
    onClick={() => (window.history.length > 1 && !to ? window.history.back() : navigate(to ?? "/"))}><ChevronLeft {...icon} /></button>;
}

export function FavoriteButton({ space, className = "fav" }: { space: Pick<Space, "id" | "name">; className?: string }) {
  const fav = useFavorites();
  const on = fav.ids.includes(space.id);
  return <button type="button" className={className} aria-pressed={on} onClick={e => { e.preventDefault(); fav.toggle(space.id); }}
    aria-label={on ? `Retirer ${space.name} des favoris` : `Ajouter ${space.name} aux favoris${fav.logged ? "" : " (sur cet appareil)"}`}
    title={fav.logged ? undefined : "Favori enregistré sur cet appareil. Connectez-vous pour le retrouver partout."}>
    <Heart {...icon} aria-hidden />
  </button>;
}

export function cheapest(space: Space) {
  const priced = space.formats.filter(f => f.price != null).sort((a, b) => Number(a.price) - Number(b.price));
  return priced[0] ?? null;
}
export function SpaceCard({ space, price, note, href }: { space: Space; price?: { value: string | null; formula: string; taxes?: "HT" | "TTC" } | null; note?: ReactNode; href?: string }) {
  // Tarif unitaire servi par le catalogue (HT ou TTC selon le régime) ; sans précision, « à partir de » le moins cher.
  const shown = price ? { ...price, taxes: price.taxes ?? "TTC" as const } : (cheapest(space) ? { value: cheapest(space)!.price, formula: cheapest(space)!.formula, taxes: cheapest(space)!.taxes ?? "TTC" } : null);
  const perSeat = Boolean(space.seats) && shown?.formula === "hour";
  return <article className="card">
    <FavoriteButton space={space} />
    <Link href={href ?? `/espaces/${space.slug}`} className="cover">
      <img className="photo" src={photo(space)} alt="" loading="lazy" />
      <div className="body">
        <h3>{space.name.replace(/^Espace\s+/i, "")}</h3>
        <span className="meta" title={space.uses.join(", ")}>{space.surface} m² · {space.uses.slice(0, 2).join(", ") || "Soins et bien-être"}</span>
        {note}
        <span className="price">{shown?.value != null ? <><strong>{euro(shown.value)} {shown.taxes}</strong> / {unitNames[shown.formula]}{perSeat ? " / poste" : ""}</> : <span className="muted">Tarif à confirmer par l’équipe</span>}</span>
      </div>
    </Link>
  </article>;
}

const equipmentIcon = (label: string) => {
  const l = label.toLowerCase();
  if (l.includes("wifi") || l.includes("wi-fi")) return Wifi;
  if (l.includes("eau")) return Droplets;
  if (l.includes("head spa")) return ShowerHead;
  if (l.includes("fauteuil")) return Armchair;
  if (l.includes("kitchenette") || l.includes("café")) return Coffee;
  return Sparkles;
};
const equipmentShort = (label: string) => label.replace(/^Connexion\s+/i, "").replace(/WiFi haut débit/i, "Wi-Fi").replace(/^Accès\s+/i, "").replace(/Postes de travail onglerie/i, "Onglerie");
export function Equipment({ items }: { items: string[] }) {
  return <ul className="equip" aria-label="Équipements">{items.slice(0, 8).map(label => {
    const Icon = equipmentIcon(label);
    return <li key={label}><Icon size={26} strokeWidth={1.4} aria-hidden /><span>{equipmentShort(label)}</span></li>;
  })}</ul>;
}

export function Notice({ tone = "info", children }: { tone?: "info" | "warn" | "error" | "ok" | "neutral"; children: ReactNode }) {
  const Icon = tone === "error" || tone === "warn" ? AlertCircle : tone === "ok" ? CheckCircle2 : Info;
  return <div className={`notice ${tone}`} role={tone === "error" ? "alert" : "status"}><Icon size={20} strokeWidth={1.6} aria-hidden /><div>{children}</div></div>;
}
export function ErrorBox({ error, retry }: { error: unknown; retry?: () => void }) {
  if (!error) return null;
  return <Notice tone="error"><p style={{ margin: 0 }}>{error instanceof Error ? error.message : "Une erreur est survenue."}</p>
    {retry && <button type="button" className="btn-text" onClick={retry}>Réessayer</button>}</Notice>;
}
export function Skeleton({ height = 160, count = 1 }: { height?: number; count?: number }) {
  return <>{Array.from({ length: count }, (_, i) => <div key={i} className="skeleton" style={{ height }} aria-hidden />)}<span className="sr-only" role="status">Chargement…</span></>;
}

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>("button, [href], input, select")?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "Tab" && ref.current) {
        const f = Array.from(ref.current.querySelectorAll<HTMLElement>("button:not(:disabled), [href], input, select, textarea"));
        if (!f.length) return;
        if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
        else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
      }
    };
    document.addEventListener("keydown", key);
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", key); document.body.style.overflow = ""; previous?.focus(); };
  }, [onClose]);
  return <div className="overlay" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
    <div className="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title" ref={ref}>
      <div className="modal-head"><h2 id="modal-title" className="h2">{title}</h2>
        <button type="button" className="icon-btn" aria-label="Fermer" onClick={onClose}><X {...icon} /></button></div>
      {children}
    </div>
  </div>;
}

export const statusInfo = (status: string, end?: string | null): { label: string; tone: "ok" | "wait" | "bad" | "info" | "neutral"; help: string } => {
  const past = end ? Date.parse(end) < Date.now() : false;
  switch (status) {
    case "received": return { label: "Demande envoyée", tone: "wait", help: "En attente de confirmation par l’équipe. Le créneau n’est pas encore réservé." };
    case "review": return { label: "En étude", tone: "wait", help: "L’équipe étudie votre demande. Le créneau n’est pas encore réservé." };
    case "proposed": return { label: "Créneau proposé", tone: "info", help: "L’équipe vous propose un créneau : votre réponse est attendue." };
    case "payment": return { label: "Paiement attendu", tone: "info", help: "Demande acceptée : le créneau vous est réservé temporairement, la réservation est confirmée dès réception du paiement." };
    case "confirmed": return past ? { label: "Passée", tone: "neutral", help: "Réservation passée." } : { label: "Confirmée", tone: "ok", help: "Réservation confirmée par l’équipe." };
    case "completed": return { label: "Passée", tone: "neutral", help: "Réservation terminée." };
    case "refused": return { label: "Refusée", tone: "bad", help: "L’équipe n’a pas pu accepter cette demande." };
    case "cancelled": return { label: "Annulée", tone: "bad", help: "Réservation ou demande annulée." };
    default: return { label: status, tone: "neutral", help: "" };
  }
};
export function StatusBadge({ status, end }: { status: string; end?: string | null }) {
  const s = statusInfo(status, end);
  return <span className={`badge ${s.tone}`}>{s.label}</span>;
}
export { formulaNames };

/** Session illisible (hors connexion, service indisponible) : erreur explicite plutôt qu'une invitation trompeuse à se connecter. */
export function SessionError({ title, error, retry }: { title: string; error: unknown; retry: () => void }) {
  return <Shell><PageHead title={title} /><ErrorBox error={error} retry={retry} /></Shell>;
}
