/**
 * The static file server, shared by `npm run serve` and the desktop app.
 *
 * No dependencies — the desktop build has to serve over http rather than
 * file:// because the app is made of native ES modules, and Chromium blocks
 * module imports from file:// URLs.
 */

import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize, resolve } from "node:path";

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".map": "application/json",
  ".svg": "image/svg+xml",
  ".json": "application/json",
  ".png": "image/png",
  ".ico": "image/x-icon",
};

/**
 * Serve `root` over http on `port`. Pass port 0 to let the OS choose one,
 * which is what the desktop app does to avoid clashing with anything.
 *
 * @returns {Promise<{ port: number, url: string, close: () => Promise<void> }>}
 */
export function startServer(root, port = 0, host = "127.0.0.1") {
  const base = resolve(root);

  const server = createServer(async (req, res) => {
    let path;
    try {
      path = decodeURIComponent(new URL(req.url ?? "/", "http://localhost").pathname);
    } catch {
      // Not a readable address, such as "/%". Unhandled, it ends the process.
      res.writeHead(400).end("bad request");
      return;
    }
    if (path === "/") path = "/apps/web/index.html";

    const full = join(base, normalize(path).replace(/^(\.\.[/\\])+/, ""));
    if (!full.startsWith(base)) {
      res.writeHead(403).end("forbidden");
      return;
    }

    try {
      const body = await readFile(full);
      res.writeHead(200, {
        "content-type": TYPES[extname(full)] ?? "application/octet-stream",
        "cache-control": "no-store",
      });
      res.end(body);
    } catch {
      res.writeHead(404).end("not found");
    }
  });

  return new Promise((ok, fail) => {
    server.once("error", fail);
    server.listen(port, host, () => {
      const actual = server.address().port;
      ok({
        port: actual,
        url: `http://${host}:${actual}/apps/web/index.html`,
        close: () => new Promise((done) => server.close(() => done())),
      });
    });
  });
}
