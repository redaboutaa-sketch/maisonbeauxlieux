import { createRoot, hydrateRoot } from "react-dom/client";
import { hydrate } from "@tanstack/react-query";
import { queryClient } from "./lib/queryClient";
import App from "./App";
import "./index.css";

const root = document.getElementById("root")!;
const state = document.getElementById("page-state");
if (state?.textContent) {
  hydrate(queryClient, JSON.parse(state.textContent));
  hydrateRoot(root, <App ssrPath={window.location.pathname + window.location.search} />);
} else {
  createRoot(root).render(<App />);
}
