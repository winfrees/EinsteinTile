/**
 * The game engine: state, legal moves, capture, scoring.
 *
 * Pure and deterministic — no randomness, no I/O, no clock. The same engine
 * runs in the browser, in tests, in the AI harness, and (later) on the hub that
 * drives physical tiles.
 *
 * This implements Tier-1 (Loose) legality and Objective 1 (Encirclement).
 * Tier-2/3 legality and Objective 2 (order-n structure) are Phase 2 — see
 * docs/ROADMAP.md.
 */

import { HAT, HAT_ORIENTATIONS } from "../../geometry/src/hat.js";
import { type Cell, cellNeighbours } from "../../geometry/src/kite.js";
import { hexDiscCells, placementsCovering } from "../../tiling/src/solver.js";

export type PlayerId = 0 | 1;
export type Hand = "right" | "left";

export interface Inventory {
  right: number;
  left: number;
}

export interface GameConfig {
  /** Board is the kite cells of every hexagon within this axial radius. */
  boardRadius: number;
  /** Starting tiles per player. Default sets left/right near 1/phi^4. */
  inventory: Inventory;
  /** Points awarded for capturing a tile. */
  captureValue: number;
  /**
   * How encirclement resolves. See docs/GAME-DESIGN.md section 4.
   *
   *   strict — every neighbour must belong to a single opponent. A tile of the
   *            owner's own side touching it makes it permanently safe.
   *   soft   — every neighbour must be occupied, and one opponent must hold a
   *            strict majority of them. Friendly neighbours dilute rather than
   *            veto.
   *
   * Measured over AI self-play, strict capture never fires: 91% of tiles end up
   * touching a friendly tile and a further 56% touch the board edge, so the
   * strict condition is unreachable in ordinary play.
   */
  captureRule: "strict" | "soft";
}

export interface Tile {
  id: number;
  owner: PlayerId;
  /** 0-11; 6-11 are the reflected (left-handed) orientations. */
  orientation: number;
  reflected: boolean;
  cells: readonly Cell[];
}

export interface Move {
  orientation: number;
  cells: readonly Cell[];
}

export interface MoveRecord {
  player: PlayerId;
  move: Move | null; // null denotes a pass
  captured: number[];
}

export interface GameState {
  config: GameConfig;
  board: Map<Cell, number>;
  tiles: Map<number, Tile>;
  inventories: [Inventory, Inventory];
  current: PlayerId;
  scores: [number, number];
  captures: [number, number];
  nextTileId: number;
  history: MoveRecord[];
  passes: number;
  finished: boolean;
}

/**
 * Default inventory. The reflected-tile density in any Hat tiling is 1/phi^4,
 * so an inventory in that ratio is one that could in principle be laid down as
 * part of a genuine tiling: 27 right to 4 left is 6.75, against phi^4 = 6.854.
 */
export const DEFAULT_INVENTORY: Inventory = { right: 27, left: 4 };

export const DEFAULT_CONFIG: GameConfig = {
  boardRadius: 3,
  inventory: DEFAULT_INVENTORY,
  captureValue: 10,
  captureRule: "strict",
};

export function createGame(config: Partial<GameConfig> = {}): GameState {
  const cfg: GameConfig = { ...DEFAULT_CONFIG, ...config };
  return {
    config: cfg,
    board: new Map(),
    tiles: new Map(),
    inventories: [{ ...cfg.inventory }, { ...cfg.inventory }],
    current: 0,
    scores: [0, 0],
    captures: [0, 0],
    nextTileId: 1,
    history: [],
    passes: 0,
    finished: false,
  };
}

/** The set of cells that make up the board. Cached per radius. */
const boardCache = new Map<number, Set<Cell>>();
export function boardCells(radius: number): Set<Cell> {
  let cached = boardCache.get(radius);
  if (!cached) {
    cached = new Set(hexDiscCells(radius));
    boardCache.set(radius, cached);
  }
  return cached;
}

export const handOf = (orientation: number): Hand =>
  orientation >= 6 ? "left" : "right";

/**
 * Legal moves for the player to act, under Tier-1 legality: the tile's eight
 * kites must be free and on the board, and — after the opening move — it must
 * share an edge with something already placed.
 */
