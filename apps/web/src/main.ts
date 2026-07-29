/**
 * Hot-seat EinsteinTile.
 *
 * Rendering is straight SVG: one path per kite for the grid and hit-testing,
 * one path per placed tile. The engine is imported unchanged from
 * packages/rules — the UI holds no game logic of its own beyond selecting an
 * orientation and asking the engine what is legal.
 */

import { HAT_ORIENTATIONS } from "../../../packages/geometry/src/hat.js";
import { type Cell, cellVertices } from "../../../packages/geometry/src/kite.js";
import { type Pt, toCartesian } from "../../../packages/geometry/src/point.js";
import { outline } from "../../../packages/geometry/src/polykite.js";
import {
  applyMove,
  boardCells,
  createGame,
  encirclement,
  type GameState,
  handOf,
  legalMoves,
  type Move,
  pass,
  type PlayerId,
  winner,
} from "../../../packages/rules/src/game.js";

const SCALE = 15;
const PLAYER_NAMES = ["Amber", "Teal"];

let state: GameState;
let orientation = 0;
let hover: Move | null = null;
let history: GameState[] = [];
let boardRadius = 3;

const svg = document.getElementById("board") as unknown as SVGSVGElement;
const gridLayer = document.getElementById("grid") as unknown as SVGGElement;
const tileLayer = document.getElementById("tiles") as unknown as SVGGElement;
const ghostLayer = document.getElementById("ghost") as unknown as SVGGElement;

// --- projection --------------------------------------------------------------

function project(p: Pt): [number, number] {
  const { x, y } = toCartesian(p);
  return [x * SCALE, -y * SCALE]; // negate y so the maths orientation survives
}

function pathOf(loop: Pt[]): string {
  return `${loop
    .map((p, i) => {
      const [x, y] = project(p);
      return `${i === 0 ? "M" : "L"}${x.toFixed(2)} ${y.toFixed(2)}`;
    })
    .join("")}Z`;
}

// --- setup -------------------------------------------------------------------

function newGame(): void {
  state = createGame({ boardRadius });
  history = [];
  orientation = 0;
  hover = null;
  drawGrid();
  render();
}

function snapshot(g: GameState): GameState {
  return {
    ...g,
    board: new Map(g.board),
    tiles: new Map([...g.tiles].map(([k, v]) => [k, { ...v, cells: [...v.cells] }])),
    inventories: [{ ...g.inventories[0] }, { ...g.inventories[1] }],
    scores: [...g.scores] as [number, number],
    captures: [...g.captures] as [number, number],
    history: [...g.history],
  };
}

function drawGrid(): void {
  const cells = [...boardCells(boardRadius)];
  gridLayer.replaceChildren();

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const cell of cells) {
    const vs = cellVertices(cell);
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", pathOf(vs));
    path.setAttribute("class", "kite");
    path.dataset.cell = String(cell);
    path.addEventListener("pointerenter", () => onHover(cell));
    path.addEventListener("pointerdown", () => onClick(cell));
    gridLayer.appendChild(path);

    for (const v of vs) {
      const [x, y] = project(v);
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
    }
  }

  const pad = 20;
  svg.setAttribute(
    "viewBox",
    `${minX - pad} ${minY - pad} ${maxX - minX + 2 * pad} ${maxY - minY + 2 * pad}`,
  );
}

// --- interaction -------------------------------------------------------------

function movesAt(cell: Cell): Move[] {
  return legalMoves(state).filter((m) => m.cells.includes(cell));
}

/** Prefer the currently selected orientation; otherwise show nothing. */
function pickMove(cell: Cell): Move | null {
  const here = movesAt(cell);
  return here.find((m) => m.orientation === orientation) ?? null;
}

function onHover(cell: Cell): void {
  if (state.finished) return;
  hover = pickMove(cell);
  renderGhost();
}

function onClick(cell: Cell): void {
  if (state.finished) return;
  const move = pickMove(cell);
  if (!move) {
    flashMessage("No legal placement there in this orientation — press R or F.");
    return;
  }
  history.push(snapshot(state));
  applyMove(state, move);
  hover = null;
  render();
}

function cycleRotation(delta: number): void {
  const hand = orientation >= 6 ? 6 : 0;
  const r = (((orientation - hand + delta) % 6) + 6) % 6;
  orientation = hand + r;
  renderGhost();
  renderStatus();
}

function toggleHand(): void {
  orientation = orientation >= 6 ? orientation - 6 : orientation + 6;
  renderGhost();
  renderStatus();
}

function undo(): void {
  const prev = history.pop();
  if (!prev) return;
  state = prev;
  hover = null;
  render();
}

// --- rendering ---------------------------------------------------------------

