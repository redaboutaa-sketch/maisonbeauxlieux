import { lazy, Suspense, type ComponentType } from "react";

type Loaded = { default: ComponentType };
const pages: { match: (path: string) => boolean; preload: () => Promise<unknown> }[] = [];
/**
 * Page publique chargée à part (script plus léger), mais toujours rendue par le serveur : son code est lu avant l'affichage
 * initial (preloadPage), puis à la demande pendant la navigation.
 */
export function pageModule(match: (path: string) => boolean, load: () => Promise<Loaded>) {
  let Ready: ComponentType | undefined;
  const get = () => load().then(m => { Ready = m.default; return m; });
  const Later = lazy(get);
  pages.push({ match, preload: get });
  return function Page() {
    return Ready ? <Ready /> : <Suspense fallback={<div role="status" className="py-24 pt-32 text-center text-mbl-body">Chargement…</div>}><Later /></Suspense>;
  };
}
export const preloadPage = (path: string) => Promise.all(pages.filter(p => p.match(path)).map(p => p.preload()));
export const preloadAllPages = () => Promise.all(pages.map(p => p.preload()));