export function legalMoves(state: GameState): Move[] {
  if (state.finished) return [];
  const board = boardCells(state.config.boardRadius);
  const inv = state.inventories[state.current];

  const allowedOrientations: number[] = [];
  if (inv.right > 0) for (let o = 0; o < 6; o++) allowedOrientations.push(o);
  if (inv.left > 0) for (let o = 6; o < 12; o++) allowedOrientations.push(o);
  if (allowedOrientations.length === 0) return [];

  // Anchor cells: on the opening move, anywhere; afterwards, only empty cells
  // touching an occupied one, which is what enforces contiguity.
  const anchors: Cell[] = [];
  if (state.board.size === 0) {
    anchors.push(...board);
  } else {
    const seen = new Set<Cell>();
    for (const cell of state.board.keys()) {
      for (const nb of cellNeighbours(cell)) {
        if (state.board.has(nb) || seen.has(nb) || !board.has(nb)) continue;
        seen.add(nb);
        anchors.push(nb);
      }
    }
  }

  const out: Move[] = [];
  const seenMoves = new Set<string>();

  for (const anchor of anchors) {
    for (const p of placementsCovering(HAT, anchor, HAT_ORIENTATIONS)) {
      if (!allowedOrientations.includes(p.orientation)) continue;
      if (!p.cells.every((c) => board.has(c) && !state.board.has(c))) continue;
      if (state.board.size > 0 && !touchesExisting(state, p.cells)) continue;

      const key = `${p.orientation}:${p.cells.join(",")}`;
      if (seenMoves.has(key)) continue;
      seenMoves.add(key);
      out.push({ orientation: p.orientation, cells: p.cells });
    }
  }
  return out;
}

function touchesExisting(state: GameState, cells: readonly Cell[]): boolean {
  const own = new Set(cells);
  for (const cell of cells) {
    for (const nb of cellNeighbours(cell)) {
      if (!own.has(nb) && state.board.has(nb)) return true;
    }
  }
  return false;
}

export function isLegal(state: GameState, move: Move): boolean {
  const key = `${move.orientation}:${[...move.cells].sort((a, b) => a - b).join(",")}`;
  return legalMoves(state).some(
    (m) => `${m.orientation}:${[...m.cells].sort((a, b) => a - b).join(",")}` === key,
  );
}

export interface ApplyOptions {
  /**
   * Re-derive the legal moves and confirm this is one of them. On by default.
   * Search turns it off: it plays moves straight from the generator, and
   * re-generating them to check costs more than everything else combined.
   */
  validate?: boolean;
  /**
   * Detect a position where neither side can move. Also a move generation, and
   * also skippable in search, which discovers exhaustion by getting no move
   * back and passing.
   */
  detectStalemate?: boolean;
}

/** Apply a move, mutating and returning the state. Throws if illegal. */
export function applyMove(
  state: GameState,
  move: Move,
  options: ApplyOptions = {},
): GameState {
  const { validate = true, detectStalemate = true } = options;
  if (validate && !isLegal(state, move)) throw new Error("illegal move");

  const player = state.current;
  const hand = handOf(move.orientation);
  const tile: Tile = {
    id: state.nextTileId++,
    owner: player,
    orientation: move.orientation,
    reflected: move.orientation >= 6,
    cells: [...move.cells],
  };

  state.tiles.set(tile.id, tile);
  for (const c of tile.cells) state.board.set(c, tile.id);
  state.inventories[player][hand] -= 1;

  const captured = resolveCaptures(state, player);
  state.history.push({ player, move, captured });
  state.passes = 0;
  advance(state, detectStalemate);
  return state;
}

/** Pass. Two consecutive passes end the game. */
export function pass(state: GameState): GameState {
  state.history.push({ player: state.current, move: null, captured: [] });
  state.passes += 1;
  if (state.passes >= 2) state.finished = true;
  advance(state);
  return state;
}

function advance(state: GameState, detectStalemate = true): void {
  state.current = state.current === 0 ? 1 : 0;
  if (detectStalemate && !state.finished && legalMoves(state).length === 0) {
    // The player to act is stuck. If the other player is too, the game is over.
    const other: PlayerId = state.current === 0 ? 1 : 0;
    const probe = { ...state, current: other };
    if (legalMoves(probe as GameState).length === 0) state.finished = true;
  }
}

/**
 * Objective 1. A tile is captured when every cell adjacent to it is on the
 * board and occupied, and every neighbouring tile belongs to one player other
 * than its owner.
 *
 * A captured tile is removed, leaving a Hat-shaped hole of known handedness
 * and orientation — always refillable, by either player. Capture is therefore a
 * tempo decision, not a pure gain.
 */
