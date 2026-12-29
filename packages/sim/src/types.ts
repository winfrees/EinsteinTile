/**
 * What a simulation records.
 *
 * The point of the sandbox is to answer rule questions with numbers rather than
 * argument, so the record keeps everything a later question might need — per
 * game always, and per move on request. Anything derived (win rates, means) is
 * computed in report.ts from these, never stored, so a saved run can be
 * re-analysed without re-simulating.
 */

import type { GameConfig, PlayerId } from "../../rules/src/game.js";
import type { Level } from "../../ai/src/player.js";

/** One ply. */
export interface MoveSample {
  turn: number;
  player: PlayerId;
  /** null for a pass. */
  orientation: number | null;
  hand: "right" | "left" | null;
  /** Tiles this single move turned, including any cascade. */
  conversions: number;
  /** Scores after the move, with the conversion bonus applied. */
  scores: [number, number];
  tiles: [number, number];
  /** Highest capture threat standing on the board after the move. */
  maxThreat: number;
  legalMoves: number;
  elapsedMs: number;
}

/** One complete game. */
export interface GameRecord {
  index: number;
  seed: number;
  /** True when the players were seated in reverse for this game. */
  swapped: boolean;
  /** Level playing each seat, after any swap. */
  levels: [Level, Level];
  winner: PlayerId | "draw";
  /** Winner expressed as which configured player won, ignoring seating. */
  winnerLabel: "A" | "B" | "draw";
  finalScores: [number, number];
  baseScores: [number, number];
  tiles: [number, number];
  conversions: [number, number];
  placements: number;
  passes: number;
  turns: number;
  leftSpent: [number, number];
  /** Turn on which the first conversion landed, or null if none did. */
  firstConversionTurn: number | null;
  /** Most tiles turned by a single placement. */
  largestCascade: number;
  /** How often the lead changed hands. */
  leadChanges: number;
  /** True when the game stopped because it hit the turn cap. */
  capped: boolean;
  durationMs: number;
  /** The placements in order. Two games with the same line are the same game. */
  line: string;
  moves?: MoveSample[];
}

export interface SimSetup {
  games: number;
  seed: number;
  /** Board and rule settings under test. */
  config: Partial<GameConfig>;
  /** The two contestants. */
  players: [PlayerSetup, PlayerSetup];
  /** Swap seats on alternate games so first-player advantage cannot flatter one. */
  alternateSeats: boolean;
  /** Keep the per-move series. Large, but needed for time-series reporting. */
  collectMoves: boolean;
  maxTurns: number;
}

export interface PlayerSetup {
  label: string;
  level: Level;
  width?: number;
  replyWidth?: number;
}

export interface SimResult {
  setup: SimSetup;
  /** Resolved config, so a saved run states the rules it was played under. */
  config: GameConfig;
  records: GameRecord[];
  startedAt: string;
  durationMs: number;
}
