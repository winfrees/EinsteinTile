# Roadmap

Sequenced so that each phase produces something you can actually use, and so that
the hard mathematics is validated before any of it is load-bearing.

## Architecture

A TypeScript monorepo with **no runtime dependencies and no bundler** — `tsc`
emits native ES modules that Node and the browser both load directly. The rules
engine is pure and deterministic, which is what lets the *same* engine run in a
browser, in tests, in the AI simulation harness, and on the hub that drives the
physical tiles. The per-tile firmware never needs the rules; it only senses
neighbours and lights up.

```
packages/
  geometry/   kite grid, exact coords, shapes, placements, transforms,
              overlap/adjacency, canonical hashing, SVG path output.  No deps.
  tiling/     placement enumeration, backtracking packer; later the
              substitution engine and metatile recognition at order n.
  rules/      game state, move generation, the three legality tiers, capture,
              scoring, serialization, deterministic replay.
  ai/         heuristic + MCTS opponent; doubles as the balance simulator.
  protocol/   versioned tile<->hub message schema, TileTransport interface.
apps/
  web/        SVG renderer, hot-seat play, ghost preview, threat display.
  hub/        drives physical tiles over serial/BLE using packages/rules.
tools/        patch generation, laser-cut SVG export.
firmware/     per-tile embedded code (Phase 9).
```

Alternative if a single core for both web and microcontroller becomes a hard
requirement: Rust core + WASM. Not recommended up front — it costs iteration
speed now to solve a problem the hub architecture already avoids.

---

## Decisions taken

1. **Hat for the digital game**, Spectre deferred to Phase 6.
2. **TypeScript**, no runtime dependencies, no bundler — native ES modules run
   unchanged in Node and the browser.
3. **Playable first**: Tier-1 legality and Objective 1 shipped ahead of the
   substitution machinery.
4. **Hardware deferred** — Phases 8 and 9 are parked, not cancelled. See
   [HARDWARE.md](HARDWARE.md).

## Phase 0 — Verify and specify — **done, by derivation**

Outbound network here is firewalled, so the papers could not be fetched. Rather
than copy coordinates on faith, the Hat is **derived from first principles** and
the derivation is a test:

1. Enumerate every free polykite of size 8 on the kite grid (counts by size:
   1, 2, 4, 10, 27, 85, …).
2. Keep those whose merged outline has the Hat's published edge signature — six
   edges of length √3, six of length 1, one of length 2. Four candidates survive.
3. Discard the achiral one, then apply the theorem that defines the Hat: it
   tiles the plane, and no tiling uses a single handedness. Exactly one
   candidate packs a 114-cell core using both hands and is **exhaustively proved
   unable** to do so with one. That is the Hat.

Confirmations: 13-gon outline, chiral, exactly 12 distinct orientations, and a
reflected-tile density that hovers around the predicted 1/φ⁴ = 14.6% on packed
patches — from a packer that knows nothing about φ.

Still open: exact substitution rules and the substitution matrix, needed for
order-≥2 structure detection (Phase 2). Approach that avoids needing the papers
— generate valid patches, then look for the cluster that consistently
accompanies each reflected Hat; that cluster is the H metatile.

**Deliverables:** `tools/derive-hat.ts`, `tools/identify-hat.ts`,
`tools/confirm-hat.ts`, and `packages/geometry/src/hat.ts` holding the frozen
result.

## Phase 1 — Geometry core — **done**

Exact integer arithmetic in ℤ[√3]; kite-grid addressing; cells identified by
their **vertex sum**, which makes cell identity linear so grid symmetries act on
one point rather than four; adjacency; the 12 orientations; polyform
enumeration; outline extraction with collinear merging; canonical forms.

Twelve tests, including a full re-derivation of the Hat, adjacency symmetry, and
transform invariants.

## Phase 2 — Tiling and recognition — **next**

Substitution engine generating valid patches to arbitrary level. Empirical study
of generated patches to answer the neighbour-count question. Then the hard part:
**incremental metatile recognition** — given a partial patch, maintain each
tile's possible metatile assignments under constraint propagation, and report
completed structures at each order.

**Deliverable:** given any patch, "these are the complete metatiles and
supertiles, by order and owner". This *is* win condition 2, and it is the highest-
risk component in the project — schedule it early and deliberately.

## Phase 3 — Rules engine — **done (Tier 1, Objective 1)**

`packages/rules` holds a pure, deterministic engine: state, inventories, move
generation, Tier-1 legality, capture with removal, scoring, pass and
termination. `packages/tiling` holds placement enumeration and a
most-constrained-first backtracking packer, which does double duty as the
Hat-identification test and as the future Tier-2 void checker.

Nine tests, including capture verified against a real packing, and 200 turns of
randomised self-play asserting board/tile/inventory consistency every move.

## Phase 4 — Playable web app — **done**

`apps/web`: SVG board, hover ghost preview, rotate and flip, undo, pass,
selectable board size, live inventory with the scarce left-handed count called
out, and encirclement threat highlighting. No framework, no bundler, no
dependencies. Verified end-to-end in a real browser: 222 kites rendered, 324
legal opening moves, tiles placed by clicking, inventories decrementing, zero
console errors.

    npm install && npm run serve   # http://localhost:5173/apps/web/index.html

## Distribution — Windows and Linux builds — **done**

`.github/workflows/desktop-build.yml` runs on `windows-latest` and
`ubuntu-latest`: install, run the test suite, stamp the version, generate the
icon, stage the payload, then `electron-builder` for an NSIS installer and a
portable `.exe` on Windows, and an AppImage and a `.tar.gz` on Linux.

