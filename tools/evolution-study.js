/**
 * Prototype and figures for docs/EVOLUTION.md. Nothing here is part of the game.
 *
 *     npm run build
 *     node tools/evolution-study.js check
 *     node tools/evolution-study.js simulate 200 1,2,3 builder 10 1
 *     node tools/evolution-study.js figures
 *
 * `simulate` plays computer games under the proposed rules. Strengths are for
 * Hat, Pair and Crown; 1,1,1 is the plain capture rule. Bots look one move ahead:
 * `fighter` values what the shipped evaluation values, `builder` also values
 * Pairs, Crowns and unfinished Crowns.
 */

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const b = (p) => join(root, "build/packages", p);

const { HAT, HAT_ORIENTATIONS } = await import(b("geometry/src/hat.js"));
const { canonical, outline } = await import(b("geometry/src/polykite.js"));
const { toCartesian } = await import(b("geometry/src/point.js"));
const { cellHexCentre, cellNeighbours, hexCentre, transformCell, translateCell } =
  await import(b("geometry/src/kite.js"));
const { hexDiscCells, pack } = await import(b("tiling/src/solver.js"));
const G = await import(b("rules/src/game.js"));

/** A generator with well-mixed seeds. Finding F-20: the simulator's is not. */
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 0x100000000;
  };
}

// --- the two forms -----------------------------------------------------------
// [orientation, a, b]: a Hat in that orientation, moved by hexagon (a, b).
// These are the hats of the H and P metatiles, converted to the kite grid from
// the transforms in isohedral/hatviz. F has the same two hats as P.

const place = ([o, x, y]) =>
  HAT_ORIENTATIONS[o].map((c) => translateCell(c, hexCentre(x, y)));
const PAIR = [[0, 0, 0], [5, -1, 1]].map(place);
const CROWN = [[4, 0, 0], [4, 2, -1], [2, 1, 1], [8, 1, 0]].map(place);

const sorted = (cells) => [...cells].sort((x, y) => x - y);
const neg = (p) => [-p[0], -p[1]];
const orientationIndex = new Map(HAT_ORIENTATIONS.map((c, o) => [sorted(c).join(), o]));

function describe(cells) {
  const s = sorted(cells);
  const at = cellHexCentre(s[0]);
  const o = orientationIndex.get(s.map((c) => translateCell(c, neg(at))).join());
  if (o === undefined) throw new Error("not a Hat");
  return { o, at, cells: s };
}

/** For each orientation, every way a tile can belong to the form. */
function rolesOf(form) {
  const roles = Array.from({ length: 12 }, () => []);
  for (const flip of [false, true]) {
    for (let r = 0; r < 6; r++) {
      const hats = form.map((h) => describe(h.map((c) => transformCell(c, r, flip))));
      hats.forEach((me, i) => {
        roles[me.o].push(
          hats
            .filter((_, j) => j !== i)
            .map((h) => ({ o: h.o, cells: h.cells.map((c) => translateCell(c, neg(me.at))) })),
        );
      });
    }
  }
  return roles;
}
const ROLES = { pair: rolesOf(PAIR), crown: rolesOf(CROWN) };

const memo = new Map();
function partners(kind, tile) {
  tile.first ??= Math.min(...tile.cells);
  const key = `${kind}${tile.orientation}:${tile.first}`;
  if (!memo.has(key)) {
    const at = cellHexCentre(tile.first);
    memo.set(
      key,
      ROLES[kind][tile.orientation].map((form) =>
        form.map((h) => ({ o: h.o, cells: h.cells.map((c) => translateCell(c, at)) })),
      ),
    );
  }
  return memo.get(key);
}

function holds(state, hat, owner) {
  const t = state.tiles.get(state.board.get(hat.cells[0]));
  if (!t || t.owner !== owner || t.orientation !== hat.o) return false;
  t.first ??= Math.min(...t.cells);
  return t.first === hat.cells[0];
}

const inForm = (state, tile, kind) =>
  partners(kind, tile).some((form) => form.every((h) => holds(state, h, tile.owner)));

/** 0 Hat, 1 Pair, 2 Crown, for every tile. Derived from the board, never stored. */
function stages(state) {
  const out = new Map();
  for (const t of state.tiles.values()) {
    out.set(t.id, inForm(state, t, "crown") ? 2 : inForm(state, t, "pair") ? 1 : 0);
  }
  return out;
}

