/**
 * Chooses the computer's move off the main thread.
 *
 * Deep can think for more than half a second on a large board. On the main
 * thread that is a frozen page: the preview stops following the mouse and a
 * controller goes unread.
 */

import { chooseMove } from "../../../packages/ai/src/player.js";
import type { AiReply, AiRequest } from "./ai-turn.js";

/** Worker globals, typed at the boundary rather than pulling in the WebWorker lib. */
const ctx = self as unknown as {
  postMessage(message: AiReply): void;
  addEventListener(type: "message", handler: (event: { data: AiRequest }) => void): void;
};

ctx.addEventListener("message", ({ data }) => {
  ctx.postMessage({ id: data.id, move: chooseMove(data.state, { level: data.level }) });
});
