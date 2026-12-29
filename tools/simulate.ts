/**
 * The simulation harness: run AI-versus-AI games, report, and export.
 *
 * The sandbox exists so rule changes can be argued from data. A sweep varies
 * one setting across several values and prints them side by side, which is the
 * shape almost every balance question takes.
 *
 *   node build/tools/simulate.js --games 40
 *   node build/tools/simulate.js --a search --b greedy --radius 4 --games 60
 *   node build/tools/simulate.js --sweep share=0.6,0.7,0.75,0.8 --games 30
 *   node build/tools/simulate.js --sweep mode=convert,remove --out runs/
 *   node build/tools/simulate.js --games 20 --moves --out runs/   # per-ply CSV
 */

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import type { Level } from "../packages/ai/src/player.js";
import { DEFAULT_CONFIG, type GameConfig } from "../packages/rules/src/game.js";
import {
  formatComparison,
  formatReport,
  toCsv,
  toJson,
  toMoveCsv,
} from "../packages/sim/src/report.js";
import { DEFAULT_SETUP, runSimulation } from "../packages/sim/src/runner.js";
import type { SimResult, SimSetup } from "../packages/sim/src/types.js";

// --- arguments ---------------------------------------------------------------

function parseArgs(argv: string[]): Map<string, string> {
  const out = new Map<string, string>();
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (!token.startsWith("--")) continue;
    const key = token.slice(2);
    const next = argv[i + 1];
    if (next === undefined || next.startsWith("--")) {
      out.set(key, "true");
    } else {
      out.set(key, next);
      i++;
    }
  }
  return out;
}

const args = parseArgs(process.argv.slice(2));
const flag = (name: string, fallback = false) =>
  args.has(name) ? args.get(name) !== "false" : fallback;
const number = (name: string, fallback: number) =>
  args.has(name) ? Number(args.get(name)) : fallback;

/** Settings shared by every run in this invocation. */
function baseConfig(): Partial<GameConfig> {
  const config: Partial<GameConfig> = {
    boardRadius: number("radius", 4),
    captureRule: (args.get("rule") ?? "soft") as "strict" | "soft",
    captureShare: number("share", DEFAULT_CONFIG.captureShare),
    levelGame: (args.get("ties") ?? DEFAULT_CONFIG.levelGame) as "second" | "draw",
    captureMode: (args.get("mode") ?? "convert") as "convert" | "remove",
    conversionBonus: number("bonus", 0.05),
    captureValue: number("value", 10),
    tileValue: number("tile-value", 0),
  };
  if (args.has("right") || args.has("left")) {
    config.inventory = { right: number("right", 27), left: number("left", 4) };
  }
  return config;
}

function baseSetup(): SimSetup {
  return {
    ...DEFAULT_SETUP,
    games: number("games", 20),
    seed: number("seed", 1),
    config: baseConfig(),
    players: [
      { label: args.get("labelA") ?? "A", level: (args.get("a") ?? "search") as Level },
      { label: args.get("labelB") ?? "B", level: (args.get("b") ?? "greedy") as Level },
    ],
    alternateSeats: !flag("fixed-seats"),
    collectMoves: flag("moves"),
    maxTurns: number("max-turns", 400),
  };
}

/** `--sweep share=0.6,0.7` becomes one run per value. */
function parseSweep(): { key: string; values: string[] } | null {
  const raw = args.get("sweep");
  if (!raw) return null;
  const [key, list] = raw.split("=");
  if (!key || !list) {
    console.error(`bad --sweep "${raw}"; expected key=v1,v2,...`);
    process.exit(1);
  }
  return { key, values: list.split(",") };
}

const SWEEP_KEYS: Record<string, keyof GameConfig> = {
  share: "captureShare",
  mode: "captureMode",
  rule: "captureRule",
  bonus: "conversionBonus",
  radius: "boardRadius",
  value: "captureValue",
  ties: "levelGame",
  "tile-value": "tileValue",
};

function applySweep(setup: SimSetup, key: string, value: string): SimSetup {
  if (key === "opponent") {
    return { ...setup, players: [setup.players[0], { label: value, level: value as Level }] };
  }
  const field = SWEEP_KEYS[key];
  if (!field) {
    console.error(
      `unknown sweep key "${key}"; try one of ${Object.keys(SWEEP_KEYS).join(", ")}, opponent`,
    );
    process.exit(1);
  }
  const parsed: unknown =
    ["captureMode", "captureRule", "levelGame"].includes(field) ? value : Number(value);
  return { ...setup, config: { ...setup.config, [field]: parsed } };
}

// --- run ---------------------------------------------------------------------

const sweep = parseSweep();
const setup = baseSetup();
const results: SimResult[] = [];

const progress = (done: number, total: number) => {
  if (process.stderr.isTTY) process.stderr.write(`\r  ${done}/${total} games`);
  else if (done === total) process.stderr.write(`  ${done}/${total} games\n`);
};

if (sweep) {
  console.log(`sweeping ${sweep.key} over ${sweep.values.join(", ")}\n`);
  for (const value of sweep.values) {
    const s = applySweep(setup, sweep.key, value);
    process.stderr.write(`${sweep.key}=${value}\n`);
    results.push(runSimulation(s, progress));
    if (process.stderr.isTTY) process.stderr.write("\n");
  }
  console.log(
    formatComparison(results, sweep.key === "opponent" ? "opponent" : SWEEP_KEYS[sweep.key]),
  );
  console.log("");
  for (const result of results) console.log(`${formatReport(result)}\n`);
} else {
  results.push(runSimulation(setup, progress));
  if (process.stderr.isTTY) process.stderr.write("\n");
  console.log(formatReport(results[0]));
}

// --- export ------------------------------------------------------------------

const out = args.get("out");
if (out) {
  mkdirSync(out, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");

  results.forEach((result, i) => {
    const tag = results.length > 1 ? `-${sweep?.key}-${sweep?.values[i]}` : "";
    const base = join(out, `sim-${stamp}${tag}`);

    writeFileSync(`${base}.json`, toJson(result));
    writeFileSync(`${base}.csv`, toCsv(result.records));
    writeFileSync(`${base}.txt`, `${formatReport(result)}\n`);
    if (setup.collectMoves) writeFileSync(`${base}-moves.csv`, toMoveCsv(result.records));
    console.error(`wrote ${base}.{json,csv,txt}${setup.collectMoves ? ",-moves.csv" : ""}`);
  });

  if (results.length > 1) {
    const comparison = formatComparison(
      results,
      sweep!.key === "opponent" ? "opponent" : SWEEP_KEYS[sweep!.key],
    );
    const path = join(out, `sim-${stamp}-comparison.txt`);
    writeFileSync(path, `${comparison}\n`);
    console.error(`wrote ${path}`);
  }
}
