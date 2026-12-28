/**
 * Controller input, mapped onto the actions the keyboard already has.
 *
 * Why this exists. On a Steam Deck the game was playable only after binding
 * R, F and U to buttons by hand in Steam Input and setting a trackpad to act
 * as a mouse. That is a page of setup before the first move, and it has to be
 * repeated on every Deck. Steam presents a Deck to a non-Steam game as an
 * ordinary XInput pad, and Chromium exposes that through the Gamepad API, so
 * the game can simply read the controller itself and the setup disappears.
 *
 * Everything here is pure: snapshots in, actions out, no DOM and no timers.
 * The driver in main.ts does the polling and owns the state. That split is
 * what lets the mapping be tested without a browser or a physical pad.
 */

/** The actions a controller can reach. Each one already exists on a key. */
export type PadAction = "place" | "rotate-forward" | "rotate-back" | "flip" | "undo" | "pass";

/** A controller as the Gamepad API reports it, reduced to what is used. */
export interface PadSnapshot {
  readonly buttons: readonly boolean[];
  readonly axes: readonly number[];
}

export const EMPTY_PAD: PadSnapshot = { buttons: [], axes: [] };

/**
 * Button indices follow the W3C "standard" gamepad layout, which is what
 * Chromium reports for an XInput device — and so what Steam hands us on a
 * Deck. Face buttons are named by position, not by letter, because the letters
 * move between vendors while the positions do not.
 */
export const BUTTON = {
  faceDown: 0, // A on Xbox and on a Deck
  faceRight: 1, // B
  faceLeft: 2, // X
  faceUp: 3, // Y
  shoulderLeft: 4,
  shoulderRight: 5,
  select: 8,
  start: 9,
  dpadUp: 12,
  dpadDown: 13,
  dpadLeft: 14,
  dpadRight: 15,
} as const;

/**
 * The binding itself.
 *
 * Chosen so that the two destructive-feeling actions are the ones a thumb
 * reaches last: placing is the bottom face button, undo sits on the right.
 * Rotation is on both a face button and the shoulders, because rotating is by
 * far the most frequent thing a player does and the shoulders are quicker.
 */
export const BINDINGS: ReadonlyArray<readonly [number, PadAction]> = [
  [BUTTON.faceDown, "place"],
  [BUTTON.faceLeft, "rotate-forward"],
  [BUTTON.shoulderRight, "rotate-forward"],
  [BUTTON.shoulderLeft, "rotate-back"],
  [BUTTON.faceUp, "flip"],
  [BUTTON.faceRight, "undo"],
  [BUTTON.start, "pass"],
];

/**
 * Human-readable binding list, for the on-screen hint.
 *
 * Kept terse because this sits in the corner overlay, which on a Deck's
 * 1280px panel is the narrowest it ever gets. The shoulder buttons are a
 * second way to rotate rather than a separate action, so they are left out
 * here and documented in the manual instead.
 */
export const BINDING_HINTS: ReadonlyArray<readonly [string, string]> = [
  ["A", "place"],
  ["X", "rotate"],
  ["Y", "flip"],
  ["B", "undo"],
  ["☰", "pass"],
];

/**
 * Actions for buttons that went down between two snapshots.
 *
 * Edge-triggered rather than level-triggered: a held button must not rotate
 * the tile sixty times a second. Holding to repeat is right for movement and
 * wrong for everything else, so only movement gets it (see RepeatTimer).
 */
export function pressedActions(before: PadSnapshot, now: PadSnapshot): PadAction[] {
  const out: PadAction[] = [];
  for (const [index, action] of BINDINGS) {
    if (now.buttons[index] && !before.buttons[index]) out.push(action);
  }
  return out;
}

/**
 * Sticks drift, so a centred stick still reports small non-zero values. Below
 * this the stick counts as centred.
 */
export const DEADZONE = 0.5;

/**
 * Which way the player is pushing, from the left stick, the d-pad, or the
 * right stick — whichever is active. Returns a unit vector in screen axes
 * (y grows downwards, matching SVG), or null when nothing is pushed.
 */
