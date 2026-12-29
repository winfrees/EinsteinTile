import assert from "node:assert/strict";
import { test } from "node:test";

import { type Cell, cellVertices } from "../../../packages/geometry/src/kite.js";
import { toCartesian } from "../../../packages/geometry/src/point.js";
import { applyMove, createGame, handOf, legalMoves } from "../../../packages/rules/src/game.js";
import { startPlacement, touches } from "../src/start.js";

function centre(cells: readonly Cell[]): [number, number] {
  const points = cells.flatMap((c) => cellVertices(c)).map(toCartesian);
  return [
    points.reduce((s, p) => s + p.x, 0) / points.length,
    points.reduce((s, p) => s + p.y, 0) / points.length,
  ];
}

test("every turn of a game opens legally, clear of all tiles, in the same hand", () => {
  const state = createGame({ boardRadius: 3 });
  let orientation = 0;
  let last: readonly Cell[] | null = null;
  let turns = 0;
  let beside = 0;

  for (;;) {
    const moves = legalMoves(state);
    const start = startPlacement(moves, last, orientation, centre);
    if (!start) break;

    assert.ok(moves.includes(start));
    assert.ok(start.cells.every((c) => !state.board.has(c)));
    assert.equal(handOf(start.orientation), handOf(orientation));

    if (last) {
      const previous: readonly Cell[] = last;
      const possible = moves.some(
        (m) => handOf(m.orientation) === handOf(orientation) && touches(m.cells, previous),
      );
      assert.equal(touches(start.cells, previous), possible);
      if (possible) beside++;
    }

    applyMove(state, start);
    last = start.cells;
    orientation = start.orientation;
    turns++;
  }

  assert.ok(turns > 5 && beside > 3, `${turns} turns, ${beside} beside the last tile`);
});

test("the opening move starts at the middle of the board", () => {
  const moves = legalMoves(createGame({ boardRadius: 3 }));
  const start = startPlacement(moves, null, 0, centre)!;
  const reach = (cells: readonly Cell[]) => Math.hypot(...centre(cells));
  assert.equal(start.orientation, 0);
  for (const m of moves) {
    if (m.orientation === 0) assert.ok(reach(start.cells) <= reach(m.cells) + 1e-9);
  }
});

test("a rotation the player just chose is kept", () => {
  const state = createGame({ boardRadius: 3 });
  const first = startPlacement(legalMoves(state), null, 0, centre)!;
  applyMove(state, first);
  const moves = legalMoves(state);
  for (const orientation of new Set(moves.map((m) => m.orientation))) {
    const start = startPlacement(moves, first.cells, orientation, centre, true);
    assert.equal(start?.orientation, orientation);
  }
});

test("nothing is offered when nothing fits", () => {
  assert.equal(startPlacement([], null, 0, centre), null);
});
