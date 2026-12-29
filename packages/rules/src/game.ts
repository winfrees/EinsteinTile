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
   * What happens to a captured tile.
   *
   *   convert — it changes colour to the capturer and stays on the board, so
   *             capture is a two-tile swing and the board records the whole
   *             history of the fight.
   *   remove  — it is taken off, leaving a Hat-shaped hole either player may
   *             refill.
   */
  captureMode: "convert" | "remove";
  /**
   * Bonus applied to a player's final total, per tile they converted. At 0.05
   * a player who turned six tiles finishes with 30% more than they scored.
   */
  conversionBonus: number;
  /**
   * Points for each tile a player holds, added on top of conversion points.
   * Zero, the default, leaves tiles held as a tiebreak only.
   */
  tileValue: number;
  /**
   * How encirclement resolves. See docs/GAME-DESIGN.md section 4.
   *
   *   strict — every neighbour must belong to a single opponent. A tile of the
   *            owner's own side touching it makes it permanently safe.
   *   soft   — one opponent must hold a strict majority of the tile's boundary.
   *            Only their edges count towards the capture; edges held by the
   *            tile's own side, still-empty edges, and edges facing off the
   *            board all count against it.
   *
   * Measured over AI self-play, strict capture never fires: 91% of tiles end up
   * touching a friendly tile and a further 56% touch the board edge, so the
   * strict condition is unreachable in ordinary play.
   */
  captureRule: "strict" | "soft";
  /**
   * Under soft rules, the share of a tile's perimeter an opponent must hold to
   * take it.
   *
   * It acts in whole contacts of a tile's 14, so 0.7 means 10 of them, and any
   * share from 0.65 to 0.71 is the same rule. Conversions per game at radius 4,
   * normal against normal: 11 contacts 2.2, 10 contacts 4.1, 9 contacts 5.6.
   * Ten also leaves the two seats closest to even. See docs/SCORING-OPTIONS.md.
   */
  captureShare: number;
  /**
   * Who wins when points and tiles held are both level.
   *
   *   second — the player who went second. Going first often means placing one
   *            more tile, which wins level games; this offsets it.
   *   draw   — nobody.
   */
  levelGame: "second" | "draw";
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
  captureMode: "convert",
  conversionBonus: 0.05,
  tileValue: 0,
  captureRule: "soft",
  captureShare: 0.7,
  levelGame: "second",
};

/** Throws if a setting could not give a playable game, naming the setting. */
function checkConfig(cfg: GameConfig): void {
  const need = (ok: boolean, name: string, rule: string, got: unknown): void => {
    if (!ok) throw new RangeError(`${name} must be ${rule}, not ${String(got)}`);
  };
  const count = (n: number): boolean => Number.isInteger(n) && n >= 0;
  const amount = (n: number): boolean => Number.isFinite(n) && n >= 0;
  const { right, left } = cfg.inventory;

  need(count(cfg.boardRadius) && cfg.boardRadius > 0, "board radius", "a whole number from 1", cfg.boardRadius);
  need(count(right), "right-handed tiles", "a whole number from 0", right);
  need(count(left), "left-handed tiles", "a whole number from 0", left);
  need(right + left > 0, "tiles per player", "at least 1", right + left);
  need(cfg.captureShare > 0 && cfg.captureShare <= 1, "capture share", "above 0 and at most 1", cfg.captureShare);
  need(amount(cfg.captureValue), "capture value", "0 or more", cfg.captureValue);
  need(amount(cfg.conversionBonus), "conversion bonus", "0 or more", cfg.conversionBonus);
  need(["soft", "strict"].includes(cfg.captureRule), "capture rule", "soft or strict", cfg.captureRule);
  need(["convert", "remove"].includes(cfg.captureMode), "capture mode", "convert or remove", cfg.captureMode);
  need(amount(cfg.tileValue), "points per tile held", "0 or more", cfg.tileValue);
  need(["second", "draw"].includes(cfg.levelGame), "level game", "second or draw", cfg.levelGame);
}

