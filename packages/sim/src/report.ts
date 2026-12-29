/**
 * Turning records into answers: summary statistics, a readable report, and
 * exports that survive leaving this program.
 *
 * Win rates carry a standard error, because the whole point of the sandbox is
 * deciding whether a rule change did anything — and at 20 games a 60% win rate
 * is not evidence of much.
 */

import type { GameRecord, SimResult } from "./types.js";

export interface Stat {
  mean: number;
  median: number;
  min: number;
  max: number;
  stdev: number;
}

export interface Summary {
  games: number;
  /** Games with a different sequence of placements. Repeats are not evidence. */
  distinctGames: number;
  /** Wins by contestant, independent of seating. */
  wins: { A: number; B: number; draw: number };
  /**
   * Win rate for A, and the standard error on that proportion. The error
   * assumes independent games, so it means nothing when some are repeats.
   */
  winRateA: number;
  standardError: number;
  /** Wins by seat, which is where first-player advantage shows up. */
  bySeat: { first: number; second: number; draw: number };
  decisive: number;
  capped: number;
  conversions: Stat;
  placements: Stat;
  turns: Stat;
  scoreMargin: Stat;
  largestCascade: Stat;
  leadChanges: Stat;
  leftSpent: Stat;
  /** Share of games in which any conversion happened at all. */
  gamesWithConversion: number;
  /** Mean turn of the first conversion, over games that had one. */
  firstConversionTurn: number | null;
}

function stat(values: number[]): Stat {
  if (values.length === 0) return { mean: 0, median: 0, min: 0, max: 0, stdev: 0 };
  const sorted = [...values].sort((a, b) => a - b);
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const variance =
    values.reduce((acc, v) => acc + (v - mean) * (v - mean), 0) / values.length;
  const mid = Math.floor(sorted.length / 2);
  return {
    mean,
    median: sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2,
    min: sorted[0],
    max: sorted[sorted.length - 1],
    stdev: Math.sqrt(variance),
  };
}

export function summarize(records: GameRecord[]): Summary {
  const games = records.length;
  const wins = { A: 0, B: 0, draw: 0 };
  const bySeat = { first: 0, second: 0, draw: 0 };
  let decisive = 0;
  let capped = 0;

  for (const r of records) {
    wins[r.winnerLabel]++;
    if (r.winner === "draw") bySeat.draw++;
    else if (r.winner === 0) bySeat.first++;
    else bySeat.second++;
    if (r.finalScores[0] !== r.finalScores[1]) decisive++;
    if (r.capped) capped++;
  }

  const decided = wins.A + wins.B;
  const winRateA = decided === 0 ? 0.5 : wins.A / decided;
  // Standard error of a proportion; the yardstick for "is this difference real".
  const standardError = decided === 0 ? 0 : Math.sqrt((winRateA * (1 - winRateA)) / decided);

  const withConversion = records.filter((r) => r.firstConversionTurn !== null);

  return {
    games,
    distinctGames: new Set(records.map((r) => r.line)).size,
    wins,
    winRateA,
    standardError,
    bySeat,
    decisive,
    capped,
    conversions: stat(records.map((r) => r.conversions[0] + r.conversions[1])),
    placements: stat(records.map((r) => r.placements)),
    turns: stat(records.map((r) => r.turns)),
    scoreMargin: stat(records.map((r) => Math.abs(r.finalScores[0] - r.finalScores[1]))),
    largestCascade: stat(records.map((r) => r.largestCascade)),
    leadChanges: stat(records.map((r) => r.leadChanges)),
    leftSpent: stat(records.map((r) => r.leftSpent[0] + r.leftSpent[1])),
    gamesWithConversion: games === 0 ? 0 : withConversion.length / games,
    firstConversionTurn:
      withConversion.length === 0
        ? null
        : withConversion.reduce((a, r) => a + (r.firstConversionTurn ?? 0), 0) /
          withConversion.length,
  };
}

const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
const num = (x: number, d = 1) => x.toFixed(d);

/** A readable report for a single run. */
export function formatReport(result: SimResult): string {
  const s = summarize(result.records);
  const [a, b] = result.setup.players;
  const c = result.config;
  const lines: string[] = [];

  lines.push(`${a.label} (${a.level})  vs  ${b.label} (${b.level})`);
  lines.push(
    `board radius ${c.boardRadius} · inventory ${c.inventory.right}R/${c.inventory.left}L · ` +
      `${c.captureRule} capture at ${c.captureShare} · ${c.captureMode} · ` +
      `bonus ${pct(c.conversionBonus)}/tile`,
  );
  lines.push(
    `${s.games} games · seed ${result.setup.seed} · ` +
      `${result.setup.alternateSeats ? "seats alternating" : "fixed seats"} · ` +
      `${(result.durationMs / 1000).toFixed(1)}s`,
  );
  lines.push("");

  lines.push(
    `result        ${a.label} ${s.wins.A} — ${s.wins.B} ${b.label}` +
      `   draws ${s.wins.draw}`,
  );
  lines.push(
    `win rate      ${a.label} ${pct(s.winRateA)}` +
      (s.distinctGames === s.games
        ? ` ± ${pct(s.standardError)} (1 s.e. of decided games)`
        : `, no error margin: only ${s.distinctGames} of ${s.games} games are distinct`),
  );
  lines.push(
    `by seat       first ${s.bySeat.first} — ${s.bySeat.second} second` +
      `   draws ${s.bySeat.draw}`,
  );
  lines.push(
    `on points     ${s.decisive}/${s.games} decided on score` +
      `${s.wins.draw ? `, ${s.wins.draw} drawn outright` : ""}` +
      `${s.capped ? `, ${s.capped} hit the turn cap` : ""}`,
  );
  lines.push("");

  const row = (label: string, st: Stat, d = 1) =>
    `${label.padEnd(14)}${num(st.mean, d).padStart(7)}  ` +
    `median ${num(st.median, d).padStart(5)}  ` +
    `range ${num(st.min, d)}–${num(st.max, d)}  ` +
    `sd ${num(st.stdev, d)}`;

  lines.push(row("conversions", s.conversions));
  lines.push(row("placements", s.placements));
  lines.push(row("turns", s.turns));
  lines.push(row("score margin", s.scoreMargin));
  lines.push(row("cascade max", s.largestCascade));
  lines.push(row("lead changes", s.leadChanges));
  lines.push(row("left tiles used", s.leftSpent));
  lines.push("");
  lines.push(`games with a conversion   ${pct(s.gamesWithConversion)}`);
  lines.push(
    `first conversion on turn  ${
      s.firstConversionTurn === null ? "never" : num(s.firstConversionTurn)
    }`,
  );

  return lines.join("\n");
}