Releases are **version-driven**. Dispatch the workflow with a version such as
`1.2.0` and it stamps the manifests, builds, creates tag `v1.2.0` at that
commit, and publishes a release with all four files attached. Blank version
means build only. Pushing a `v*` tag releases that tag instead.

Six decisions worth recording:

- **Artifacts are avoided, not merely trimmed.** Workflow artifacts count against
  the free plan's 0.5 GB Actions storage; Release assets do not. Uploading two
  ~85 MB Electron installers on every push filled the quota in roughly three
  runs. Ordinary builds now package with `--dir` — enough to validate the
  config, the generated icon and the asar file globs — and upload nothing;
  releases publish directly from the build job rather than passing the
  installers through an artifact to a second job, which had been storing a
  redundant copy of both. `prune-artifacts.yml` reclaims whatever is already
  stored and keeps it down.

- **The version is resolved in its own job, before the build.** electron-builder
  takes `${version}` for artifact filenames from `apps/desktop/package.json`, so
  the version has to be stamped before packaging or the installer ships named
  after the wrong release. `tools/set-version.js` writes it to both
  `package.json` files *and* both lockfiles — leaving a lockfile stale would make
  the subsequent `npm ci` rewrite it.
- **An existing tag aborts the run.** Quietly replacing a published release is
  worse than failing loudly.
- **Electron lives in `apps/desktop`, outside the root install.** The core
  packages have no runtime dependencies; anyone who only wants to run the tests
  should not be made to download a browser engine to do it.
- **The desktop app serves itself over loopback.** The game is built from native
  ES modules and Chromium refuses to load module scripts from `file://`, so the
  Electron main process starts the same `tools/server.js` the dev server uses, on
  an OS-assigned port. One server implementation, not two.
- **The icon is generated, not committed.** `tools/make-icon.js` rasterises the
  *derived* Hat outline and writes PNG and ICO by hand — no image library is
  needed, and the icon cannot drift from the shape the engine uses.

Verified locally: the Electron app launches, serves, renders and accepts moves,
and the same is true of the **packaged** binary running from its asar. Only the
Windows-specific targets (NSIS, portable, `.ico` embedding) are unverified
outside CI, which is inherent to cross-building.

## Phase 5 — AI and balance — **done for the opponent, partly for balance**

`packages/ai` holds three strengths over one evaluation: `random`, `greedy`
(best position after one move) and `search` (shallow width-limited minimax).
`tools/ai-arena.ts` plays them against each other and reports win rates and
per-move cost.

Measured, radius 4, soft capture, seats alternating:

| matchup | with the old capture rule | with perimeter-share capture |
| --- | --- | --- |
| greedy vs random | 75% | **83%** |
| search vs random | 63% | **100%** |
| **search vs greedy** | **19%** | **75%** |

The first column was measured when capture almost never fired, and it made
search look broken. It was not: **the game had nothing to search for.** Once
capture became a reachable objective, lookahead started paying exactly as
expected, draws collapsed to near zero, and the app switched its default to
`search`. A weak evaluation is still a weak evaluation, but the ordering now
matches intuition.

The general lesson is worth keeping: before concluding that a search is bad,
check that the position actually contains something to find.

Two findings worth carrying forward:

- **Performance came from the engine, not the search.** `applyMove` re-derived
  every legal move to validate, so search paid a full move generation per node.
  Making validation optional cut a move from 1447 ms to 51 ms, a factor of 28.
- **Strict capture is a dead rule.** See GAME-DESIGN §4 — 0.00 captures per game.
  This is the answer to open question 1, and it is a design answer, not a bug.

### Sandbox — **done**

`packages/sim` runs AI-versus-AI games and records them; `tools/simulate.ts` and
the in-app Sandbox panel are two front-ends onto the same code, so a result from
one is the same computation as a result from the other.

Recorded per game: winner (by contestant *and* by seat, so first-player
advantage is visible), final and base scores, tiles held, conversions,
placements, passes, turns, reflected tiles spent, turn of the first conversion,
largest cascade, lead changes, and duration. Per ply, on request: the move, the
hand, conversions it caused, running scores and holdings, the highest live
threat, and how long the AI took to choose.

Reported with mean, median, range and standard deviation, plus a **standard
error on the win rate** — the sandbox exists to decide whether a rule change did
anything, and at 20 games a 60% win rate is not evidence of much. `--sweep`
varies one setting and prints the runs side by side. Export is JSON, per-game
CSV, or per-ply CSV.

Games are fully determined by setup plus seed, so anything surprising can be
replayed.

**Batches run in a worker.** Slicing on the main thread was not enough: a
deep-versus-normal game takes about 3.9 seconds of solid computation and a
single game cannot be interrupted, so the page froze for seconds at a time and
progress moved once per game. Off-thread, main-thread round trips stay at 2-6 ms
while a batch runs, every finished game reports immediately, and Stop is instant
(~100 ms) because the worker is simply terminated — records already posted are
safe on the page's side, so a stopped run still reports and exports.

Progress shows a bar, a game count, elapsed time, an estimate of time remaining,
a live win tally and a one-line summary of the last game, with the clock ticking
between results so a slow game does not look like a stall. Failures surface in
the panel rather than leaving the counter frozen.

Still open: sweeping `n` and `k`, first-player advantage, and whether a pie rule
is needed — the harness to answer them now exists.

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
