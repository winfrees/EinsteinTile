/**
 * Renders docs/manual.html from docs/manual.src.html.
 *
 * Every piece of geometry on the page is generated here from the engine, for
 * the same reason the app icon is: an illustration that is drawn by hand can
 * drift away from the shape and the rules it claims to depict. So:
 *
 *   - the masthead patch is a genuine packing produced by the solver;
 *   - the twelve orientation outlines come from HAT_ORIENTATIONS;
 *   - the cascade figure is a real position from a real game, replayed move by
 *     move, together with the perimeter counts quoted in its caption.
 *
 * If the derivation, the packer or the capture rule changes, this regenerates
 * and the manual follows. Run after `npm run build`:
 *
 *     node tools/build-manual.js
 */

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const b = (p) => join(root, "build/packages", p);

const { HAT, HAT_ORIENTATIONS } = await import(b("geometry/src/hat.js"));
const { outline } = await import(b("geometry/src/polykite.js"));
const { toCartesian, unpackPt } = await import(b("geometry/src/point.js"));
const { pack, hexDiscCells } = await import(b("tiling/src/solver.js"));
const { applyMove, boardCells, cloneGame, createGame, legalMoves, perimeterShare } =
  await import(b("rules/src/game.js"));

// --- shared drawing ----------------------------------------------------------

/** Maths orientation to SVG: y grows downwards on screen. */
function xy(p) {
  const { x, y } = toCartesian(p);
  return [x, -y];
}

function pathOfCells(cells) {
  return (
    outline(cells)
      .map((p, i) => {
        const [X, Y] = xy(p);
        return `${i ? "L" : "M"}${X.toFixed(2)} ${Y.toFixed(2)}`;
      })
      .join("") + "Z"
  );
}

/**
 * A tile's centroid. The packed integer for a kite is the sum of its four
 * vertices, so a quarter of it is that kite's centre; kites are equal-area, so
 * the mean over the eight is the tile's centroid.
 */
function centreOfCells(cells) {
  let sx = 0;
  let sy = 0;
  for (const c of cells) {
    const [X, Y] = xy(unpackPt(c));
    sx += X / 4;
    sy += Y / 4;
  }
  return [sx / cells.length, sy / cells.length];
}

/** Bounding box of every M/L pair in a set of path strings. */
function boundsOf(paths) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const d of paths) {
    for (const m of d.matchAll(/[ML](-?[\d.]+) (-?[\d.]+)/g)) {
      const X = Number(m[1]);
      const Y = Number(m[2]);
      minX = Math.min(minX, X);
      maxX = Math.max(maxX, X);
      minY = Math.min(minY, Y);
      maxY = Math.max(maxY, Y);
    }
  }
  return { minX, minY, maxX, maxY };
}

/** A square viewBox around a bounding box, so plates share one aspect ratio. */
function squareViewBox({ minX, minY, maxX, maxY }, pad) {
  const w = maxX - minX + 2 * pad;
  const h = maxY - minY + 2 * pad;
  const side = Math.max(w, h);
  const x = minX - pad - (side - w) / 2;
  const y = minY - pad - (side - h) / 2;
  return { vb: `${x.toFixed(2)} ${y.toFixed(2)} ${side.toFixed(2)} ${side.toFixed(2)}`, side };
}

// --- the masthead patch ------------------------------------------------------

function buildPatch() {
  // A radius-4 core with room to overhang: the packer needs slack outside the
  // region it must fill, exactly as Tier-2 legality will.
  const result = pack(HAT, {
    core: hexDiscCells(4),
    allowed: hexDiscCells(6),
    nodeLimit: 8_000_000,
  });
  if (!result.solved) throw new Error("the packer could not fill the masthead patch");

  const tiles = result.placements.map((p) => ({
    reflected: p.reflected,
    d: pathOfCells(p.cells),
  }));
  const { vb } = squareViewBox(boundsOf(tiles.map((t) => t.d)), 0.5);

  return {
    vb,
    total: tiles.length,
    reflected: tiles.filter((t) => t.reflected).length,
    svg: tiles
      .map((t) => `<path d="${t.d}" class="${t.reflected ? "tile-b refl" : "tile-a"}"/>`)
      .join("\n        "),
  };
}

// --- the twelve orientations -------------------------------------------------

function buildOrientations() {
  // Each outline is drawn about its own centre and all twelve share one
  // viewBox, so the plate compares rotation and handedness rather than where
  // an orientation happens to sit relative to the origin. Scaled up because a
  // stroke wide enough to read is a large fraction of a unit-sized shape.
  const SCALE = 10;

  const shapes = HAT_ORIENTATIONS.map((shape) => {
    const pts = outline(shape).map((p) => xy(p).map((v) => v * SCALE));
    const { minX, minY, maxX, maxY } = boundsOf([
      pts.map(([x, y]) => `M${x.toFixed(2)} ${y.toFixed(2)}`).join(""),
    ]);
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    return {
      d:
        pts
          .map(([x, y], i) => `${i ? "L" : "M"}${(x - cx).toFixed(2)} ${(y - cy).toFixed(2)}`)
          .join("") + "Z",
      w: maxX - minX,
      h: maxY - minY,
    };
  });

  const pad = 4;
  const halfW = Math.max(...shapes.map((s) => s.w)) / 2 + pad;
  const halfH = Math.max(...shapes.map((s) => s.h)) / 2 + pad;
  const vb = `${-halfW} ${-halfH} ${2 * halfW} ${2 * halfH}`;

  const cell = (s, i) => `<div class="orient">
              <svg viewBox="${vb}" aria-hidden="true"><path d="${s.d}" class="${
                i >= 6 ? "hand-l" : "hand-r"
              }"/></svg>
              <span class="tag">${(i % 6) * 60}°</span>
            </div>`;

  return {
    right: shapes.slice(0, 6).map(cell).join("\n            "),
    left: shapes.slice(6).map((s, i) => cell(s, i + 6)).join("\n            "),
  };
}

