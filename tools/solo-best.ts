/**
 * Finds the target ("white") score for each solo set, and measures how scores
 * spread below it. Design tool for docs/SOLO-MODE.md, not part of the game.
 *
 *     npm run build && node build/tools/solo-best.js [three|four|seven|twelve] [beam]
 *
 * Prints JSON. Naming one set runs only that one, so the four can be run side
 * by side; "twelve" takes two to three minutes.
 *
 * The score of a set of N Hats, of which n are placed:
 *
 *   space   = (n / N) x area of tiles / area of their convex hull
 *   contact = 2 x shared edge length / (N x perimeter of one Hat)
 *   score   = space + contact
 *
 * Sets of up to EXACT tiles are searched exhaustively. Larger ones use a beam
 * search and then a remove-and-replace polish, so their target is the best
 * layout found, not a proven maximum.
 */

import { HAT, HAT_ORIENTATIONS, isReflectedOrientation } from "../packages/geometry/src/hat.js";
import { type Cell, cellEdges, cellNeighbours, transformCell } from "../packages/geometry/src/kite.js";
import { add, len2, packPt, type Pt, sub, unpackPt } from "../packages/geometry/src/point.js";
import { outline, POINT_OPS } from "../packages/geometry/src/polykite.js";
import { type Placement, placementsCovering } from "../packages/tiling/src/solver.js";

const SETS = [
  { id: "three", right: 3, left: 0 },
  { id: "four", right: 3, left: 1 },
  { id: "seven", right: 6, left: 1 },
  { id: "twelve", right: 10, left: 2 },
];
const only = process.argv[2];
const EXACT = 4;
/** Layouts kept at each step. A second argument overrides it. */
const BEAM = Number(process.argv[3] ?? 1500);
export const PERIMETER = 6 * Math.sqrt(3) + 8;

interface Tile { o: number; cells: readonly Cell[]; edges: Map<number, number>; pts: Pt[] }
type Layout = Tile[];

const tiles = new Map<string, Tile>();
function tileOf(p: Placement): Tile {
  const key = p.cells.join(",");
  let t = tiles.get(key);
  if (!t) {
    // An edge is identified by the sum of its endpoints. Interior edges of the
    // tile appear twice and cancel, leaving its outline.
    const edges = new Map<number, number>();
    for (const c of p.cells) {
      for (const [a, b] of cellEdges(c)) {
        const k = packPt(add(a, b));
        if (edges.has(k)) edges.delete(k);
        else edges.set(k, Math.sqrt(len2(sub(a, b))));
      }
    }
    t = { o: p.orientation, cells: p.cells, edges, pts: outline(p.cells)! };
    tiles.set(key, t);
  }
  return t;
}

/** Hull area in kites. One kite has a shoelace sum of 8 in grid units. */
function hullKites(pts: Pt[]): number {
  const s = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (seq: Pt[]) => {
    const h: Pt[] = [];
    for (const p of seq) {
      while (h.length > 1) {
        const a = h[h.length - 2], b = h[h.length - 1];
        if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 0) break;
        h.pop();
      }
      h.push(p);
    }
    h.pop();
    return h;
  };
  const hull = [...half(s), ...half(s.reverse())];
  let sum = 0;
  hull.forEach((p, i) => {
    const q = hull[(i + 1) % hull.length];
    sum += p[0] * q[1] - q[0] * p[1];
  });
  return sum / 8;
}

function measure(layout: Layout, N: number) {
  const seen = new Set<number>();
  let shared = 0;
  for (const t of layout) for (const [k, l] of t.edges) {
    if (seen.has(k)) shared += l;
    else seen.add(k);
  }
  const n = layout.length;
  const space = (n / N) * (8 * n) / hullKites(layout.flatMap((t) => t.pts));
  const contact = (2 * shared) / (N * PERIMETER);
  return { space, contact, score: space + contact };
}

const coverCache = new Map<Cell, Tile[]>();
function covering(c: Cell): Tile[] {
  let v = coverCache.get(c);
  if (!v) coverCache.set(c, (v = placementsCovering(HAT, c, HAT_ORIENTATIONS).map(tileOf)));
  return v;
}

function* additions(layout: Layout, right: number, left: number): Generator<Tile> {
  const occ = new Set(layout.flatMap((t) => [...t.cells]));
  const l = layout.filter((t) => isReflectedOrientation(t.o)).length;
  const canL = l < left, canR = layout.length - l < right;
  const done = new Set<Tile>();
  for (const c of occ) for (const nb of cellNeighbours(c)) {
    if (occ.has(nb)) continue;
    for (const t of covering(nb)) {
      if (done.has(t)) continue;
      done.add(t);
      if (!(isReflectedOrientation(t.o) ? canL : canR)) continue;
      if (t.cells.some((x) => occ.has(x))) continue;
      yield t;
    }
  }
}

/** Equal for layouts that differ by a rotation or a move. */
function key(layout: Layout): string {
  let best = "";
  for (let r = 0; r < 6; r++) {
    const ts = layout.map((t) => t.cells.map((c) => unpackPt(transformCell(c, r, false))));
    const all = ts.flat();
    const mx = Math.min(...all.map((p) => p[0]));
    const my = Math.min(...all.map((p) => p[1]));
    const k = ts.map((cs) => cs.map((p) => packPt([p[0] - mx, p[1] - my])).sort((a, b) => a - b).join()).sort().join("|");
    if (!best || k < best) best = k;
  }
  return best;
}

