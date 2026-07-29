/**
 * Identifies which candidate octakite is the Hat.
 *
 * The edge signature alone leaves four candidates. The Hat is distinguished by
 * the theorem that made it famous: it tiles the plane, and *every* tiling uses
 * both handednesses. So we test each candidate twice — packing with all twelve
 * orientations, and packing with the six unreflected ones only. The Hat is the
 * chiral candidate that passes the first test and fails the second.
 *
 * Run: npm run build && node build/tools/identify-hat.js
 */

import {
  canonicalChiral,
  deriveByOutline,
  edgeSignature,
  isAchiral,
  outline,
} from "../packages/geometry/src/polykite.js";
import { len2, sub } from "../packages/geometry/src/point.js";
import { hexDiscCells, pack } from "../packages/tiling/src/solver.js";

const HAT_SIGNATURE = [1, 1, 1, 1, 1, 1, 3, 3, 3, 3, 3, 3, 4];
const candidates = deriveByOutline(8, HAT_SIGNATURE);

console.log(`candidates with the Hat edge signature: ${candidates.length}\n`);

for (let i = 0; i < candidates.length; i++) {
  const shape = candidates[i];
  const loop = outline(shape)!;

  // Cyclic edge lengths, which the sorted signature throws away.
  const cyclic: string[] = [];
  for (let k = 0; k < loop.length; k++) {
    const l2 = len2(sub(loop[(k + 1) % loop.length], loop[k]));
    cyclic.push(l2 === 1 ? "1" : l2 === 3 ? "R" : l2 === 4 ? "2" : `?${l2}`);
  }

  console.log(`candidate ${i}  achiral=${isAchiral(shape)}`);
  console.log(`  cyclic edges (1=unit, R=sqrt3, 2=double): ${cyclic.join(" ")}`);

  for (const radius of [1, 2]) {
    const core = hexDiscCells(radius);
    const allowed = hexDiscCells(radius + 2);
    const both = pack(shape, { core, allowed, nodeLimit: 400_000 });
    const chiral = pack(shape, { core, allowed, chiralOnly: true, nodeLimit: 400_000 });

    const reflectedCount = both.placements.filter((p) => p.reflected).length;
    console.log(
      `  r=${radius} core=${core.length} cells | ` +
        `both hands: ${verdict(both)} (${both.placements.length} tiles, ` +
        `${reflectedCount} reflected) | ` +
        `one hand: ${verdict(chiral)}`,
    );
  }
  console.log(`  chiral key: ${canonicalChiral(shape)}`);
  console.log(`  signature:  ${edgeSignature(loop).join(" ")}\n`);
}

function verdict(r: { solved: boolean; exhausted: boolean }): string {
  if (r.solved) return "TILES";
  return r.exhausted ? "gave up" : "IMPOSSIBLE";
}
