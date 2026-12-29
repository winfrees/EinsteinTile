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
import type { Level } from "../../../packages/ai/src/player.js";
import { AiTurn, type AiWorker } from "./ai-turn.js";
import { initSandbox } from "./sandbox.js";
import { startPlacement } from "./start.js";
import { initTabs } from "./tabs.js";
import {
  conversionText,
  OUTLINE,
  outlineText,
  PLAYER_NAMES,
  progressText,
  resultText,
  scoringRules,
  standingText,
} from "./scoring.js";
import {
  BINDING_HINTS,
  direction,
  EMPTY_PAD,
  nearestTarget,
  type PadAction,
  type PadSnapshot,
  pressedActions,
  RepeatTimer,
  snapshot,
  stepTarget,
} from "./gamepad.js";
import {
  applyMove,
  boardCells,
  captureProgress,
  captureThreat,
  cloneGame,
  createGame,
  DEFAULT_CONFIG,
  DEFAULT_INVENTORY,
  finalScore,
  type GameState,
  handOf,
  legalMoves,
  type Move,
  pass,
  type PlayerId,
  tileCounts,
} from "../../../packages/rules/src/game.js";

const SCALE = 15;

let state: GameState;
let orientation = 0;
let hover: Move | null = null;
let cursor: { x: number; y: number } | null = null;
let history: GameState[] = [];
let boardRadius = 4;

/** Level playing each seat; null means a human holds it. */
const aiLevels: [Level | null, Level | null] = [null, "search"];
const aiTurn = new AiTurn(
  () =>
    new Worker(new URL("./ai-worker.js", import.meta.url), {
      type: "module",
    }) as unknown as AiWorker,
);
/** Pause between computer moves, so a machine-versus-machine game is watchable. */
let aiDelayMs = 280;
let captureRule: "strict" | "soft" = "soft";
/** Overridable from the query string; see configFromUrl. */
let captureShare = DEFAULT_CONFIG.captureShare;
let inventory = DEFAULT_INVENTORY;

const svg = document.getElementById("board") as unknown as SVGSVGElement;
const gridLayer = document.getElementById("grid") as unknown as SVGGElement;
const tileLayer = document.getElementById("tiles") as unknown as SVGGElement;
const ghostLayer = document.getElementById("ghost") as unknown as SVGGElement;
const hudPath = document.getElementById("hud-path") as unknown as SVGPathElement;
const hudSvg = document.getElementById("hud-tile") as unknown as SVGSVGElement;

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

// --- the oriented tile, detached from the lattice -----------------------------
// The floating cursor tile and the readout both need the Hat's outline
// at a given orientation, positioned freely rather than snapped to cells. Each
// orientation is projected once and cached, centred on its bounding box so it
// sits under the cursor rather than beside it.

type Poly = readonly (readonly [number, number])[];

const ORIENTED: Poly[] = HAT_ORIENTATIONS.map((shape) => {
  const pts = outline(shape)!.map(project);
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
  const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  return pts.map(([x, y]) => [x - cx, y - cy] as const);
});

/** Half-extent covering every orientation, so the readout never rescales. */
const ORIENTED_EXTENT = Math.max(
  ...ORIENTED.flatMap((poly) => poly.map(([x, y]) => Math.max(Math.abs(x), Math.abs(y)))),
);

function polyPath(poly: Poly, dx = 0, dy = 0): string {
  return `${poly
    .map(([x, y], i) => `${i === 0 ? "M" : "L"}${(x + dx).toFixed(2)} ${(y + dy).toFixed(2)}`)
    .join("")}Z`;
}

/** Pointer position in the board's own coordinate system. */
function toBoardPoint(e: PointerEvent): { x: number; y: number } | null {
  const ctm = svg.getScreenCTM();
  if (!ctm) return null;
  const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse());
  return { x: p.x, y: p.y };
}

// --- setup -------------------------------------------------------------------

/**
 * Inventory and board size can be overridden from the query string, e.g.
 * `?right=27&left=4&radius=3`. The balance of n to k is the central open
 * question in the design — see docs/GAME-DESIGN.md — so being able to try a
 * ratio without editing code is worth the handful of lines.
 *
 * Read once, at startup. The address sets where the menus start, and the menus
 * are in charge from then on.
 */
