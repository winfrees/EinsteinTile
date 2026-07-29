# EinsteinTile

A two-player abstract strategy game played on the aperiodic monotile — the **Hat**
and the **Spectre** — with a digital implementation first and interactive physical
"intelligent" tiles second.

## The idea in one paragraph

Players alternately place tiles onto a shared, growing patch. Tiles come in two
handednesses (left / right), and each player holds an asymmetric inventory: `n`
of one hand and `k` of the other. Two ways to score:

1. **Encirclement** — completely surround an opponent's tile so that every one of
   its edges touches a tile you own.
2. **Order-*n* structure** — assemble a complete unit of the tiling's own
   hierarchy: a metatile (order 1), a supertile of metatiles (order 2), and so on.

The mathematics does the game design for us. Hat tilings *must* contain reflected
tiles, at a density of exactly 1 in φ⁴ ≈ 6.854, and the only metatile that
contains a reflected hat is **H**. So the scarce off-hand tiles in your inventory
are precisely the ones that gate the highest-value structures. Scarcity, tension,
and the win condition all fall out of the tiling theorem rather than being bolted
on.

## Documents

| Doc | What's in it |
| --- | --- |
| [docs/GEOMETRY.md](docs/GEOMETRY.md) | The mathematical substrate: kite grid, exact coordinates, placements, adjacency, the substitution hierarchy. Verified facts and open verification tasks. |
| [docs/GAME-DESIGN.md](docs/GAME-DESIGN.md) | Rules: turn structure, legality tiers, the two win conditions, the handedness economy, variants. |
| [docs/ROADMAP.md](docs/ROADMAP.md) | Phased implementation plan, architecture, deliverables, risks. |
| [docs/HARDWARE.md](docs/HARDWARE.md) | The path from software to physical interactive tiles. |

## Running it

```sh
npm install          # typescript + @types/node, nothing else
npm test             # 21 tests, including a full re-derivation of the Hat
npm run serve        # http://localhost:5173/apps/web/index.html
```

Hover a kite to preview a placement, <kbd>R</kbd> to rotate, <kbd>F</kbd> to
switch handedness, click to place.

Two tools reproduce the geometry from scratch:

```sh
npm run build && node build/tools/derive-hat.js    # enumerate + filter octakites
npm run build && node build/tools/confirm-hat.js   # identify and confirm the Hat
```

## The Hat is derived, not copied

Outbound network was unavailable when this was written, so instead of
transcribing vertex coordinates on faith, the code **derives** the Hat: it
enumerates every free octakite on the kite grid, keeps those whose outline
matches the published edge signature (six √3, six unit, one double), and then
applies the theorem that defines the shape — it tiles the plane, and no tiling
uses a single handedness. Exactly one candidate survives, and
`packages/geometry/test/hat.test.ts` re-runs that derivation on every test run.

## Status

| Phase | State |
| --- | --- |
| 0 — Verify and specify | done, by derivation |
| 1 — Geometry core | done |
| 2 — Tiling and recognition (Objective 2) | next |
| 3 — Rules engine | done for Tier-1 legality and Objective 1 |
| 4 — Playable web app | done — hot-seat, verified in-browser |
| 5-9 — AI, Spectre, hardware | not started |

What is **not** built yet: Tier-2/3 legality, order-*n* structure scoring
(Objective 2), any AI opponent, and the Spectre. See
[docs/ROADMAP.md](docs/ROADMAP.md).

## Layout

```
packages/geometry   exact kite-grid arithmetic, polyforms, the Hat
packages/tiling     placement enumeration, backtracking packer
packages/rules      game state, legality, capture, scoring
apps/web            hot-seat UI (SVG, no framework, no bundler)
tools/              derivation scripts and a static server
```
