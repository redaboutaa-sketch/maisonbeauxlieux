// Application coworking : build distinct du site (npm run coworking:build → dist/coworking), servi par le même serveur
// (hôte app.maisonbeauxlieux.com ou /app en préproduction) et empaqueté par Capacitor (webDir dist/coworking).
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";

const root = import.meta.dirname;
export default defineConfig({
  root,
  base: "/",
  plugins: [react()],
  resolve: { alias: { "@shared": path.resolve(root, "../../shared") } },
  build: { outDir: path.resolve(root, "../../dist/coworking"), emptyOutDir: true, assetsDir: "coworking-assets", sourcemap: false, target: "es2020" },
  server: { port: 5174, proxy: { "/api": "http://127.0.0.1:5000", "/images": "http://127.0.0.1:5000" } },
});
