/**
 * Polykites: connected sets of kite cells, their outlines, and enumeration.
 *
 * This is what lets us *derive* the Hat rather than trust a copied coordinate
 * list. The Hat is the octakite whose outline has six edges of length sqrt3,
 * six of length 1, and one of length 2 — see `deriveByOutline`.
 */

import { cellEdges, cellHexCentre, cellNeighbours, type Cell, transformCell, translateCell } from "./kite.js";
import { cross, len2, packPt, type Pt, scale, sub, unpackPt } from "./point.js";

export type Shape = readonly Cell[];

/** The 12 point operations of the grid: six rotations, with and without a flip. */
export const POINT_OPS: readonly { r: number; flip: boolean }[] = [
  ...[0, 1, 2, 3, 4, 5].map((r) => ({ r, flip: false })),
  ...[0, 1, 2, 3, 4, 5].map((r) => ({ r, flip: true })),
];

/**
 * The outline of a polykite, as a closed loop of vertices with collinear runs
 * merged. Returns null if the cells do not form a single simple loop (a shape
 * with a hole, or one that pinches at a vertex).
 */
export function outline(cells: Shape): Pt[] | null {
  // Cell vertices are in counter-clockwise order, so an edge is interior
  // exactly when its reverse also appears.
  const directed = new Map<string, [Pt, Pt]>();
  for (const cell of cells) {
    for (const [p, q] of cellEdges(cell)) {
      directed.set(`${packPt(p)}>${packPt(q)}`, [p, q]);
    }
  }

  const starts = new Map<number, [Pt, Pt]>();
  for (const [key, [p, q]] of directed) {
    if (directed.has(`${packPt(q)}>${packPt(p)}`)) continue; // interior
    if (starts.has(packPt(p))) return null; // pinch point
    starts.set(packPt(p), [p, q]);
    void key;
  }
  if (starts.size === 0) return null;

  // Walk the loop.
  const first = starts.values().next().value as [Pt, Pt];
  const loop: Pt[] = [first[0]];
  let current = first;
  for (let guard = 0; guard <= starts.size; guard++) {
    const next = starts.get(packPt(current[1]));
    if (!next) return null;
    if (packPt(next[0]) === packPt(first[0])) break;
    loop.push(next[0]);
    current = next;
  }
  if (loop.length !== starts.size) return null; // more than one loop

  return mergeCollinear(loop);
}

/** Drop vertices where the outline goes straight through. */
function mergeCollinear(loop: Pt[]): Pt[] {
  const out: Pt[] = [];
  const n = loop.length;
  for (let i = 0; i < n; i++) {
    const prev = loop[(i - 1 + n) % n];
    const here = loop[i];
    const next = loop[(i + 1) % n];
    if (cross(sub(here, prev), sub(next, here)) !== 0) out.push(here);
  }
  return out;
}

/** Sorted multiset of squared edge lengths of an outline. 1 = short, 3 = long. */
export function edgeSignature(loop: Pt[]): number[] {
  const sig: number[] = [];
  for (let i = 0; i < loop.length; i++) {
    sig.push(len2(sub(loop[(i + 1) % loop.length], loop[i])));
  }
  return sig.sort((a, b) => a - b);
}

/**
 * A translation-, rotation- and reflection-invariant key for a shape.
 * Two polykites are the same free polyform iff their canonical keys match.
 */
export function canonical(cells: Shape): string {
  let best: string | null = null;
  for (const op of POINT_OPS) {
    const moved = cells.map((c) => transformCell(c, op.r, op.flip));
    const anchor = cellHexCentre(moved.reduce((a, b) => (a < b ? a : b)));
    const norm = moved
      .map((c) => translateCell(c, scale(anchor, -1)))
      .sort((a, b) => a - b);
    const key = norm.join(",");
    if (best === null || key < best) best = key;
  }
  return best as string;
}

/**
 * A chirality-sensitive key: same as `canonical` but without the reflections,
 * so a shape and its mirror image get different keys.
 */
export function canonicalChiral(cells: Shape): string {
  let best: string | null = null;
  for (let r = 0; r < 6; r++) {
    const moved = cells.map((c) => transformCell(c, r, false));
    const anchor = cellHexCentre(moved.reduce((a, b) => (a < b ? a : b)));
    const norm = moved
      .map((c) => translateCell(c, scale(anchor, -1)))
      .sort((a, b) => a - b);
    const key = norm.join(",");
    if (best === null || key < best) best = key;
  }
  return best as string;
}

/** True if the shape is unchanged by some reflection — i.e. it is achiral. */
export function isAchiral(cells: Shape): boolean {
  const direct = canonicalChiral(cells);
  const mirrored = canonicalChiral(cells.map((c) => transformCell(c, 0, true)));
  return direct === mirrored;
}

/**
 * All free polykites of the given size, as canonical shapes.
 *
 * Grown one cell at a time with canonical-form deduplication at each level.
 * Straightforward rather than clever; size 8 runs in a couple of seconds.
 */
export function enumeratePolykites(size: number): Shape[] {
  if (size < 1) return [];
  const seed: Shape = [cellAtOrigin()];
  let frontier = new Map<string, Shape>([[canonical(seed), seed]]);

  for (let k = 1; k < size; k++) {
    const next = new Map<string, Shape>();
    for (const shape of frontier.values()) {
      const inShape = new Set(shape);
      for (const cell of shape) {
        for (const nb of cellNeighbours(cell)) {
          if (inShape.has(nb)) continue;
          const grown = [...shape, nb];
          const key = canonical(grown);
          if (!next.has(key)) next.set(key, grown);
        }
      }
    }
    frontier = next;
  }
  return [...frontier.values()];
}

function cellAtOrigin(): Cell {
  // kite_0 of the hexagon at the origin.
  return packPt([10, 0]);
}

/**
 * Find every octakite whose outline matches a given squared-edge-length
 * multiset. Used to derive the Hat: signature six 3s, six 1s, one 4.
 */
export function deriveByOutline(size: number, signature: number[]): Shape[] {
  const target = [...signature].sort((a, b) => a - b).join(",");
  const hits: Shape[] = [];
  for (const shape of enumeratePolykites(size)) {
    const loop = outline(shape);
    if (!loop) continue;
    if (edgeSignature(loop).join(",") === target) hits.push(shape);
  }
  return hits;
}

/** Area of a polykite in kite units (each kite has Euclidean area sqrt3). */
export const areaInKites = (cells: Shape): number => cells.length;

/** Cells adjacent to a shape but not in it. */
export function halo(cells: Shape): Cell[] {
  const inShape = new Set(cells);
  const out = new Set<Cell>();
  for (const cell of cells) {
    for (const nb of cellNeighbours(cell)) {
      if (!inShape.has(nb)) out.add(nb);
    }
  }
  return [...out];
}

/** Debug helper: render a shape's outline as an SVG path string. */
export function outlinePath(loop: Pt[], scaleFactor = 10): string {
  const parts = loop.map((p, i) => {
    const [x, y] = unpackPt(packPt(p));
    return `${i === 0 ? "M" : "L"} ${(x / 2) * scaleFactor} ${((y * Math.sqrt(3)) / 2) * scaleFactor}`;
  });
  return `${parts.join(" ")} Z`;
}
