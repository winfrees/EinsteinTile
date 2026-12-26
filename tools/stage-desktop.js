/**
 * Stages everything the desktop build needs into apps/desktop/app.
 *
 * The staged tree mirrors the repo's own layout, so the URLs the app requests
 * are identical in development and in the packaged executable — no separate
 * asset paths to keep in sync.
 *
 * Run: npm run build && node tools/stage-desktop.js
 */

import { cpSync, mkdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const APP = join(ROOT, "apps", "desktop", "app");

rmSync(APP, { recursive: true, force: true });
mkdirSync(APP, { recursive: true });

/**
 * Ship only what the app actually loads: source maps, declarations, the test
 * suites and the derivation tools are all dead weight inside an installer.
 */
function shipped(src) {
  if (src.endsWith(".map") || src.endsWith(".d.ts")) return false;
  const rel = src.slice(join(ROOT, "build").length).replace(/\\/g, "/");
  if (rel.includes("/test/")) return false;
  if (rel === "/tools" || rel.startsWith("/tools/")) return false;
  return true;
}

cpSync(join(ROOT, "build"), join(APP, "build"), { recursive: true, filter: shipped });

mkdirSync(join(APP, "apps", "web"), { recursive: true });
for (const file of ["index.html", "style.css"]) {
  cpSync(join(ROOT, "apps", "web", file), join(APP, "apps", "web", file));
}

// Staged as .mjs: the desktop package.json has no "type" field (its entry
// point is CommonJS), so an .js extension would leave Node guessing.
mkdirSync(join(APP, "tools"), { recursive: true });
cpSync(join(ROOT, "tools", "server.js"), join(APP, "tools", "server.mjs"));

// The licence travels with the binary. PolyForm's "Notices" section requires
// that anyone given a copy of the software also gets these terms, so shipping
// them inside the package is not a courtesy — it is the condition on the
// licence to distribute at all. Also copied where electron-builder can find it
// for the Windows installer's licence page.
cpSync(join(ROOT, "LICENSE.md"), join(APP, "LICENSE.md"));
mkdirSync(join(ROOT, "apps", "desktop", "build"), { recursive: true });
cpSync(join(ROOT, "LICENSE.md"), join(ROOT, "apps", "desktop", "build", "license.md"));

console.log(`staged desktop payload -> ${APP}`);
