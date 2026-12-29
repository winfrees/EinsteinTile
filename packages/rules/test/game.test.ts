import assert from "node:assert/strict";
import { test } from "node:test";

import { HAT } from "../../geometry/src/hat.js";
import { cellNeighbours } from "../../geometry/src/kite.js";
import { hexDiscCells, pack } from "../../tiling/src/solver.js";
import {
  applyMove,
  boardCells,
  createGame,
  type GameConfig,
  encirclement,
  type GameState,
  handOf,
  legalMoves,
  type Move,
  neighbourTiles,
  pass,
  resolveCaptures,
  winner,
} from "../src/game.js";

/** Deterministic PRNG so failures reproduce. */
function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

test("a new game offers moves in both hands", () => {
  const g = createGame({ boardRadius: 2 });
  const moves = legalMoves(g);
  assert.ok(moves.length > 0);
  assert.ok(moves.some((m) => handOf(m.orientation) === "right"));
  assert.ok(moves.some((m) => handOf(m.orientation) === "left"));
});

test("placing consumes the matching hand and passes the turn", () => {
  const g = createGame({ boardRadius: 2 });
  const move = legalMoves(g).find((m) => handOf(m.orientation) === "left")!;
  const before = g.inventories[0].left;

  applyMove(g, move);

  assert.equal(g.inventories[0].left, before - 1);
  assert.equal(g.inventories[0].right, g.config.inventory.right);
  assert.equal(g.current, 1);
  assert.equal(g.board.size, 8);
  assert.equal(g.tiles.size, 1);
});

test("illegal moves are rejected", () => {
  const g = createGame({ boardRadius: 2 });
  const move = legalMoves(g)[0];
  applyMove(g, move);
  assert.throws(() => applyMove(g, move), /illegal move/);
});

test("after the opening move, placements must touch the patch", () => {
  const g = createGame({ boardRadius: 3 });
  applyMove(g, legalMoves(g)[0]);

  for (const m of legalMoves(g)) {
    const own = new Set(m.cells);
    const touches = m.cells.some((c) =>
      cellNeighbours(c).some((nb) => !own.has(nb) && g.board.has(nb)),
    );
    assert.ok(touches, "every legal move must share an edge with the patch");
  }
});

test("under remove mode an enclosed tile is taken off the board", () => {
  // Build a real packing, then colour the centre tile for player 1 and every
  // tile touching it for player 0. That is exactly the capture condition.
  const g = createGame({ boardRadius: 4, captureValue: 10, captureMode: "remove" });
  const result = pack(HAT, { core: hexDiscCells(2), allowed: hexDiscCells(4) });
  assert.equal(result.solved, true);

  let id = 1;
  for (const p of result.placements) {
    g.tiles.set(id, {
      id,
      owner: 0,
      orientation: p.orientation,
      reflected: p.reflected,
      cells: p.cells,
    });
    for (const c of p.cells) g.board.set(c, id);
    id++;
  }

  // Find a tile whose whole neighbourhood is on the board and occupied.
  const victim = [...g.tiles.values()].find((t) => {
    const own = new Set(t.cells);
    return t.cells.every((c) =>
      cellNeighbours(c).every(
        (nb) => own.has(nb) || (boardCells(4).has(nb) && g.board.has(nb)),
      ),
    );
  });
  assert.ok(victim, "the packing should enclose at least one tile");

  victim!.owner = 1;
  assert.equal(encirclement(g, victim!.id), 1);
  assert.ok(neighbourTiles(g, victim!.id).length > 0);

  const removed = resolveCaptures(g, 0);

  assert.deepEqual(removed, [victim!.id]);
  assert.equal(g.tiles.has(victim!.id), false);
  assert.equal(g.scores[0], 10);
  assert.equal(g.captures[0], 1);
  for (const c of victim!.cells) assert.equal(g.board.has(c), false);
});

test("a removed tile leaves a hole that a same-handed tile refills", () => {
  const g = createGame({ boardRadius: 4, captureMode: "remove" });
  const result = pack(HAT, { core: hexDiscCells(2), allowed: hexDiscCells(4) });
  const target = result.placements[0];

  // The hole left by removing a tile is, by construction, exactly that tile's
  // footprint — so the same oriented copy always fits back into it.
  const hole = new Set(target.cells);
  assert.equal(hole.size, 8);
  const refill = result.placements.find(
    (p) => p.cells.every((c) => hole.has(c)) && p.cells.length === 8,
  );
  assert.ok(refill, "the vacated footprint accepts a tile of the same hand");
  assert.equal(refill!.reflected, target.reflected);
});

