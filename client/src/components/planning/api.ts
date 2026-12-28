import { useCallback } from "react";
import { useLocation, useSearch } from "wouter";
import type { Slot } from "@shared/agenda";

export const T = "/api/team/planning";
export type Role = "direction" | "planning" | "accueil" | "agent";
export type Permissions = {
  role: Role; board: boolean; fullNames: boolean; amounts: boolean; allThreads: boolean;
  confirm: "always" | "catalog" | "never"; propose: boolean; refuse: boolean; moveNow: boolean; proposeMove: boolean; cancelConfirmed: boolean;
  manualPrice: boolean; priceException: boolean; rules: boolean; assign: boolean; take: boolean; createRequest: boolean; retroactive?: boolean; retroManage?: boolean; convert: boolean; attach: boolean;
  legacy: boolean; teamAccess: boolean; siteContent: boolean;
};
export const roleLabels: Record<Role, string> = { direction: "Direction", planning: "Responsable planning", accueil: "Équipe accueil", agent: "Membre (attributions)" };

export type Entry = {
  id: string; kind: "rental" | "training" | "block" | "closure" | "legacy" | "history" | "proposal";
  spaceId: number; start: string; end: string; before: number; after: number; label: string;
  threadId?: string | null; reference?: string | null; sessionId?: string | null; occupationId?: string;
  seats?: number; capacity?: number; dayIndex?: number; dayCount?: number; fullDay?: boolean; provenance?: string; legacyStatus?: string;
  status?: string; proposalKind?: "initial" | "move"; concurrent?: number; blocked?: boolean; conflict?: boolean; note?: string | null; room?: string; day?: string;
};
export type DayState = { date: string; state: "open" | "closed" | "unknown" | "appointment"; ranges: { start: string; end: string }[] };
export type Room = { id: number; name: string; active: boolean; rules: null | { capacity: number | null; before: number | null; after: number | null; lead: number | null; edgeMargins?: boolean; hasOpenings: boolean }; gaps: string[]; days: DayState[] };
export type Board = { now: string; today: string; permissions: Permissions; rooms: Room[]; days: { date: string; hours: number; dst: string | null }[]; entries: Entry[];
  conflicts: { spaceId: number; a: ConflictSide; b: ConflictSide }[] };
export type ConflictSide = { id: string; label: string; start: string; end: string; threadId: string | null };
export type Month = { month: string; start: string; weeks: number; today: string; rooms: { id: number; name: string }[];
  days: { date: string; inMonth: boolean; counts: Record<"rental" | "training" | "block" | "closure" | "legacy" | "proposal", number>; conflicts: number; rooms: { id: number; state: string; busy: number }[] }[] };