function configFromUrl(): void {
  const params = new URLSearchParams(location.search);
  const radius = Number(params.get("radius"));
  if (Number.isInteger(radius) && radius >= 1 && radius <= 6) boardRadius = radius;
  showRadius();

  const share = Number(params.get("share"));
  if (share > 0 && share <= 1) captureShare = share;

  const count = (key: "right" | "left"): number => {
    const n = Number(params.get(key));
    return params.has(key) && Number.isInteger(n) && n >= 0 ? n : DEFAULT_INVENTORY[key];
  };
  const asked = { right: count("right"), left: count("left") };
  if (asked.right + asked.left > 0) inventory = asked;
}

/** Show the board size in its menu, which lists only the usual three. */
function showRadius(): void {
  const menu = document.getElementById("radius") as HTMLSelectElement | null;
  if (!menu) return;
  const value = String(boardRadius);
  if (!Array.from(menu.options).some((o) => o.value === value)) {
    menu.add(new Option(`radius ${value}`, value));
  }
  menu.value = value;
}

function newGame(): void {
  aiTurn.cancel();
  state = createGame({ boardRadius, inventory, captureRule, captureShare });
  history = [];
  orientation = 0;
  hover = null;
  cursor = null;
  pressedAt = null;
  aiming = "suggested";
  drawGrid();
  render();
}

/**
 * The computer takes its turn after a pause rather than at once, so the player
 * sees their own move land before the reply arrives.
 */
function scheduleAi(): void {
  if (aiTurn.busy || state.finished) return;
  const level = aiLevels[state.current];
  if (level === null) return;

  aiTurn.start(state, level, aiDelayMs, (move) => {
    const before = cloneGame(state);
    if (move) applyMove(state, move);
    else pass(state);
    render();
    announceConversions(before);
  });
  renderStatus();
}

const humanToMove = (): boolean => !aiTurn.busy && aiLevels[state.current] === null;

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

// Legal moves are recomputed once per position, not once per mouse move, and
// each is given a centre in board coordinates so the cursor can be matched
// against them cheaply.
let cachedMoves: Move[] | null = null;
const moveCentres = new Map<Move, [number, number]>();

function currentMoves(): Move[] {
  if (!cachedMoves) {
    cachedMoves = legalMoves(state);
    moveCentres.clear();
    for (const m of cachedMoves) moveCentres.set(m, centreOf(m));
  }
  return cachedMoves;
}

function invalidateMoves(): void {
  cachedMoves = null;
  moveCentres.clear();
}

const centreOf = (move: Move): [number, number] => centreOfCells(move.cells);

/** How far from a placement's centre the cursor may sit and still snap to it. */
const SNAP_RADIUS = ORIENTED_EXTENT;

/**
 * The legal placement nearest the cursor, in the current orientation.
 *
 * The previous version asked a much narrower question — "is there a placement
 * covering the exact kite under the pointer?" — which made most of the board
 * look illegal. In a typical mid-game position only a handful of the 35 legal
 * moves share your current orientation, so unless the cursor happened to land
 * on one of their eight kites you saw nothing, even with an obvious gap in
 * front of you. Matching on proximity instead means the tile is offered
 * wherever it can actually go.
 */
function nearestMove(): Move | null {
  if (!cursor || state.finished) return null;
  let best: Move | null = null;
  let bestDistance = Infinity;
  for (const move of currentMoves()) {
    if (move.orientation !== orientation) continue;
    const centre = moveCentres.get(move);
    if (!centre) continue;
    const d = Math.hypot(centre[0] - cursor.x, centre[1] - cursor.y);
    if (d < bestDistance) {
      bestDistance = d;
      best = move;
    }
  }
  return bestDistance <= SNAP_RADIUS ? best : null;
}

/** Count of placements available in a given orientation. */
function movesFor(o: number): number {
  return currentMoves().filter((m) => m.orientation === o).length;
}

/** Count of placements available in the orientation currently selected. */
function movesInOrientation(): number {
  return movesFor(orientation);
}

let lastInfoTile: number | null = null;

