# Specification

How EinsteinTile is built to meet [REQUIREMENTS.md](REQUIREMENTS.md). Sections
1–8 describe the software as it is at commit `c026519` (v1.5.1). Section 9
specifies the changes needed for requirements that are not met.

**Status:** draft for review. Mathematical background is in
[GEOMETRY.md](GEOMETRY.md) and design reasoning in
[GAME-DESIGN.md](GAME-DESIGN.md); neither is repeated here.

## 1. Architecture

```
geometry  <-  tiling  <-  rules  <-  ai  <-  sim
                             ^        ^       ^
                             +--------+-------+--  apps/web, tools
                                                       ^
                                                  apps/desktop (Electron)
```

Dependencies point one way. TypeScript compiles to native ES modules with
`tsc`. There is no bundler and no runtime dependency. (QUA-01, QUA-02)

| Module | Responsibility | Requirements |
| --- | --- | --- |
| `packages/geometry` | Integer points, kite cells, neighbours, the Hat, outlines | GEO-01…05 |
| `packages/tiling` | Placements covering a cell, the packer, board regions | GEO-03, RUL-01, RUL-03 |
| `packages/rules` | State, legal moves, capture, score, end of game | RUL-01…16 |
| `packages/ai` | Evaluation and move choice | AI-01…05 |
| `packages/sim` | Seeded games, statistics, export | SIM-01…05, SIM-07 |
| `apps/web` | Board, input, sandbox panel, simulation worker | UI-*, AI-06, SIM-06 |
| `apps/desktop`, `tools` | Desktop shell, local server, packaging, releases | DST-* |

## 2. Geometry

- **Point:** integer pair `(X, Y)` meaning `(X/2, Y·√3/2)`, with X ≡ Y mod 2.
- **Cell:** a kite, identified by the sum of its four vertices packed into one
  integer. Rotation, reflection and translation act on that single value.
- **Hat:** eight cells, frozen in `hat.ts` and re-derived by the tests.
- **Orientation:** 0–5 are rotations of the right-handed tile in 60° steps.
  6–11 are the same for the reflected, left-handed tile.
- **Slot:** one adjacency between a cell of a tile and a cell outside it. Every
  Hat has exactly **14 slots**. Touching at a corner is not an adjacency and
  counts for nothing.

## 3. Rules engine

### 3.1 Settings

| Setting | Engine default | App default | Valid values |
| --- | --- | --- | --- |
| `boardRadius` | 3 | 4 | 1–6 |
| `inventory` | 27 right, 4 left | same | whole numbers ≥ 0 |
| `captureRule` | **strict** | **soft** | soft, strict |
| `captureShare` | 0.75 | same | above 0, up to 1 |
| `captureMode` | convert | same | convert, remove |
| `captureValue` | 10 | same | ≥ 0 |
| `conversionBonus` | 0.05 | same | ≥ 0 |

Agreed for the next release and built in PR 24: `captureShare` defaults to 0.7,
which is 10 of 14 slots, and a new setting `levelGame` decides a game level on
points and tiles held. Its values are `second` (the default: the player who moved
second wins) and `draw`. Section 3.4's outline figures shift with the threshold.

A board of radius *r* has `6(3r² + 3r + 1)` kites: 114, 222 and 366 for the
small, medium and large boards.

### 3.2 A turn

1. `legalMoves` anchors on empty cells next to occupied ones, or on every cell
   for the opening move. It tries all allowed orientations and removes
   duplicates.
2. `applyMove` checks legality, places the tile, spends one from that hand,
   resolves captures for the mover, records history and resets the pass count.
3. The turn moves to the other player. If neither player has a legal move, the
   game is finished.
4. `pass` records a pass. The second in a row finishes the game.

### 3.3 Capture

Under soft capture, an opponent's tile falls when
`mover's slots ≥ 14 × captureShare`. Slots are whole, so the share acts in
steps:

| `captureShare` | Slots needed of 14 |
| --- | --- |
| 0.51–0.57 | 8 |
| 0.58–0.64 | 9 |
| 0.65–0.71 | 10 |
| **0.72–0.78 (default 0.75)** | **11** |
| 0.79–0.85 | 12 |
| 0.86–0.92 | 13 |
| 0.93–1.00 | 14 |

Two settings on the same row are the same rule. The default is therefore 11 of
14, or 78.6%.

Under strict capture, all 14 slots must be occupied by the mover's tiles.

In convert mode the owner changes; in remove mode the tile is taken off. The
scan repeats until a pass changes nothing. It terminates because each pass
gives the mover at least one tile and their own tiles are never candidates.

### 3.4 Threat

`captureThreat = min(1, opponent's slots ÷ (14 × captureShare))` under soft
capture. It is progress towards capture, **not** the share of the perimeter
held.

| Display at the default share | Threat | Slots held |
| --- | --- | --- |
| Listed under "Close to converting" | ≥ 0.50 | 6 or more |
| Thin red outline | ≥ 0.55 | 6 to 8 |
| Heavy red outline | ≥ 0.85 | 9 or 10 |
| Converts | 1 | 11 or more |

### 3.5 Result

