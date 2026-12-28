import assert from "node:assert/strict";
import { test } from "node:test";

import {
  BINDINGS,
  BUTTON,
  CONE,
  DEADZONE,
  direction,
  EMPTY_PAD,
  nearestTarget,
  type PadSnapshot,
  pressedActions,
  RepeatTimer,
  stepTarget,
} from "../src/gamepad.js";

/** A pad with the named buttons held and the given axes. */
function pad(buttons: number[] = [], axes: number[] = []): PadSnapshot {
  const b: boolean[] = new Array(17).fill(false);
  for (const i of buttons) b[i] = true;
  return { buttons: b, axes: [0, 0, 0, 0, ...axes.slice(4)].map((v, i) => axes[i] ?? v) };
}

test("every binding reaches a distinct button, and every action is bound", () => {
  const indices = BINDINGS.map(([i]) => i);
  assert.equal(new Set(indices).size, indices.length, "two actions share a button");

  const bound = new Set(BINDINGS.map(([, a]) => a));
  for (const action of ["place", "rotate-forward", "rotate-back", "flip", "undo", "pass"]) {
    assert.ok(bound.has(action as never), `${action} is not reachable from a controller`);
  }
});

test("buttons fire on the press, not while held", () => {
  const down = pad([BUTTON.faceLeft]);

  // Going down fires.
  assert.deepEqual(pressedActions(EMPTY_PAD, down), ["rotate-forward"]);
  // Staying down does not: a held button must not spin the tile every frame.
  assert.deepEqual(pressedActions(down, down), []);
  // Releasing does not fire either.
  assert.deepEqual(pressedActions(down, EMPTY_PAD), []);
  // And pressing again does.
  assert.deepEqual(pressedActions(EMPTY_PAD, down), ["rotate-forward"]);
});

test("both rotate buttons turn the tile opposite ways", () => {
  assert.deepEqual(pressedActions(EMPTY_PAD, pad([BUTTON.shoulderRight])), ["rotate-forward"]);
  assert.deepEqual(pressedActions(EMPTY_PAD, pad([BUTTON.shoulderLeft])), ["rotate-back"]);
});

test("several buttons pressed at once all fire", () => {
  const actions = pressedActions(EMPTY_PAD, pad([BUTTON.faceDown, BUTTON.faceUp]));
  assert.deepEqual(new Set(actions), new Set(["place", "flip"]));
});

test("a centred stick reads as no direction", () => {
  assert.equal(direction(EMPTY_PAD), null);
  assert.equal(direction(pad([], [0.2, -0.3])), null, "drift must not steer");
});

test("a pushed stick gives a unit vector in screen axes", () => {
  const right = direction(pad([], [1, 0]));
  assert.ok(right);
  assert.ok(Math.abs(right.x - 1) < 1e-9 && Math.abs(right.y) < 1e-9);

  // y grows downwards, matching SVG: pushing up is negative y.
  const up = direction(pad([], [0, -1]));
  assert.ok(up);
  assert.ok(up.y < 0);

  const diagonal = direction(pad([], [1, 1]));
  assert.ok(diagonal);
  assert.ok(Math.abs(Math.hypot(diagonal.x, diagonal.y) - 1) < 1e-9, "must be normalised");
});

test("the d-pad steers as well as the stick", () => {
  const left = direction(pad([BUTTON.dpadLeft]));
  assert.ok(left);
  assert.ok(left.x < 0 && Math.abs(left.y) < 1e-9);

  // Opposite d-pad buttons cancel rather than picking one arbitrarily.
  assert.equal(direction(pad([BUTTON.dpadLeft, BUTTON.dpadRight])), null);
});

test("the deadzone threshold is the one the stick is tested against", () => {
  assert.equal(direction(pad([], [DEADZONE - 0.01, 0])), null);
  assert.ok(direction(pad([], [DEADZONE + 0.01, 0])));
});

test("stepping picks the nearest candidate in the pushed direction", () => {
  const from: [number, number] = [0, 0];
  const candidates: [number, number][] = [
    [10, 0], // near, dead right
    [40, 0], // far, dead right
    [0, 10], // below
    [-10, 0], // behind
  ];

  assert.equal(stepTarget(from, { x: 1, y: 0 }, candidates), 0);
  assert.equal(stepTarget(from, { x: -1, y: 0 }, candidates), 3);
  assert.equal(stepTarget(from, { x: 0, y: 1 }, candidates), 2);
});

test("stepping never selects something behind the push", () => {
  // The only candidate lies to the left; pushing right must not select it.
  const candidates: [number, number][] = [[-10, 0]];
  assert.equal(stepTarget([0, 0], { x: 1, y: 0 }, candidates), null);
});

test("at the edge the selection stays put rather than wrapping", () => {
  const candidates: [number, number][] = [
    [0, 0],
    [-20, 0],
    [-40, 0],
  ];
  // Already at the rightmost; pushing further right finds nothing.
  assert.equal(stepTarget([0, 0], { x: 1, y: 0 }, candidates), null);
});

test("alignment breaks ties, so a squarely-ahead tile beats a near askew one", () => {
  // Both are reachable, the askew one marginally closer.
  const askew: [number, number] = [9 * Math.cos(Math.PI / 3), 9 * Math.sin(Math.PI / 3)];
  const ahead: [number, number] = [10, 0];
  const index = stepTarget([0, 0], { x: 1, y: 0 }, [askew, ahead]);
  assert.equal(index, 1, "the tile straight ahead should win");
});

test("the cone boundary is the constant the code advertises", () => {
  // Just inside and just outside 60 degrees from straight right.
  const inside = Math.acos(CONE) - 0.01;
  const outside = Math.acos(CONE) + 0.01;
  const at = (angle: number): [number, number] => [10 * Math.cos(angle), 10 * Math.sin(angle)];

  assert.equal(stepTarget([0, 0], { x: 1, y: 0 }, [at(inside)]), 0);
  assert.equal(stepTarget([0, 0], { x: 1, y: 0 }, [at(outside)]), null);
});

test("a candidate exactly under the cursor is skipped", () => {
  // Otherwise every push would 'move' to where we already are.
  const candidates: [number, number][] = [
    [0, 0],
    [10, 0],
  ];
  assert.equal(stepTarget([0, 0], { x: 1, y: 0 }, candidates), 1);
});

test("stepping an empty candidate list is safe", () => {
  assert.equal(stepTarget([0, 0], { x: 1, y: 0 }, []), null);
  assert.equal(nearestTarget([0, 0], []), null);
});

test("re-acquiring finds the closest candidate in any direction", () => {
  const candidates: [number, number][] = [
    [100, 100],
    [5, -5],
    [-50, 0],
  ];
  assert.equal(nearestTarget([0, 0], candidates), 1);
});

test("a held direction steps once, pauses, then repeats", () => {
  const timer = new RepeatTimer(260, 110);

  assert.equal(timer.update(true, 0), true, "the first push acts immediately");
  assert.equal(timer.update(true, 100), false, "and then waits");
  assert.equal(timer.update(true, 259), false);
  assert.equal(timer.update(true, 260), true, "until the first delay elapses");
  assert.equal(timer.update(true, 300), false);
  assert.equal(timer.update(true, 370), true, "then repeats steadily");
  assert.equal(timer.update(true, 480), true);
});

test("releasing the stick re-arms the immediate step", () => {
  const timer = new RepeatTimer(260, 110);

  assert.equal(timer.update(true, 0), true);
  assert.equal(timer.update(false, 10), false, "a centred stick never acts");
  // A fresh flick acts at once rather than waiting out the old delay.
  assert.equal(timer.update(true, 20), true);
});