function onHover(cell: Cell): void {
  if (state.finished) return;
  const occupant = state.board.get(cell) ?? null;
  if (occupant !== null && occupant !== lastInfoTile) {
    showTileInfo(occupant);
  }
  lastInfoTile = occupant;
}

/** Places whatever is currently previewed, so what you see is what you get. */
function onClick(): void {
  if (state.finished || !humanToMove()) return;
  if (!hover) {
    const inOrientation = movesInOrientation();
    flashMessage(
      inOrientation === 0
        ? "This orientation does not fit anywhere — press R to rotate or F to flip."
        : "Move closer to a legal spot; this orientation fits in " +
          `${inOrientation} place${inOrientation === 1 ? "" : "s"}.`,
    );
    return;
  }
  const before = cloneGame(state);
  history.push(before);
  applyMove(state, hover);
  aiming = "suggested";
  render();
  announceConversions(before);
}

function announceConversions(before: GameState): void {
  const message = conversionText(before, state);
  if (message) flashMessage(message);
}

/**
 * Rotate to the next orientation that can actually be played.
 *
 * A single orientation frequently fits nowhere on the board — in a typical
 * position roughly half of the twelve do — so plain rotation left you cycling
 * blind through dead angles with no indication that the tile was placeable at
 * all. Skipping them means R always lands somewhere useful. The readout shows
 * the true rotation, so the jump is visible rather than mysterious.
 */
function cycleRotation(delta: number): void {
  const hand = orientation >= 6 ? 6 : 0;
  const from = orientation - hand;

  for (let step = 1; step <= 6; step++) {
    const candidate = hand + ((((from + delta * step) % 6) + 6) % 6);
    if (movesFor(candidate) > 0) {
      orientation = candidate;
      refreshPreview();
      return;
    }
  }

  // Nothing in this hand fits. Still rotate, so the key feels responsive.
  orientation = hand + ((((from + delta) % 6) + 6) % 6);
  flashMessage("No rotation of this hand fits anywhere — press F to switch hands.");
  refreshPreview();
}

/**
 * Switching hands is refused when that hand is empty. Left-handed tiles run out
 * quickly — there are only four — and silently entering a mode where nothing
 * can be placed reads as the game forbidding legal moves.
 */
function toggleHand(): void {
  const target = orientation >= 6 ? "right" : "left";
  if (state.inventories[state.current][target] === 0) {
    flashMessage(`No ${target}-handed tiles left — staying ${target === "left" ? "right" : "left"}-handed.`);
    return;
  }

  const hand = orientation >= 6 ? 0 : 6;
  const r = orientation % 6;
  let next = hand + r;
  if (movesFor(next) === 0) {
    for (let step = 1; step <= 6; step++) {
      const candidate = hand + ((r + step) % 6);
      if (movesFor(candidate) > 0) {
        next = candidate;
        break;
      }
    }
  }
  orientation = next;
  refreshPreview();
}

function refreshPreview(): void {
  if (aiming === "suggested") suggest(true);
  else hover = nearestMove();
  renderGhost();
  renderStatus();
}

function undo(): void {
  if (aiTurn.busy) return;
  // Stored positions are ones a human was to move in, so a single pop already
  // steps back over the computer's reply.
  const prev = history.pop();
  if (!prev) return;
  state = prev;
  aiming = "suggested";
  render();
}

function passTurn(): void {
  if (state.finished || !humanToMove()) return;
  history.push(cloneGame(state));
  pass(state);
  aiming = "suggested";
  render();
}

// --- selection ---------------------------------------------------------------

/**
 * A controller or the arrow keys select among the legal placements directly,
 * rather than driving a pointer across the board.
 *
 * Emulating a mouse with a stick is slow and imprecise, and the game already
 * knows every placement and where it is. Stepping between them means a push
 * always lands somewhere legal, and the existing preview, snapping and ghost
 * rendering carry on working untouched: stepping only ever moves the cursor
 * onto a placement's centre, which is a position the mouse could have reached
 * anyway.
 *
 * The same stepping serves both inputs deliberately. A controller is not
 * always delivered to the game as a controller — on a Linux desktop, Steam
 * Input may be translating the pad into keystrokes and clicks before the game
 * ever sees it — so the keyboard needs to reach every action too, or the game
 * becomes unplayable exactly where a pad was supposed to help.
 */
