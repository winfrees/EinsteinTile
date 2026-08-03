/**
 * The in-app sandbox: run AI-versus-AI batches and get data back.
 *
 * Same simulation package the CLI uses, so a result obtained here and one
 * obtained from `tools/simulate.ts` are the same computation. Games run in
 * short slices on a timer rather than in one blocking loop, because a batch of
 * search-level games takes tens of seconds and the page has to stay alive —
 * and because a run you cannot cancel is a run you will not start.
 */

import type { Level } from "../../../packages/ai/src/player.js";
import { DEFAULT_CONFIG } from "../../../packages/rules/src/game.js";
import { formatReport, summarize, toCsv, toJson, toMoveCsv } from "../../../packages/sim/src/report.js";
import { DEFAULT_SETUP, runGame } from "../../../packages/sim/src/runner.js";
import type { GameRecord, SimResult, SimSetup } from "../../../packages/sim/src/types.js";

/** Each slice runs whole games until this budget is spent, then yields. */
const SLICE_MS = 70;

let cancelled = false;
let running = false;
let latest: SimResult | null = null;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T | null;
const value = (id: string, fallback: string): string => $<HTMLInputElement>(id)?.value ?? fallback;
const num = (id: string, fallback: number): number => {
  const raw = Number($<HTMLInputElement>(id)?.value);
  return Number.isFinite(raw) ? raw : fallback;
};

function readSetup(): SimSetup {
  return {
    ...DEFAULT_SETUP,
    games: Math.max(1, Math.min(500, Math.round(num("sim-games", 20)))),
    seed: Math.round(num("sim-seed", 1)),
    config: {
      boardRadius: Math.round(num("sim-radius", 4)),
      captureRule: value("sim-rule", "soft") as "strict" | "soft",
      captureShare: num("sim-share", 0.75),
      captureMode: value("sim-mode", "convert") as "convert" | "remove",
      conversionBonus: num("sim-bonus", 0.05),
      inventory: {
        right: Math.round(num("sim-right", 27)),
        left: Math.round(num("sim-left", 4)),
      },
    },
    players: [
      { label: "A", level: value("sim-a", "search") as Level },
      { label: "B", level: value("sim-b", "greedy") as Level },
    ],
    collectMoves: $<HTMLInputElement>("sim-moves")?.checked ?? false,
  };
}

function setStatus(text: string): void {
  const el = $("sim-status");
  if (el) el.textContent = text;
}

function setRunning(on: boolean): void {
  running = on;
  const run = $<HTMLButtonElement>("sim-run");
  const stop = $<HTMLButtonElement>("sim-cancel");
  if (run) run.disabled = on;
  if (stop) stop.disabled = !on;
}

function enableDownloads(on: boolean): void {
  for (const id of ["sim-json", "sim-csv", "sim-moves-csv"]) {
    const el = $<HTMLButtonElement>(id);
    if (el) el.disabled = !on;
  }
  const moves = $<HTMLButtonElement>("sim-moves-csv");
  if (moves && on) moves.disabled = !(latest?.setup.collectMoves ?? false);
}

/** Run a batch without freezing the page. */
export function runBatch(): void {
  if (running) return;

  const setup = readSetup();
  const records: GameRecord[] = [];
  const startedAt = new Date().toISOString();
  const started = performance.now();

  cancelled = false;
  setRunning(true);
  enableDownloads(false);
  setStatus(`0 / ${setup.games}`);

  let index = 0;

  const slice = () => {
    const deadline = performance.now() + SLICE_MS;
    // Check the clock between games rather than inside one: a single game is
    // the smallest unit that produces a usable record.
    while (index < setup.games && !cancelled && performance.now() < deadline) {
      records.push(runGame(setup, index));
      index++;
    }

    setStatus(
      cancelled
        ? `stopped at ${index} / ${setup.games}`
        : `${index} / ${setup.games}`,
    );

    if (index < setup.games && !cancelled) {
      window.setTimeout(slice, 0);
      return;
    }

    latest = {
      setup,
      config: { ...DEFAULT_CONFIG, ...setup.config },
      records,
      startedAt,
      durationMs: performance.now() - started,
    };
    finish();
  };

  window.setTimeout(slice, 0);
}

function finish(): void {
  setRunning(false);
  if (!latest || latest.records.length === 0) {
    setStatus("no games completed");
    return;
  }

  const report = $("sim-report");
  if (report) report.textContent = formatReport(latest);

  const s = summarize(latest.records);
  setStatus(
    `${latest.records.length} games in ${(latest.durationMs / 1000).toFixed(1)}s — ` +
      `A ${s.wins.A}–${s.wins.B} B, ${s.wins.draw} drawn`,
  );
  enableDownloads(true);
}

function download(name: string, text: string, type: string): void {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function stamp(): string {
  return new Date().toISOString().replace(/[:.]/g, "-");
}

export function initSandbox(): void {
  $("sim-run")?.addEventListener("click", () => runBatch());

  $("sim-cancel")?.addEventListener("click", () => {
    cancelled = true;
  });

  $("sim-json")?.addEventListener("click", () => {
    if (latest) download(`einsteintile-sim-${stamp()}.json`, toJson(latest), "application/json");
  });

  $("sim-csv")?.addEventListener("click", () => {
    if (latest) {
      download(`einsteintile-sim-${stamp()}.csv`, toCsv(latest.records), "text/csv");
    }
  });

  $("sim-moves-csv")?.addEventListener("click", () => {
    if (latest?.setup.collectMoves) {
      download(`einsteintile-moves-${stamp()}.csv`, toMoveCsv(latest.records), "text/csv");
    }
  });

  enableDownloads(false);
  setRunning(false);
}

/** Exposed for the browser test harness. */
export function lastResult(): SimResult | null {
  return latest;
}
