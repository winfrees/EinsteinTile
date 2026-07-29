/**
 * Derives the Hat from first principles.
 *
 * We do not copy a coordinate list from a paper. Instead we enumerate every
 * free octakite on the kite grid and keep the ones whose outline has the Hat's
 * published edge signature: six edges of length sqrt3, six of length 1, and one
 * of length 2. In squared-length terms that is six 3s, six 1s, and one 4.
 *
 * Run: node --experimental-strip-types tools/derive-hat.ts
 */

import {
  canonicalChiral,
  deriveByOutline,
  edgeSignature,
  enumeratePolykites,
  isAchiral,
  outline,
} from "../packages/geometry/src/polykite.js";

const t0 = Date.now();

console.log("free polykite counts by size:");
for (let n = 1; n <= 6; n++) {
  console.log(`  ${n}: ${enumeratePolykites(n).length}`);
}

const HAT_SIGNATURE = [1, 1, 1, 1, 1, 1, 3, 3, 3, 3, 3, 3, 4];
const hits = deriveByOutline(8, HAT_SIGNATURE);

console.log(`\noctakites matching the Hat signature: ${hits.length}`);
for (const shape of hits) {
  const loop = outline(shape)!;
  console.log({
    cells: [...shape].sort((a, b) => a - b),
    corners: loop.length,
    signature: edgeSignature(loop).join(" "),
    achiral: isAchiral(shape),
    canonicalChiral: canonicalChiral(shape),
  });
}

console.log(`\nelapsed ${((Date.now() - t0) / 1000).toFixed(1)}s`);
