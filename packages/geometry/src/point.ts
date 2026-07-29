/**
 * Exact planar arithmetic for the kite grid.
 *
 * Every point we care about — hexagon centres, hexagon vertices, and hexagon
 * edge midpoints — lies in the ring Z[sqrt3] over a triangular basis. We encode
 * a point as an integer pair (X, Y) meaning the Euclidean point
 *
 *     (X / 2, Y * sqrt3 / 2)
 *
 * The factor of two clears the halves introduced by edge midpoints, so every
 * point of interest has integer (X, Y). All grid points satisfy X = Y (mod 2).
 *
 * Nothing here uses floating point. Conversion to floats happens only at the
 * rendering boundary (see `toCartesian`).
 */

export type Pt = readonly [number, number];

export const pt = (x: number, y: number): Pt => [x, y];

export const add = (a: Pt, b: Pt): Pt => [a[0] + b[0], a[1] + b[1]];
export const sub = (a: Pt, b: Pt): Pt => [a[0] - b[0], a[1] - b[1]];
export const scale = (a: Pt, k: number): Pt => [a[0] * k, a[1] * k];
export const eq = (a: Pt, b: Pt): boolean => a[0] === b[0] && a[1] === b[1];

/**
 * Rotation by 60 degrees about the origin.
 *
 * In Cartesian terms (x, y) -> (x/2 - y*sqrt3/2, x*sqrt3/2 + y/2). Pushing that
 * through the encoding gives (X, Y) -> ((X - 3Y)/2, (X + Y)/2), which stays
 * integral precisely because X = Y (mod 2).
 */
export const rot60 = (a: Pt): Pt => [(a[0] - 3 * a[1]) / 2, (a[0] + a[1]) / 2];

/** Rotation by `k * 60` degrees about the origin, for any integer k. */
export function rot(a: Pt, k: number): Pt {
  let p = a;
  const n = ((k % 6) + 6) % 6;
  for (let i = 0; i < n; i++) p = rot60(p);
  return p;
}

/** Reflection across the x-axis — the generator that flips handedness. */
export const reflect = (a: Pt): Pt => [a[0], -a[1]];

/**
 * Squared Euclidean length, exact. |(X, Y)|^2 = (X^2 + 3Y^2) / 4.
 * A kite's short side gives 1, its long side 3.
 */
export const len2 = (a: Pt): number => (a[0] * a[0] + 3 * a[1] * a[1]) / 4;

/**
 * Sign of the cross product a x b. Zero exactly when the two vectors are
 * parallel, which is how we merge collinear boundary segments.
 */
export const cross = (a: Pt, b: Pt): number => a[0] * b[1] - b[0] * a[1];

// --- packed integer keys -----------------------------------------------------
// Points and cells are used as Map/Set keys in hot loops, so pack them into a
// single number rather than allocating strings. The board never approaches
// these bounds in practice.

const OFFSET = 16384;
const RANGE = 32768;

export function packPt(a: Pt): number {
  return (a[0] + OFFSET) * RANGE + (a[1] + OFFSET);
}

export function unpackPt(key: number): Pt {
  const y = (key % RANGE) - OFFSET;
  const x = (key - (y + OFFSET)) / RANGE - OFFSET;
  return [x, y];
}

/** Undirected edge key, canonical in the two endpoints. */
export function packEdge(a: Pt, b: Pt): string {
  const ka = packPt(a);
  const kb = packPt(b);
  return ka < kb ? `${ka}:${kb}` : `${kb}:${ka}`;
}

const SQRT3 = Math.sqrt(3);

/** The one place floating point is allowed: converting to screen space. */
export function toCartesian(a: Pt): { x: number; y: number } {
  return { x: a[0] / 2, y: (a[1] * SQRT3) / 2 };
}
