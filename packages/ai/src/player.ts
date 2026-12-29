/**
 * The computer opponent.
 *
 * Three strengths, sharing one evaluation:
 *
 *   random  — a legal move, uniformly. Useful as a baseline to measure against.
 *   greedy  — the move with the best position after it. Sees captures and
 *             obvious blunders, but walks into replies.
 *   search  — shallow minimax: consider my best candidates, assume the
 *             opponent answers with theirs, take the move whose worst reply is
 *             least bad.
 *
 * Search is width-limited rather than depth-limited. The branching factor here
 * runs to several dozen legal placements, so widening past the plausible
 * handful buys much less than it costs when a move has to land inside a turn.
 */

import {
  applyMove,
  cloneGame,
  type GameState,
  legalMoves,
  type Move,
  pass,
  type PlayerId,
} from "../../rules/src/game.js";
import { DEFAULT_WEIGHTS, evaluate, type Weights } from "./evaluate.js";

export type Level = "random" | "greedy" | "search";

/**
 * Inside search, moves come straight from the generator and exhaustion is
 * discovered by getting no move back, so both of these checks are redundant —
 * and each is a full move generation. Skipping them is worth roughly a factor
 * of thirty.
 */
const SEARCH_APPLY = { validate: false, detectStalemate: false } as const;

export interface AiOptions {
  level?: Level;
  /** Candidate moves kept at the root when searching. */
  width?: number;
  /** Opponent replies considered per candidate. */
  replyWidth?: number;
  weights?: Weights;
  /** Injected randomness, so games are reproducible in tests. */
  random?: () => number;
}

const DEFAULTS = {
  level: "search" as Level,
  width: 10,
  replyWidth: 6,
  weights: DEFAULT_WEIGHTS,
  random: Math.random,
};

/** Score a position after playing `move`, from `me`'s point of view. */
function scoreAfter(
  state: GameState,
  move: Move,
  me: PlayerId,
  weights: Weights,
): { score: number; next: GameState } {
  const next = cloneGame(state);
  applyMove(next, move, SEARCH_APPLY);
  return { score: evaluate(next, me, weights), next };
}

/**
 * Pick a move for the player to act, or null when none is available (in which
 * case the caller should pass).
 */
export function chooseMove(state: GameState, options: AiOptions = {}): Move | null {
  // Resolved field by field rather than by spreading. A caller that passes
  // `{ width: undefined }` — which is what building an options object from
  // optional fields produces — would otherwise overwrite the default with
  // undefined, and `Math.max(1, undefined)` is NaN.
  const level = options.level ?? DEFAULTS.level;
  const width = options.width ?? DEFAULTS.width;
  const replyWidth = options.replyWidth ?? DEFAULTS.replyWidth;
  const weights = options.weights ?? DEFAULTS.weights;
  const random = options.random ?? DEFAULTS.random;

  const moves = legalMoves(state);
  if (moves.length === 0) return null;

  const me = state.current;

  if (level === "random") {
    return moves[Math.floor(random() * moves.length)];
  }

  // Rank every legal move by the position it leaves behind. Both greedy and
  // search need this, and search reuses the resulting states as its children.
  //
  // Search shuffles first. The sort is stable, so without this the many equal
  // openings always kept generator order, the same ten survived the cut, and
  // deep against deep replayed one identical game whatever the seed. Shuffling
  // only reorders moves the evaluation cannot tell apart, so it costs no
  // strength. Greedy breaks its own ties below.
  const ranked = (level === "search" ? shuffled(moves, random) : moves)
    .map((move) => ({ move, ...scoreAfter(state, move, me, weights) }))
    .sort((a, b) => b.score - a.score);

  if (level === "greedy") {
    return pickAmongTies(ranked, random).move;
  }

  const kept = Math.max(1, Number.isFinite(width) ? width : DEFAULTS.width);
  const candidates = ranked.slice(0, kept);
  let best = candidates[0] ?? ranked[0];
  let bestValue = -Infinity;

  for (const candidate of candidates) {
    // A move that ends the game is worth exactly what it leaves on the board.
    const replies = candidate.next.finished ? [] : legalMoves(candidate.next);

    let value: number;
    if (replies.length === 0) {
      value = candidate.score;
    } else {
      // The opponent picks the reply worst for us; we only look at the replies
      // that are plausibly good for them.
      const theirRanked = replies
        .map((reply) => ({ reply, score: scoreAfter(candidate.next, reply, candidate.next.current, weights).score }))
        .sort((a, b) => b.score - a.score)
        .slice(0, Math.max(1, Number.isFinite(replyWidth) ? replyWidth : DEFAULTS.replyWidth));

      value = Infinity;
      for (const { reply } of theirRanked) {
        const after = cloneGame(candidate.next);
        applyMove(after, reply, SEARCH_APPLY);
        value = Math.min(value, evaluate(after, me, weights));
      }
    }

    if (value > bestValue) {
      bestValue = value;
      best = candidate;
    }
  }

  return best.move;
}

/** A shuffled copy (Fisher-Yates), driven by the injected randomness. */
function shuffled<T>(items: readonly T[], random: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Break ties randomly so repeated games do not follow identical lines. */
function pickAmongTies<T extends { score: number }>(ranked: T[], random: () => number): T {
  const top = ranked[0].score;
  const tied = ranked.filter((r) => r.score === top);
  return tied[Math.floor(random() * tied.length)];
}

/** Convenience: play a full game between two configurations. */
export function playOut(
  state: GameState,
  players: [AiOptions, AiOptions],
  maxTurns = 400,
): GameState {
  let turns = 0;
  while (!state.finished && turns++ < maxTurns) {
    const move = chooseMove(state, players[state.current]);
    if (move === null) {
      pass(state);
      continue;
    }
    applyMove(state, move);
  }
  return state;
}
