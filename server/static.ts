import express, { type Express } from "express";
import fs from "fs";
import path from "path";
import { pathToFileURL } from "node:url";
import { compressedAssets } from "./compress";
import { respondWithPage, type RenderModule } from "./seo";

export function serveStatic(app: Express) {
  const distPath = path.resolve(__dirname, "public");
  if (!fs.existsSync(distPath)) {
    throw new Error(
      `Could not find the build directory: ${distPath}, make sure to build the client first`,
    );
  }

  app.use(compressedAssets(distPath));
  // /assets : nom unique par version. Les images gardent leur nom : une journée de cache, puis revalidation.
  app.use(express.static(distPath, { index: false, setHeaders: (res, file) => {
    if (file.includes(`${path.sep}assets${path.sep}`)) res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
    else if (/\.(?:webp|png|jpe?g|svg|ico|woff2)$/i.test(file)) res.setHeader("Cache-Control", "public, max-age=86400");
  } }));
  const template = fs.readFileSync(path.resolve(distPath, "index.html"), "utf-8");
  let renderer: Promise<RenderModule> | undefined;

  app.use("/{*path}", async (req, res, next) => {
    try {
      await respondWithPage(req, res, template, () => {
        renderer ||= import(pathToFileURL(path.resolve(__dirname, "ssr/entry-server.js")).href);
        return renderer!;
      });
    } catch (error) {
      next(error);
    }
  });
}
