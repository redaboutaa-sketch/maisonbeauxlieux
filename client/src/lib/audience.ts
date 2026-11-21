import { useEffect, useRef, useSyncExternalStore } from "react";
import { measureRoute, type MeasureFields, type MeasureName } from "@shared/measurement";

let permitted = false;
let last = 0;
let session = 0;
let cancel = new AbortController();
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
const state = () => permitted;

export function permitAudience(next: boolean) {
  if (next === permitted) return;
  permitted = next;
  if (!next) { cancel.abort(); cancel = new AbortController(); last = 0; session = 0; }
  listeners.forEach(fn => fn());
}

export function emitAudience(name: MeasureName, fields: MeasureFields = {}, ticket?: string) {
  if (!permitted || typeof window === "undefined") return false;
  const route = measureRoute(window.location.pathname);
  if (!route) return false;
  const now = Date.now();
  if (!session || now - last > 30 * 60_000) session = Math.floor(now / 1000);
  last = now;
  // Explicit fields only; no captured URL, query, hash, typed data, reference or referrer.
  const { trainingId, spaceId, sessionId, placement } = fields;
  void fetch("/api/mesure/evenement", { method: "POST", headers: { "Content-Type": "application/json", "X-Site-Request": "1" },
    referrerPolicy: "no-referrer", credentials: "same-origin", keepalive: true, signal: cancel.signal,
    body: JSON.stringify({ name, route, session, trainingId, spaceId, sessionId, placement, ticket }),
  }).catch(() => {});
  return true;
}

export function useAudienceView(name: MeasureName, identity: string | number | undefined, fields?: MeasureFields) {
  const enabled = useSyncExternalStore(subscribe, state, () => false);
  const already = useRef<typeof identity>();
  useEffect(() => {
    if (enabled && identity !== undefined && already.current !== identity && emitAudience(name, fields)) already.current = identity;
  }, [enabled, identity, name, fields]);
}

export function useAudienceStart(name: "start_training_application" | "start_space_request") {
  const started = useRef(false);
  return (fields: MeasureFields) => { if (!started.current && emitAudience(name, { ...fields, placement: "form" })) started.current = true; };
}

export function optionalMeasureId(raw: string | number | undefined) {
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 && n <= 2147483647 ? n : undefined;
}