export function direction(pad: PadSnapshot): { x: number; y: number } | null {
  let x = 0;
  let y = 0;

  for (const [ax, ay] of [
    [0, 1],
    [2, 3],
  ]) {
    const sx = pad.axes[ax] ?? 0;
    const sy = pad.axes[ay] ?? 0;
    if (Math.hypot(sx, sy) >= DEADZONE) {
      x += sx;
      y += sy;
    }
  }

  if (pad.buttons[BUTTON.dpadLeft]) x -= 1;
  if (pad.buttons[BUTTON.dpadRight]) x += 1;
  if (pad.buttons[BUTTON.dpadUp]) y -= 1;
  if (pad.buttons[BUTTON.dpadDown]) y += 1;

  const length = Math.hypot(x, y);
  if (length < DEADZONE) return null;
  return { x: x / length, y: y / length };
}

/**
 * Only candidates within this much of the pushed direction are considered —
 * cos 60°. Pushing left should never select something to the right, however
 * close it is; a player who pushes a direction and watches the selection go
 * the other way stops trusting the control entirely.
 */
export const CONE = 0.5;

/**
 * The candidate to move to when the player pushes `dir` from `from`.
 *
 * Returns an index into `candidates`, or null when nothing lies that way.
 * Refusing to move is deliberate: at the edge of the board the selection stays
 * put rather than wrapping round to the far side.
 */
export function stepTarget(
  from: readonly [number, number],
  dir: { x: number; y: number },
  candidates: ReadonlyArray<readonly [number, number]>,
): number | null {
  let best: number | null = null;
  let bestCost = Infinity;

  for (let i = 0; i < candidates.length; i++) {
    const dx = candidates[i][0] - from[0];
    const dy = candidates[i][1] - from[1];
    const distance = Math.hypot(dx, dy);
    if (distance < 1e-6) continue; // where we already are

    const alignment = (dx * dir.x + dy * dir.y) / distance;
    if (alignment < CONE) continue;

    // Distance decides, but alignment breaks ties and pulls the choice towards
    // the direction actually pushed, so a near-but-askew tile does not win over
    // one squarely ahead of it.
    const cost = distance * (2 - alignment);
    if (cost < bestCost) {
      bestCost = cost;
      best = i;
    }
  }

  return best;
}

/** The candidate closest to a point, used to re-acquire after a rotation. */
export function nearestTarget(
  to: readonly [number, number],
  candidates: ReadonlyArray<readonly [number, number]>,
): number | null {
  let best: number | null = null;
  let bestDistance = Infinity;
  for (let i = 0; i < candidates.length; i++) {
    const d = Math.hypot(candidates[i][0] - to[0], candidates[i][1] - to[1]);
    if (d < bestDistance) {
      bestDistance = d;
      best = i;
    }
  }
  return best;
}

/**
 * Key-repeat for a held direction: one step immediately, a pause, then a
 * steady stream. Without the pause a single flick jumps several tiles; without
 * the repeat, crossing the board means flicking a dozen times.
 */
export class RepeatTimer {
  private nextAt = 0;
  private held = false;

  constructor(
    private readonly firstDelayMs = 260,
    private readonly repeatMs = 110,
  ) {}

  /** True when this frame should act. `now` is a monotonic millisecond clock. */
  update(active: boolean, now: number): boolean {
    if (!active) {
      this.held = false;
      return false;
    }
    if (!this.held) {
      this.held = true;
      this.nextAt = now + this.firstDelayMs;
      return true;
    }
    if (now >= this.nextAt) {
      this.nextAt = now + this.repeatMs;
      return true;
    }
    return false;
  }
}

/** Reduce a live Gamepad to a snapshot, so the rest of this module stays pure. */
export function snapshot(pad: Gamepad): PadSnapshot {
  return {
    buttons: pad.buttons.map((b) => b.pressed),
    axes: [...pad.axes],
  };
}
