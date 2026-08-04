/**
 * Runs simulation batches off the main thread.
 *
 * A single deep-versus-normal game takes close to four seconds of solid
 * computation. On the main thread that freezes the page for the whole game, so
 * progress could only move once every few seconds and the tab appeared hung.
 * Here the page stays fluid and a result is posted after every game.
 *
 * Games are stepped one per task rather than in a tight loop, so the worker
 * keeps processing its own messages between games.
 */

import { runGame } from "../../../packages/sim/src/runner.js";
import type { SimSetup } from "../../../packages/sim/src/types.js";

interface RunRequest {
  type: "run";
  setup: SimSetup;
}

/** Worker globals, typed at the boundary rather than pulling in the WebWorker lib. */
const ctx = self as unknown as {
  postMessage(message: unknown): void;
  addEventListener(type: "message", handler: (event: { data: RunRequest }) => void): void;
};

ctx.addEventListener("message", (event) => {
  const request = event.data;
  if (!request || request.type !== "run") return;

  const { setup } = request;
  let index = 0;

  const step = () => {
    try {
      const record = runGame(setup, index);
      index += 1;
      ctx.postMessage({ type: "progress", done: index, total: setup.games, record });

      if (index < setup.games) {
        setTimeout(step, 0);
      } else {
        ctx.postMessage({ type: "done" });
      }
    } catch (error) {
      // A crash here used to leave the counter frozen with no explanation.
      ctx.postMessage({
        type: "error",
        game: index,
        message: error instanceof Error ? error.message : String(error),
        stack: error instanceof Error ? error.stack : undefined,
      });
    }
  };

  step();
});
