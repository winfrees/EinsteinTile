/**
 * The kite grid: the [3.4.6.4] Laves tiling (deltoidal trihexagonal tiling),
 * on which the Hat is an 8-cell polyform.
 *
 * Construction. Take the hexagonal lattice with hexagon edge length 2. Each
 * hexagon, with centre C, vertices V0..V5 and edge midpoints M0..M5 (Mi being
 * the midpoint of Vi->Vi+1), splits into six kites
 *
 *     kite_i = (C, M_{i-1}, V_i, M_i)
 *
 * whose sides are sqrt3, 1, 1, sqrt3. Those two lengths are exactly the Hat's
 * two edge lengths, which is what makes this the right substrate.
 *
 * Cell identity. A cell is identified by the *sum of its four vertices*, packed
 * into one integer. That is injective over cells, and — crucially — it is
 * linear, so the grid symmetries act on a cell's identity by acting on that
 * single point. Rotating a cell is one rotation, not four.
 */

import {
  add,
  packPt,
  type Pt,
  reflect,
  rot,
  scale,
  sub,
  unpackPt,
} from "./point.js";

/** A kite cell, as a packed vertex-sum key. */
export type Cell = number;

/** Hexagon vertex offsets from the centre, V0..V5. Circumradius 2. */
export const VERTEX_OFFSETS: readonly Pt[] = [
  [4, 0],
  [2, 2],
  [-2, 2],
  [-4, 0],
  [-2, -2],
  [2, -2],
];

/** Hexagon edge-midpoint offsets from the centre, M0..M5. Apothem sqrt3. */
export const MID_OFFSETS: readonly Pt[] = [
  [3, 1],
  [0, 2],
  [-3, 1],
  [-3, -1],
  [0, -2],
  [3, -1],
];

/** Offsets to the six neighbouring hexagon centres: twice the midpoints. */
export const HEX_NEIGHBOUR_OFFSETS: readonly Pt[] = MID_OFFSETS.map((m) =>
  scale(m, 2),
);

const mod6 = (i: number) => ((i % 6) + 6) % 6;

/** Centre of hexagon (a, b) in the axial basis u = (6,2), v = (0,4). */
export function hexCentre(a: number, b: number): Pt {
  return [6 * a, 2 * a + 4 * b];
}

/** Axial coordinates of a hexagon centre, or null if the point is not one. */
export function hexCoord(c: Pt): { a: number; b: number } | null {
  if (c[0] % 6 !== 0) return null;
  const a = c[0] / 6;
  const rest = c[1] - 2 * a;
  if (rest % 4 !== 0) return null;
  return { a, b: rest / 4 };
}

/** The four vertices of kite_i of the hexagon centred at c, in cyclic order. */
export function kiteVertices(c: Pt, i: number): Pt[] {
  const k = mod6(i);
  return [
    c,
    add(c, MID_OFFSETS[mod6(k - 1)]),
    add(c, VERTEX_OFFSETS[k]),
    add(c, MID_OFFSETS[k]),
  ];
}

/** Sum of the offsets of kite_i's non-centre vertices — the decode table. */
const CELL_OFFSET_SUM: readonly Pt[] = [0, 1, 2, 3, 4, 5].map((i) => {
  const [, m0, v, m1] = kiteVertices([0, 0], i);
  return add(add(m0, v), m1);
});

/** The cell key of kite_i of the hexagon centred at c. */
export function cellAt(c: Pt, i: number): Cell {
  const k = mod6(i);
  return packPt(add(scale(c, 4), CELL_OFFSET_SUM[k]));
}

/** Recover the hexagon centre and kite index from a cell key. */
export function cellDecode(cell: Cell): { centre: Pt; i: number } {
  const s = unpackPt(cell);
  for (let i = 0; i < 6; i++) {
    const t = sub(s, CELL_OFFSET_SUM[i]);
    if (t[0] % 4 !== 0 || t[1] % 4 !== 0) continue;
    const centre: Pt = [t[0] / 4, t[1] / 4];
    if (hexCoord(centre) === null) continue;
    return { centre, i };
  }
  throw new Error(`not a kite cell: ${cell}`);
}

/** The four vertices of a cell, in cyclic order. */
export function cellVertices(cell: Cell): Pt[] {
  const { centre, i } = cellDecode(cell);
  return kiteVertices(centre, i);
}

/** The four boundary segments of a cell, as ordered vertex pairs. */
export function cellEdges(cell: Cell): [Pt, Pt][] {
  const v = cellVertices(cell);
  return [
    [v[0], v[1]],
    [v[1], v[2]],
    [v[2], v[3]],
    [v[3], v[0]],
  ];
}

/**
 * The (up to four) cells sharing an edge with this one.
 *
 * Two of them are the neighbouring kites within the same hexagon. The other two
 * lie across a hexagon edge; we locate them by taking the adjacent hexagon and
 * finding which of its six kites carries both endpoints of the shared segment.
 * Doing it by lookup rather than index arithmetic keeps the reasoning local and
 * hard to get subtly wrong.
 */
export function cellNeighbours(cell: Cell): Cell[] {
  const { centre, i } = cellDecode(cell);
  const [, mPrev, v, mNext] = kiteVertices(centre, i);

  const out: Cell[] = [cellAt(centre, i - 1), cellAt(centre, i + 1)];

  for (const [seg, midIndex] of [
    [[mPrev, v], mod6(i - 1)],
    [[v, mNext], mod6(i)],
  ] as [[Pt, Pt], number][]) {
    const other = add(centre, HEX_NEIGHBOUR_OFFSETS[midIndex]);
    const found = findKiteWithEdge(other, seg[0], seg[1]);
    if (found !== null) out.push(found);
  }
  return out;
}

function findKiteWithEdge(centre: Pt, p: Pt, q: Pt): Cell | null {
  const kp = packPt(p);
  const kq = packPt(q);
  for (let j = 0; j < 6; j++) {
    const vs = kiteVertices(centre, j).map(packPt);
    if (vs.includes(kp) && vs.includes(kq)) return cellAt(centre, j);
  }
  return null;
}

// --- symmetries --------------------------------------------------------------
// The kite grid's symmetry group is p6m: a point group of 12 elements (six
// rotations, optionally composed with a reflection) followed by a translation
// from the hexagonal lattice. So a Hat placement is exactly
// (orientation 0..11, lattice translation) — which is where the Hat's
// 12 distinct orientations come from.

/** Apply point operation `r` rotations (0..5), then optionally reflect. */
export function transformCell(cell: Cell, r: number, flip: boolean): Cell {
  let p = unpackPt(cell);
  if (flip) p = reflect(p);
  p = rot(p, r);
  return packPt(p);
}

/** Translate by a hexagonal-lattice vector (cell keys are 4x the centre). */
export function translateCell(cell: Cell, v: Pt): Cell {
  return packPt(add(unpackPt(cell), scale(v, 4)));
}

/** The hexagon centre a cell belongs to — used to normalise translations. */
export function cellHexCentre(cell: Cell): Pt {
  return cellDecode(cell).centre;
}
