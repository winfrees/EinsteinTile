/**
 * Compares ways to make scoring easier, over the same seeds.
 *
 * Every rule set plays equal opponents against each other, so any lean towards
 * one seat comes from the rules. Tiebreaks change who wins a finished board but
 * not how the computer plays, so they are read off the games already played.
 *
 *   npm run build && node build/tools/scoring-options.js --games 240 --level greedy
 *   npm run build && node build/tools/scoring-options.js --games 60 --level search
 *
 * Games are spread over worker threads (--threads, default 3).
 */

import { isMainThread, parentPort, Worker, workerData } from "node:worker_threads";

import { chooseMove, type Level } from "../packages/ai/src/player.js";
import {
  applyMove,
  contactsNeeded,
  createGame,
  DEFAULT_CONFIG,
  type GameConfig,
  type GameState,
  neighbourTiles,
  pass,
  type PlayerId,
  standing,
  tileCounts,
} from "../packages/rules/src/game.js";
import { rng } from "../packages/sim/src/runner.js";

const RULES: { name: string; config: Partial<GameConfig> }[] = [
  { name: "today (11 of 14)", config: {} },
  { name: "10 of 14", config: { captureShare: 0.7 } },
  { name: "9 of 14", config: { captureShare: 0.6 } },
  { name: "1 point per tile", config: { tileValue: 1 } },
  { name: "3 points per tile", config: { tileValue: 3 } },
];

interface Outcome {
  rule: number;
  line: string;
  winner: PlayerId | "draw";
  by: "score" | "tiles" | "nothing";
  conversions: [number, number];
  tiles: [number, number];
  /** Most tiles each player has joined together in one connected group. */
  group: [number, number];
}

function largestGroup(state: GameState, player: PlayerId): number {
  const seen = new Set<number>();
  let best = 0;
  for (const start of state.tiles.values()) {
    if (start.owner !== player || seen.has(start.id)) continue;
    const queue = [start.id];
    seen.add(start.id);
    for (let i = 0; i < queue.length; i++) {
      for (const id of neighbourTiles(state, queue[i])) {
        if (seen.has(id) || state.tiles.get(id)!.owner !== player) continue;
        seen.add(id);
        queue.push(id);
      }
    }
    best = Math.max(best, queue.length);
  }
  return best;
}

function play(rule: number, game: number, level: Level): Outcome {
  const random = rng(1 + game * 7919);
  const state = createGame({ boardRadius: 4, captureRule: "soft", ...RULES[rule].config });
  while (!state.finished) {
    const move = chooseMove(state, { level, random });
    // Straight from the generator, so checking it again would only cost time.
    if (move) applyMove(state, move, { validate: false });
    else pass(state);
  }
  const { leader, by } = standing(state);
  return {
    rule,
    line: state.history
      .map(({ move }) => (move ? `${move.orientation}:${Math.min(...move.cells)}` : "pass"))
      .join(" "),
    winner: leader,
    by,
    conversions: [...state.captures],
    tiles: tileCounts(state),
    group: [largestGroup(state, 0), largestGroup(state, 1)],
  };
}

const share = (n: number, of: number) => (of === 0 ? "-" : `${((100 * n) / of).toFixed(0)}%`);
const larger = ([a, b]: [number, number]): PlayerId | "draw" => (a === b ? "draw" : a > b ? 0 : 1);

/** First seat's share of decided games, with one standard error. */
function firstSeat(winners: (PlayerId | "draw")[]): string {
  const decided = winners.filter((w) => w !== "draw");
  const p = decided.filter((w) => w === 0).length / decided.length;
  const se = Math.sqrt((p * (1 - p)) / decided.length);
  return `${(100 * p).toFixed(0)}% ± ${(100 * se).toFixed(0)}`;
}

function report(outcomes: Outcome[]): void {
  const row = (cells: string[]) =>
    console.log(cells.map((c, i) => (i === 0 ? c.padEnd(28) : c.padStart(13))).join(""));

  row(["rule", "distinct", "conv/game", "any conv", "score level", "draws", "first seat", "fewer conv"]);
  RULES.forEach(({ name }, rule) => {
    const games = outcomes.filter((o) => o.rule === rule);
    const decided = games.filter((o) => o.winner !== "draw");
    const upset = decided.filter((o) => {
      const w = o.winner as PlayerId;
      return o.conversions[w] < o.conversions[w === 0 ? 1 : 0];
    });
    row([
      name,
      `${new Set(games.map((o) => o.line)).size}/${games.length}`,
      (games.reduce((n, o) => n + o.conversions[0] + o.conversions[1], 0) / games.length).toFixed(1),
      share(games.filter((o) => o.conversions[0] + o.conversions[1] > 0).length, games.length),
      share(games.filter((o) => o.by !== "score").length, games.length),
      share(games.length - decided.length, games.length),
      firstSeat(games.map((o) => o.winner)),
      share(upset.length, decided.length),
    ]);
  });

  const today = outcomes.filter((o) => o.rule === 0);
  const level = today.filter((o) => o.by !== "score");
  console.log(`\ntiebreaks, on today's rule: ${level.length} of ${today.length} games end level on score`);
  row(["tiebreak", "draws", "first seat", "first, ties"]);
  const breaks: [string, (o: Outcome) => PlayerId | "draw"][] = [
    ["tiles held (today)", (o) => larger(o.tiles)],
    ["second seat gets half a tile", (o) => larger([o.tiles[0], o.tiles[1] + 0.5])],
    ["second seat gets 1.5 tiles", (o) => larger([o.tiles[0], o.tiles[1] + 1.5])],
    ["largest joined group", (o) => larger(o.group)],
    ["always a draw", () => "draw"],
  ];
  for (const [name, decide] of breaks) {
    const all = today.map((o) => (o.by === "score" ? o.winner : decide(o)));
    const ties = level.map(decide);
    row([
      name,
      share(all.filter((w) => w === "draw").length, all.length),
      firstSeat(all),
      ties.every((w) => w === "draw") ? "-" : firstSeat(ties),
    ]);
  }
}

if (isMainThread) {
  const arg = (name: string, fallback: string) => {
    const i = process.argv.indexOf(`--${name}`);
    return i < 0 ? fallback : process.argv[i + 1];
  };
  const games = Number(arg("games", "240"));
  const level = arg("level", "greedy") as Level;
  const threads = Number(arg("threads", "3"));

  const needed = contactsNeeded(14, { captureRule: "soft", captureShare: DEFAULT_CONFIG.captureShare });
  console.log(`${level} against ${level}, ${games} games per rule, radius 4, ${needed} of 14 today\n`);

  const outcomes = await Promise.all(
    Array.from({ length: threads }, (_, thread) =>
      new Promise<Outcome[]>((resolve, reject) => {
        const worker = new Worker(new URL(import.meta.url), {
          workerData: { games, level, threads, thread },
        });
        worker.once("message", resolve);
        worker.once("error", reject);
      }),
    ),
  );
  report(outcomes.flat());
} else {
  const { games, level, threads, thread } = workerData;
  const out: Outcome[] = [];
  for (let game = thread; game < games; game += threads) {
    for (let rule = 0; rule < RULES.length; rule++) out.push(play(rule, game, level));
  }
  parentPort!.postMessage(out);
}
