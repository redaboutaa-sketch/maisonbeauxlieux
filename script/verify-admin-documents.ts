import assert from "node:assert/strict";
import { createServer } from "node:http";
import { registerRoutes } from "../server/routes";
import { storage } from "../server/storage";
import { db } from "../server/db";

// Exercise the actual route handlers with isolated storage fixtures.
// No real accounts, sessions or client documents are created or changed.
const routes = new Map<string, Function[]>();
const app = new Proxy({}, {
  get: (_target, method) => (path: string, ...handlers: Function[]) => {
    if (method !== "use") routes.set(`${String(method)} ${path}`, handlers);
  },
});
const original = {
  getUser: storage.getUser,
  getDocumentById: storage.getDocumentById,
  getAllDocumentsWithUsers: storage.getAllDocumentsWithUsers,
};
const content = Buffer.from("Document de vérification — accents");
const fixture = {
  id: 73, userId: 2, originalName: "pièce d'identité.pdf",
  fileSize: content.length, mimeType: "application/pdf", label: "Justificatif",
  createdAt: new Date("2026-10-25T10:00:00Z"),
  fileData: `data:application/pdf;base64,${content.toString("base64")}`,
};

async function request(path: string, userId?: number, id = "73") {
  const handlers = routes.get(`get ${path}`);
  assert.ok(handlers, `Missing route ${path}`);
  const res = {
    statusCode: 200,
    headers: {} as Record<string, string>,
    body: undefined as unknown,
    status(code: number) { this.statusCode = code; return this; },
    setHeader(key: string, value: string) { this.headers[key] = value; return this; },
    json(value: unknown) { this.body = value; return this; },
    send(value: unknown) { this.body = value; return this; },
  };
  for (const handler of handlers) {
    let proceed = false;
    await handler({ session: { userId }, params: { id } }, res, () => { proceed = true; });
    if (!proceed) break;
  }
  return res;
}

try {
  await registerRoutes(createServer(), app as any);
  let reads = 0;
  storage.getUser = async (id: number) => ({ id, role: id === 1 ? "admin" : "client" }) as any;
  storage.getDocumentById = async (id: number) => {
    reads++;
    return id === fixture.id ? fixture : undefined;
  };
  storage.getAllDocumentsWithUsers = async () => {
    reads++;
    const { fileData: _data, ...metadata } = fixture;
    return [{ ...metadata, user: { firstName: "Client", lastName: "Test", email: "fixture@example.invalid" } }];
  };
  const list = "/api/admin/documents";
  const download = "/api/admin/documents/:id/download";
  for (const route of [list, download]) {
    assert.equal((await request(route)).statusCode, 401);
    assert.equal((await request(route, 2)).statusCode, 403);
  }
  assert.equal(reads, 0, "Unauthorized requests must not read documents");
  const listing = await request(list, 1);
  assert.equal(listing.statusCode, 200);
  assert.equal((listing.body as any[])[0].user.firstName, "Client");
  assert.equal("fileData" in (listing.body as any[])[0], false);
  assert.equal(listing.headers["Cache-Control"], "private, no-store");
  const file = await request(download, 1);
  assert.equal(file.statusCode, 200);
  assert.deepEqual(file.body, content);
  assert.equal(file.headers["Content-Type"], "application/pdf");
  assert.equal(file.headers["X-Content-Type-Options"], "nosniff");
  assert.equal(file.headers["Cache-Control"], "private, no-store");
  assert.match(file.headers["Content-Disposition"], /^attachment; filename\*=UTF-8''pi%C3%A8ce/);
  assert.ok(!file.headers["Content-Disposition"].includes("d'identit"));
  assert.equal((await request(download, 1, "74")).statusCode, 404);
  for (const id of ["abc", "0", "-1", "73extra", "1.5"]) {
    assert.equal((await request(download, 1, id)).statusCode, 400);
  }
  // Existing client route remains owner-only, even for an administrator.
  assert.equal((await request("/api/documents/:id/download", 3)).statusCode, 404);
  assert.equal((await request("/api/documents/:id/download", 2)).statusCode, 200);
  storage.getAllDocumentsWithUsers = async () => { throw new Error("fixture failure"); };
  assert.equal((await request(list, 1)).statusCode, 500);
  console.log("Documents clients : accès admin, refus anonyme/client, fichier exact, métadonnées, erreurs et accès propriétaire vérifiés.");
} finally {
  Object.assign(storage, original);
  await db.$client.end();
}
