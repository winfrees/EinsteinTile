# Roadmap

Sequenced so that each phase produces something you can actually use, and so that
the hard mathematics is validated before any of it is load-bearing.

## Architecture

A TypeScript monorepo (pnpm workspaces). The rules engine is a pure, dependency-
free, deterministic library — which is what lets the *same* engine run in a
browser, in tests, in the AI simulation harness, and on the hub that drives the
physical tiles. The per-tile firmware never needs the rules; it only senses
neighbours and lights up.

```
packages/
  geometry/   kite grid, exact coords, shapes, placements, transforms,
              overlap/adjacency, canonical hashing, SVG path output.  No deps.
  tiling/     substitution engine, patch generation, metatile recognition
              at order n, adjacency->coordinate reconstruction.
  rules/      game state, move generation, the three legality tiers, capture,
              scoring, serialization, deterministic replay.
  ai/         heuristic + MCTS opponent; doubles as the balance simulator.
  protocol/   versioned tile<->hub message schema, TileTransport interface.
apps/
  web/        React + canvas renderer, hot-seat and vs-AI, replay viewer.
  hub/        drives physical tiles over serial/BLE using packages/rules.
tools/        patch generation, laser-cut SVG export.
firmware/     per-tile embedded code (Phase 9).
```

Alternative if a single core for both web and microcontroller becomes a hard
requirement: Rust core + WASM. Not recommended up front — it costs iteration
speed now to solve a problem the hub architecture already avoids.

---

## Phase 0 — Verify and specify

Close the open items in [GEOMETRY.md §3](GEOMETRY.md#3-open-verification-tasks-phase-0)
before writing engine code: exact substitution rules, substitution matrix,
Hat vertex coordinates, Spectre orientation set.

**Deliverables:** a machine-readable `spec/hat.json` (vertices, kite decomposition,
edge indexing, orientation set) and `spec/substitution.json` (H/T/P/F expansions);
ADRs for the two decisions in "Decisions to confirm" below.

*Note: this environment's outbound network is restricted, so fetching the source
papers and the `hatviz` reference may need to happen from a less restricted
environment or via vendored copies.*

## Phase 1 — Geometry core

Kite-grid addressing `(q, r, k)`; exact ℤ[√3] vertex arithmetic; the 12
orientations; placement → cell set; overlap; edge-adjacency index; canonical
hashing; SVG path emission.

**Tests:** property tests (transform composition, reflection involution,
adjacency symmetry, cell-set size invariance under all 12 orientations);
differential test of rendered vertices against reference output.

**Deliverable:** you can enumerate every legal placement adjacent to a patch, and
render a patch to SVG. First visible artefact.

## Phase 2 — Tiling and recognition

Substitution engine generating valid patches to arbitrary level. Empirical study
of generated patches to answer the neighbour-count question. Then the hard part:
**incremental metatile recognition** — given a partial patch, maintain each
tile's possible metatile assignments under constraint propagation, and report
completed structures at each order.

**Deliverable:** given any patch, "these are the complete metatiles and
supertiles, by order and owner". This *is* win condition 2, and it is the highest-
risk component in the project — schedule it early and deliberately.

## Phase 3 — Rules engine

Game state, inventories, move generation, the three legality tiers (including the
bounded exact-cover check for unfillable voids), capture detection and removal,
scoring, repetition rule, full serialization and deterministic replay.

**Deliverable:** a headless game playable through an API, with recorded games
that replay bit-identically.

## Phase 4 — Playable web app

Canvas/SVG renderer, snap-to-legal-placement placement UI with ghost preview,
inventory tray showing handedness scarcity, highlight of completed structures and
capture threats, undo, hot-seat two-player, replay viewer.

**Deliverable:** the first version anyone can actually play. Everything before
this is scaffolding; get here quickly.

## Phase 5 — AI and balance

Heuristic opponent, then MCTS over the exact hashable state. Self-play harness
sweeping `n`, `k`, target order, legality tier, and capture value; report win
rates, game length, first-player advantage, and how often each objective decides
the game.

**Deliverable:** tuned default parameters, backed by data, plus a beatable-but-
respectable opponent. This is where the design questions in GAME-DESIGN §8 get
answered.

## Phase 6 — Spectre support

Second shape module behind the same interfaces: Tile(1,1)/Spectre geometry, its
own coordinate scheme, its nine-meta-tile hierarchy, and the chirality-war
variant. Also produces the tile outline the physical build needs.

## Phase 7 — Protocol and virtual devices

`TileTransport` abstraction with a `VirtualTransport` that replays digital games
as if they came from hardware. Versioned message schema (tile identity,
handedness, neighbour reports, LED commands, battery, errors). Adjacency →
coordinate reconstruction wired into the hub, with disagreement detection.

**Deliverable:** the hub runs a complete game against simulated hardware. Every
subsequent hardware bug is then isolated to the hardware.

## Phase 8 — Physical MVP (passive tiles)

Cheapest route to a real board: laser-cut or 3D-printed Spectre tiles with
fiducial markers, an overhead camera, and pose detection feeding the hub. No
electronics in the tiles, no power, no protocol risk — and it is enough to
playtest the physical game and validate the reconstruction logic against reality.

An alternative at similar cost is a sensing playmat with per-cell NFC readers and
passive NFC tags in the tiles.

## Phase 9 — Intelligent tiles

Active tiles with per-edge sensing and light feedback. See
[HARDWARE.md](HARDWARE.md). Staged: two tiles to prove the edge protocol, then
nine (one metatile set), then a full inventory.

---

## Risks

| Risk | Mitigation |
| --- | --- |
| Order-≥2 recognition from partial patches is algorithmically hard | Incremental constraint propagation, not re-derivation; prototype in Phase 2 before committing the win condition |
| Tier-3 legality over-constrains the game into forced lines | Ship Tier 1 first; measure with the Phase 5 simulator |
| Unfillable-void checking is expensive | Cheap necessary condition first; exact solver only on small enclosed regions, memoised by canonical shape |
| Balance of `n`, `k`, capture value is unknown | Simulation harness before any physical build locks the counts |
| Spectre exact arithmetic is harder than the Hat's | Separate module, deliberately deferred to Phase 6 |
| 14 edge connectors per tile is mechanically demanding | Phase 8 passive MVP de-risks the game before any of that is attempted |
| Capture-and-refill loops forever | Repetition rule, validated by self-play |

## Decisions to confirm

1. **Primary shape.** Recommendation: **Hat for the digital game** — the
   mandatory-reflection theorem *is* the handedness economy, and the H metatile
   gate is the best mechanic here. **Spectre for the physical build** — equal
   edge lengths mean one universal connector. Both behind a shared interface.
2. **Stack.** Recommendation: TypeScript monorepo, so browser, tests, simulator,
   and hub all run the identical engine.
3. **Physical sensing.** Recommendation: vision-based passive MVP (Phase 8) before
   active tiles (Phase 9).