function search(right: number, left: number) {
  const N = right + left;
  const exact = N <= EXACT;
  const first = (o: number) => covering(packPt([10, 0])).find((t) => t.o === o)!;
  let front: Layout[] = [[first(0)], ...(left ? [[first(6)]] : [])];
  for (let n = 2; n <= N; n++) {
    const cand: { s: number; base: Layout; t: Tile }[] = [];
    for (const base of front) for (const t of additions(base, right, left)) {
      cand.push({ s: measure([...base, t], n).score, base, t });
    }
    cand.sort((a, b) => b.s - a.s);
    const seen = new Set<string>();
    const next: Layout[] = [];
    const cap = n === N ? 200 : exact ? Infinity : BEAM;
    for (const c of cand) {
      if (next.length >= cap) break;
      const l = [...c.base, c.t];
      const k = key(l);
      if (seen.has(k)) continue;
      seen.add(k);
      next.push(l);
    }
    front = next;
    console.error(`  N=${N}: ${n} placed, ${cand.length} tried, best ${measure(front[0], n).score.toFixed(4)}`);
  }
  if (!exact) front = polish(front, right, left);
  return front;
}

/** Lift any two tiles and put them back wherever scores best, until stuck. */
function polish(start: Layout[], right: number, left: number): Layout[] {
  const N = right + left;
  const pool = start.slice(0, 40).map((l0) => {
    let l = l0, s = measure(l, N).score, improved = true;
    while (improved) {
      improved = false;
      for (let i = 0; i < N && !improved; i++) for (let j = i + 1; j < N && !improved; j++) {
        const rest = l.filter((_, x) => x !== i && x !== j);
        const one = [...additions(rest, right, left)]
          .map((t) => [...rest, t] as Layout)
          .sort((a, b) => measure(b, N).score - measure(a, N).score).slice(0, 12);
        for (const a of one) for (const t of additions(a, right, left)) {
          const m = measure([...a, t], N).score;
          if (m > s + 1e-9) { s = m; l = [...a, t]; improved = true; }
        }
      }
    }
    return l;
  });
  const uniq = new Map([...pool, ...start].map((l) => [key(l), l]));
  return [...uniq.values()].sort((a, b) => measure(b, N).score - measure(a, N).score);
}

// Small seeded generator, so the spread below is reproducible.
let seed = 7;
const rnd = () => ((seed = (seed * 48271) % 2147483647) / 2147483647);

const out = SETS.filter((x) => !only || x.id === only).map(({ id, right, left }) => {
  const N = right + left;
  const top = search(right, left);
  const best = measure(top[0], N);
  const play = (greedy: boolean) => {
    // Hands are spent in a random order; each tile goes to a random legal
    // place, or, for greedy, to the best-scoring one.
    const hand = [...Array(right).fill(0), ...Array(left).fill(1)].sort(() => rnd() - 0.5);
    const o = Math.floor(rnd() * 6) + 6 * hand[0];
    let l: Layout = [covering(packPt([10, 0])).find((t) => t.o === o)!];
    for (const h of hand.slice(1)) {
      const opts = [...additions(l, h ? 0 : 99, h ? 99 : 0)];
      const pick = greedy
        ? opts.map((t) => ({ t, s: measure([...l, t], N).score + rnd() * 1e-6 })).sort((a, b) => b.s - a.s)[0].t
        : opts[Math.floor(rnd() * opts.length)];
      l = [...l, pick];
    }
    return { l, r: measure(l, N).score / best.score };
  };
  const stats = (g: boolean, k: number) => {
    const v = Array.from({ length: k }, () => play(g).r).sort((a, b) => a - b);
    return { min: v[0], median: v[k >> 1], max: v[k - 1] };
  };
  const enc = (l: Layout) => l.map((t) => ({ o: t.o, at: anchorOf(t) }));
  // Example layouts on the way up, for the pictures.
  const tries = [...Array.from({ length: 400 }, () => play(false)), ...Array.from({ length: 40 }, () => play(true))];
  const stages = [0.5, 0.75, 0.93].map((want) =>
    enc(tries.reduce((a, b) => (Math.abs(b.r - want) < Math.abs(a.r - want) ? b : a)).l));
  return {
    id, right, left, exact: N <= EXACT, best,
    ties: top.filter((l) => measure(l, N).score > best.score - 1e-9).length,
    second: top.map((l) => measure(l, N).score).find((s) => s < best.score - 1e-9),
    random: stats(false, 400), greedy: stats(true, 60),
    layout: enc(top[0]), stages,
  };
});

/** Translation carrying the canonical orientation onto this tile. */
function anchorOf(t: Tile): Pt {
  const a = unpackPt(t.cells[0]);
  const f = unpackPt([...HAT_ORIENTATIONS[t.o]].sort((x, y) => x - y)[0]);
  return [(a[0] - f[0]) / 4, (a[1] - f[1]) / 4];
}

const forms = HAT_ORIENTATIONS.map((s) => {
  const t = tileOf({ orientation: 0, reflected: false, cells: s });
  return {
    cells: s.map(unpackPt),
    outline: outline(s),
    edges: [...t.edges].map(([k, l]) => [...unpackPt(k), l > 1.5 ? 3 : 1]),
  };
});
console.log(JSON.stringify({ forms, sets: out }));