const padRepeat = new RepeatTimer();
let padPrevious: PadSnapshot = EMPTY_PAD;
let padLoop = 0;

/** Centres of the placements that can currently be chosen between. */
function selectionCandidates(): { moves: Move[]; centres: [number, number][] } {
  const moves = currentMoves().filter((m) => m.orientation === orientation);
  return { moves, centres: moves.map((m) => moveCentres.get(m) ?? centreOf(m)) };
}

/**
 * Which input is currently aiming.
 *
 * It decides whether a rotation that leaves the preview fitting nowhere should
 * jump the selection to the nearest placement. Stepping with keys or a stick
 * must: there is no other way to recover, and a preview that silently vanishes
 * reads as the game breaking. A mouse must not: the ghost belongs under the
 * pointer, and moving it somewhere the player is not pointing is worse than
 * showing nothing.
 *
 * "suggested" is how every turn starts, before the player has aimed at all:
 * the game itself picks a placement beside the last tile.
 */
let aiming: "pointer" | "stepped" | "suggested" = "suggested";

/** Where the mouse last placed a tile; it is still resting there afterwards. */
let pressedAt: { x: number; y: number } | null = null;
let pressedAtMs = -Infinity;

/** A second press this soon is a double-click, not a second move. */
const DOUBLE_PRESS_MS = 350;

/** The tile placed most recently, whoever placed it. */
function lastTileCells(): readonly Cell[] | null {
  let last: { id: number; cells: readonly Cell[] } | null = null;
  for (const tile of state.tiles.values()) if (!last || tile.id > last.id) last = tile;
  return last?.cells ?? null;
}

/** Preview the turn's opening placement, beside the last tile. */
function suggest(keepOrientation: boolean): void {
  hover = null;
  cursor = null;
  if (state.finished || !humanToMove()) return;
  hover = startPlacement(
    currentMoves(),
    lastTileCells(),
    orientation,
    centreOfCells,
    keepOrientation,
  );
  if (!hover) return;
  orientation = hover.orientation;
  const [x, y] = centreOf(hover);
  cursor = { x, y }; // so arrows and the stick step from here
}

/**
 * Choose the preview for a new position. A pointer that was moved during the
 * computer's turn is already aiming, so it is left alone if it has a legal
 * spot; otherwise the turn opens with a suggestion.
 */
function openTurn(): void {
  if (aiming === "pointer") {
    hover = nearestMove();
    if (hover || !humanToMove()) return;
  }
  aiming = "suggested";
  suggest(false);
}

/** Put the cursor on a placement, so the existing snap logic selects it. */
function selectAt(centre: [number, number]): void {
  cursor = { x: centre[0], y: centre[1] };
  aiming = "stepped";
  refreshPreview();
}

/** Recover the selection after an action changed what is legal. */
function keepSelectionAlive(): void {
  if (aiming === "stepped" && !hover && humanToMove()) reacquireSelection();
}

/**
 * Keep something selected after an action changed what is legal.
 *
 * Rotating or flipping replaces the whole candidate set, and the old cursor
 * may now be nowhere near a placement — which on a controller reads as the
 * preview vanishing for no reason. Re-acquiring the nearest one keeps a
 * selection alive at all times.
 */
function reacquireSelection(): void {
  const { centres } = selectionCandidates();
  if (centres.length === 0) return;
  const from: [number, number] = cursor ? [cursor.x, cursor.y] : [0, 0];
  const index = nearestTarget(from, centres);
  if (index !== null) selectAt(centres[index]);
}

function padAct(action: PadAction): void {
  switch (action) {
    case "place":
      onClick();
      keepSelectionAlive();
      break;
    case "rotate-forward":
      cycleRotation(1);
      keepSelectionAlive();
      break;
    case "rotate-back":
      cycleRotation(-1);
      keepSelectionAlive();
      break;
    case "flip":
      toggleHand();
      keepSelectionAlive();
      break;
    case "undo":
      undo();
      keepSelectionAlive();
      break;
    case "pass":
      passTurn();
      keepSelectionAlive();
      break;
  }
}