// --- the cascade -------------------------------------------------------------

/**
 * A game the computer played, as [orientation, lowest cell] per placement. Its
 * last move converts two tiles at once. The placements are recorded rather than
 * chosen afresh, so the figure depends on the rules and not on how the opponent
 * happens to play in this version.
 */
const CASCADE_GAME = [
  [3, 535150619],
  [5, 536559648],
  [0, 535937059],
  [5, 537346088],
  [4, 537051131],
  [4, 536264707],
  [0, 535937011],
  [5, 534986752],
  [4, 534691843],
  [5, 536559600],
  [4, 534691811],
  [5, 537346040],
  [1, 538296293],
  [8, 537837581],
];

/**
 * Replays that game and returns the position either side of its last move.
 * Every move goes through the rules engine: change the rules and this fails,
 * rather than illustrating a cascade that can no longer happen.
 */
function buildCascade() {
  const config = {
    boardRadius: 3,
    captureRule: "soft",
    captureShare: 0.75,
    captureMode: "convert",
  };
  const state = createGame(config);
  const recorded = ([orientation, cell]) => {
    const move = legalMoves(state).find(
      (m) => m.orientation === orientation && Math.min(...m.cells) === cell,
    );
    if (!move) throw new Error(`recorded move ${orientation}:${cell} is no longer legal`);
    return move;
  };

  for (const entry of CASCADE_GAME.slice(0, -1)) applyMove(state, recorded(entry));

  const before = cloneGame(state);
  const placedId = before.nextTileId;
  const move = recorded(CASCADE_GAME[CASCADE_GAME.length - 1]);

  // The same move with capture switched off, to separate what the placement
  // does on its own from what the first conversion then does.
  const placed = cloneGame(before);
  placed.config = { ...placed.config, captureShare: 2 };
  applyMove(placed, move);

  applyMove(state, move);
  const record = state.history[state.history.length - 1];
  const turned = [...record.captured];
  if (turned.length !== 2) {
    throw new Error(`expected a two-tile cascade, got ${turned.length}`);
  }

  const snapshot = (s) =>
    [...s.tiles.values()].map((t) => {
      const [cx, cy] = centreOfCells(t.cells);
      return {
        id: t.id,
        owner: t.owner,
        reflected: t.reflected,
        d: pathOfCells(t.cells),
        cx: cx.toFixed(2),
        cy: cy.toFixed(2),
      };
    });

  const boardPath = pathOfCells([...boardCells(config.boardRadius)]);
  const beforeTiles = snapshot(before);
  const afterTiles = snapshot(state);
  const { vb, side } = squareViewBox(
    boundsOf([...beforeTiles, ...afterTiles].map((t) => t.d)),
    1.4,
  );
  const fontSize = (side / 26).toFixed(2);

  const draw = (tiles) =>
    [
      `<path d="${boardPath}" class="board-bg"/>`,
      ...tiles.map(
        (t) =>
          `<path d="${t.d}" class="tile-${t.owner === 0 ? "a" : "b"}${
            t.reflected ? " refl" : ""
          }"/>`,
      ),
      // Drawn over every fill so the marks are never half-hidden by a neighbour.
      ...tiles
        .filter((t) => turned.includes(t.id))
        .map((t) => `<path d="${t.d}" class="tile-mark"/>`),
      ...tiles.map(
        (t) =>
          `<text x="${t.cx}" y="${t.cy}" class="tile-id" ` +
          `style="font-size:${fontSize}px">${t.id}</text>`,
      ),
    ].join("\n                ");

  // The numbers quoted in the caption, so prose and picture cannot disagree.
  const attacker = record.player;
  const counts = turned.map((id) => {
    const was = perimeterShare(before, id);
    const now = perimeterShare(placed, id);
    return { id, total: was.total, was: was.byPlayer[attacker], now: now.byPlayer[attacker] };
  });

  return { vb, before: draw(beforeTiles), after: draw(afterTiles), counts, turned, placedId };
}

// --- assembly ----------------------------------------------------------------

const patch = buildPatch();
const orientations = buildOrientations();
const cascade = buildCascade();

let html = readFileSync(join(root, "docs/manual.src.html"), "utf8")
  .replace("__PATCH_VB__", patch.vb)
  .replace("__PATCH__", patch.svg)
  .replaceAll("__PATCH_TOTAL__", String(patch.total))
  .replaceAll("__PATCH_REFLECTED__", String(patch.reflected))
  .replace("__ORIENT_R__", orientations.right)
  .replace("__ORIENT_L__", orientations.left)
  .replaceAll("__BOARD_VB__", cascade.vb)
  .replace("__BOARD_BEFORE__", cascade.before)
  .replace("__BOARD_AFTER__", cascade.after)
  .replaceAll("__PLACED__", String(cascade.placedId));

for (const c of cascade.counts) {
  html = html
    .replaceAll(`__TILE_${c.id}__`, String(c.id))
    .replaceAll(`__TILE_${c.id}_TOTAL__`, String(c.total))
    .replaceAll(`__TILE_${c.id}_WAS__`, String(c.was))
    .replaceAll(`__TILE_${c.id}_NOW__`, String(c.now));
}

const leftover = html.match(/__[A-Z0-9_]+__/);
if (leftover) throw new Error(`unsubstituted placeholder ${leftover[0]}`);

writeFileSync(join(root, "docs/manual.html"), html);
console.log(
  `docs/manual.html — ${patch.total} hats (${patch.reflected} reflected), ` +
    `12 orientations, cascade turning ${cascade.turned.join(" and ")}`,
);