`final = round(captureValue × conversions × (1 + conversionBonus × conversions))`.
Compare final scores, then tiles held, then call a draw. With no conversions
the score is 0–0, so tiles held decides the game.

## 4. Computer opponent

Position value for a player:

```
100 × (own final score − theirs) + 34 × Σ(threat on their tiles)²
 − 46 × Σ(threat on own tiles)² − 9 × left tiles spent + 6 × (own tiles − theirs)
```

| Level | Name in code | Method |
| --- | --- | --- |
| easy | `random` | Uniform choice of a legal move |
| normal | `greedy` | Best value after one move; ties broken at random |
| deep | `search` | Best 10 moves, each judged by the worst of the opponent's best 6 replies |

Deep uses no randomness. It never passes while a move exists, and neither do
the others.

## 5. Web interface

- **State:** one live `GameState`, a stack of copies for undo, the current
  orientation, and a cursor in board coordinates.
- **Preview:** the nearest legal placement in the current orientation, if its
  centre is within one tile extent of the cursor. Otherwise a grey floating
  tile.
- **Input:** pointer events set the cursor. Arrow keys, stick and d-pad step
  between legal placements within 60° of the pushed direction. Repeat is
  260 ms, then every 110 ms.
- **Keys:** arrows, Enter or Space, R, Shift+R, F, U, P. New game has no key,
  because it cannot be undone.
- **Controller:** A place, X or RB rotate, LB rotate back, Y flip, B undo,
  Start pass.
- **Computer turns:** a timer of 0, 120, 280 or 700 ms, then a move computed on
  the main thread.
- **Address options:** `radius` (1–6), `share`, `right`, `left`.

## 6. Simulation

- Game *i* uses seed `seed + 7919 × i` in a linear congruential generator.
  Contestants swap seats on odd games. A game stops at 400 turns.
- Standard error is `√(p(1−p)/n)` over decided games, which assumes the games
  are independent.
- JSON holds the setup, resolved settings, all records and the summary. The
  game CSV has 25 columns and the move CSV has 13.
- In the app, batches run in a worker that posts one record per game. Stop
  terminates the worker and keeps the posted records.

## 7. Desktop and release

- Electron serves the staged app from `127.0.0.1` on a port chosen by the
  system. Page code has no Node access, runs sandboxed and is context isolated.
- The window is 1280×880, reduced to the display's work area.
- The *Desktop build* workflow resolves the version, tests, stamps the
  manifests, draws the icon from the Hat outline, stages the files and packages.
  Builds without a release version are validated but not published.

## 8. Fixed limits

Coordinates pack into ±16384 per axis, far beyond a radius-6 board. The app
reads radius from 1 to 6. The sandbox runs 1 to 500 games per batch.

## 9. Specified changes

What each unmet requirement needs. The order is the recommended order of work.

| Step | Requirements | Change |
| --- | --- | --- |
| 1 | UI-07 | The window key handler ignores events whose target is an input, select, button, link or summary. After a click on a control, focus returns to the board so play continues by keyboard. |
| 1 | UI-08 | `pointerdown` places only when `button === 0` and the pointer is primary. |
| 1 | UI-09 | Address options are read once at start-up and written into the controls. After that the controls are the only source of settings. |
| 1 | UI-10 | Keep the timer's id. Cancel it on new game, undo and seat change. |
| 1 | DST-07 | Decode the path inside the `try` block and answer 400 when it is malformed. |
| 1 | DST-06, DST-08 | Add `claude/master` to the workflow's push branches, and a `dist:linux` script to the root `package.json`. |
| 1 | QUA-03 | Correct the documents listed under F-19 in the V&V document. |
| 2 | AI-05, SIM-07 | Deep breaks ties, and chooses among moves within a small margin of the best, using the injected random source. Reports count distinct games by move sequence. |
| 2 | SIM-08 | Mix each game's seed before use, or use a better generator. Successive games now start only 0.069 apart in the generator's range, so a short batch steps through the openings in a pattern. |
| 2 | RUL-12, RUL-13, RUL-14 | `pass` throws on a finished game. `createGame` checks every setting against section 3.1. The engine default becomes soft capture. |
| 2 | RUL-15 | Replace `captureShare` with `captureSlots`, 1–14, default 10. Accept the old name when reading, converting with the table in 3.3. |
| 3 | UI-02 | When a turn starts and the pointer has not moved, select the legal placement nearest the last tile and draw it as an outline. |
| 3 | UI-11, UI-12 | The result line gives the reason, for example "Amber wins 16 tiles to 15, no conversions". The threat list and hover text say "9 of 11 slots needed", and a legend explains the red outline. |
| 3 | UI-13, UI-14, UI-15 | One screen-height layout: board, turn and score always visible, with tabs for setup, scoring, sandbox and help. Add a pattern or mark per player. |
| 3 | AI-06 | Choose moves in a worker, as batches already do. |
| 4 | RUL-16, RUL-17, RUL-21 | Compare candidate rules in the simulator. Chosen: 10 slots, and the second player wins when points and tiles held are both level. Deep still misses RUL-17, so a further change or a lower target is open. A swap ("pie") rule is untested. |
