import { createRoot, hydrateRoot } from "react-dom/client";
import { hydrate } from "@tanstack/react-query";
import { queryClient } from "./lib/queryClient";
import App from "./App";
import { preloadPage } from "./lib/page-module";
import "./index.css";

const root = document.getElementById("root")!;
const state = document.getElementById("page-state");
if (state?.textContent) {
  hydrate(queryClient, JSON.parse(state.textContent));
  // Le code de la page affichée est lu avant l'activation : le contenu rendu par le serveur reste à l'écran sans clignoter.
  void preloadPage(window.location.pathname.replace(/(.)\/+$/, "$1")).catch(() => {}).then(() => hydrateRoot(root, <App ssrPath={window.location.pathname + window.location.search} />));
} else {
  createRoot(root).render(<App />);
}