export function resolveCaptures(state: GameState, capturer: PlayerId): number[] {
  const board = boardCells(state.config.boardRadius);
  const soft = state.config.captureRule === "soft";
  const removed: number[] = [];

  for (const tile of [...state.tiles.values()]) {
    if (tile.owner === capturer) continue;

    const own = new Set(tile.cells);
    let enclosed = true;
    let total = 0;
    let byCapturer = 0;
    const neighbourOwners = new Set<PlayerId>();

    outer: for (const cell of tile.cells) {
      for (const nb of cellNeighbours(cell)) {
        if (own.has(nb)) continue;
        if (!board.has(nb)) {
          enclosed = false; // board edge: the ring can never be closed
          break outer;
        }
        const id = state.board.get(nb);
        if (id === undefined) {
          enclosed = false;
          break outer;
        }
        total++;
        const owner = state.tiles.get(id)!.owner;
        neighbourOwners.add(owner);
        if (owner === capturer) byCapturer++;
      }
    }

    if (!enclosed || total === 0) continue;

    const taken = soft
      ? byCapturer * 2 > total
      : neighbourOwners.size === 1 && neighbourOwners.has(capturer);
    if (!taken) continue;

    for (const c of tile.cells) state.board.delete(c);
    state.tiles.delete(tile.id);
    state.scores[capturer] += state.config.captureValue;
    state.captures[capturer] += 1;
    removed.push(tile.id);
  }
  return removed;
}

/** Tiles adjacent to the given tile, by id. */
export function neighbourTiles(state: GameState, tileId: number): number[] {
  const tile = state.tiles.get(tileId);
  if (!tile) return [];
  const own = new Set(tile.cells);
  const out = new Set<number>();
  for (const cell of tile.cells) {
    for (const nb of cellNeighbours(cell)) {
      if (own.has(nb)) continue;
      const id = state.board.get(nb);
      if (id !== undefined) out.add(id);
    }
  }
  return [...out];
}

/**
 * How close a tile is to being encircled: covered boundary cells over total.
 * Drives the UI's threat highlighting and the AI's evaluation.
 */
export function encirclement(state: GameState, tileId: number): number {
  const tile = state.tiles.get(tileId);
  if (!tile) return 0;
  const board = boardCells(state.config.boardRadius);
  const own = new Set(tile.cells);
  let total = 0;
  let covered = 0;
  for (const cell of tile.cells) {
    for (const nb of cellNeighbours(cell)) {
      if (own.has(nb)) continue;
      total++;
      // An off-board neighbour can never be filled, so it is not progress
      // towards enclosure. Counting it as covered — as this once did — made
      // board-edge tiles read as fully enclosed when capture rules say they can
      // never be taken at all.
      if (board.has(nb) && state.board.has(nb)) covered++;
    }
  }
  return total === 0 ? 0 : covered / total;
}

/**
 * How close a tile is to actually being captured, which is a stricter question
 * than geometric enclosure. Returns 0 when capture is impossible:
 *
 *  - a neighbour lies off the board, so the ring can never be closed; or
 *  - one of the tile's own side's tiles is adjacent, which permanently spoils
 *    the "every neighbour belongs to one opponent" condition.
 *
 * The second case is a real defensive move: touching your own threatened tile
 * with another of your tiles makes it uncapturable.
 */
export function captureThreat(state: GameState, tileId: number): number {
  const tile = state.tiles.get(tileId);
  if (!tile) return 0;
  const board = boardCells(state.config.boardRadius);
  const soft = state.config.captureRule === "soft";
  const own = new Set(tile.cells);

  let total = 0;
  let covered = 0;
  const byOpponent = new Map<PlayerId, number>();

  for (const cell of tile.cells) {
    for (const nb of cellNeighbours(cell)) {
      if (own.has(nb)) continue;
      if (!board.has(nb)) return 0;
      total++;
      const id = state.board.get(nb);
      if (id === undefined) continue;
      const owner = state.tiles.get(id)!.owner;
      if (owner === tile.owner) {
        // Under strict rules one friendly neighbour makes the tile permanently
        // safe. Under soft rules it merely counts against the attacker.
        if (!soft) return 0;
        covered++;
        continue;
      }
      covered++;
      byOpponent.set(owner, (byOpponent.get(owner) ?? 0) + 1);
    }
  }

  if (total === 0) return 0;
  const strongest = Math.max(0, ...byOpponent.values());
  if (soft) {
    // Progress is both how closed the ring is and how much of it one opponent
    // holds; a majority is required, so a half-held ring is no threat.
    return (covered / total) * (strongest / total);
  }
  if (byOpponent.size > 1) return 0;
  return covered / total;
}

/** A deep copy, so search can explore without disturbing the live game. */
export function cloneGame(g: GameState): GameState {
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

export function winner(state: GameState): PlayerId | "draw" | null {
  if (!state.finished) return null;
  if (state.scores[0] === state.scores[1]) {
    if (state.tiles.size === 0) return "draw";
    const placed: [number, number] = [0, 0];
    for (const t of state.tiles.values()) placed[t.owner]++;
    if (placed[0] === placed[1]) return "draw";
    return placed[0] > placed[1] ? 0 : 1;
  }
  return state.scores[0] > state.scores[1] ? 0 : 1;
}
