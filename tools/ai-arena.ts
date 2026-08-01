/**
 * Measures the opponent against weaker versions of itself.
 *
 * An AI that cannot beat random play is not an opponent, and one that beats
 * greedy only marginally is not worth its search budget. This reports win rates
 * and per-move timing so both questions have numbers attached.
 *
 * Run: npm run build && node build/tools/ai-arena.js
 */

import { type AiOptions, chooseMove } from "../packages/ai/src/player.js";
import {
  applyMove,
  createGame,
  type GameState,
  pass,
  type PlayerId,
  winner,
} from "../packages/rules/src/game.js";

function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

interface Result {
  wins: [number, number];
  draws: number;
  moves: number;
  millis: number;
}

function match(a: AiOptions, b: AiOptions, games: number, seed = 1): Result {
  const result: Result = { wins: [0, 0], draws: 0, moves: 0, millis: 0 };

  for (let g = 0; g < games; g++) {
    const random = rng(seed + g * 7919);
    const state: GameState = createGame({
      boardRadius: BOARD,
      inventory: { right: 27, left: 4 },
      captureRule: RULE,
    });

    // Alternate who moves first, so first-player advantage cannot flatter one side.
    const swap = g % 2 === 1;
    const players: [AiOptions, AiOptions] = swap
      ? [{ ...b, random }, { ...a, random }]
      : [{ ...a, random }, { ...b, random }];

    let turns = 0;
    while (!state.finished && turns++ < 300) {
      const t0 = performance.now();
      const move = chooseMove(state, players[state.current]);
      result.millis += performance.now() - t0;
      result.moves++;
      if (move === null) pass(state);
      else applyMove(state, move);
    }

    totals.captures += state.captures[0] + state.captures[1];
    totals.games++;

    const w = winner(state);
    if (w === "draw" || w === null) result.draws++;
    else {
      const aSeat: PlayerId = swap ? 1 : 0;
      if (w === aSeat) result.wins[0]++;
      else result.wins[1]++;
    }
  }
  return result;
}

function report(label: string, r: Result, games: number): void {
  const pct = (n: number) => `${Math.round((100 * n) / games)}%`;
  console.log(
    `${label.padEnd(26)} ${String(r.wins[0]).padStart(3)}-${String(r.wins[1])
      .toString()
      .padEnd(3)} draws ${String(r.draws).padStart(2)}  ` +
      `win ${pct(r.wins[0]).padStart(4)}  ` +
      `${(r.millis / r.moves).toFixed(1)} ms/move`,
  );
}

const GAMES = Number(process.argv[2] ?? 30);
const BOARD = Number(process.argv[3] ?? 4);
const RULE = (process.argv[4] ?? "soft") as "strict" | "soft";

console.log(`${GAMES} games per matchup, board radius ${BOARD}, ${RULE} capture, seats alternating\n`);

const totals = { captures: 0, games: 0 };
report("greedy  vs random", match({ level: "greedy" }, { level: "random" }, GAMES), GAMES);
report("search  vs random", match({ level: "search" }, { level: "random" }, GAMES), GAMES);
report("search  vs greedy", match({ level: "search" }, { level: "greedy" }, GAMES), GAMES);

console.log(`\ncaptures per game: ${(totals.captures / totals.games).toFixed(2)}`);
