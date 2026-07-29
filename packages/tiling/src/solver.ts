/**
 * Placement enumeration and a backtracking packer over the kite grid.
 *
 * Two jobs, one engine:
 *   - deciding whether a region can be tiled at all (how we identify the Hat,
 *     and how Tier-2 legality rejects unfillable voids);
 *   - generating the legal moves the game and the AI need.
 */

import {
  cellAt,
  type Cell,
  cellDecode,
  hexCentre,
  hexCoord,
  transformCell,
  translateCell,
} from "../../geometry/src/kite.js";
import { packPt, type Pt, sub, unpackPt } from "../../geometry/src/point.js";
import { POINT_OPS, type Shape } from "../../geometry/src/polykite.js";

/** A shape placed on the grid: which cells it covers, and how it got there. */
export interface Placement {
  /** Index into POINT_OPS: 0-5 unreflected, 6-11 reflected. */
  readonly orientation: number;
  /** True when this placement uses the mirrored form of the shape. */
  readonly reflected: boolean;
  readonly cells: readonly Cell[];
}

/** The 12 oriented copies of a shape, anchored at the origin hexagon. */
export function orientations(shape: Shape): Shape[] {
  return POINT_OPS.map((op) => shape.map((c) => transformCell(c, op.r, op.flip)));
}

/**
 * Every placement of `shape` that covers `target`.
 *
 * A placement is a point operation plus a hexagonal-lattice translation. For
 * each oriented copy and each of its cells, there is at most one translation
 * carrying that cell onto the target — and it exists only when the offset is a
 * lattice vector, which is what keeps placements on-grid.
 */
export function placementsCovering(
  shape: Shape,
  target: Cell,
  oriented: readonly Shape[] = orientations(shape),
): Placement[] {
  const out: Placement[] = [];
  const targetPt = unpackPt(target);

  for (let o = 0; o < oriented.length; o++) {
    const form = oriented[o];
    const seen = new Set<string>();
    for (const cell of form) {
      const d = sub(targetPt, unpackPt(cell));
      if (d[0] % 4 !== 0 || d[1] % 4 !== 0) continue;
      const v: Pt = [d[0] / 4, d[1] / 4];
      if (hexCoord(v) === null) continue;
      const cells = form.map((c) => translateCell(c, v)).sort((a, b) => a - b);
      const key = cells.join(",");
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ orientation: o, reflected: o >= 6, cells });
    }
  }
  return out;
}

export interface PackOptions {
  /** Cells that must all be covered. */
  core: Iterable<Cell>;
  /** Cells a tile is allowed to occupy — defaults to the core. */
  allowed?: Iterable<Cell>;
  /** Restrict to unreflected placements, to test single-handed tiling. */
  chiralOnly?: boolean;
  /** Abort after this many search nodes. */
  nodeLimit?: number;
}

export interface PackResult {
  solved: boolean;
  placements: Placement[];
  nodes: number;
  exhausted: boolean;
}

/**
 * Cover every core cell with non-overlapping copies of `shape`, staying inside
 * `allowed`. Backtracking with most-constrained-cell-first ordering, which is
 * what makes this tractable on patches big enough to be convincing.
 */
export function pack(shape: Shape, opts: PackOptions): PackResult {
  const core = [...opts.core];
  const allowed = new Set(opts.allowed ? [...opts.allowed] : core);
  for (const c of core) allowed.add(c);

  const oriented = orientations(shape).slice(0, opts.chiralOnly ? 6 : 12);
  const nodeLimit = opts.nodeLimit ?? 2_000_000;

  // Precompute the placements available at each cell, filtered to `allowed`.
  const options = new Map<Cell, Placement[]>();
  for (const cell of allowed) {
    const ps = placementsCovering(shape, cell, oriented).filter((p) =>
      p.cells.every((c) => allowed.has(c)),
    );
    options.set(cell, ps);
  }

  const coreSet = new Set(core);
  const occupied = new Set<Cell>();
  const chosen: Placement[] = [];
  let nodes = 0;
  let exhausted = false;

  const search = (): boolean => {
    if (++nodes > nodeLimit) {
      exhausted = true;
      return false;
    }

    // Most-constrained uncovered core cell.
    let best: Cell | null = null;
    let bestOptions: Placement[] | null = null;
    for (const cell of coreSet) {
      if (occupied.has(cell)) continue;
      const viable = (options.get(cell) ?? []).filter((p) =>
        p.cells.every((c) => !occupied.has(c)),
      );
      if (bestOptions === null || viable.length < bestOptions.length) {
        best = cell;
        bestOptions = viable;
        if (viable.length === 0) break;
      }
    }
    if (best === null) return true; // core fully covered

    for (const p of bestOptions ?? []) {
      for (const c of p.cells) occupied.add(c);
      chosen.push(p);
      if (search()) return true;
      chosen.pop();
      for (const c of p.cells) occupied.delete(c);
      if (exhausted) return false;
    }
    return false;
  };

  const solved = search();
  return { solved, placements: [...chosen], nodes, exhausted };
}

// --- regions -----------------------------------------------------------------

/** All kite cells of the hexagons within `radius` of the origin hexagon. */
export function hexDiscCells(radius: number): Cell[] {
  const out: Cell[] = [];
  for (let a = -radius; a <= radius; a++) {
    for (let b = -radius; b <= radius; b++) {
      if (Math.abs(a + b) > radius) continue;
      const centre = hexCentre(a, b);
      for (let i = 0; i < 6; i++) out.push(cellAt(centre, i));
    }
  }
  return out;
}

/** Axial distance of a cell's hexagon from the origin. */
export function cellRing(cell: Cell): number {
  const { centre } = cellDecode(cell);
  const h = hexCoord(centre);
  if (!h) throw new Error("bad cell");
  return Math.max(Math.abs(h.a), Math.abs(h.b), Math.abs(h.a + h.b));
}

/** Debug helper, kept for symmetry with the point module. */
export const cellKey = (c: Cell): number => packPt(unpackPt(c));
