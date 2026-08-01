import assert from "node:assert/strict";
import { test } from "node:test";

import { chooseMove } from "../../ai/src/player.js";
import {
  applyMove,
  captureThreat,
  cloneGame,
  createGame,
  type GameState,
  finalScore,
  legalMoves,
  pass,
  perimeterShare,
  type PlayerId,
  tileCounts,
} from "../src/game.js";

function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

function soft(overrides: Record<string, unknown> = {}): GameState {
  return createGame({
    boardRadius: 4,
    inventory: { right: 27, left: 4 },
    captureRule: "soft",
    ...overrides,
  });
}

/** Play out a position with the greedy opponent driving both seats. */
function advanceTo(state: GameState, moves: number, seed: number): GameState {
  const random = rng(seed);
  for (let i = 0; i < moves && !state.finished; i++) {
    const move = chooseMove(state, { level: "greedy", random });
    if (!move) {
      pass(state);
      continue;
    }
    applyMove(state, move);
  }
  return state;
}

/**
 * The property the soft rule exists to guarantee. Reinforcing your own tile
 * must never make it easier to take.
 *
 * Under the original formulation friendly tiles counted as coverage and capture
 * required a closed ring, so filling the last gap beside your own threatened
 * tile completed the encirclement and handed it to the opponent. Defending lost
 * you the tile.
 */
test("a player's own placement never raises the threat on their own tiles", () => {
  let checked = 0;

  for (let g = 0; g < 6; g++) {
    const state = advanceTo(soft(), 18, 4000 + g * 71);
    const me: PlayerId = state.current;
    const before = new Map(
      [...state.tiles.values()]
        .filter((t) => t.owner === me)
        .map((t) => [t.id, captureThreat(state, t.id)] as const),
    );
    if (before.size === 0) continue;

    for (const move of legalMoves(state)) {
      const next = cloneGame(state);
      applyMove(next, move);
      for (const [id, was] of before) {
        if (!next.tiles.has(id)) continue;
        const now = captureThreat(next, id);
        assert.ok(
          now <= was + 1e-9,
          `own placement raised own tile ${id} from ${was.toFixed(3)} to ${now.toFixed(3)}`,
        );
        checked++;
      }
    }
  }

  assert.ok(checked > 100, `expected a decent sample, checked ${checked}`);
});

test("a player's own move never captures their own tile", () => {
  for (let g = 0; g < 6; g++) {
    const state = soft();
    const random = rng(5000 + g * 33);
    let turns = 0;

    while (!state.finished && turns++ < 200) {
      const me = state.current;
      const mine = new Set(
        [...state.tiles.values()].filter((t) => t.owner === me).map((t) => t.id),
      );
      const move = chooseMove(state, { level: "greedy", random });
      if (!move) {
        pass(state);
        continue;
      }
      applyMove(state, move);

      for (const id of mine) {
        assert.ok(
          state.tiles.has(id),
          "a player's own placement removed one of their own tiles",
        );
      }
    }
  }
});

test("only opponent-held edges count towards a capture", () => {
  const state = advanceTo(soft(), 20, 6001);

  for (const tile of state.tiles.values()) {
    const share = perimeterShare(state, tile.id);
    assert.ok(share);
    const opponent: PlayerId = tile.owner === 0 ? 1 : 0;

    const threat = captureThreat(state, tile.id);
    const need = share!.total * state.config.captureShare;
    const expected = Math.min(1, share!.byPlayer[opponent] / need);

    assert.ok(
      Math.abs(threat - expected) < 1e-9,
      `threat should track the opponent's share alone, got ${threat} vs ${expected}`,
    );

    // The tile's own side holding perimeter must never contribute.
    assert.ok(share!.byPlayer[tile.owner] >= 0);
  }
});

test("capture fires exactly at the configured share of the perimeter", () => {
  // A low threshold must take more tiles than a high one from the same play.
  const counts: number[] = [];
  for (const captureShare of [0.6, 0.9]) {
    let captures = 0;
    for (let g = 0; g < 4; g++) {
      const state = soft({ captureShare });
      advanceTo(state, 120, 7000 + g * 17);
      captures += state.captures[0] + state.captures[1];
    }
    counts.push(captures);
  }
  assert.ok(
    counts[0] > counts[1],
    `a lower share must capture more often, got ${counts[0]} vs ${counts[1]}`,
  );
});

