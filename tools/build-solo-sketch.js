/**
 * Puts the output of tools/solo-best.ts into docs/solo-sketch.html, so the
 * sketch's geometry and target scores come from the engine.
 *
 *     node tools/build-solo-sketch.js three.json four.json seven.json twelve.json
 */

import { readFileSync, writeFileSync } from "node:fs";

const page = new URL("../docs/solo-sketch.html", import.meta.url);
const parts = process.argv.slice(2).map((f) => JSON.parse(readFileSync(f, "utf8")));
if (!parts.length) throw new Error("name at least one solo-best JSON file");
const data = JSON.stringify({ forms: parts[0].forms, sets: parts.flatMap((p) => p.sets) });
const html = readFileSync(page, "utf8");
const next = html.replace(/\/\*DATA\*\/.*?\/\*END\*\//s, () => `/*DATA*/${data}/*END*/`);
if (!next.includes(data)) throw new Error("DATA marker not found in the page");
writeFileSync(page, next);