// --- capture with strengths --------------------------------------------------

const slotMemo = new Map();
function slotsAround(tile) {
  tile.first ??= Math.min(...tile.cells);
  const key = `${tile.orientation}:${tile.first}`;
  if (!slotMemo.has(key)) {
    const own = new Set(tile.cells);
    slotMemo.set(key, tile.cells.flatMap((c) => cellNeighbours(c).filter((n) => !own.has(n))));
  }
  return slotMemo.get(key);
}

/** Pressure that converts a tile: 10 is the agreed default, 11 is v1.5.1. */
let NEED = 10;
function pressure(state, tile, stage, strength) {
  let sum = 0;
  for (const c of slotsAround(tile)) {
    const n = state.tiles.get(state.board.get(c));
    if (n && n.owner !== tile.owner) sum += strength[stage.get(n.id)];
  }
  return sum;
}

function play(state, move, strength) {
  const me = state.current;
  const id = state.nextTileId++;
  state.tiles.set(id, { id, owner: me, orientation: move.orientation, cells: move.cells });
  for (const c of move.cells) state.board.set(c, id);
  state.inventories[me][G.handOf(move.orientation)]--;

  const taken = [];
  // Stages are recomputed after every conversion. The mover's tiles only ever
  // gain strength while this runs, so the result does not depend on scan order.
  for (let stage = stages(state); ; stage = stages(state)) {
    const falls = [...state.tiles.values()].find(
      (t) => t.owner !== me && pressure(state, t, stage, strength) >= NEED,
    );
    if (!falls) break;
    falls.owner = me;
    taken.push(falls.id);
  }
  state.captures[me] += taken.length;
  state.scores[me] += 10 * taken.length;
  state.current = 1 - me;
  return taken;
}

const copy = (s) => ({
  ...s,
  board: new Map(s.board),
  tiles: new Map([...s.tiles].map(([k, v]) => [k, { ...v }])),
  inventories: s.inventories.map((i) => ({ ...i })),
  scores: [...s.scores],
  captures: [...s.captures],
});

// --- bots and games ----------------------------------------------------------

function crownProgress(state, tile, board) {
  let best = 0;
  for (const form of partners("crown", tile)) {
    let have = 1;
    const open = form.every((h) => {
      if (holds(state, h, tile.owner)) return ++have;
      return h.cells.every((c) => board.has(c) && !state.board.has(c));
    });
    if (open) best = Math.max(best, have);
  }
  return best;
}

function value(state, me, strength, builder) {
  const stage = stages(state);
  const board = G.boardCells(state.config.boardRadius);
  let v = 100 * (G.finalScore(state, me) - G.finalScore(state, 1 - me));
  for (const t of state.tiles.values()) {
    const mine = t.owner === me;
    const threat = Math.min(1, pressure(state, t, stage, strength) / NEED) ** 2;
    v += mine ? 6 - 46 * threat : 34 * threat - 6;
    if (builder) {
      const near = [0, 0, 1.5, 6, 0][crownProgress(state, t, board)];
      v += (mine ? 1 : -1) * (near + [0, 1.8, 12][stage.get(t.id)]);
    }
  }
  return v - 9 * (state.config.inventory.left - state.inventories[me].left);
}

function game(seed, strength, builder, onMove = () => {}) {
  const random = rng(seed);
  const state = G.createGame({ boardRadius: 4, captureRule: "soft" });
  for (let passes = 0; passes < 2; ) {
    const moves = G.legalMoves(state);
    if (moves.length === 0) {
      passes++;
      state.current = 1 - state.current;
      continue;
    }
    passes = 0;
    let best = moves; // the opening move is random, so games differ
    if (state.tiles.size > 0) {
      let top = -Infinity;
      for (const move of moves) {
        const next = copy(state);
        play(next, move, strength);
        const v = value(next, state.current, strength, builder);
        if (v > top + 1e-9) [top, best] = [v, [move]];
        else if (v > top - 1e-9) best.push(move);
      }
    }
    const move = best[Math.floor(random() * best.length)];
    const before = copy(state);
    onMove(before, state, move, play(state, move, strength));
  }
  return state;
}

const seedOf = (i, start = 1) => start * 1000003 + i;