/** A comparison table across several runs — the shape a sweep wants. */
export function formatComparison(results: SimResult[], variable: string): string {
  const head =
    `${variable.padEnd(12)}${"win A".padStart(8)}${"± s.e.".padStart(9)}` +
    `${"conv".padStart(7)}${"placed".padStart(8)}${"margin".padStart(8)}` +
    `${"leads".padStart(7)}${"on pts".padStart(9)}`;
  const rows = results.map((r) => {
    const s = summarize(r.records);
    const label = String(labelFor(r, variable));
    return (
      label.padEnd(12) +
      pct(s.winRateA).padStart(8) +
      (s.distinctGames === s.games ? pct(s.standardError) : "repeats").padStart(9) +
      num(s.conversions.mean).padStart(7) +
      num(s.placements.mean).padStart(8) +
      num(s.scoreMargin.mean).padStart(8) +
      num(s.leadChanges.mean).padStart(7) +
      `${s.decisive}/${s.games}`.padStart(9)
    );
  });
  return [head, "-".repeat(head.length), ...rows].join("\n");
}

function labelFor(result: SimResult, variable: string): unknown {
  const c = result.config as unknown as Record<string, unknown>;
  if (variable in c) return c[variable];
  if (variable === "opponent") return result.setup.players[1].level;
  return "?";
}

// --- export ------------------------------------------------------------------

const CSV_COLUMNS: (keyof GameRecord | string)[] = [
  "index",
  "seed",
  "swapped",
  "levelSeat0",
  "levelSeat1",
  "winner",
  "winnerLabel",
  "score0",
  "score1",
  "base0",
  "base1",
  "tiles0",
  "tiles1",
  "conversions0",
  "conversions1",
  "placements",
  "passes",
  "turns",
  "leftSpent0",
  "leftSpent1",
  "firstConversionTurn",
  "largestCascade",
  "leadChanges",
  "capped",
  "durationMs",
];

const csvCell = (v: unknown): string => {
  const s = v === null || v === undefined ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** One row per game. */
export function toCsv(records: GameRecord[]): string {
  const rows = records.map((r) =>
    [
      r.index,
      r.seed,
      r.swapped,
      r.levels[0],
      r.levels[1],
      r.winner,
      r.winnerLabel,
      r.finalScores[0],
      r.finalScores[1],
      r.baseScores[0],
      r.baseScores[1],
      r.tiles[0],
      r.tiles[1],
      r.conversions[0],
      r.conversions[1],
      r.placements,
      r.passes,
      r.turns,
      r.leftSpent[0],
      r.leftSpent[1],
      r.firstConversionTurn,
      r.largestCascade,
      r.leadChanges,
      r.capped,
      Math.round(r.durationMs),
    ]
      .map(csvCell)
      .join(","),
  );
  return [CSV_COLUMNS.join(","), ...rows].join("\n");
}

/** One row per ply, for time-series questions. Empty unless moves were kept. */
export function toMoveCsv(records: GameRecord[]): string {
  const header = [
    "game",
    "turn",
    "player",
    "orientation",
    "hand",
    "conversions",
    "score0",
    "score1",
    "tiles0",
    "tiles1",
    "maxThreat",
    "legalMoves",
    "elapsedMs",
  ].join(",");

  const rows: string[] = [];
  for (const r of records) {
    for (const m of r.moves ?? []) {
      rows.push(
        [
          r.index,
          m.turn,
          m.player,
          m.orientation,
          m.hand,
          m.conversions,
          m.scores[0],
          m.scores[1],
          m.tiles[0],
          m.tiles[1],
          m.maxThreat.toFixed(4),
          m.legalMoves,
          m.elapsedMs.toFixed(2),
        ]
          .map(csvCell)
          .join(","),
      );
    }
  }
  return [header, ...rows].join("\n");
}

/** The whole run, including the setup that produced it. */
export function toJson(result: SimResult): string {
  return JSON.stringify(
    { ...result, summary: summarize(result.records) },
    null,
    2,
  );
}
