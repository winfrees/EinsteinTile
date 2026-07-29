/**
 * Confirms the identification and emits the frozen Hat definition.
 *
 * Selection rule: the unique candidate that is chiral, tiles using both
 * handednesses, and provably cannot tile using one handedness alone.
 *
 * Then we check the quantitative prediction: in any Hat tiling the reflected
 * tiles occur at density 1 / phi^4 = 14.59%. Watching that ratio emerge from a
 * packer that knows nothing about phi is the real confirmation.
 *
 * Run: npm run build && node build/tools/confirm-hat.js
 */

import { cellHexCentre, transformCell, translateCell } from "../packages/geometry/src/kite.js";
import { scale } from "../packages/geometry/src/point.js";
import { deriveByOutline, isAchiral, outline } from "../packages/geometry/src/polykite.js";
import { hexDiscCells, pack } from "../packages/tiling/src/solver.js";

const HAT_SIGNATURE = [1, 1, 1, 1, 1, 1, 3, 3, 3, 3, 3, 3, 4];
const PHI4 = ((1 + Math.sqrt(5)) / 2) ** 4;

const candidates = deriveByOutline(8, HAT_SIGNATURE).filter((s) => !isAchiral(s));

const core = hexDiscCells(2);
const allowed = hexDiscCells(4);

const hats = candidates.filter((shape) => {
  const both = pack(shape, { core, allowed, nodeLimit: 2_000_000 });
  const one = pack(shape, { core, allowed, chiralOnly: true, nodeLimit: 2_000_000 });
  return both.solved && !one.solved && !one.exhausted;
});

if (hats.length !== 1) {
  console.error(`expected exactly one Hat, got ${hats.length}`);
  process.exit(1);
}

const hat = hats[0];

// Normalise: translate so the lowest-keyed cell's hexagon sits at the origin.
const anchor = cellHexCentre(hat.reduce((a, b) => (a < b ? a : b)));
const normalised = hat
  .map((c) => translateCell(c, scale(anchor, -1)))
  .sort((a, b) => a - b);

console.log("HAT_CELLS =", JSON.stringify(normalised));
console.log(`outline corners: ${outline(hat)!.length}`);
console.log(`achiral: ${isAchiral(hat)}\n`);

console.log("reflected-tile density vs the 1/phi^4 prediction:");
console.log(`  predicted: ${((1 / PHI4) * 100).toFixed(2)}%\n`);

for (const radius of [1, 2, 3, 4]) {
  const c = hexDiscCells(radius);
  const a = hexDiscCells(radius + 2);
  const t0 = Date.now();
  const r = pack(hat, { core: c, allowed: a, nodeLimit: 5_000_000 });
  if (!r.solved) {
    console.log(`  r=${radius}: no packing found (${r.exhausted ? "limit" : "impossible"})`);
    continue;
  }
  const reflected = r.placements.filter((p) => p.reflected).length;
  const pct = (reflected / r.placements.length) * 100;
  console.log(
    `  r=${radius}: ${r.placements.length} tiles, ${reflected} reflected ` +
      `= ${pct.toFixed(1)}%  (1 in ${(r.placements.length / Math.max(reflected, 1)).toFixed(2)}) ` +
      `[${r.nodes} nodes, ${((Date.now() - t0) / 1000).toFixed(1)}s]`,
  );
}

// Sanity: all 12 orientations of the Hat are distinct, as they must be for a
// shape with trivial symmetry.
const forms = new Set<string>();
for (let r = 0; r < 6; r++) {
  for (const flip of [false, true]) {
    const moved = hat.map((c) => transformCell(c, r, flip));
    const anc = cellHexCentre(moved.reduce((a, b) => (a < b ? a : b)));
    forms.add(
      moved
        .map((c) => translateCell(c, scale(anc, -1)))
        .sort((a, b) => a - b)
        .join(","),
    );
  }
}
console.log(`\ndistinct orientations: ${forms.size} (expected 12)`);