export type RequestRow = {
  threadId: string; reference: string; threadKind: string; kind: "rental" | "training" | "interest" | "question"; category: string; subject: string; name: string;
  conversation: string; demande: string | null; createdAt: string; updatedAt: string; assigneeId: number | null; assignee: string | null;
  slot: Slot | null; proposal: (Slot & { spaceId?: number }) | null; spaceId: number | null; label: string | null;
  lastMessage: { author: string | null; excerpt: string; at: string | null } | null; unread: boolean;
};
export type Overview = {
  now: string; today: string; permissions: Permissions;
  kpis: { arrivalsToday: { count: number; byRoom: { spaceId: number; name: string; count: number }[] }; toProcess: { count: number; oldest: string | null };
    waitingClient: { count: number; oldest: string | null };
    retroPending?: { count: number; oldest: string | null };
    nextTraining: null | { sessionId: string; title: string; start: string; room: string | null; location: string; seats: number; capacity: number } };
  todo: RequestRow[]; waiting: RequestRow[]; arrivals: Entry[]; next: Entry[];
  conflicts: { room: string; spaceId: number; a: ConflictSide; b: ConflictSide }[];
  alerts: { id: number; threadId: string | null; reference: string | null; kind: string; message: string; at: string }[];
  missingRules: { spaceId: number; name: string; missing: string[] }[];
};
export type Action = { allowed: boolean; reason?: string } | undefined;
export type FicheEvent = { id: number; field: string; from: string | null; to: string | null; reason: string | null; data: Record<string, unknown> | null; at: string; actor: string | null };
export type Fiche = {
  permissions: Permissions;
  actions: Record<"take" | "confirm" | "propose" | "refuse" | "move" | "moveNow" | "cancel" | "convert" | "attach", Action>;
  thread: { id: string; reference: string; kind: string; category: string; status: string; subject: string; name: string; email: string; phone: string | null;
    assigneeId: number | null; assignee: string | null; createdAt: string; clientLinked: boolean; contextLabel: string | null; spaceName: string | null };
  dossier: null | {
    kind: "rental" | "training" | "interest"; status: string; snapshot: { title: string; price: string | null; duration: string; dateSlots: Slot[]; variant?: string; availability: string; priceHidden?: boolean; tax?: import("@shared/vat").TaxBreakdown; seats?: number; wholeRoom?: boolean };
    proposalQuote: null | { price: string | null; title: string }; current: Slot | null; proposal: (Slot & { spaceId?: number }) | null; spaceId: number | null;
    form: Record<string, string | number | null>; funding: string | null; fundingStatus: string | null; validatedPrice: string | null; validatedReason: string | null;
    trainingId: number | null; sessionId: string | null; session: null | { id: string; slots: Slot[]; location: string; status: string; capacity: number; title: string };
    version: string; events: FicheEvent[]; amountsHidden?: boolean; completedAt?: string | null;
    /** Créneau antérieur à la date actuelle : régularisation proposée aux personnes habilitées (contrôle serveur à chaque opération). */
    retro?: null | { past: boolean; enabled: boolean; allowed: boolean; ended: boolean; actions: ("confirm" | "move" | "complete" | "forfait" | "cancel" | "close")[]; reason: string | null; canOverrideConflict: boolean };
    proposalDeadlines?: { issuedAt: string; remindAt: string; expiresAt: string } | null;
    /** Règles appliquées au créneau demandé (demande à traiter) : la confirmation exige des règles complètes. */
    rules?: { state: "checked" | "incomplete" | "appointment" | "outside" | "lead" | "step" | "past" | "unknown"; gaps: string[]; derogation: boolean } | null;
    /** Forfait : réservation rattachée et forfaits du client proposables à la confirmation (planning, direction). */
    forfait?: null | {
      use: null | { bookingId?: number; minutes: number; status: string; startsAt?: string; balance?: { remainingMinutes: number; availableMinutes: number } | null };
      options: { bookingId: number; type: string; remainingMinutes: number; availableMinutes: number; validity: { status: string; validUntil?: string }; spaceId?: number | null; spaceLocked?: boolean }[];
    };
  };
  documents: { id: number; name: string; type: string; createdAt: string }[];
  alerts: { id: number; kind: string; message: string; at: string }[];
};

/** État de la vue dans l'URL (retour navigateur, lien profond). push = nouvelle entrée d'historique. */
export function useUrlState() {
  const search = useSearch();
  const [location, navigate] = useLocation();
  const params = new URLSearchParams(search);
  const set = useCallback((patch: Record<string, string | null | undefined>, push = true) => {
    const next = new URLSearchParams(window.location.search);
    for (const [key, value] of Object.entries(patch)) value ? next.set(key, value) : next.delete(key);
    const query = next.toString();
    navigate(`${location}${query ? `?${query}` : ""}`, { replace: !push });
  }, [location, navigate]);
  return { params, get: (key: string) => params.get(key), set };
}

export const paris = (iso: string, opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", ...opts }).format(new Date(iso));
export const hhmm = (iso: string) => paris(iso, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
export const dayLabel = (day: string) => new Intl.DateTimeFormat("fr-FR", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" }).format(new Date(`${day}T12:00:00Z`));
export { shortSpaceName as roomShort } from "@shared/agenda";
export const longDay = (day: string) => new Intl.DateTimeFormat("fr-FR", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" }).format(new Date(`${day}T12:00:00Z`));
export const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
export const mondayOf = (day: string) => addDays(day, -((new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7));
export const dayOf = (iso: string) => paris(iso, { year: "numeric", month: "2-digit", day: "2-digit" }).split("/").reverse().join("-");
export const age = (iso: string, now: string) => {
  const hours = Math.max(0, Math.round((Date.parse(now) - Date.parse(iso)) / 3600_000));
  return hours < 24 ? `${hours} h` : `${Math.round(hours / 24)} j`;
};
export const newKey = () => crypto.randomUUID();

export const kindLabels: Record<string, string> = { rental: "Location", training: "Inscription formation", interest: "Demande de dates", question: "Question" };
export const entryLabels: Record<Entry["kind"], string> = { rental: "Location confirmée", training: "Formation", block: "Blocage", closure: "Fermeture",
  legacy: "Historique", history: "Historique non bloquant", proposal: "Proposition" };
export const conversationLabels: Record<string, string> = { new: "Nouveau", active: "En cours", waiting: "En attente du client", resolved: "Résolu", archived: "Archivé" };
