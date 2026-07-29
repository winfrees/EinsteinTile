/**
 * The Hat.
 *
 * These eight cells were not copied from a paper — they were derived. See
 * `tools/derive-hat.ts` and `tools/confirm-hat.ts`: enumerate every free
 * octakite on the kite grid, keep those whose outline has the Hat's published
 * edge signature (six sqrt3, six unit, one double), and among the survivors
 * take the unique chiral one that tiles using both handednesses but provably
 * cannot tile using one handedness alone. `test/hat.test.ts` re-runs that
 * derivation and asserts it still lands here.
 *
 * The shape spans three hexagons: four kites of one, and two each of two
 * neighbours.
 */

import { cellAt, type Cell, cellHexCentre, hexCentre, transformCell, translateCell } from "./kite.js";
import { scale } from "./point.js";
import { outline, type Shape } from "./polykite.js";

/** (hexagon a, hexagon b, kite index) for each of the Hat's eight kites. */
export const HAT_TRIPLES: readonly (readonly [number, number, number])[] = [
  [0, 0, 0],
  [0, 0, 1],
  [0, 0, 4],
  [0, 0, 5],
  [1, 0, 3],
  [1, 0, 4],
  [1, -1, 1],
  [1, -1, 2],
];

/** The Hat as a set of kite cells, in canonical position. */
export const HAT: Shape = HAT_TRIPLES.map(([a, b, i]) =>
  cellAt(hexCentre(a, b), i),
).sort((x, y) => x - y);

/** The Hat's outline: a 13-gon. */
export const HAT_OUTLINE = outline(HAT)!;

/** Number of kites in a Hat. */
export const HAT_SIZE = 8;

/**
 * The Hat's twelve oriented copies, indexed 0-11. Indices 0-5 are the
 * unreflected (right-handed) rotations; 6-11 are the reflected (left-handed)
 * ones. A shape with trivial symmetry, so all twelve are distinct.
 */
export const HAT_ORIENTATIONS: readonly Shape[] = buildOrientations(HAT);

function buildOrientations(shape: Shape): Shape[] {
  const out: Shape[] = [];
  for (const flip of [false, true]) {
    for (let r = 0; r < 6; r++) {
      const moved = shape.map((c) => transformCell(c, r, flip));
      const anchor = cellHexCentre(moved.reduce((a, b) => (a < b ? a : b)));
      out.push(
        moved.map((c) => translateCell(c, scale(anchor, -1))).sort((a, b) => a - b),
      );
    }
  }
  return out;
}

/** True when an orientation index denotes a left-handed (reflected) Hat. */
export const isReflectedOrientation = (o: number): boolean => o >= 6;

export type { Cell };
