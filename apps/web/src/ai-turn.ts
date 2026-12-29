/**
 * One computer turn at a time.
 *
 * A turn is a pause, so a move can be followed by eye, and a choice, made in a
 * worker so the page stays live. Both run together and the move is delivered
 * when both are done. Starting or cancelling a turn abandons the one before it,
 * so a move chosen for an earlier position can never reach the board.
 */

import { chooseMove, type Level } from "../../../packages/ai/src/player.js";
import type { GameState, Move } from "../../../packages/rules/src/game.js";

export interface AiRequest {
  id: number;
  state: GameState;
  level: Level;
}

export interface AiReply {
  id: number;
  /** Null when there is no legal move, and the computer must pass. */
  move: Move | null;
}

/** The parts of Worker used here, so tests can stand one in. */
export interface AiWorker {
  onmessage: ((event: { data: AiReply }) => void) | null;
  onerror: ((event: unknown) => void) | null;
  postMessage(request: AiRequest): void;
  terminate(): void;
}

interface Turn {
  request: AiRequest;
  deliver: (move: Move | null) => void;
  timer: ReturnType<typeof setTimeout>;
  paused: boolean;
  /** Undefined until chosen; null means pass. */
  move: Move | null | undefined;
}

export class AiTurn {
  private worker: AiWorker | null = null;
  private turn: Turn | null = null;
  private nextId = 1;

  /** `spawn` may return null or throw where module workers are unavailable. */
  constructor(private readonly spawn: () => AiWorker | null) {}

  get busy(): boolean {
    return this.turn !== null;
  }

  start(
    state: GameState,
    level: Level,
    pauseMs: number,
    deliver: (move: Move | null) => void,
  ): void {
    this.cancel();
    const request: AiRequest = { id: this.nextId++, state, level };
    const turn: Turn = {
      request,
      deliver,
      paused: true,
      move: undefined,
      timer: setTimeout(() => {
        turn.paused = false;
        // Without a worker the choice waits for the pause to end, so the
        // player still sees their own move land before the page stops.
        if (!this.worker) turn.move = chooseMove(state, { level });
        this.settle();
      }, pauseMs),
    };
    this.turn = turn;

    this.worker ??= this.connect();
    this.worker?.postMessage(request);
  }

  /** Abandon the turn in progress, if there is one. */
  cancel(): void {
    if (!this.turn) return;
    clearTimeout(this.turn.timer);
    // A worker still choosing would hold up the next turn, so replace it.
    if (this.turn.move === undefined) this.dropWorker();
    this.turn = null;
  }

  private connect(): AiWorker | null {
    let worker: AiWorker | null;
    try {
      worker = this.spawn();
    } catch {
      return null;
    }
    if (!worker) return null;

    worker.onmessage = ({ data }) => {
      if (!this.turn || data.id !== this.turn.request.id) return;
      this.turn.move = data.move;
      this.settle();
    };
    worker.onerror = () => {
      // Finish this turn on the main thread rather than leave the game stuck.
      this.dropWorker();
      const turn = this.turn;
      if (!turn || turn.paused || turn.move !== undefined) return;
      turn.move = chooseMove(turn.request.state, { level: turn.request.level });
      this.settle();
    };
    return worker;
  }

  private dropWorker(): void {
    if (!this.worker) return;
    this.worker.onmessage = null;
    this.worker.onerror = null;
    this.worker.terminate();
    this.worker = null;
  }

  private settle(): void {
    const turn = this.turn;
    if (!turn || turn.paused || turn.move === undefined) return;
    this.turn = null;
    turn.deliver(turn.move);
  }
}
