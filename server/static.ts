import express, { type Express } from "express";
import fs from "fs";
import path from "path";
import { pathToFileURL } from "node:url";
import { respondWithPage, type RenderModule } from "./seo";

export function serveStatic(app: Express) {
  const distPath = path.resolve(__dirname, "public");
  if (!fs.existsSync(distPath)) {
    throw new Error(
      `Could not find the build directory: ${distPath}, make sure to build the client first`,
    );
  }

  app.use(express.static(distPath, { index: false }));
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