function stepSelection(dir: { x: number; y: number }): void {
  const { centres } = selectionCandidates();
  if (centres.length === 0) return;

  if (!cursor) {
    reacquireSelection();
    return;
  }

  const index = stepTarget([cursor.x, cursor.y], dir, centres);
  if (index !== null) selectAt(centres[index]);
}

function padPoll(now: number): void {
  const pads = navigator.getGamepads?.() ?? [];
  const live = [...pads].find((p): p is Gamepad => p !== null && p.connected);

  if (!live) {
    padPrevious = EMPTY_PAD;
    padRepeat.update(false, now);
    padLoop = requestAnimationFrame(padPoll);
    return;
  }

  const current = snapshot(live);

  for (const action of pressedActions(padPrevious, current)) padAct(action);

  const dir = direction(current);
  if (padRepeat.update(dir !== null, now) && dir) stepSelection(dir);

  padPrevious = current;
  padLoop = requestAnimationFrame(padPoll);
}

/**
 * Hints switch to controller glyphs once a pad appears. The Gamepad API hides
 * controllers until the page has seen input from one, so this cannot be a
 * startup check — it has to react to the connection event.
 */
function showPadHints(connected: boolean): void {
  document.body.dataset.pad = connected ? "on" : "off";
  const keys = document.querySelector(".hud-keys");
  if (!keys) return;
  keys.innerHTML = connected
    ? BINDING_HINTS.map(([b, what]) => `<span class="bind"><kbd>${b}</kbd> ${what}</span>`).join(
        " · ",
      )
    : '<span class="bind"><kbd>↑↓←→</kbd> aim</span> · <span class="bind"><kbd>⏎</kbd> place</span> · <span class="bind"><kbd>R</kbd> rotate</span> · <span class="bind"><kbd>F</kbd> flip</span>';
}

window.addEventListener("gamepadconnected", () => {
  showPadHints(true);
  reacquireSelection();
  if (!padLoop) padLoop = requestAnimationFrame(padPoll);
});

window.addEventListener("gamepaddisconnected", () => {
  const remaining = [...(navigator.getGamepads?.() ?? [])].some((p) => p !== null);
  if (!remaining) showPadHints(false);
});

// --- rendering ---------------------------------------------------------------

/**
 * After a move the board has changed, and the orientation still selected may
 * now fit nowhere — which looks exactly like the game refusing a legal move.
 * Rotate to one that fits, staying within the current hand: crossing to the
 * other hand on the player's behalf could spend a scarce reflected tile they
 * never chose to spend.
 */
function ensurePlayableOrientation(): void {
  if (state.finished || movesFor(orientation) > 0) return;

  const hand = orientation >= 6 ? 6 : 0;
  const from = orientation % 6;
  for (let step = 1; step <= 6; step++) {
    const candidate = hand + ((from + step) % 6);
    if (movesFor(candidate) > 0) {
      orientation = candidate;
      return;
    }
  }

  // Nothing in this hand fits. Crossing hands is normally the player's call,
  // but not when the current hand is empty — then it is the only hand they
  // have, and leaving them pointed at it just reads as a broken board.
  const handName = hand === 6 ? "left" : "right";
  if (state.inventories[state.current][handName] > 0) return;

  const other = hand === 6 ? 0 : 6;
  for (let step = 0; step < 6; step++) {
    const candidate = other + ((from + step) % 6);
    if (movesFor(candidate) > 0) {
      orientation = candidate;
      return;
    }
  }
}

function render(): void {
  invalidateMoves();
  scheduleAi();
  ensurePlayableOrientation();
  openTurn();
  renderTiles();
  renderGhost();
  renderStatus();
}

