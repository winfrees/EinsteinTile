/**
 * Plays games and records what happened.
 *
 * Deterministic: a run is fully described by its setup plus its seed, so a
 * surprising result can always be reproduced and stepped through.
 */

import { type AiOptions, chooseMove } from "../../ai/src/player.js";
import {
  applyMove,
  captureThreat,
  createGame,
  DEFAULT_CONFIG,
  finalScore,
  type GameConfig,
  type GameState,
  handOf,
  legalMoves,
  pass,
  type PlayerId,
  tileCounts,
  winner,
} from "../../rules/src/game.js";
import type { GameRecord, MoveSample, PlayerSetup, SimResult, SimSetup } from "./types.js";

/**
 * Small deterministic PRNG (mulberry32), so a seed pins a whole game.
 *
 * It scrambles the seed before the first draw. Games in a batch use evenly
 * spaced seeds, and the plain linear generator used before gave those evenly
 * spaced first draws, so a short batch sampled the openings in a pattern: over
 * 60 games one base seed gave the first seat 72% and another 49%.
 */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 0x100000000;
  };
}

export const DEFAULT_SETUP: SimSetup = {
  games: 20,
  seed: 1,
  config: {},
  players: [
    { label: "A", level: "search" },
    { label: "B", level: "greedy" },
  ],
  alternateSeats: true,
  collectMoves: false,
  maxTurns: 400,
};

const other = (p: PlayerId): PlayerId => (p === 0 ? 1 : 0);

function highestThreat(state: GameState): number {
  let peak = 0;
  for (const tile of state.tiles.values()) {
    peak = Math.max(peak, captureThreat(state, tile.id));
  }
  return peak;
}

/** Play one game and record it. */
export function runGame(setup: SimSetup, index: number): GameRecord {
  const swapped = setup.alternateSeats && index % 2 === 1;
  const seed = setup.seed + index * 7919;
  const random = rng(seed);

  // Seat 0 always moves first; swapping puts contestant B there.
  const seated = swapped ? [setup.players[1], setup.players[0]] : setup.players;
  const toOptions = (p: PlayerSetup): AiOptions => ({
    level: p.level,
    random,
    ...(p.width === undefined ? {} : { width: p.width }),
    ...(p.replyWidth === undefined ? {} : { replyWidth: p.replyWidth }),
  });
  const options: [AiOptions, AiOptions] = [toOptions(seated[0]), toOptions(seated[1])];

  const state = createGame(setup.config);
  const moves: MoveSample[] = [];

  let placements = 0;
  let passes = 0;
  let turns = 0;
  let largestCascade = 0;
  let firstConversionTurn: number | null = null;
  let leadChanges = 0;
  let lead: PlayerId | null = null;

  const started = now();

  while (!state.finished && turns < setup.maxTurns) {
    const player = state.current;
    const before = state.captures[player];
    const available = legalMoves(state).length;

    const t0 = now();
    const move = chooseMove(state, options[player]);
    const elapsed = now() - t0;

    if (move === null) {
      pass(state);
      passes++;
    } else {
      applyMove(state, move);
      placements++;
    }
    turns++;

    const converted = state.captures[player] - before;
    if (converted > 0) {
      largestCascade = Math.max(largestCascade, converted);
      if (firstConversionTurn === null) firstConversionTurn = turns;
    }

    const scores: [number, number] = [finalScore(state, 0), finalScore(state, 1)];
    const nowLead: PlayerId | null =
      scores[0] === scores[1] ? null : scores[0] > scores[1] ? 0 : 1;
    if (nowLead !== null && lead !== null && nowLead !== lead) leadChanges++;
    if (nowLead !== null) lead = nowLead;

    if (setup.collectMoves) {
      moves.push({
        turn: turns,
        player,
        orientation: move ? move.orientation : null,
        hand: move ? handOf(move.orientation) : null,
        conversions: converted,
        scores,
        tiles: tileCounts(state),
        maxThreat: highestThreat(state),
        legalMoves: available,
        elapsedMs: elapsed,
      });
    }
  }

  const capped = turns >= setup.maxTurns && !state.finished;
  const w = winner(state);
  const outcome: PlayerId | "draw" = w === null || w === "draw" ? "draw" : w;

  // Which *contestant* won, independent of which seat they occupied.
  const winnerLabel: "A" | "B" | "draw" =
    outcome === "draw" ? "draw" : (outcome === 0) !== swapped ? "A" : "B";

  const start = setup.config.inventory ?? DEFAULT_CONFIG.inventory;

  return {
    index,
    seed,
    swapped,
    levels: [seated[0].level, seated[1].level],
    winner: outcome,
    winnerLabel,
    finalScores: [finalScore(state, 0), finalScore(state, 1)],
    baseScores: [...state.scores] as [number, number],
    tiles: tileCounts(state),
    conversions: [...state.captures] as [number, number],
    placements,
    passes,
    turns,
    leftSpent: [
      start.left - state.inventories[0].left,
      start.left - state.inventories[1].left,
    ],
    firstConversionTurn,
    largestCascade,
    leadChanges,
    capped,
    durationMs: now() - started,
    line: state.history
      .map(({ move }) => (move ? `${move.orientation}:${Math.min(...move.cells)}` : "pass"))
      .join(" "),
    ...(setup.collectMoves ? { moves } : {}),
  };
}

/**
 * Run a whole simulation. `onProgress` is called after each game so a UI can
 * stay responsive; it may return false to stop early.
 */
export function runSimulation(
  setup: SimSetup,
  onProgress?: (done: number, total: number, record: GameRecord) => boolean | void,
): SimResult {
  const startedAt = new Date().toISOString();
  const started = now();
  const records: GameRecord[] = [];

  for (let i = 0; i < setup.games; i++) {
    const record = runGame(setup, i);
    records.push(record);
    if (onProgress && onProgress(i + 1, setup.games, record) === false) break;
  }

  return {
    setup,
    config: { ...DEFAULT_CONFIG, ...setup.config },
    records,
    startedAt,
    durationMs: now() - started,
  };
}

function now(): number {
  return typeof performance !== "undefined" ? performance.now() : Date.now();
}

export { other };
