import assert from "node:assert/strict";
import { test } from "node:test";

import {
  cloneGame,
  createGame,
  type GameConfig,
  type GameState,
  type PlayerId,
  type Tile,
} from "../../../packages/rules/src/game.js";
import {
  conversionText,
  outlineText,
  resultText,
  scoringRules,
  standingText,
} from "../src/scoring.js";

/** A game with the given tiles held and conversions made, without playing it. */
function position(
  tiles: [number, number],
  conversions: [number, number],
  config: Partial<GameConfig> = {},
): GameState {
  const state = createGame({ captureRule: "soft", ...config });
  let id = 1;
  for (const owner of [0, 1] as PlayerId[]) {
    for (let i = 0; i < tiles[owner]; i++) {
      const tile: Tile = { id: id++, owner, orientation: 0, reflected: false, cells: [] };
      state.tiles.set(tile.id, tile);
    }
    state.captures[owner] = conversions[owner];
    state.scores[owner] = conversions[owner] * state.config.captureValue;
  }
  return state;
}

const finish = (state: GameState): GameState => ({ ...state, finished: true });

test("a win on points gives the points and the conversions behind them", () => {
  assert.equal(
    resultText(finish(position([15, 16], [2, 1]))),
    "Amber wins on points, 22 to 11: 2 conversions against 1.",
  );
});

test("a win without conversions says that tiles held decided it", () => {
  assert.equal(
    resultText(finish(position([16, 15], [0, 0]))),
    "Amber wins on tiles held, 16 to 15. Nobody converted a tile, so tiles held decides.",
  );
});

test("level scores that are not zero are still explained", () => {
  assert.equal(
    resultText(finish(position([14, 16], [1, 1]))),
    "Teal wins on tiles held, 16 to 14. Scores are level at 11, so tiles held decides.",
  );
  assert.equal(
    resultText(finish(position([15, 15], [0, 0]))),
    "Teal wins by going second. Nobody converted a tile, and both hold 15 tiles.",
  );
  assert.equal(
    resultText(finish(position([15, 15], [0, 0], { levelGame: "draw" }))),
    "Drawn. Nobody converted a tile, and both hold 15 tiles.",
  );
});

test("during play the leader is named, and the result is not", () => {
  const state = position([5, 4], [0, 0]);
  assert.equal(resultText(state), "");
  assert.equal(standingText(state), "Points are level. Amber leads on tiles held, 5 to 4.");
  assert.equal(
    standingText(position([5, 5], [0, 0])),
    "Level on points and on tiles held, so Teal is ahead for going second.",
  );
  assert.equal(standingText(position([4, 5], [1, 0])), "Amber leads on points.");
  assert.equal(standingText(finish(state)), "");
});

test("a conversion is announced with what it earned", () => {
  const before = position([5, 4], [0, 1]);
  const after = cloneGame(before);
  after.captures[1] += 2;
  after.scores[1] += 20;
  assert.equal(conversionText(before, after), "Teal converted 2 tiles: +24 points.");
  assert.equal(conversionText(before, before), "");
});

test("the outline legend and scoring rules follow the settings in force", () => {
  assert.match(outlineText(position([0, 0], [0, 0])), /has 10 of its 14 contacts.*thin from 6 and thick from 9/);
  assert.match(outlineText(position([0, 0], [0, 0], { captureShare: 0.75 })), /has 11 of its 14 contacts/);
  assert.match(outlineText(position([0, 0], [0, 0], { captureShare: 0.6 })), /has 9 of its 14 contacts/);
  assert.match(outlineText(position([0, 0], [0, 0], { captureRule: "strict" })), /strict/);

  assert.ok(scoringRules(position([0, 0], [0, 0])).includes("One conversion is worth 11 points, two 22, three 35."));
  assert.ok(
    scoringRules(position([0, 0], [0, 0], { tileValue: 3 })).includes("Each tile you hold at the end: 3 points."),
  );
});