function simulate(games, strength, builder, start) {
  const sum = { conversions: 0, none: 0, crown: 0, first: 0, level: 0, evolved: 0, tiles: 0 };
  const distinct = new Set();
  let broken = 0;
  for (let i = 0; i < games; i++) {
    let crown = false;
    let moves = "";
    const end = game(seedOf(i, start), strength, builder, (before, after, move) => {
      moves += `${move.cells};`;
      const was = stages(before);
      const now = stages(after);
      crown ||= [...now.values()].includes(2);
      // The promise the rules rest on: your own move never weakens your tiles.
      for (const t of before.tiles.values()) {
        if (t.owner !== before.current) continue;
        const u = after.tiles.get(t.id);
        if (
          u.owner !== t.owner ||
          now.get(t.id) < was.get(t.id) ||
          pressure(after, u, now, strength) > pressure(before, t, was, strength)
        ) broken++;
      }
    });
    distinct.add(moves);
    const converted = end.captures[0] + end.captures[1];
    const [x, y] = [0, 1].map((p) => G.finalScore(end, p));
    const [tx, ty] = G.tileCounts(end);
    const lead = x - y || tx - ty;
    sum.conversions += converted;
    sum.none += converted === 0;
    sum.crown += crown;
    sum.level += lead === 0; // the second player wins these under the agreed rule
    sum.first += lead > 0;
    sum.evolved += [...stages(end).values()].filter((s) => s > 0).length;
    sum.tiles += end.tiles.size;
  }
  const pct = (a, n) => `${((100 * a) / n).toFixed(1)}%`;
  console.log(
    [
      `need ${NEED} seed ${start} strengths ${strength} ${builder ? "builder" : "fighter"}`,
      `games ${games} (${distinct.size} distinct)`,
      `conversions/game ${(sum.conversions / games).toFixed(2)}`,
      `no conversions ${pct(sum.none, games)}`,
      `a Crown appeared ${pct(sum.crown, games)}`,
      `tiles evolved at end ${pct(sum.evolved, sum.tiles)}`,
      `first player wins ${pct(sum.first, games)}, level ${pct(sum.level, games)}`,
      `own-move violations ${broken}`,
    ].join(" | "),
  );
}

// --- checks ------------------------------------------------------------------

const shared = (x, y) => {
  const s = new Set(y);
  return x.flatMap((c) => cellNeighbours(c)).filter((n) => s.has(n)).length;
};

function check() {
  for (const [name, form] of Object.entries({ PAIR, CROWN })) {
    const cells = form.flat();
    if (new Set(cells).size !== 8 * form.length || !outline(cells)) throw new Error(name);
    const table = form.map((x) => form.map((y) => (x === y ? "-" : shared(x, y))).join(" "));
    console.log(name, "shared slots:\n  " + table.join("\n  "));
  }

  // The packer knows nothing about metatiles, so this is independent of hatviz.
  const target = canonical(CROWN.flat());
  let left = 0;
  let crowned = 0;
  for (const r of [3, 4]) {
    const inner = new Set(hexDiscCells(r - 1));
    const { placements } = pack(HAT, { core: hexDiscCells(r), allowed: hexDiscCells(r + 2) });
    for (const p of placements) {
      if (!p.reflected || !p.cells.every((c) => inner.has(c))) continue;
      left++;
      const near = placements.filter((q) => !q.reflected && shared(p.cells, q.cells));
      crowned += near.some((x, i) =>
        near.some((y, j) => j > i && near.some((z, k) =>
          k > j && canonical([p, x, y, z].flatMap((t) => t.cells)) === target)));
    }
  }
  console.log(`packed patches: ${crowned} of ${left} interior left-handed Hats sit in a Crown`);

  // At strength 1 the prototype must agree with the shipped engine.
  let positions = 0;
  for (let i = 0; i < 40; i++) {
    NEED = i % 2 ? 11 : 10;
    const captureShare = NEED === 11 ? 0.75 : 0.7;
    const real = G.createGame({ boardRadius: 4, captureRule: "soft", captureShare });
    game(seedOf(i), [1, 1, 1], false, (before, after, move) => {
      real.current = before.current;
      G.applyMove(real, move);
      const owners = (s) => [...s.tiles.values()].map((t) => t.owner).join();
      if (owners(real) !== owners(after)) throw new Error("prototype and engine disagree");
      positions++;
    });
  }
  NEED = 10;
  console.log(`engine parity at strength 1: ${positions} positions agree`);

  let turns = 0;
  let pair = 0;
  let crown = 0;
  for (let i = 0; i < 60; i++) {
    game(seedOf(i), [1, 1, 1], false, (before) => {
      turns++;
      const can = (kind) =>
        G.legalMoves(before).some((m) =>
          partners(kind, { ...m }).some((f) => f.every((h) => holds(before, h, before.current))));
      pair += can("pair");
      crown += can("crown");
    });
  }
  const pct = (n) => ((100 * n) / turns).toFixed(1);
  console.log(`fighter games at strength 1: a Pair could be made on ${pct(pair)}% of turns, a Crown on ${pct(crown)}%`);
}

