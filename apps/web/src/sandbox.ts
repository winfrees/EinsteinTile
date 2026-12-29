/**
 * The in-app sandbox: run AI-versus-AI batches and get data back.
 *
 * Same simulation package the CLI uses, so a result obtained here and one from
 * `tools/simulate.ts` are the same computation.
 *
 * Batches run in a worker. A deep-versus-normal game takes close to four
 * seconds of solid computation, so running on the main thread froze the page
 * for the duration of each game — progress crawled forward once every few
 * seconds and the tab looked hung. Off-thread, the page stays fluid, every
 * finished game reports immediately, and cancelling is instant because the
 * worker can simply be terminated: the records already posted are safe on this
 * side.
 */

import type { Level } from "../../../packages/ai/src/player.js";
import { DEFAULT_CONFIG } from "../../../packages/rules/src/game.js";
import {
  formatReport,
  summarize,
  toCsv,
  toJson,
  toMoveCsv,
} from "../../../packages/sim/src/report.js";
import { DEFAULT_SETUP, runGame } from "../../../packages/sim/src/runner.js";
import type { GameRecord, SimResult, SimSetup } from "../../../packages/sim/src/types.js";

interface WorkerProgress {
  type: "progress";
  done: number;
  total: number;
  record: GameRecord;
}
interface WorkerDone {
  type: "done";
}
interface WorkerFailure {
  type: "error";
  game: number;
  message: string;
  stack?: string;
}
type WorkerMessage = WorkerProgress | WorkerDone | WorkerFailure;

let worker: Worker | null = null;
let running = false;
let records: GameRecord[] = [];
let activeSetup: SimSetup | null = null;
let startedAtMs = 0;
let startedAtIso = "";
let latest: SimResult | null = null;
let lastReportAt = 0;
let ticker: number | null = null;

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
      captureShare: num("sim-share", DEFAULT_CONFIG.captureShare),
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

// --- progress display --------------------------------------------------------

const text = (id: string, s: string) => {
  const el = $(id);
  if (el) el.textContent = s;
};

