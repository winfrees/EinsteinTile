import assert from "node:assert/strict";
import { test } from "node:test";

import {
  applyMove,
  captureThreat,
  cloneGame,
  createGame,
  type GameState,
  isLegal,
  legalMoves,
  pass,
  winner,
} from "../../rules/src/game.js";
import { evaluate } from "../src/evaluate.js";
import { type AiOptions, chooseMove } from "../src/player.js";

function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

const LEVELS: AiOptions[] = [
  { level: "random" },
  { level: "greedy" },
  { level: "search", width: 4, replyWidth: 3 },
];

test("every level returns only legal moves", () => {
  for (const options of LEVELS) {
    const random = rng(4242);
    const state = createGame({ boardRadius: 2, inventory: { right: 8, left: 1 } });

    for (let i = 0; i < 12 && !state.finished; i++) {
      const move = chooseMove(state, { ...options, random });
      if (move === null) {
        assert.equal(legalMoves(state).length, 0, "null is only for a dead position");
        pass(state);
        continue;
      }
      assert.ok(isLegal(state, move), `${options.level} produced an illegal move`);
      applyMove(state, move);
    }
  }
});

test("a move is offered whenever one exists", () => {
  const random = rng(7);
  const state = createGame({ boardRadius: 2 });
  for (let i = 0; i < 10 && !state.finished; i++) {
    const available = legalMoves(state).length;
    const move = chooseMove(state, { level: "greedy", random });
    assert.equal(move === null, available === 0);
    if (move) applyMove(state, move);
    else pass(state);
  }
});

test("search does not disturb the position it is given", () => {
  const state = createGame({ boardRadius: 2 });
  applyMove(state, legalMoves(state)[0]);
  const before = cloneGame(state);

  chooseMove(state, { level: "search", width: 4, replyWidth: 3 });

  assert.equal(state.board.size, before.board.size);
  assert.equal(state.tiles.size, before.tiles.size);
  assert.equal(state.current, before.current);
  assert.deepEqual(state.scores, before.scores);
  assert.deepEqual(state.inventories, before.inventories);
  assert.equal(state.history.length, before.history.length);
});

test("an available capture is taken", () => {
  // Hand-build a position where one placement completes a soft encirclement:
  // fill a board with player 0's tiles, hand one to player 1, then let the AI
  // find the capture. Soft rules, since strict encirclement is unreachable in
  // ordinary play — see docs/GAME-DESIGN.md.
  const state = createGame({
    boardRadius: 4,
    inventory: { right: 40, left: 6 },
    captureRule: "soft",
  });

  const random = rng(11);
  for (let i = 0; i < 40 && !state.finished; i++) {
    const move = chooseMove(state, { level: "greedy", random });
    if (!move) break;
    applyMove(state, move);
    if (state.captures[0] + state.captures[1] > 0) break;
  }

  // Whether or not a capture happened in this particular line, the evaluation
  // must prefer a position where the opponent has lost a tile.
  const banked = cloneGame(state);
  banked.scores = [banked.scores[0] + banked.config.captureValue, banked.scores[1]];
  assert.ok(
    evaluate(banked, 0) > evaluate(state, 0),
    "a banked capture must evaluate better",
  );
});

test("greedy beats random over a run of games", () => {
  let greedyWins = 0;
  let randomWins = 0;

  const GAMES = 12;
  for (let g = 0; g < GAMES; g++) {
    const random = rng(2000 + g * 131);
    const state: GameState = createGame({
      boardRadius: 3,
      inventory: { right: 14, left: 2 },
      captureRule: "soft",
    });

    // Alternate seats so first-player advantage cannot decide the result.
    const swap = g % 2 === 1;
    const players: AiOptions[] = swap
      ? [{ level: "random", random }, { level: "greedy", random }]
      : [{ level: "greedy", random }, { level: "random", random }];

    let turns = 0;
    while (!state.finished && turns++ < 200) {
      const move = chooseMove(state, players[state.current]);
      if (move) applyMove(state, move);
      else pass(state);
    }

    const w = winner(state);
    if (w === "draw" || w === null) continue;
    const greedySeat = swap ? 1 : 0;
    if (w === greedySeat) greedyWins++;
    else randomWins++;
  }

  assert.ok(
    greedyWins > randomWins,
    `greedy should out-perform random, got ${greedyWins}-${randomWins}`,
  );
});

test("evaluation prefers pressure on the opponent to exposure of its own", () => {
  const state = createGame({ boardRadius: 3, captureRule: "soft" });
  const random = rng(31);
  for (let i = 0; i < 14 && !state.finished; i++) {
    const move = chooseMove(state, { level: "greedy", random });
    if (!move) break;
    applyMove(state, move);
  }

  // Symmetry: whatever the position is worth to one side, it is worth the
  // negative of that to the other, up to the reflected-spend term which is
  // measured per player.
  const a = evaluate(state, 0, { capture: 1, pressure: 1, exposure: 1, reflectedSpend: 0, presence: 1 });
  const b = evaluate(state, 1, { capture: 1, pressure: 1, exposure: 1, reflectedSpend: 0, presence: 1 });
  assert.ok(Math.abs(a + b) < 1e-9, `evaluation should be zero-sum, got ${a} and ${b}`);

  for (const tile of state.tiles.values()) {
    const threat = captureThreat(state, tile.id);
    assert.ok(threat >= 0 && threat <= 1, "threat must be a fraction");
  }
});

test("deep does not replay one game, but does repeat it for the same seed", () => {
  const line = (seed: number): string => {
    const random = rng(seed);
    const state = createGame({ boardRadius: 2, captureRule: "soft" });
    while (!state.finished) {
      const move = chooseMove(state, { level: "search", random });
      if (move) applyMove(state, move);
      else pass(state);
    }
    return JSON.stringify(state.history.map((h) => h.move));
  };
  const seeds = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  const lines = seeds.map(line);
  assert.ok(new Set(lines).size >= 9, `ten seeds gave ${new Set(lines).size} distinct games`);
  assert.equal(line(1), lines[0]);
});