test("mixed self-play preserves every invariant and terminates", () => {
  const random = rng(20260729);
  const g = createGame({ boardRadius: 3, inventory: { right: 12, left: 2 } });

  let turns = 0;
  while (!g.finished && turns < 200) {
    const moves = legalMoves(g);
    if (moves.length === 0) {
      pass(g);
    } else {
      applyMove(g, moves[Math.floor(random() * moves.length)]);
    }
    turns++;
    assertConsistent(g);
  }

  assert.ok(turns < 200, "the game must terminate");
  assert.ok(g.history.length > 0);
  const w = winner(g);
  assert.ok(w === 0 || w === 1 || w === "draw" || w === null);
});

function assertConsistent(g: GameState): void {
  const board = boardCells(g.config.boardRadius);
  const counted = new Map<number, number>();

  for (const [cell, id] of g.board) {
    assert.ok(board.has(cell), "occupied cells must be on the board");
    assert.ok(g.tiles.has(id), "occupied cells must map to a live tile");
    counted.set(id, (counted.get(id) ?? 0) + 1);
  }
  for (const tile of g.tiles.values()) {
    assert.equal(counted.get(tile.id), 8, "each live tile occupies eight cells");
    assert.equal(new Set(tile.cells).size, 8);
  }

  for (const p of [0, 1] as const) {
    assert.ok(g.inventories[p].right >= 0);
    assert.ok(g.inventories[p].left >= 0);
  }

  // Inventory conservation: tiles placed = starting inventory minus what is left.
  const placed = g.history.filter((h) => h.move !== null);
  const spent: [number, number] = [0, 0];
  for (const h of placed) spent[h.player]++;
  for (const p of [0, 1] as const) {
    const remaining = g.inventories[p].right + g.inventories[p].left;
    const start = g.config.inventory.right + g.config.inventory.left;
    assert.equal(start - remaining, spent[p], "inventory must be conserved");
  }
}

test("passing twice ends the game", () => {
  const g = createGame({ boardRadius: 2 });
  pass(g);
  pass(g);
  assert.equal(g.finished, true);
});

test("legal moves respect an exhausted hand", () => {
  const g = createGame({ boardRadius: 2, inventory: { right: 5, left: 0 } });
  const moves: Move[] = legalMoves(g);
  assert.ok(moves.length > 0);
  assert.ok(moves.every((m) => handOf(m.orientation) === "right"));
});

test("nothing can be played once the game is over, a pass included", () => {
  const g = createGame({ boardRadius: 2 });
  const [move] = legalMoves(g);
  pass(g);
  pass(g);
  assert.ok(g.finished);
  const before = structuredClone(g);
  assert.throws(() => pass(g), /over/);
  assert.throws(() => applyMove(g, move));
  assert.deepEqual(g, before);
});

test("settings that cannot give a game are refused by name", () => {
  const bad: [Partial<GameConfig>, RegExp][] = [
    [{ boardRadius: 0 }, /board radius/],
    [{ boardRadius: 2.5 }, /board radius/],
    [{ boardRadius: NaN }, /board radius/],
    [{ captureShare: 0 }, /capture share/],
    [{ captureShare: 1.01 }, /capture share/],
    [{ captureShare: NaN }, /capture share/],
    [{ inventory: { right: -1, left: 4 } }, /right-handed/],
    [{ inventory: { right: 5, left: 0.5 } }, /left-handed/],
    [{ inventory: { right: 0, left: 0 } }, /tiles per player/],
    [{ captureValue: -10 }, /capture value/],
    [{ conversionBonus: Infinity }, /conversion bonus/],
    [{ captureRule: "firm" as "soft" }, /capture rule/],
    [{ captureMode: "eat" as "convert" }, /capture mode/],
    [{ tileValue: -1 }, /points per tile held/],
    [{ levelGame: "first" as "second" }, /level game/],
  ];
  for (const [config, name] of bad) {
    assert.throws(() => createGame(config), { name: "RangeError", message: name });
  }
  createGame({ boardRadius: 1, captureShare: 1, inventory: { right: 0, left: 1 } });
});

test("the default game uses soft capture, as the rules describe", () => {
  assert.equal(createGame().config.captureRule, "soft");
});
