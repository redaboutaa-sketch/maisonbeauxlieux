import { apiRequest } from "@/lib/queryClient";

export async function supportApi<T>(url: string, method = "GET", body?: unknown): Promise<T> {
  return (await apiRequest(method, url, body)).json();
}

export function supportError(error: unknown, fallback = "L’action a échoué. Réessayez dans quelques instants.") {
  if (!(error instanceof Error)) return fallback;
  if (error.message.startsWith("401:")) return "Votre session a expiré. Reconnectez-vous pour continuer.";
  try {
    return (JSON.parse(error.message.slice(error.message.indexOf(": ") + 2)).message as string | undefined) || fallback;
  } catch {
    return fallback;
  }
}

export function supportDate(at: string) {
  return new Intl.DateTimeFormat("fr-FR", {
    dateStyle: "short", timeStyle: "short", timeZone: "Europe/Paris",
  }).format(new Date(at));
}
