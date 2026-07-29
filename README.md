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

## Status

Design phase. No code yet — see [docs/ROADMAP.md](docs/ROADMAP.md) Phase 0.