function renderTiles(): void {
  tileLayer.replaceChildren();
  // Closest to converting drawn last, so neighbours do not cover their outline.
  const drawn = [...state.tiles.values()]
    .map((tile) => ({ tile, threat: captureThreat(state, tile.id) }))
    .sort((a, b) => a.threat - b.threat);
  for (const { tile, threat } of drawn) {
    const loop = outline(tile.cells);
    if (!loop) continue;
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", pathOf(loop));
    path.setAttribute(
      "class",
      `tile p${tile.owner}${tile.reflected ? " reflected" : ""}`,
    );

    const outlined = threat >= OUTLINE.thin;
    if (threat >= OUTLINE.heavy) path.classList.add("doomed");
    else if (outlined) path.classList.add("threatened");

    tileLayer.appendChild(path);

    const [cx, cy] = centreOfCells(tile.cells);
    const label = document.createElementNS("http://www.w3.org/2000/svg", "text");
    label.setAttribute("x", cx.toFixed(2));
    label.setAttribute("y", cy.toFixed(2));
    label.setAttribute("class", `tile-label p${tile.owner}`);
    label.textContent = String(tile.id);
    // An outlined tile carries its count, so the outline explains itself.
    const progress = outlined ? captureProgress(state, tile.id) : null;
    if (progress) {
      const count = document.createElementNS("http://www.w3.org/2000/svg", "tspan");
      count.setAttribute("x", cx.toFixed(2));
      count.setAttribute("dy", "9");
      count.setAttribute("class", "tile-count");
      count.textContent = `${progress.held}/${progress.needed}`;
      label.setAttribute("y", (cy - 4).toFixed(2));
      label.appendChild(count);
    }
    tileLayer.appendChild(label);
  }
}

/** Centre of a set of cells in board coordinates. */
function centreOfCells(cells: readonly Cell[]): [number, number] {
  let sx = 0;
  let sy = 0;
  let n = 0;
  for (const cell of cells) {
    for (const v of cellVertices(cell)) {
      const [x, y] = project(v);
      sx += x;
      sy += y;
      n++;
    }
  }
  return [sx / n, sy / n];
}

/**
 * The tile follows the cursor at all times, so its orientation is always
 * legible. Where a legal placement exists it snaps to the lattice — that is
 * where the tile would actually land. Where none does, it floats free under the
 * cursor in a blocked style, which reads as "this orientation does not fit
 * here" rather than as the tile having vanished.
 */
function renderGhost(): void {
  ghostLayer.replaceChildren();
  if (state.finished || !humanToMove()) return;

  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  const reflected = orientation >= 6 ? " reflected" : "";

  if (hover) {
    const loop = outline(hover.cells);
    if (!loop) return;
    path.setAttribute("d", pathOf(loop));
    path.setAttribute("class", `ghost p${state.current}${reflected}${aiming === "suggested" ? " suggested" : ""}`);
  } else if (cursor) {
    path.setAttribute("d", polyPath(ORIENTED[orientation], cursor.x, cursor.y));
    path.setAttribute("class", `ghost blocked${reflected}`);
  } else {
    return;
  }

  ghostLayer.appendChild(path);
}

/** Readout beside the board: the tile at true orientation, plus hand and rotation. */
function renderHud(): void {
  const pad = 6;
  const half = ORIENTED_EXTENT + pad;
  hudSvg.setAttribute("viewBox", `${-half} ${-half} ${2 * half} ${2 * half}`);

  hudPath.setAttribute("d", polyPath(ORIENTED[orientation]));
  hudPath.setAttribute(
    "class",
    `hud-tile-shape p${state.current}${orientation >= 6 ? " reflected" : ""}`,
  );

  const hand = handOf(orientation);
  const fits = state.finished ? 0 : movesInOrientation();
  text("hud-hand", hand === "left" ? "Left-handed" : "Right-handed");
  text("hud-rot", `${(orientation % 6) * 60}° · ${fits} fit${fits === 1 ? "" : "s"}`);

  const hud = document.getElementById("hud");
  if (hud) {
    hud.dataset.hand = hand;
    hud.dataset.player = String(state.current);
  }
}

function text(id: string, value: string): void {
  const el = document.getElementById(id);
  if (el) el.textContent = value;
}