/** Start a game. Throws a RangeError if a setting is out of range. */
export function createGame(config: Partial<GameConfig> = {}): GameState {
  const cfg: GameConfig = { ...DEFAULT_CONFIG, ...config };
  checkConfig(cfg);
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

/** Pass. Two consecutive passes end the game. Throws once it is over. */
export function pass(state: GameState): GameState {
  if (state.finished) throw new Error("the game is over");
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
 * Objective 1. Takes every opposing tile the capturer now surrounds, and
 * returns their ids.
 *
 * What counts as surrounded is `captureRule`: under soft, holding at least
 * `captureShare` of the tile's perimeter; under strict, holding all of it. What
 * happens then is `captureMode`: the tile changes colour, or it is removed and
 * leaves a hole either player may refill.
 */
export function resolveCaptures(state: GameState, capturer: PlayerId): number[] {
  const board = boardCells(state.config.boardRadius);
  const soft = state.config.captureRule === "soft";
  const convert = state.config.captureMode === "convert";
  const taken: number[] = [];

  // Converting a tile changes who holds the perimeter of its neighbours, which
  // can bring one of them over the line too. Resolve repeatedly until nothing
  // more falls. This terminates: every pass hands at least one tile to the
  // capturer, and their own tiles are never candidates.
  for (let pass = 0; pass < state.tiles.size + 1; pass++) {
    let changed = false;

    for (const tile of [...state.tiles.values()]) {
      if (tile.owner === capturer) continue;

      const share = boundaryShare(state, tile, board);
      const falls = soft
        ? share.byPlayer[capturer] >= share.total * state.config.captureShare
        : share.enclosed && share.owners.size === 1 && share.owners.has(capturer);
      if (!falls) continue;

      if (convert) {
        tile.owner = capturer;
      } else {
        for (const c of tile.cells) state.board.delete(c);
        state.tiles.delete(tile.id);
      }
      state.scores[capturer] += state.config.captureValue;
      state.captures[capturer] += 1;
      taken.push(tile.id);
      changed = true;
    }

    if (!changed) break;
  }
  return taken;
}

/**
 * A player's total, including the conversion bonus. Conversions are worth their
 * points twice over: once when banked, and again as a percentage lift on
 * everything else — turning tiles is meant to compound. Points for tiles held,
 * when the setting is on, are added flat and are not lifted by the bonus.
 */
export function finalScore(state: GameState, player: PlayerId): number {
  const { conversionBonus, tileValue } = state.config;
  const converted = state.scores[player] * (1 + conversionBonus * state.captures[player]);
  const held = tileValue === 0 ? 0 : tileCounts(state)[player];
  return Math.round(converted + tileValue * held);
}

/** Tiles currently owned by each player. */
export function tileCounts(state: GameState): [number, number] {
  const counts: [number, number] = [0, 0];
  for (const tile of state.tiles.values()) counts[tile.owner]++;
  return counts;
}

interface BoundaryShare {
  /** Every boundary slot, including empty ones and those facing off the board. */
  total: number;
  /** Slots held by each player. */
  byPlayer: [number, number];
  /** True when every slot is on the board and occupied. */
  enclosed: boolean;
  /** Which players hold at least one slot. */
  owners: Set<PlayerId>;
}

/**
 * Who holds how much of a tile's perimeter.
 *
 * Counted over slots — one per adjacency between a cell of the tile and a cell
 * outside it — rather than over neighbouring tiles, so a tile pressing along a
 * long shared border counts for more than one just touching a corner.
 */
function boundaryShare(state: GameState, tile: Tile, board: Set<Cell>): BoundaryShare {
  const own = new Set(tile.cells);
  const byPlayer: [number, number] = [0, 0];
  const owners = new Set<PlayerId>();
  let total = 0;
  let enclosed = true;

  for (const cell of tile.cells) {
    for (const nb of cellNeighbours(cell)) {
      if (own.has(nb)) continue;
      total++;
      if (!board.has(nb)) {
        enclosed = false; // the board wall shields this stretch of the perimeter
        continue;
      }
      const id = state.board.get(nb);
      if (id === undefined) {
        enclosed = false;
        continue;
      }
      const owner = state.tiles.get(id)!.owner;
      byPlayer[owner]++;
      owners.add(owner);
    }
  }
  return { total, byPlayer, enclosed, owners };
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
  const share = boundaryShare(state, tile, board);
  if (share.total === 0) return 0;

  const opponent: PlayerId = tile.owner === 0 ? 1 : 0;

  if (state.config.captureRule === "soft") {
    // Fraction of the perimeter the opponent holds, rescaled so that 1.0 is the
    // moment of loss whatever threshold is configured.
    const need = share.total * state.config.captureShare;
    return need <= 0 ? 0 : Math.min(1, share.byPlayer[opponent] / need);
  }

  // Strict: one friendly neighbour or one open edge is permanent immunity.
  if (!share.enclosed) return 0;
  if (share.byPlayer[tile.owner] > 0 || share.owners.size > 1) return 0;
  return share.byPlayer[opponent] / share.total;
}

/**
 * The same question as captureThreat, in whole contacts rather than a fraction:
 * how many the opponent holds, and how many they need. A player can count these
 * on the board, which they cannot do with a percentage.
 */
export function captureProgress(
  state: GameState,
  tileId: number,
): { held: number; needed: number; total: number } | null {
  const tile = state.tiles.get(tileId);
  if (!tile) return null;
  const share = boundaryShare(state, tile, boardCells(state.config.boardRadius));
  return {
    held: share.byPlayer[tile.owner === 0 ? 1 : 0],
    needed: contactsNeeded(share.total, state.config),
    total: share.total,
  };
}

/** Contacts an attacker needs, out of a tile's total, under the given rules. */
export function contactsNeeded(
  total: number,
  config: Pick<GameConfig, "captureRule" | "captureShare">,
): number {
  return config.captureRule === "soft" ? Math.ceil(total * config.captureShare) : total;
}

/** The share of a tile's perimeter each player holds, for display and search. */
export function perimeterShare(
  state: GameState,
  tileId: number,
): { total: number; byPlayer: [number, number] } | null {
  const tile = state.tiles.get(tileId);
  if (!tile) return null;
  const share = boundaryShare(state, tile, boardCells(state.config.boardRadius));
  return { total: share.total, byPlayer: share.byPlayer };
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

export interface Standing {
  /** Who is ahead, or "draw" when nothing separates the players. */
  leader: PlayerId | "draw";
  /**
   * What puts them ahead: the score, then tiles held, then having gone second.
   */
  by: "score" | "tiles" | "second" | "nothing";
}

/**
 * Who is ahead and why. Once the game is over this is the result, so the
 * reason a screen gives for a win cannot disagree with the rule that decided it.
 */
export function standing(state: GameState): Standing {
  const a = finalScore(state, 0);
  const b = finalScore(state, 1);
  if (a !== b) return { leader: a > b ? 0 : 1, by: "score" };

  // Equal points: the larger holding wins. Under conversion this is a real
  // measure, since taking a tile moves it from one column to the other.
  const [ta, tb] = tileCounts(state);
  if (ta === tb) {
    return state.config.levelGame === "second"
      ? { leader: 1, by: "second" }
      : { leader: "draw", by: "nothing" };
  }
  return { leader: ta > tb ? 0 : 1, by: "tiles" };
}

export function winner(state: GameState): PlayerId | "draw" | null {
  return state.finished ? standing(state).leader : null;
}
