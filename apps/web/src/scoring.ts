/**
 * Everything the screen says about the score, in words.
 *
 * Kept apart from the page so it can be tested without a browser. Each function
 * reads the live game settings, so the numbers shown are always the ones the
 * engine is using.
 */

import {
  captureProgress,
  contactsNeeded,
  finalScore,
  type GameState,
  type PlayerId,
  standing,
  tileCounts,
} from "../../../packages/rules/src/game.js";

export const PLAYER_NAMES = ["Amber", "Teal"] as const;

/** Every Hat has 14 contacts: places where another tile can sit against it. */
const HAT_CONTACTS = 14;

/** Fractions of the contacts needed at which the red outline appears. */
export const OUTLINE = { thin: 0.55, heavy: 0.85 } as const;

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/** Who won and why. Empty until the game is over. */
export function resultText(state: GameState): string {
  if (!state.finished) return "";
  const { leader, by } = standing(state);
  const score = [finalScore(state, 0), finalScore(state, 1)];
  const tiles = tileCounts(state);
  const level = score[0] === 0 ? "Nobody converted a tile" : `Scores are level at ${score[0]}`;

  if (leader === "draw") return `Drawn. ${level}, and both hold ${plural(tiles[0], "tile")}.`;

  const loser: PlayerId = leader === 0 ? 1 : 0;
  const name = PLAYER_NAMES[leader];
  if (by === "second") {
    return `${name} wins by going second. ${level}, and both hold ${plural(tiles[0], "tile")}.`;
  }
  if (by === "tiles") {
    return `${name} wins on tiles held, ${tiles[leader]} to ${tiles[loser]}. ${level}, so tiles held decides.`;
  }
  const { captures } = state;
  return (
    `${name} wins on points, ${score[leader]} to ${score[loser]}: ` +
    `${plural(captures[leader], "conversion")} against ${captures[loser]}.`
  );
}

/** Who would win if the game stopped now, and why. */
export function standingText(state: GameState): string {
  if (state.finished) return "";
  const { leader, by } = standing(state);
  const tiles = tileCounts(state);
  if (leader === "draw") return "Level on points and on tiles held.";
  if (by === "second") {
    return `Level on points and on tiles held, so ${PLAYER_NAMES[leader]} is ahead for going second.`;
  }
  const loser: PlayerId = leader === 0 ? 1 : 0;
  return by === "score"
    ? `${PLAYER_NAMES[leader]} leads on points.`
    : `Points are level. ${PLAYER_NAMES[leader]} leads on tiles held, ${tiles[leader]} to ${tiles[loser]}.`;
}

/** What a move that converted tiles just earned. Empty if it converted none. */
export function conversionText(before: GameState, after: GameState): string {
  for (const p of [0, 1] as PlayerId[]) {
    const turned = after.captures[p] - before.captures[p];
    if (turned <= 0) continue;
    const gained = finalScore(after, p) - finalScore(before, p);
    return `${PLAYER_NAMES[p]} converted ${plural(turned, "tile")}: +${plural(gained, "point")}.`;
  }
  return "";
}

/** How close one tile is to changing sides, in contacts a player can count. */
export function progressText(state: GameState, tileId: number): string {
  const tile = state.tiles.get(tileId);
  const progress = captureProgress(state, tileId);
  if (!tile || !progress) return "";
  const attacker = PLAYER_NAMES[tile.owner === 0 ? 1 : 0];
  return `${attacker} has ${progress.held} of the ${progress.needed} contacts needed to convert it.`;
}

/** What the red outline means, under the rule and threshold in force. */
export function outlineText(state: GameState): string {
  const { captureRule, captureShare } = state.config;
  if (captureRule === "strict") {
    return "Under strict capture a tile converts only when all 14 of its contacts are the opponent's, so a red outline almost never appears.";
  }
  const exact = HAT_CONTACTS * captureShare;
  const needed = contactsNeeded(HAT_CONTACTS, state.config);
  const thin = Math.ceil(exact * OUTLINE.thin);
  const heavy = Math.ceil(exact * OUTLINE.heavy);
  return (
    `A red outline marks a tile close to changing sides. It converts when the opponent has ` +
    `${needed} of its 14 contacts. The outline is thin from ${thin} and thick from ${heavy}.`
  );
}

/** The scoring rules in force, one per line. */
export function scoringRules(state: GameState): string[] {
  const { captureValue, conversionBonus, levelGame, tileValue } = state.config;
  const worth = (n: number) => Math.round(captureValue * n * (1 + conversionBonus * n));
  const lines = [
    "You score by converting the opponent's tiles to your colour.",
    `One conversion is worth ${plural(worth(1), "point")}, two ${worth(2)}, three ${worth(3)}.`,
  ];
  if (tileValue > 0) lines.push(`Each tile you hold at the end: ${plural(tileValue, "point")}.`);
  lines.push("Most points wins. If points are level, whoever holds more tiles wins.");
  if (levelGame === "second") {
    lines.push(`If tiles are level too, ${PLAYER_NAMES[1]} wins, to make up for going second.`);
  }
  return lines;
}