function renderStatus(): void {
  renderHud();

  text(
    "turn",
    state.finished
      ? "Game over"
      : aiTurn.busy
        ? `${PLAYER_NAMES[state.current]} is thinking…`
        : `${PLAYER_NAMES[state.current]} to place`,
  );
  text("result", resultText(state));
  text("standing", standingText(state));
  text("outline-legend", outlineText(state));
  const rules = document.getElementById("scoring-help");
  if (rules) {
    rules.replaceChildren(
      ...scoringRules(state).map((line) => {
        const li = document.createElement("li");
        li.textContent = line;
        return li;
      }),
    );
  }

  const tiles = tileCounts(state);
  for (const p of [0, 1] as PlayerId[]) {
    const bonus = Math.round(state.config.conversionBonus * state.captures[p] * 100);
    text(`score-${p}`, String(finalScore(state, p)));
    text(`strip-score-${p}`, String(finalScore(state, p)));
    text(`strip-tiles-${p}`, `${tiles[p]} tile${tiles[p] === 1 ? "" : "s"}`);
    text(`bonus-${p}`, bonus > 0 ? `+${bonus}%` : "—");
    text(`tiles-${p}`, String(tiles[p]));
    text(`captures-${p}`, String(state.captures[p]));
    text(`right-${p}`, String(state.inventories[p].right));
    text(`left-${p}`, String(state.inventories[p].left));
  }

  const total = state.finished ? 0 : currentMoves().length;
  const here = state.finished ? 0 : movesInOrientation();
  text("legal", `${here} in this orientation · ${total} in all`);

  const threats = [...state.tiles.values()]
    .map((t) => ({ t, e: captureThreat(state, t.id) }))
    .filter((x) => x.e >= OUTLINE.thin)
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
    for (const { t } of threats) {
      const li = document.createElement("li");
      li.innerHTML =
        `<span class="swatch p${t.owner}"></span>` +
        `${PLAYER_NAMES[t.owner]} tile #${t.id}: ${progressText(state, t.id)}`;
      list.appendChild(li);
    }
  }

  document.body.dataset.player = String(state.current);
}