// --- figures -----------------------------------------------------------------

const FILL = [["#f6d9a0", "#eeb245", "#d98a10"], ["#b5dedb", "#5fb8b2", "#1f8f88"]];
const xy = (p) => {
  const { x, y } = toCartesian(p);
  return [x, -y];
};
const pathOf = (cells) =>
  outline(cells).map((p, i) => `${i ? "L" : "M"}${xy(p).map((n) => n.toFixed(2)).join(" ")}`).join("") + "Z";
const linePath = (cells) => outline(cells).map(xy);

/** Tiles fused where they share a form: thick outline per blob, faint seams. */
function drawTiles(tiles, { highlight = [], labels = true } = {}) {
  const state = { tiles: new Map(), board: new Map() };
  tiles.forEach((t) => {
    state.tiles.set(t.id, { ...t });
    t.cells.forEach((c) => state.board.set(c, t.id));
  });
  const stage = stages(state);
  const parent = new Map(tiles.map((t) => [t.id, t.id]));
  const find = (x) => (parent.get(x) === x ? x : find(parent.get(x)));
  for (const t of state.tiles.values()) {
    for (const kind of ["pair", "crown"]) {
      for (const form of partners(kind, t)) {
        if (!form.every((h) => holds(state, h, t.owner))) continue;
        for (const h of form) parent.set(find(state.board.get(h.cells[0])), find(t.id));
      }
    }
  }
  const blobs = new Map();
  for (const t of state.tiles.values()) {
    const k = find(t.id);
    blobs.set(k, [...(blobs.get(k) ?? []), t]);
  }
  let out = "";
  for (const t of state.tiles.values()) {
    out += `<path d="${pathOf(t.cells)}" fill="${FILL[t.owner][stage.get(t.id)]}" stroke="#ffffff" stroke-opacity=".55" stroke-width=".07"/>`;
  }
  for (const blob of blobs.values()) {
    const cells = blob.flatMap((t) => [...t.cells]);
    const whole = outline(cells);
    for (const part of whole ? [cells] : blob.map((t) => t.cells)) {
      out += `<path d="${pathOf(part)}" fill="none" stroke="#2b2b2b" stroke-width=".16" stroke-linejoin="round"/>`;
    }
  }
  for (const id of highlight) {
    out += `<path d="${pathOf(state.tiles.get(id).cells)}" fill="none" stroke="#c0267a" stroke-width=".3" stroke-dasharray=".7 .4" stroke-linejoin="round"/>`;
  }
  if (labels) {
    for (const t of state.tiles.values()) {
      const [cx, cy] = centroid(t.cells);
      out += `<text x="${cx.toFixed(2)}" y="${(cy + 0.45).toFixed(2)}" font-size="1.3" text-anchor="middle" fill="#1b1b1b">${stage.get(t.id) + 1}</text>`;
    }
  }
  return out;
}

function centroid(cells) {
  // A packed cell is the sum of its four vertices, so a quarter is its centre.
  const pts = cells.map((c) => xy([Math.floor(c / 32768) - 16384, (c % 32768) - 16384]).map((n) => n / 4));
  return [0, 1].map((i) => pts.reduce((s, p) => s + p[i], 0) / pts.length);
}

