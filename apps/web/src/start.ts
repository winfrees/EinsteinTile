/**
 * Where the next piece is offered when a turn starts.
 *
 * The preview used to stay under the pointer, which straight after a click is
 * on top of the tile just placed: the one spot where the next tile cannot go.
 * Instead a turn opens with a legal placement touching the last tile, and the
 * player aims from there.
 *
 * Pure, like gamepad.ts: positions in, a choice out, no DOM.
 */

import { type Cell, cellNeighbours } from "../../../packages/geometry/src/kite.js";
import { handOf, type Move } from "../../../packages/rules/src/game.js";

type Point = readonly [number, number];

/** Do two placements share an edge? */
export function touches(a: readonly Cell[], b: readonly Cell[]): boolean {
  const cells = new Set(b);
  return a.some((cell) => cellNeighbours(cell).some((n) => cells.has(n)));
}

/**
 * The placement to open a turn with, or null when nothing in this hand fits.
 *
 * Touching the last tile matters more than keeping the rotation, so another
 * rotation is used if the current one fits only elsewhere. The hand is never
 * changed: left-handed tiles are scarce, and spending one is the player's call.
 * With `keepOrientation` the rotation is fixed too, for use after the player
 * has just chosen one.
 */
export function startPlacement(
  moves: readonly Move[],
  last: readonly Cell[] | null,
  orientation: number,
  centreOf: (cells: readonly Cell[]) => Point,
  keepOrientation = false,
): Move | null {
  const target: Point = last ? centreOf(last) : [0, 0];

  const nearest = (candidates: readonly Move[]): Move | null => {
    let best: Move | null = null;
    let bestDistance = Infinity;
    for (const move of candidates) {
      const [x, y] = centreOf(move.cells);
      const d = Math.hypot(x - target[0], y - target[1]);
      if (d < bestDistance) {
        bestDistance = d;
        best = move;
      }
    }
    return best;
  };

  const same = moves.filter((m) => m.orientation === orientation);
  if (!last) return nearest(same);

  const beside = nearest(same.filter((m) => touches(m.cells, last)));
  if (beside || keepOrientation) return beside ?? nearest(same);

  const hand = handOf(orientation);
  const turned = moves.filter((m) => handOf(m.orientation) === hand && touches(m.cells, last));
  return nearest(turned) ?? nearest(same);
}
