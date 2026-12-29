/**
 * Compares ways to make scoring easier and the first move fairer, over the same
 * seeds.
 *
 * Every rule set plays equal opponents against each other, so any lean towards
 * one seat comes from the rules. Tiebreaks change who wins a finished board but
 * not how the computer plays, so they are read off the games already played.
 *
 *   npm run build && node build/tools/scoring-options.js --games 240 --level greedy
 *   npm run build && node build/tools/scoring-options.js --games 60 --level search
 *
 *   ... --set first     opening and turn-order rules at 11, 10 and 9 contacts
 *   ... --set chosen    the rule in force against the one it replaced
 *   ... --set contacts  10, 9 and 8 contacts only
 *
 * Games are spread over worker threads (--threads, default 3).
 */

import { isMainThread, parentPort, Worker, workerData } from "node:worker_threads";

import { chooseMove, type Level } from "../packages/ai/src/player.js";
import {
  applyMove,
  createGame,
  DEFAULT_CONFIG,
  type GameConfig,
  type GameState,
  legalMoves,
  type Move,
  neighbourTiles,
  pass,
  type PlayerId,
  standing,
  tileCounts,
} from "../packages/rules/src/game.js";
import { rng } from "../packages/sim/src/runner.js";
import { cellVertices } from "../packages/geometry/src/kite.js";
import { toCartesian } from "../packages/geometry/src/point.js";

interface Rule {
  name: string;
  config: Partial<GameConfig>;
  /** Where the first tile goes. Anywhere, unless given. */
  opening?: "centre" | "rim";
  /** One tile on the first turn, then two tiles each turn. */
  doubleTurns?: boolean;
}

/** The rules before the options were compared, which each rule set varies. */
const BEFORE = { captureRule: "soft", captureShare: 0.75, levelGame: "draw" } as const;

const SCORING: Rule[] = [
  { name: "before (11 of 14)", config: {} },
  { name: "10 of 14", config: { captureShare: 0.7 } },
  { name: "9 of 14", config: { captureShare: 0.6 } },
  { name: "1 point per tile", config: { tileValue: 1 } },
  { name: "3 points per tile", config: { tileValue: 3 } },
];

const FIRST_MOVE: Rule[] = [11, 10, 9].flatMap((contacts): Rule[] => {
  const config = { captureShare: contacts / 14 - 0.01 };
  return [
    { name: `${contacts} of 14`, config },
    { name: `${contacts}, opening at centre`, config, opening: "centre" },
    { name: `${contacts}, opening at rim`, config, opening: "rim" },
    { name: `${contacts}, 1 tile then 2 each`, config, doubleTurns: true },
  ];
});

/** Just the contact counts, for slower levels. */
const CONTACTS: Rule[] = [10, 9, 8].map((contacts) => ({
  name: `${contacts} of 14`,
  config: { captureShare: contacts / 14 - 0.01 },
}));

/** The rule that was chosen, against what it replaced. */
const CHOSEN: Rule[] = [
  { name: "before (11 of 14)", config: {} },
  {
    name: "now (game defaults)",
    config: { captureShare: DEFAULT_CONFIG.captureShare, levelGame: DEFAULT_CONFIG.levelGame },
  },
];

const SETS: Record<string, Rule[]> = {
  chosen: CHOSEN,
  scoring: SCORING,
  first: FIRST_MOVE,
  contacts: CONTACTS,
};

/** Distance of a placement's centre from the middle of the board. */
function fromCentre(move: Move): number {
  const points = move.cells.flatMap((c) => cellVertices(c)).map(toCartesian);
  const mean = (pick: (p: { x: number; y: number }) => number) =>
    points.reduce((n, p) => n + pick(p), 0) / points.length;
  return Math.hypot(mean((p) => p.x), mean((p) => p.y));
}

/** A random opening from the tenth of placements nearest the centre or rim. */
function openingMove(state: GameState, where: "centre" | "rim", random: () => number): Move {
  const moves = legalMoves(state)
    .map((move) => ({ move, d: fromCentre(move) }))
    .sort((a, b) => (where === "centre" ? a.d - b.d : b.d - a.d));
  return moves[Math.floor(random() * Math.ceil(moves.length / 10))].move;
}