function render(): void {
  renderTiles();
  renderGhost();
  renderStatus();
}

function renderTiles(): void {
  tileLayer.replaceChildren();
  for (const tile of state.tiles.values()) {
    const loop = outline(tile.cells);
    if (!loop) continue;
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", pathOf(loop));
    path.setAttribute(
      "class",
      `tile p${tile.owner}${tile.reflected ? " reflected" : ""}`,
    );

    const threat = encirclement(state, tile.id);
    if (threat >= 0.999) path.classList.add("doomed");
    else if (threat >= 0.7) path.classList.add("threatened");

    path.addEventListener("pointerenter", () => {
      showTileInfo(tile.id, threat);
    });
    tileLayer.appendChild(path);
  }
}

function renderGhost(): void {
  ghostLayer.replaceChildren();
  if (!hover || state.finished) return;
  const loop = outline(hover.cells);
  if (!loop) return;
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", pathOf(loop));
  path.setAttribute(
    "class",
    `ghost p${state.current}${hover.orientation >= 6 ? " reflected" : ""}`,
  );
  ghostLayer.appendChild(path);
}

function text(id: string, value: string): void {
  const el = document.getElementById(id);
  if (el) el.textContent = value;
}

function renderStatus(): void {
  const w = winner(state);
  const hand = handOf(orientation);

  text("turn", state.finished ? "Game over" : `${PLAYER_NAMES[state.current]} to place`);
  text(
    "result",
    state.finished
      ? w === "draw"
        ? "Drawn."
        : w === null
          ? ""
          : `${PLAYER_NAMES[w]} wins.`
      : "",
  );
  text("orientation", `${hand}-handed, rotation ${orientation % 6}`);

  for (const p of [0, 1] as PlayerId[]) {
    text(`score-${p}`, String(state.scores[p]));
    text(`captures-${p}`, String(state.captures[p]));
    text(`right-${p}`, String(state.inventories[p].right));
    text(`left-${p}`, String(state.inventories[p].left));
  }

  const legal = state.finished ? 0 : legalMoves(state).length;
  text("legal", String(legal));

  const threats = [...state.tiles.values()]
    .map((t) => ({ t, e: encirclement(state, t.id) }))
    .filter((x) => x.e >= 0.7)
    .sort((a, b) => b.e - a.e)
    .slice(0, 5);
  const list = document.getElementById("threats");
  if (list) {
    list.replaceChildren();
    if (threats.length === 0) {
      const li = document.createElement("li");
      li.className = "muted";
      li.textContent = "None yet.";
      list.appendChild(li);
    }
    for (const { t, e } of threats) {
      const li = document.createElement("li");
      li.innerHTML =
        `<span class="swatch p${t.owner}"></span>` +
        `${PLAYER_NAMES[t.owner]} tile #${t.id}` +
        `${t.reflected ? " (left)" : ""} — ${Math.round(e * 100)}% enclosed`;
      list.appendChild(li);
    }
  }

  document.body.dataset.player = String(state.current);
}

function showTileInfo(id: number, threat: number): void {
  const tile = state.tiles.get(id);
  if (!tile) return;
  flashMessage(
    `Tile #${id}: ${PLAYER_NAMES[tile.owner]}, ` +
      `${tile.reflected ? "left" : "right"}-handed, ` +
      `${Math.round(threat * 100)}% enclosed.`,
  );
}

let flashTimer: number | undefined;
function flashMessage(msg: string): void {
  text("message", msg);
  window.clearTimeout(flashTimer);
  flashTimer = window.setTimeout(() => text("message", ""), 3200);
}

// --- wiring ------------------------------------------------------------------

document.getElementById("new")?.addEventListener("click", newGame);
document.getElementById("undo")?.addEventListener("click", undo);
document.getElementById("rotate")?.addEventListener("click", () => cycleRotation(1));
document.getElementById("flip")?.addEventListener("click", toggleHand);
document.getElementById("pass")?.addEventListener("click", () => {
  if (state.finished) return;
  history.push(snapshot(state));
  pass(state);
  render();
});

document.getElementById("radius")?.addEventListener("change", (e) => {
  boardRadius = Number((e.target as HTMLSelectElement).value);
  newGame();
});

window.addEventListener("keydown", (e) => {
  if (e.key === "r" || e.key === "R") cycleRotation(e.shiftKey ? -1 : 1);
  if (e.key === "f" || e.key === "F") toggleHand();
  if (e.key === "u" || e.key === "U") undo();
});

svg.addEventListener("pointerleave", () => {
  hover = null;
  renderGhost();
});

// Twelve orientations, and the UI never lets you pick a thirteenth.
console.assert(HAT_ORIENTATIONS.length === 12, "expected 12 orientations");

newGame();
