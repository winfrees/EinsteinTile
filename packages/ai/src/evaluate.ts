/**
 * Position evaluation, from one player's point of view.
 *
 * Everything here is deliberately cheap — it walks placed tiles and their
 * neighbours, and never calls the move generator. Search calls this at every
 * leaf, so anything costing a move generation would dominate the budget.
 */

import {
  captureThreat,
  finalScore,
  type GameState,
  type PlayerId,
} from "../../rules/src/game.js";

export interface Weights {
  /** Banked points including the conversion bonus. The real currency. */
  capture: number;
  /** Progress towards capturing an opponent tile. */
  pressure: number;
  /** Exposure of one's own tiles to capture. */
  exposure: number;
  /** Cost of having spent a scarce reflected tile. */
  reflectedSpend: number;
  /**
   * Reward for holding tiles. Under conversion this matters more than it looks:
   * turning a tile moves it from one column to the other, so presence tracks
   * the two-tile swing that capture produces.
   */
  presence: number;
}

export const DEFAULT_WEIGHTS: Weights = {
  capture: 100,
  pressure: 34,
  exposure: 46,
  reflectedSpend: 9,
  presence: 6,
};

const other = (p: PlayerId): PlayerId => (p === 0 ? 1 : 0);

/**
 * Threat terms are squared so that a nearly-closed ring counts for far more
 * than several loose ones: a tile at 90% enclosure is a genuine tactical fact,
 * whereas three tiles at 30% are noise.
 */
export function evaluate(
  state: GameState,
  me: PlayerId,
  w: Weights = DEFAULT_WEIGHTS,
): number {
  const them = other(me);

  let pressure = 0;
  let exposure = 0;
  let mine = 0;
  let theirs = 0;

  for (const tile of state.tiles.values()) {
    const threat = captureThreat(state, tile.id);
    if (tile.owner === me) {
      mine++;
      exposure += threat * threat;
    } else {
      theirs++;
      pressure += threat * threat;
    }
  }

  // Reflected tiles are scarce by theorem — only four of them — and are the
  // only route into the H metatile. Spending one should have to earn its keep.
  const spentLeft =
    state.config.inventory.left - state.inventories[me].left;

  return (
    w.capture * (finalScore(state, me) - finalScore(state, them)) +
    w.pressure * pressure -
    w.exposure * exposure -
    w.reflectedSpend * spentLeft +
    w.presence * (mine - theirs)
  );
}
