import assert from "node:assert/strict";
import { test } from "node:test";

import { chooseMove } from "../../../packages/ai/src/player.js";
import { createGame, isLegal, type Move } from "../../../packages/rules/src/game.js";
import { type AiReply, type AiRequest, AiTurn, type AiWorker } from "../src/ai-turn.js";

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
const game = () => createGame({ boardRadius: 2 });

/** A worker that answers when told to. */
class FakeWorker implements AiWorker {
  onmessage: ((event: { data: AiReply }) => void) | null = null;
  onerror: ((event: unknown) => void) | null = null;
  requests: AiRequest[] = [];
  terminated = false;
  postMessage(request: AiRequest): void {
    this.requests.push(request);
  }
  terminate(): void {
    this.terminated = true;
  }
  answer(): void {
    const { id, state, level } = this.requests[this.requests.length - 1];
    this.onmessage?.({ data: { id, move: chooseMove(state, { level }) } });
  }
}

test("a move waits for both the pause and the choice", async () => {
  const worker = new FakeWorker();
  const turn = new AiTurn(() => worker);
  const got: (Move | null)[] = [];

  turn.start(game(), "random", 20, (m) => got.push(m));
  worker.answer();
  assert.equal(got.length, 0, "delivered before the pause ended");
  await wait(40);
  assert.equal(got.length, 1);

  turn.start(game(), "random", 0, (m) => got.push(m));
  await wait(20);
  assert.equal(got.length, 1, "delivered before a move was chosen");
  assert.ok(turn.busy);
  worker.answer();
  assert.equal(got.length, 2);
  assert.ok(!turn.busy);
});

test("starting again abandons the turn before it", async () => {
  const workers: FakeWorker[] = [];
  const turn = new AiTurn(() => {
    workers.push(new FakeWorker());
    return workers[workers.length - 1];
  });
  const got: string[] = [];

  turn.start(game(), "random", 5, () => got.push("first"));
  const stale = workers[0].onmessage;
  turn.start(game(), "random", 5, () => got.push("second"));
  assert.ok(workers[0].terminated, "a busy worker would hold up the next turn");
  stale?.({ data: { id: workers[0].requests[0].id, move: null } });
  workers[1].answer();
  await wait(30);
  assert.deepEqual(got, ["second"]);

  turn.start(game(), "random", 5, () => got.push("third"));
  turn.cancel();
  await wait(30);
  assert.deepEqual(got, ["second"]);
  assert.ok(!turn.busy);
});

for (const [name, spawn] of [
  ["no worker", () => null],
  ["a worker that cannot start", () => { throw new Error("blocked"); }],
] as const) {
  test(`the computer still moves with ${name}`, async () => {
    const state = game();
    const move = await new Promise<Move | null>((done) => {
      new AiTurn(spawn).start(state, "greedy", 0, done);
    });
    assert.ok(move && isLegal(state, move));
  });
}

test("the computer still moves when its worker fails, before or after the pause", async () => {
  for (const failAfter of [0, 25]) {
    const worker = new FakeWorker();
    const turn = new AiTurn(() => worker);
    const state = game();
    const got: (Move | null)[] = [];
    turn.start(state, "greedy", 10, (m) => got.push(m));
    await wait(failAfter);
    worker.onerror?.({});
    await wait(40);
    assert.equal(got.length, 1);
    assert.ok(got[0] && isLegal(state, got[0]));
  }
});
