import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "wouter";
import { useMutation, useQuery } from "@tanstack/react-query";
import { measureRoute, type MeasureChoice } from "@shared/measurement";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/auth";
import { permitAudience, emitAudience, useAudienceView } from "@/lib/audience";
import { supportApi } from "@/lib/support-api";

type Settings = { available: boolean; choice: MeasureChoice };
const sync = "mbl-audience-preference-update";
const openEvent = "mbl-open-audience";
export const openAudiencePreferences = () => window.dispatchEvent(new Event(openEvent));

export function AudiencePreferences() {
  const [path] = useLocation();
  const { user, isLoading } = useAuth();
  const [open, setOpen] = useState(false);
  const panel = useRef<HTMLElement>(null);
  const previousFocus = useRef<HTMLElement>();
  const [override, setOverride] = useState<Settings>();
  const eligible = Boolean(measureRoute(path)) && !user && !isLoading;
  const settings = useQuery({ queryKey: ["/api/mesure"], queryFn: () => supportApi<Settings>("/api/mesure"), enabled: eligible || open, staleTime: 0 });
  const fault = useMutation({
    mutationFn: (choice: "accepted" | "refused") => supportApi<Settings>("/api/mesure/consentement", "POST", { choice }),
    onSuccess: data => {
      setOverride(data); close();
      try { localStorage.setItem(sync, `${data.choice}:${Date.now()}`); } catch { /* not required for consent */ }
    },
  });
  const close = () => {
    setOpen(false);
    previousFocus.current?.focus();
    previousFocus.current = undefined;
  };
  const preference = override || settings.data;
  const route = measureRoute(path);
  useAudienceView("page_view", eligible && route !== "training" && route !== "space" ? path : undefined);

  useEffect(() => {
    const listener = () => {
      if (document.activeElement instanceof HTMLElement) previousFocus.current = document.activeElement;
      setOpen(true);
    };
    const onOtherTab = (event: StorageEvent) => {
      if (event.key !== sync) return;
      permitAudience(false);
      setOverride(undefined);
      void settings.refetch();
    };
    const clicks = (event: MouseEvent) => {
      const anchor = event.target instanceof Element ? event.target.closest("a[data-audience-click]") : null;
      if (!anchor) return;
      const name = anchor.getAttribute("data-audience-click");
      const placement = anchor.getAttribute("data-audience-placement");
      if ((name === "click_phone" || name === "click_email" || name === "click_directions" || name === "click_whatsapp") &&
          (placement === "footer" || placement === "access" || placement === "contact" || placement === "mobile_bar")) emitAudience(name, { placement });
    };
    window.addEventListener(openEvent, listener);
    window.addEventListener("storage", onOtherTab);
    document.addEventListener("click", clicks, true);
    return () => { window.removeEventListener(openEvent, listener); window.removeEventListener("storage", onOtherTab); document.removeEventListener("click", clicks, true); };
  }, [settings.refetch]);

  useEffect(() => { if (open) panel.current?.focus(); }, [open]);
  useEffect(() => {
    permitAudience(eligible && preference?.available === true && preference.choice === "accepted" && !fault.isPending && !fault.isError && !settings.isFetching);
    return () => permitAudience(false);
  }, [eligible, preference, fault.isPending, fault.isError, settings.isFetching]);

  const show = open || (eligible && preference?.available && preference.choice === "unset");
  if (!show) return null;
  const pick = (choice: "accepted" | "refused") => {
    permitAudience(false);
    fault.mutate(choice);
  };
  return <section ref={panel} data-audience-panel tabIndex={-1} role="region" aria-label="Préférences de mesure d’audience"
    onKeyDown={event => { if (event.key === "Escape" && open) close(); }}
    className="fixed inset-x-3 bottom-3 z-[60] mx-auto max-w-lg space-y-3 rounded-xl border bg-card p-4 shadow-xl sm:p-5">
    <h2 className="font-serif text-lg font-bold">Mesure d’audience facultative</h2>
    <p className="text-sm text-muted-foreground">Avec votre accord, Google Analytics reçoit des statistiques de navigation et de demandes, sans vos coordonnées ni le contenu de vos messages. Le refus ne change pas l’accès au site. <Link className="underline" href="/confidentialite">Confidentialité</Link></p>
    {settings.isPending && !preference ? <p role="status">Vérification de la configuration…</p>
      : !preference?.available ? <p className="text-sm">La mesure d’audience n’est pas active sur ce site.</p>
      : <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" className="flex-1" disabled={fault.isPending} onClick={() => pick("refused")} data-testid="audience-refuse">{preference.choice === "accepted" ? "Retirer mon accord" : "Refuser"}</Button>
        <Button type="button" variant="outline" className="flex-1" disabled={fault.isPending} onClick={() => pick("accepted")} data-testid="audience-accept">Accepter</Button>
      </div>}
    {fault.isError && <p role="alert" className="text-sm text-destructive">Impossible d’enregistrer le choix. La mesure reste arrêtée sur cette page ; réessayez.</p>}
    {open && <button type="button" className="text-sm underline" onClick={close}>Fermer</button>}
  </section>;
}
