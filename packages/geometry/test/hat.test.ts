import assert from "node:assert/strict";
import { test } from "node:test";

import { HAT, HAT_ORIENTATIONS, HAT_OUTLINE, HAT_SIZE } from "../src/hat.js";
import { cellAt, cellDecode, cellNeighbours, hexCentre, transformCell, translateCell } from "../src/kite.js";
import { len2, pt, rot, rot60, reflect, sub } from "../src/point.js";
import {
  canonical,
  canonicalChiral,
  deriveByOutline,
  edgeSignature,
  enumeratePolykites,
  isAchiral,
  outline,
} from "../src/polykite.js";
import { hexDiscCells, pack } from "../../tiling/src/solver.js";

const HAT_SIGNATURE = [1, 1, 1, 1, 1, 1, 3, 3, 3, 3, 3, 3, 4];

test("rotation by 60 degrees has order six", () => {
  for (const p of [pt(4, 0), pt(3, 1), pt(6, 2), pt(-5, 5)]) {
    assert.deepEqual(rot(p, 6), p);
    assert.notDeepEqual(rot60(p), p);
  }
});

test("reflection is an involution and reverses orientation", () => {
  const p = pt(3, 1);
  assert.deepEqual(reflect(reflect(p)), p);
  assert.notDeepEqual(reflect(p), p);
});

test("a kite has sides sqrt3, 1, 1, sqrt3", () => {
  const cell = cellAt(hexCentre(0, 0), 0);
  const { centre, i } = cellDecode(cell);
  assert.deepEqual(centre, [0, 0]);
  assert.equal(i, 0);

  const vs = [
    ...[0, 1, 2, 3].map((k) => cellVerticesOf(cell)[k]),
  ];
  const lengths = vs.map((v, k) => len2(sub(vs[(k + 1) % 4], v)));
  assert.deepEqual(lengths, [3, 1, 1, 3]);
});

function cellVerticesOf(cell: number) {
  // Local helper to keep the import surface small.
  const { centre, i } = cellDecode(cell);
  const mod = (n: number) => ((n % 6) + 6) % 6;
  const MID = [
    [3, 1],
    [0, 2],
    [-3, 1],
    [-3, -1],
    [0, -2],
    [3, -1],
  ] as const;
  const VERT = [
    [4, 0],
    [2, 2],
    [-2, 2],
    [-4, 0],
    [-2, -2],
    [2, -2],
  ] as const;
  const a = (p: readonly [number, number], q: readonly [number, number]) =>
    pt(p[0] + q[0], p[1] + q[1]);
  return [centre, a(centre, MID[mod(i - 1)]), a(centre, VERT[mod(i)]), a(centre, MID[mod(i)])];
}

test("cell identity round-trips through decode", () => {
  for (let a = -3; a <= 3; a++) {
    for (let b = -3; b <= 3; b++) {
      for (let i = 0; i < 6; i++) {
        const cell = cellAt(hexCentre(a, b), i);
        const { centre, i: j } = cellDecode(cell);
        assert.deepEqual(centre, hexCentre(a, b));
        assert.equal(j, i);
      }
    }
  }
});

test("every kite has exactly four neighbours, and adjacency is symmetric", () => {
  for (let i = 0; i < 6; i++) {
    const cell = cellAt(hexCentre(0, 0), i);
    const nbs = cellNeighbours(cell);
    assert.equal(nbs.length, 4);
    assert.equal(new Set(nbs).size, 4);
    for (const nb of nbs) {
      assert.ok(cellNeighbours(nb).includes(cell), "adjacency must be symmetric");
    }
  }
});

test("free polykite counts", () => {
  assert.deepEqual(
    [1, 2, 3, 4, 5, 6].map((n) => enumeratePolykites(n).length),
    [1, 2, 4, 10, 27, 85],
  );
});

test("the Hat is eight kites with a 13-gon outline", () => {
  assert.equal(HAT.length, HAT_SIZE);
  assert.equal(HAT_OUTLINE.length, 13);
  assert.deepEqual(edgeSignature(HAT_OUTLINE), HAT_SIGNATURE);
});

test("the Hat is chiral, so all twelve orientations are distinct", () => {
  assert.equal(isAchiral(HAT), false);
  assert.equal(new Set(HAT_ORIENTATIONS.map((o) => o.join(","))).size, 12);
});

test("the frozen Hat is what the derivation produces", () => {
  // Re-runs the full derivation: enumerate octakites, filter by outline
  // signature, keep the chiral one that tiles with both hands but not with one.
  const core = hexDiscCells(2);
  const allowed = hexDiscCells(4);

  const found = deriveByOutline(8, HAT_SIGNATURE)
    .filter((s) => !isAchiral(s))
    .filter((shape) => {
      const both = pack(shape, { core, allowed, nodeLimit: 2_000_000 });
      const one = pack(shape, { core, allowed, chiralOnly: true, nodeLimit: 2_000_000 });
      return both.solved && !one.solved && !one.exhausted;
    });

  assert.equal(found.length, 1, "the Hat should be uniquely determined");
  assert.equal(canonical(found[0]), canonical(HAT));
  assert.equal(canonicalChiral(found[0]), canonicalChiral(HAT));
});

test("the Hat cannot tile single-handed but can with both hands", () => {
  const core = hexDiscCells(2);
  const allowed = hexDiscCells(4);

  const both = pack(HAT, { core, allowed, nodeLimit: 2_000_000 });
  assert.equal(both.solved, true);

  const one = pack(HAT, { core, allowed, chiralOnly: true, nodeLimit: 2_000_000 });
  assert.equal(one.solved, false);
  assert.equal(one.exhausted, false, "must be a proof, not a timeout");
});

test("transforms preserve cell count and connectivity", () => {
  for (let r = 0; r < 6; r++) {
    for (const flip of [false, true]) {
      const moved = HAT.map((c) => transformCell(c, r, flip));
      assert.equal(new Set(moved).size, 8);
      assert.equal(outline(moved)?.length, 13);
    }
  }
});

test("translation by a lattice vector preserves the shape", () => {
  const moved = HAT.map((c) => translateCell(c, hexCentre(2, -1)));
  assert.equal(canonical(moved), canonical(HAT));
  assert.equal(outline(moved)?.length, 13);
});