function showTileInfo(id: number): void {
  const tile = state.tiles.get(id);
  if (!tile) return;
  flashMessage(
    `Tile #${id}: ${PLAYER_NAMES[tile.owner]}, ` +
      `${tile.reflected ? "left" : "right"}-handed. ` +
      progressText(state, id),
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
document.getElementById("rotate")?.addEventListener("click", () => {
  cycleRotation(1);
  keepSelectionAlive();
});
document.getElementById("flip")?.addEventListener("click", () => {
  toggleHand();
  keepSelectionAlive();
});
document.getElementById("pass")?.addEventListener("click", passTurn);

document.getElementById("radius")?.addEventListener("change", (e) => {
  boardRadius = Number((e.target as HTMLSelectElement).value);
  newGame();
});

for (const seat of [0, 1] as PlayerId[]) {
  document.getElementById(`player-${seat}`)?.addEventListener("change", (e) => {
    const value = (e.target as HTMLSelectElement).value;
    aiLevels[seat] = value === "human" ? null : (value as Level);
    // Whoever holds the seat now takes this turn, not whoever held it before.
    if (state.current === seat) aiTurn.cancel();
    render();
  });
}

document.getElementById("speed")?.addEventListener("change", (e) => {
  aiDelayMs = Number((e.target as HTMLSelectElement).value);
});

document.getElementById("rule")?.addEventListener("change", (e) => {
  captureRule = (e.target as HTMLSelectElement).value as "strict" | "soft";
  newGame();
});

/**
 * Arrow keys aim and Enter places, so every action is reachable without a
 * pointer.
 *
 * This is what makes the game survive Steam Input. On a Linux desktop the pad
 * is translated into keyboard and mouse events before the game sees it, so the
 * Gamepad API reports nothing and the buttons land on the desktop instead; the
 * same is true of any Steam layout built on the keyboard template. Binding the
 * arrows to the same stepping the stick uses means such a layout still plays,
 * and a keyboard alone now plays too, which it could not before.
 */
const ARROWS: Record<string, { x: number; y: number }> = {
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
};

/** Anything that uses the keyboard itself, the tabs and their panels included. */
const KEYED = "input, select, textarea, button, a, summary, [role=tabpanel]";

/**
 * Hand the keyboard back to the board once a control has been used with the
 * mouse or a tap. Otherwise Enter after clicking *Rotate* would rotate again
 * instead of placing. Someone who tabbed to a control keeps their place.
 */
let lastInput: "pointer" | "key" = "key";
window.addEventListener("pointerdown", () => (lastInput = "pointer"), true);
window.addEventListener("keydown", () => (lastInput = "key"), true);

function releaseFocus(): void {
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
}
document.addEventListener("click", (e) => {
  const target = e.target as Element;
  if (lastInput === "pointer" && !target.closest("input, select, textarea, label")) releaseFocus();
});
document.addEventListener("change", (e) => {
  if (lastInput === "pointer" && e.target instanceof HTMLSelectElement) releaseFocus();
});

window.addEventListener("keydown", (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;

  if (e.target instanceof Element && e.target.closest(KEYED)) {
    if (e.key === "Escape") releaseFocus();
    return;
  }

  const arrow = ARROWS[e.key];
  if (arrow) {
    e.preventDefault(); // or the page scrolls under the board
    if (cursor) stepSelection(arrow);
    else reacquireSelection();
    return;
  }

  if (e.key === "Enter" || e.key === " ") {
    e.preventDefault(); // space would re-press the last focused button
    if (!cursor) reacquireSelection();
    else {
      onClick();
      keepSelectionAlive();
    }
    return;
  }

  // Pass needs a key of its own for the same reason the arrows do. A player
  // driving the game from controller buttons bound to keystrokes has no other
  // way to reach it, and passing is not optional: when nothing in either hand
  // fits, it is the only legal move, so without it such a player is simply
  // stuck. New game deliberately has no key — it discards the position and
  // cannot be undone, which is not something a misread grip button should do.
  if (e.key === "p" || e.key === "P") {
    passTurn();
    keepSelectionAlive();
  }

  if (e.key === "r" || e.key === "R") {
    cycleRotation(e.shiftKey ? -1 : 1);
    keepSelectionAlive();
  }
  if (e.key === "f" || e.key === "F") {
    toggleHand();
    keepSelectionAlive();
  }
  if (e.key === "u" || e.key === "U") {
    undo();
    keepSelectionAlive();
  }
});

/**
 * A mouse that has just placed a tile is still resting on it. Until it moves
 * clear, small movements must not drag the preview back on top of that tile.
 */
function stillResting(at: { x: number; y: number } | null): boolean {
  return (
    aiming === "suggested" &&
    pressedAt !== null &&
    at !== null &&
    Math.hypot(at.x - pressedAt.x, at.y - pressedAt.y) < ORIENTED_EXTENT / 2
  );
}

svg.addEventListener("pointermove", (e) => {
  const at = toBoardPoint(e);
  if (stillResting(at)) return;
  pressedAt = null;
  cursor = at;
  aiming = "pointer";
  hover = nearestMove();
  renderGhost();
});

/**
 * Aim at where the press landed before placing.
 *
 * A mouse always sends pointermove first, so the preview is already under the
 * cursor and this changes nothing. A touchscreen does not: a tap arrives as a
 * bare pointerdown, and without this the tile would go wherever the preview
 * happened to be left — or nowhere, since on a fresh touch there is no preview
 * at all. The Steam Deck is a touchscreen, so that is the difference between
 * the game being playable by hand and appearing to ignore every tap.
 */
svg.addEventListener("pointerdown", (e) => {
  // Only the main button places. Control-click is a Mac's right-click.
  if (e.button !== 0 || (e.ctrlKey && e.pointerType === "mouse")) return;
  if (e.timeStamp - pressedAtMs < DOUBLE_PRESS_MS) return;
  const at = toBoardPoint(e);
  const placed = state.nextTileId;

  // A resting mouse places the suggestion, because that is what is on screen.
  // A finger has no resting position, so a tap always means where it landed.
  if (e.pointerType !== "mouse" || !stillResting(at)) {
    cursor = at;
    aiming = "pointer";
    hover = nearestMove();
  }
  onClick();

  if (state.nextTileId !== placed) {
    pressedAt = at;
    pressedAtMs = e.timeStamp;
  } else renderGhost();
});

svg.addEventListener("pointerleave", () => {
  lastInfoTile = null;
  pressedAt = null;
  if (aiming !== "pointer") return;
  aiming = "suggested";
  refreshPreview();
});

// Twelve orientations, and the UI never lets you pick a thirteenth.
console.assert(HAT_ORIENTATIONS.length === 12, "expected 12 orientations");

configFromUrl();
initTabs();
initSandbox();

newGame();
