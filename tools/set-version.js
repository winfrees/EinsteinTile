/**
 * Stamps a release version across every manifest that feeds the build.
 *
 * electron-builder takes `${version}` for artifact names from
 * apps/desktop/package.json, so a release version has to reach that file — not
 * just the root one — or the installer ships named after the wrong version.
 *
 * Writes the resolved version to stdout and progress to stderr, so CI can do:
 *
 *     VERSION=$(node tools/set-version.js 1.2.0)
 *
 * Called with no argument, it reports the current root version and changes
 * nothing, which is how the workflow defaults a release to whatever the repo
 * already declares.
 *
 * Run: node tools/set-version.js [version]
 */

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

// Semver, with optional pre-release and build metadata. A leading "v" is
// accepted and stripped, since tags and humans both tend to include one.
const SEMVER = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;

const MANIFESTS = [
  "package.json",
  "package-lock.json",
  "apps/desktop/package.json",
  "apps/desktop/package-lock.json",
];

const read = (rel) => JSON.parse(readFileSync(join(ROOT, rel), "utf8"));

const requested = (process.argv[2] ?? "").trim().replace(/^v/i, "");

if (!requested) {
  process.stderr.write("no version given; leaving manifests untouched\n");
  process.stdout.write(`${read("package.json").version}\n`);
  process.exit(0);
}

if (!SEMVER.test(requested)) {
  process.stderr.write(
    `invalid version ${JSON.stringify(process.argv[2])}\n` +
      "expected semver such as 1.2.0, 1.2.0-rc.1 or v1.2.0\n",
  );
  process.exit(1);
}

for (const rel of MANIFESTS) {
  const path = join(ROOT, rel);
  if (!existsSync(path)) {
    process.stderr.write(`skipped ${rel} (absent)\n`);
    continue;
  }

  const json = read(rel);
  json.version = requested;
  // npm lockfiles carry the version twice: at the top level and on the root
  // package entry. Leaving the second one stale makes `npm ci` rewrite the file.
  if (json.packages?.[""]) json.packages[""].version = requested;

  writeFileSync(path, `${JSON.stringify(json, null, 2)}\n`);
  process.stderr.write(`set ${rel} to ${requested}\n`);
}

process.stdout.write(`${requested}\n`);