/** m:ss, which is the right resolution for runs measured in minutes. */
function clock(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

function setBar(done: number, total: number, state: "idle" | "running" | "done" | "error"): void {
  const fill = $("sim-bar-fill");
  const bar = $("sim-bar");
  const fraction = total === 0 ? 0 : done / total;
  if (fill) fill.style.width = `${(fraction * 100).toFixed(1)}%`;
  if (bar) {
    bar.dataset.state = state;
    bar.setAttribute("aria-valuenow", String(done));
    bar.setAttribute("aria-valuemax", String(total));
  }
  text("sim-percent", total === 0 ? "" : `${Math.round(fraction * 100)}%`);
}

function renderProgress(): void {
  if (!activeSetup) return;
  const done = records.length;
  const total = activeSetup.games;
  const elapsed = performance.now() - startedAtMs;

  text("sim-count", `${done} / ${total} games`);

  // An estimate is only worth showing once a game has actually finished; before
  // that the per-game cost is unknown and any number would be invented.
  if (done === 0) {
    text("sim-time", `${clock(elapsed)} elapsed · estimating…`);
  } else {
    const perGame = elapsed / done;
    const left = perGame * (total - done);
    text(
      "sim-time",
      `${clock(elapsed)} elapsed · ${
        done === total ? `${(perGame / 1000).toFixed(1)}s per game` : `~${clock(left)} left`
      }`,
    );
  }

  const s = summarize(records);
  const a = activeSetup.players[0].label;
  const b = activeSetup.players[1].label;
  text(
    "sim-tally",
    done === 0 ? "" : `${a} ${s.wins.A} — ${s.wins.B} ${b} · ${s.wins.draw} drawn`,
  );

  const last = records[records.length - 1];
  text(
    "sim-last",
    last
      ? `game ${last.index + 1}: ${
          last.winnerLabel === "draw" ? "drawn" : `${last.winnerLabel} won`
        }, ${last.conversions[0] + last.conversions[1]} converted, ${last.placements} placed`
      : "",
  );

  setBar(done, total, running ? "running" : "done");
}

/**
 * Games finish seconds apart, so redrawing only on completion leaves the clock
 * frozen through the whole of a slow game — which reads as a stall. A light
 * tick keeps elapsed time and the estimate moving between results.
 */
function startTicker(): void {
  stopTicker();
  ticker = window.setInterval(renderProgress, 250);
}

function stopTicker(): void {
  if (ticker !== null) {
    window.clearInterval(ticker);
    ticker = null;
  }
}

function setRunning(on: boolean): void {
  running = on;
  if (on) startTicker();
  else stopTicker();
  const run = $<HTMLButtonElement>("sim-run");
  const stop = $<HTMLButtonElement>("sim-cancel");
  if (run) run.disabled = on;
  if (stop) stop.disabled = !on;
  const panel = $("sim-progress");
  if (panel) panel.dataset.active = on ? "true" : "false";
}

function enableDownloads(on: boolean): void {
  for (const id of ["sim-json", "sim-csv"]) {
    const el = $<HTMLButtonElement>(id);
    if (el) el.disabled = !on;
  }
  const moves = $<HTMLButtonElement>("sim-moves-csv");
  if (moves) moves.disabled = !on || !(latest?.setup.collectMoves ?? false);
}

function showError(message: string, game: number): void {
  setBar(records.length, activeSetup?.games ?? 0, "error");
  text("sim-count", `failed on game ${game + 1}`);
  text("sim-time", message);
  text("sim-last", "");
  const el = $("sim-progress");
  if (el) el.dataset.error = "true";
}

// --- running -----------------------------------------------------------------

function buildResult(setup: SimSetup): SimResult {
  return {
    setup,
    config: { ...DEFAULT_CONFIG, ...setup.config },
    records,
    startedAt: startedAtIso,
    durationMs: performance.now() - startedAtMs,
  };
}

function onGame(record: GameRecord): void {
  records.push(record);
  renderProgress();

  // Refresh the full report as results arrive, but not on every game — it is
  // recomputed from scratch and a 500-game run would spend real time on it.
  const now = performance.now();
  if (now - lastReportAt > 600) {
    lastReportAt = now;
    if (activeSetup) {
      const report = $("sim-report");
      if (report) report.textContent = formatReport(buildResult(activeSetup));
    }
  }
}

function finish(reason: "done" | "stopped"): void {
  if (!activeSetup) return;
  latest = buildResult(activeSetup);
  setRunning(false);
  renderProgress();
  setBar(records.length, activeSetup.games, "done");

  const report = $("sim-report");
  if (report) {
    report.textContent =
      records.length > 0 ? formatReport(latest) : "no games completed";
  }
  if (reason === "stopped") {
    text("sim-count", `stopped at ${records.length} / ${activeSetup.games} games`);
  }
  enableDownloads(records.length > 0);
}

function teardown(): void {
  if (worker) {
    worker.terminate();
    worker = null;
  }
}

/** The first field whose value its own limits reject, if any. */
function firstInvalidField(): HTMLInputElement | null {
  const inputs = document.querySelectorAll<HTMLInputElement>("#panel-sandbox input");
  const rejected = ({ validity: v }: HTMLInputElement): boolean =>
    v.badInput || v.valueMissing || v.rangeUnderflow || v.rangeOverflow;
  return Array.from(inputs).find(rejected) ?? null;
}

export function runBatch(): void {
  if (running) return;

  const invalid = firstInvalidField();
  if (invalid) {
    const name = invalid.closest("label")?.textContent?.trim() ?? "A setting";
    setBar(0, 0, "error");
    for (const id of ["sim-percent", "sim-tally", "sim-last"]) text(id, "");
    text("sim-count", "not started");
    text("sim-time", `${name}: ${invalid.validationMessage}`);
    const progress = $("sim-progress");
    if (progress) progress.dataset.error = "true";
    invalid.focus();
    return;
  }

  const setup = readSetup();
  records = [];
  activeSetup = setup;
  startedAtMs = performance.now();
  startedAtIso = new Date().toISOString();
  lastReportAt = 0;
  latest = null;

  const panel = $("sim-progress");
  if (panel) panel.dataset.error = "false";

  setRunning(true);
  enableDownloads(false);
  setBar(0, setup.games, "running");
  renderProgress();

  const report = $("sim-report");
  if (report) report.textContent = "";

  try {
    worker = new Worker(new URL("./sim-worker.js", import.meta.url), { type: "module" });
  } catch {
    worker = null;
  }

  if (!worker) {
    runOnMainThread(setup);
    return;
  }

  worker.onmessage = (event: MessageEvent<WorkerMessage>) => {
    const message = event.data;
    if (message.type === "progress") onGame(message.record);
    else if (message.type === "done") {
      teardown();
      finish("done");
    } else if (message.type === "error") {
      teardown();
      setRunning(false);
      showError(message.message, message.game);
      enableDownloads(records.length > 0);
      if (records.length > 0 && activeSetup) latest = buildResult(activeSetup);
    }
  };

  worker.onerror = (event) => {
    teardown();
    setRunning(false);
    showError(event.message || "worker failed to start", records.length);
  };

  worker.postMessage({ type: "run", setup });
}

/**
 * Fallback for environments without module workers. Still sliced, but the
 * caveat is real: a slow matchup will make the page stutter, because a single
 * game cannot be interrupted.
 */
function runOnMainThread(setup: SimSetup): void {
  let index = 0;
  const step = () => {
    if (!running) {
      finish("stopped");
      return;
    }
    try {
      onGame(runGame(setup, index));
      index += 1;
    } catch (error) {
      setRunning(false);
      showError(error instanceof Error ? error.message : String(error), index);
      return;
    }
    if (index < setup.games) window.setTimeout(step, 0);
    else finish("done");
  };
  window.setTimeout(step, 0);
}

// --- export ------------------------------------------------------------------

function download(name: string, body: string, type: string): void {
  const blob = new Blob([body], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

const stamp = () => new Date().toISOString().replace(/[:.]/g, "-");

export function initSandbox(): void {
  $("sim-run")?.addEventListener("click", () => runBatch());

  $("sim-cancel")?.addEventListener("click", () => {
    if (!running) return;
    teardown();
    setRunning(false);
    finish("stopped");
  });

  $("sim-json")?.addEventListener("click", () => {
    if (latest) download(`einsteintile-sim-${stamp()}.json`, toJson(latest), "application/json");
  });

  $("sim-csv")?.addEventListener("click", () => {
    if (latest) download(`einsteintile-sim-${stamp()}.csv`, toCsv(latest.records), "text/csv");
  });

  $("sim-moves-csv")?.addEventListener("click", () => {
    if (latest?.setup.collectMoves) {
      download(`einsteintile-moves-${stamp()}.csv`, toMoveCsv(latest.records), "text/csv");
    }
  });

  enableDownloads(false);
  setRunning(false);
  setBar(0, 0, "idle");
}

/** Exposed for the browser test harness. */
export function lastResult(): SimResult | null {
  return latest;
}
