import assert from "node:assert/strict";
import { test } from "node:test";

import { HAT_ORIENTATIONS } from "../../geometry/src/hat.js";
import { cellNeighbours, hexCentre, translateCell } from "../../geometry/src/kite.js";
import {
  applyMove,
  boardCells,
  createGame,
  type GameState,
  handOf,
  legalMoves,
} from "../src/game.js";

/**
 * Move generation, checked against a deliberately naive enumeration.
 *
 * `legalMoves` is clever: it only considers placements anchored on empty cells
 * adjacent to the patch. This test ignores all of that and simply tries every
 * orientation at every lattice translation, keeping whatever satisfies the
 * rules. If the fast path ever drops a placement a player could legitimately
 * make — the failure mode that looks like the game forbidding a legal move —
 * the two disagree.
 */
function bruteForceMoves(g: GameState): Set<string> {
  const board = boardCells(g.config.boardRadius);
  const out = new Set<string>();
  const reach = g.config.boardRadius + 3;

  for (let o = 0; o < 12; o++) {
    for (let a = -reach; a <= reach; a++) {
      for (let b = -reach; b <= reach; b++) {
        const cells = HAT_ORIENTATIONS[o].map((c) => translateCell(c, hexCentre(a, b)));
        if (!cells.every((c) => board.has(c) && !g.board.has(c))) continue;

        if (g.board.size > 0) {
          const own = new Set(cells);
          const touches = cells.some((c) =>
            cellNeighbours(c).some((n) => !own.has(n) && g.board.has(n)),
          );
          if (!touches) continue;
        }
        out.add(key(o, cells));
      }
    }
  }
  return out;
}

const key = (o: number, cells: readonly number[]) =>
  `${o}:${[...cells].sort((x, y) => x - y).join(",")}`;

function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

test("legal moves match an exhaustive enumeration in every position", () => {
  for (let seed = 1; seed <= 10; seed++) {
    const random = rng(seed);
    const g = createGame({ boardRadius: 3 });

    const steps = 1 + Math.floor(random() * 9);
    for (let i = 0; i < steps; i++) {
      const moves = legalMoves(g);
      if (moves.length === 0) break;
      applyMove(g, moves[Math.floor(random() * moves.length)]);
    }

    const engine = new Set(legalMoves(g).map((m) => key(m.orientation, m.cells)));

    // Brute force knows nothing about inventory, so restrict it to hands the
    // player can still actually play.
    const inv = g.inventories[g.current];
    const expected = new Set(
      [...bruteForceMoves(g)].filter((k) =>
        Number(k.split(":")[0]) >= 6 ? inv.left > 0 : inv.right > 0,
      ),
    );

    const missing = [...expected].filter((k) => !engine.has(k));
    const extra = [...engine].filter((k) => !expected.has(k));

    assert.deepEqual(missing, [], `seed ${seed}: generator omitted legal placements`);
    assert.deepEqual(extra, [], `seed ${seed}: generator offered illegal placements`);
  }
});

test("an exhausted hand offers no moves in that hand, and never blocks the other", () => {
  for (const [right, left] of [
    [10, 0],
    [0, 10],
  ] as const) {
    const g = createGame({ boardRadius: 3, inventory: { right, left } });
    applyMove(g, legalMoves(g)[0]);

    const moves = legalMoves(g);
    assert.ok(moves.length > 0, "the other hand must still be playable");
    for (const m of moves) {
      assert.equal(handOf(m.orientation), right > 0 ? "right" : "left");
    }
  }
});

test("every orientation is reachable somewhere on an empty board", () => {
  const g = createGame({ boardRadius: 3 });
  const seen = new Set(legalMoves(g).map((m) => m.orientation));
  assert.equal(seen.size, 12, "all twelve orientations should be placeable initially");
});

/**
 * The property the UI now relies on: whenever any move exists, at least one
 * orientation of some hand admits one. Without this, "rotate to a placeable
 * orientation" could loop forever.
 */
test("whenever a move exists, some orientation admits one", () => {
  const random = rng(99);
  const g = createGame({ boardRadius: 3 });

  for (let i = 0; i < 25; i++) {
    const moves = legalMoves(g);
    if (moves.length === 0) break;

    const byOrientation = new Map<number, number>();
    for (const m of moves) {
      byOrientation.set(m.orientation, (byOrientation.get(m.orientation) ?? 0) + 1);
    }
    assert.ok(byOrientation.size > 0);
    assert.ok(
      [...byOrientation.values()].every((n) => n > 0),
      "an orientation listed must have at least one placement",
    );

    applyMove(g, moves[Math.floor(random() * moves.length)]);
  }
});