function sheet(file, title, panels) {
  let x = 0;
  let body = "";
  const pad = 1.2;
  const boxes = panels.map((p) => {
    const pts = p.tiles.flatMap((t) => linePath(t.cells));
    const xs = pts.map((q) => q[0]);
    const ys = pts.map((q) => q[1]);
    return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  });
  const h = Math.max(...boxes.map((q) => q[3] - q[1]));
  panels.forEach((p, i) => {
    const [x0, y0, x1, y1] = boxes[i];
    const w = Math.max(x1 - x0, p.minWidth ?? 0);
    const dx = x + pad + (w - (x1 - x0)) / 2 - x0;
    const dy = pad + (h - (y1 - y0)) / 2 - y0;
    body += `<g transform="translate(${dx.toFixed(2)} ${dy.toFixed(2)})">${drawTiles(p.tiles, p)}</g>`;
    p.caption.forEach((line, j) => {
      body += `<text x="${(x + pad + w / 2).toFixed(2)}" y="${(h + pad + 2 + j * 1.35).toFixed(2)}" font-size="${j ? 0.95 : 1.15}" font-weight="${j ? 400 : 700}" text-anchor="middle" fill="#2b2b2b">${line}</text>`;
    });
    x += w + 2 * pad;
  });
  const H = h + pad + 2.6 + 1.35 * (Math.max(...panels.map((p) => p.caption.length)) - 1);
  writeFileSync(
    join(root, "docs/figures", file),
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${x.toFixed(2)} ${H.toFixed(2)}" width="${Math.round(x * 20)}" role="img" font-family="system-ui, sans-serif"><title>${title}</title><rect width="100%" height="100%" fill="#ffffff"/>${body}</svg>\n`,
  );
}

const asTiles = (form, owner = 0) =>
  form.map((cells, i) => ({ id: i + 1, owner, orientation: describe(cells).o, cells: sorted(cells) }));

function figures() {
  mkdirSync(join(root, "docs/figures"), { recursive: true });
  sheet("evolution-ladder.svg", "Hat, Pair and Crown", [
    { tiles: asTiles([CROWN[0]]), minWidth: 11, caption: ["Hat", "1 tile, strength 1"] },
    { tiles: asTiles(PAIR), minWidth: 11, caption: ["Pair", "2 tiles, strength 2"] },
    { tiles: asTiles(CROWN), minWidth: 11, caption: ["Crown", "4 tiles, strength 3"] },
  ]);

  const SEED = 188;
  const TURN = 9;
  game(seedOf(SEED), [1, 2, 3], true, (before, after, move, taken) => {
    if (after.tiles.size !== TURN) return;
    const list = (s) => [...s.tiles.values()].map((t) => ({ ...t }));
    const stage = stages(after);
    const newest = after.nextTileId - 1;
    const asPlaced = copy(before);
    asPlaced.tiles.set(newest, { id: newest, owner: before.current, orientation: move.orientation, cells: move.cells });
    move.cells.forEach((c) => asPlaced.board.set(c, newest));
    const mid = stages(asPlaced);
    for (const id of taken) {
      const t = asPlaced.tiles.get(id);
      console.log(
        `figure: player ${before.current} takes tile ${id};`,
        `slots held ${pressure(asPlaced, t, mid, [1, 1, 1])},`,
        `pressure before ${pressure(before, before.tiles.get(id), stages(before), [1, 2, 3])},`,
        `after placing ${pressure(asPlaced, t, mid, [1, 2, 3])}, needs ${NEED}; now stage ${stage.get(id)}`,
      );
    }
    const target = asPlaced.tiles.get(taken[0]);
    const was = pressure(before, before.tiles.get(taken[0]), stages(before), [1, 2, 3]);
    const now = pressure(asPlaced, target, mid, [1, 2, 3]);
    if (was >= NEED || before.current !== 0) throw new Error("pick another example");
    sheet("evolution-turn.svg", "One placement completes a Crown and converts a tile", [
      { tiles: list(before), minWidth: 21, highlight: taken, caption: ["Before", `Teal's dashed tile: pressure ${was}, falls at ${NEED}`] },
      { tiles: list(after), minWidth: 21, highlight: [newest], caption: ["After", `Amber places the dashed tile: pressure ${now}`] },
    ]);
  });
}

const [command, games = "200", strengths = "1,2,3", bot = "builder", need = "10", start = "1"] = process.argv.slice(2);
NEED = Number(need);
if (command === "check") check();
else if (command === "simulate") simulate(Number(games), strengths.split(",").map(Number), bot === "builder", Number(start));
else if (command === "figures") figures();
else console.log("usage: node tools/evolution-study.js check | simulate [games] [strengths] [bot] [need] [start] | figures");
