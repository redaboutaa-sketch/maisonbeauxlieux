import { renderToString } from "react-dom/server";
import { QueryClient, dehydrate } from "@tanstack/react-query";
import App from "./App";
import { preloadAllPages } from "./lib/page-module";

// Toutes les pages publiques sont prêtes avant la première réponse : le rendu serveur reste complet.
export const ready = preloadAllPages();

export interface InitialQuery {
  queryKey: string[];
  data: unknown;
}

export function renderPage(url: string, queries: InitialQuery[]) {
  // A fresh client per request prevents data sharing between users/requests.
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  });
  for (const query of queries) client.setQueryData(query.queryKey, query.data);
  const html = renderToString(<App client={client} ssrPath={url} />);
  const state = dehydrate(client);
  client.clear();
  return { html, state };
}