interface Outcome {
  rule: number;
  line: string;
  winner: PlayerId | "draw";
  by: "score" | "tiles" | "second" | "nothing";
  conversions: [number, number];
  tiles: [number, number];
  placed: [number, number];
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

function play(rules: Rule[], rule: number, game: number, level: Level, seed: number): Outcome {
  const { config, opening, doubleTurns } = rules[rule];
  const random = rng(seed + game);
  const state = createGame({ boardRadius: 4, ...BEFORE, ...config });
  let turn = 0;
  while (!state.finished) {
    if (doubleTurns) state.current = Math.floor((turn + 1) / 2) % 2 === 0 ? 0 : 1;
    const move =
      turn === 0 && opening ? openingMove(state, opening, random) : chooseMove(state, { level, random });
    turn++;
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
    placed: [0, 1].map(
      (p) => state.history.filter((h) => h.player === p && h.move).length,
    ) as [number, number],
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

function report(rules: Rule[], outcomes: Outcome[]): void {
  const row = (cells: string[]) =>
    console.log(cells.map((c, i) => (i === 0 ? c.padEnd(28) : c.padStart(13))).join(""));

  row(["rule", "distinct", "conv/game", "any conv", "score level", "draws", "first seat", "fewer conv"]);
  rules.forEach(({ name }, rule) => {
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

  const breaks: [string, (o: Outcome) => PlayerId | "draw"][] = [
    ["more tiles held (before)", (o) => larger(o.tiles)],
    ["same, second seat wins ties", (o) => larger([o.tiles[0], o.tiles[1] + 0.5])],
    ["extra placement not counted", (o) => larger([o.tiles[0] - o.placed[0], o.tiles[1] - o.placed[1]])],
    ["second seat gets 1.5 tiles", (o) => larger([o.tiles[0], o.tiles[1] + 1.5])],
    ["largest joined group", (o) => larger(o.group)],
    ["always a draw", () => "draw"],
  ];
  rules.forEach(({ name, opening, doubleTurns, config }, rule) => {
    if (opening || doubleTurns || config.tileValue || config.levelGame) return;
    const games = outcomes.filter((o) => o.rule === rule);
    const level = games.filter((o) => o.by !== "score");
    const scored = games.filter((o) => o.by === "score");
    console.log(
      `\ntiebreaks at ${name}: ${level.length} of ${games.length} games end level on score; ` +
        `first seat wins ${firstSeat(scored.map((o) => o.winner))} of the rest`,
    );
    row(["tiebreak", "draws", "first seat"]);
    for (const [label, decide] of breaks) {
      const all = games.map((o) => (o.by === "score" ? o.winner : decide(o)));
      row([label, share(all.filter((w) => w === "draw").length, all.length), firstSeat(all)]);
    }
  });
}

if (isMainThread) {
  const arg = (name: string, fallback: string) => {
    const i = process.argv.indexOf(`--${name}`);
    return i < 0 ? fallback : process.argv[i + 1];
  };
  const games = Number(arg("games", "240"));
  const level = arg("level", "greedy") as Level;
  const threads = Number(arg("threads", "3"));
  const seed = Number(arg("seed", "1"));
  const set = arg("set", "scoring");
  if (!SETS[set]) throw new Error(`unknown --set "${set}"; try ${Object.keys(SETS).join(" or ")}`);

  console.log(`${level} against ${level}, ${games} games per rule, radius 4, seed ${seed}\n`);

  const outcomes = await Promise.all(
    Array.from({ length: threads }, (_, thread) =>
      new Promise<Outcome[]>((resolve, reject) => {
        const worker = new Worker(new URL(import.meta.url), {
          workerData: { games, level, threads, thread, set, seed },
        });
        worker.once("message", resolve);
        worker.once("error", reject);
      }),
    ),
  );
  report(SETS[set], outcomes.flat());
} else {
  const { games, level, threads, thread, set, seed } = workerData;
  const rules = SETS[set];
  const out: Outcome[] = [];
  for (let game = thread; game < games; game += threads) {
    for (let rule = 0; rule < rules.length; rule++) out.push(play(rules, rule, game, level, seed));
  }
  parentPort!.postMessage(out);
}
