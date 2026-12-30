import { useState, type ReactNode } from "react";
import { Link } from "wouter";
import { Building2, CalendarDays, Clock, ChartNoAxesColumn, CreditCard, GraduationCap, Inbox, KeyRound, LogOut, Menu, MoreHorizontal, UserRound, Users } from "lucide-react";
import { roleLabels, useUrlState, type Permissions } from "./api";
import "./planning.css";

export type Section = "planning" | "demandes" | "commercial" | "reservations" | "paiements" | "packs" | "formations" | "espaces" | "clients" | "plus";
export const legacyTabs: Record<Section, [string, string][]> = {
  planning: [], demandes: [], paiements: [], packs: [],
  commercial: [["prospects", "Prospects à suivre"], ["chiffres", "Tableau de bord"], ["heures", "Heures offertes"]],
  reservations: [["bookings", "Anciennes réservations"], ["cancellations", "Annulations (ancien système)"], ["planning", "Historique des forfaits"]],
  formations: [["sessions", "Sessions"], ["modeles", "Modèles"], ["elearning", "E-learning"], ["trainings", "Catalogue des formations"]],
  espaces: [["spaces", "Fiches des espaces"]],
  clients: [["users", "Comptes clients"], ["messages", "Anciens messages"], ["documents", "Documents"], ["signatures", "Signatures"]],
  plus: [["equipe", "Équipe et accès"], ["contenu", "Contenu du site"], ["reviews", "Avis"], ["indicators", "Indicateurs"], ["visibilite", "Visibilité et référencement"], ["overview", "Ancien tableau de bord"]],
};

export function useSection(): { section: Section; sub: string | null } {
  const url = useUrlState();
  const raw = url.get("section") as Section | null;
  return { section: raw && raw in legacyTabs ? raw : "planning", sub: url.get("sous") };
}

export function AdminShell({ permissions, admin, todo, name, onLogout, children }: {
  permissions: Permissions; admin: boolean; todo?: number; name: string; onLogout: () => void; children: ReactNode;
}) {
  const url = useUrlState();
  const { section } = useSection();
  const [menu, setMenu] = useState(false);
  const items: { id: Section; label: string; icon: typeof Inbox; show: boolean; badge?: number }[] = [
    { id: "planning", label: "Planning", icon: CalendarDays, show: permissions.board },
    { id: "demandes", label: "Demandes", icon: Inbox, show: true, badge: todo },
    { id: "commercial", label: "Suivi commercial", icon: ChartNoAxesColumn, show: permissions.board },
    { id: "reservations", label: "Réservations", icon: KeyRound, show: permissions.board },
    { id: "paiements", label: "Paiements", icon: CreditCard, show: permissions.amounts && ["direction", "planning"].includes(permissions.role) },
    { id: "packs", label: "Packs d’heures", icon: Clock, show: permissions.amounts && ["direction", "planning"].includes(permissions.role) },
    { id: "formations", label: "Formations", icon: GraduationCap, show: admin || permissions.rules },
    { id: "espaces", label: "Espaces", icon: Building2, show: admin || permissions.rules },
    { id: "clients", label: "Clients", icon: Users, show: admin },
    { id: "plus", label: "Plus", icon: MoreHorizontal, show: admin },
  ];
  const go = (id: Section) => { setMenu(false); url.set({ section: id === "planning" ? null : id, sous: null, fiche: null, filtre: null, q: null, page: null, type: null, periode: null }); };
  return <div className="pl">
    <div className="pl-layout">
      <nav className="pl-nav" aria-label="Administration" data-open={menu ? "true" : undefined}>
        <p className="pl-nav-title">Maison Beaux Lieux</p>
        <ul className="space-y-0.5">{items.filter(i => i.show).map(i => <li key={i.id}>
          <a href={`/admin${i.id === "planning" ? "" : `?section=${i.id}`}`} aria-current={section === i.id ? "page" : undefined}
            onClick={e => { e.preventDefault(); go(i.id); }}>
            <i.icon aria-hidden className="h-4 w-4" />{i.label}{i.badge ? <span className="ml-auto rounded-full bg-white/20 px-2 text-xs" aria-label={`${i.badge} à traiter`}>{i.badge}</span> : null}
          </a>
          {section === i.id && legacyTabs[i.id].length > 0 && <ul className="mt-0.5 space-y-0.5">{legacyTabs[i.id]
            .filter(([k]) => admin || (i.id === "formations" && ["sessions", "modeles", "elearning"].includes(k)) || (i.id === "commercial" && (k === "prospects" || permissions.role === "planning")) || (i.id === "plus" && k === "equipe"))
            .map(([k, v]) => <li key={k}><button type="button" className="pl-sub" aria-current={url.get("sous") === k ? "page" : undefined}
              onClick={() => url.set({ sous: k, fiche: null })}>{v}</button></li>)}</ul>}
        </li>)}</ul>
        <div className="mt-6 space-y-0.5 border-t border-white/15 pt-3 text-sm">
          <p className="px-3 pb-1 text-xs opacity-80">{name} · {roleLabels[permissions.role]}</p>
          <Link href="/mon-compte" className="flex items-center gap-2 rounded-lg px-3 py-2 hover:bg-white/10"><UserRound aria-hidden className="h-4 w-4" />Mon compte</Link>
          <button type="button" onClick={onLogout}><LogOut aria-hidden className="h-4 w-4" />Déconnexion</button>
        </div>
      </nav>
      <main className="pl-main" id="contenu">
        <button type="button" className="pl-btn pl-menu-toggle mb-3" aria-expanded={menu} onClick={() => setMenu(!menu)}><Menu aria-hidden className="h-4 w-4" />Menu</button>
        {children}
      </main>
    </div>
  </div>;
}