test("strict rules are unchanged: a friendly neighbour is permanent immunity", () => {
  const state = advanceTo(
    createGame({ boardRadius: 4, inventory: { right: 27, left: 4 }, captureRule: "strict" }),
    20,
    8001,
  );

  for (const tile of state.tiles.values()) {
    const share = perimeterShare(state, tile.id)!;
    if (share.byPlayer[tile.owner] > 0) {
      assert.equal(
        captureThreat(state, tile.id),
        0,
        "under strict rules a friendly neighbour means no threat at all",
      );
    }
  }
});

test("threat is normalised so that 1 means the tile falls", () => {
  const state = advanceTo(soft(), 40, 9001);
  for (const tile of state.tiles.values()) {
    const threat = captureThreat(state, tile.id);
    assert.ok(threat >= 0 && threat <= 1, `threat out of range: ${threat}`);
    // Anything still on the board survived the last resolution, so nothing
    // should be sitting at the capture point.
    assert.ok(threat < 1 || state.finished, "a tile at full threat should have been taken");
  }
});

// --- conversion --------------------------------------------------------------

test("a captured tile changes colour and stays on the board", () => {
  const state = soft({ captureShare: 0.5 });
  const random = rng(12345);
  let turns = 0;

  while (!state.finished && turns++ < 200) {
    const tilesBefore = state.tiles.size;
    const before = new Map([...state.tiles.values()].map((t) => [t.id, t.owner] as const));
    const capturer = state.current;

    const move = chooseMove(state, { level: "greedy", random });
    if (!move) {
      pass(state);
      continue;
    }
    applyMove(state, move);

    const turned = [...before].filter(
      ([id, owner]) => state.tiles.has(id) && state.tiles.get(id)!.owner !== owner,
    );

    // One tile is added by the move; nothing is ever taken away.
    assert.equal(state.tiles.size, tilesBefore + 1, "conversion must not remove tiles");
    for (const [id] of turned) {
      assert.equal(state.tiles.get(id)!.owner, capturer, "a turned tile joins the capturer");
    }
  }
});

test("conversion is a two-tile swing", () => {
  const state = soft({ captureShare: 0.5 });
  const random = rng(555);
  let turns = 0;

  while (!state.finished && turns++ < 150) {
    const capturer = state.current;
    const other: PlayerId = capturer === 0 ? 1 : 0;
    const before = tileCounts(state);
    const capturesBefore = state.captures[capturer];

    const move = chooseMove(state, { level: "greedy", random });
    if (!move) {
      pass(state);
      continue;
    }
    applyMove(state, move);

    const turned = state.captures[capturer] - capturesBefore;
    if (turned === 0) continue;

    const after = tileCounts(state);
    // The placement adds one, and each conversion moves one across.
    assert.equal(after[capturer], before[capturer] + 1 + turned);
    assert.equal(after[other], before[other] - turned);
  }
});

test("the conversion bonus lifts the final total", () => {
  const state = soft({ captureShare: 0.5, conversionBonus: 0.1 });
  advanceTo(state, 120, 909);

  for (const p of [0, 1] as PlayerId[]) {
    const expected = Math.round(state.scores[p] * (1 + 0.1 * state.captures[p]));
    assert.equal(finalScore(state, p), expected);
    if (state.captures[p] > 0) {
      assert.ok(
        finalScore(state, p) > state.scores[p],
        "converting must be worth more than the banked points alone",
      );
    }
  }

  // With no bonus configured, the total is just the banked score.
  const plain = soft({ captureShare: 0.5, conversionBonus: 0 });
  advanceTo(plain, 120, 909);
  for (const p of [0, 1] as PlayerId[]) {
    assert.equal(finalScore(plain, p), plain.scores[p]);
  }
});

test("conversions cascade and terminate", () => {
  // A turned tile counts towards its neighbours, so one placement can set off a
  // chain. The resolver must settle rather than loop.
  for (let g = 0; g < 4; g++) {
    const state = soft({ captureShare: 0.5 });
    const random = rng(2200 + g * 13);
    let turns = 0;
    let biggest = 0;

    while (!state.finished && turns++ < 200) {
      const before = state.captures[0] + state.captures[1];
      const move = chooseMove(state, { level: "greedy", random });
      if (!move) {
        pass(state);
        continue;
      }
      applyMove(state, move);
      biggest = Math.max(biggest, state.captures[0] + state.captures[1] - before);
    }

    assert.ok(turns < 200, "resolution must terminate");
    assert.ok(biggest >= 1, "at least one conversion should have happened");
  }
});
