# Game design

Working title: **EinsteinTile**. Two players, perfect information, no randomness
except optional inventory draw. The design goal is that every rule is a
consequence of the tiling's mathematics rather than an arbitrary choice.

## 1. Components

- A shared **patch** — the growing region of placed tiles. Either unbounded (the
  inventory is the clock) or bounded to a fixed region (a "board").
- Each player holds an **inventory** of `n` right-handed and `k` left-handed
  tiles. Players may hold mirrored inventories (P1 gets `n`R+`k`L, P2 gets
  `n`L+`k`R) or identical ones — see §6.
- Tiles are owned and visibly coloured by their placer.

## 2. Turn structure

On your turn, place exactly one tile from your inventory onto the patch, legally.
The first tile of the game is placed anywhere. Then optionally resolve captures
(§4) and structure claims (§5), which are automatic and mandatory, not optional.

Pass only when you have no legal move. Two consecutive passes, or both
inventories empty, ends the game; highest score wins.

## 3. Legality tiers

Three tiers, selectable per game. They are the main difficulty dial.

### Tier 1 — Loose (casual)

1. The tile's 8 kite cells must all be unoccupied.
2. It must share at least one edge with an already-placed tile.

That's all. Holes and dead space are permitted. Fast, forgiving, good for
teaching and for the first playable build.

### Tier 2 — Gapless (standard)

Tier 1, plus: the placement must not create an **unfillable void** — an enclosed
empty region that no legal tile could ever occupy. Cheap necessary condition:
any enclosed empty region of fewer than 8 kite cells is illegal. Exact condition:
run a bounded exact-cover solver on small enclosed regions, memoised by canonical
region shape.

This is where the game gets its Blokus/Go character: denying your opponent space
becomes as valuable as building your own.

### Tier 3 — Hierarchical (expert)

Tier 2, plus: every placed tile must be assignable to some metatile (H/T/P/F)
without contradicting the assignments already forced by the patch. Maintained as
incremental constraint propagation, not recomputed per move. Under this tier the
patch is always extendable to a genuine aperiodic tiling, and the order-*n*
objective becomes the natural line of play.

## 4. Objective 1 — Encirclement

A tile is **surrounded** when every edge along its boundary is shared with a
placed tile. It is **captured** when, in addition, all of those neighbours belong
to a single player other than its owner.

On capture:

- The capturing player scores the capture value.
- The captured tile is **removed** from the patch.

Removal is mathematically clean: it leaves a tile-shaped hole of known handedness
and orientation, so it is always refillable — by the capturer, by the original
owner on a later turn, or by nobody. This produces the mahjong-like clear-and-
refill rhythm without inventing any new geometry, and it makes capture a
*tempo* decision rather than a pure gain: you have spent tiles to open a hole
that either player may now take.

**Variants**

- *Soft capture*: fully surrounded, and one player owns a strict majority of the
  neighbours — that player captures. Faster, messier, more contested.
- *Siege*: the captured tile is not removed but flips ownership to the capturer.
  Simpler bookkeeping, more swingy.

**Measured.** Strict capture, as originally specified, essentially never fires.
Over AI self-play on a radius-3 board:

| | share of tiles |
| --- | --- |
| touches the board edge (ring can never close) | 56% |
| ever fully enclosed | 1% |
| **touches a friendly tile** (permanent immunity under strict rules) | **91%** |
| actually capturable | **0%** |

The dominant blocker is the friendly-neighbour clause. Tiles are placed adjacent
to a growing patch, so your own tiles inevitably end up touching each other, and
one such contact makes a tile safe forever. Strict capture is therefore a dead
rule in ordinary play: measured captures per game are 0.00.

Soft capture revives it. On the same engine, captures per game are 0.33 at
radius 3 and **2.50 at radius 4** — the board has to be large enough for tiles to
be interior at all. `captureRule` selects between them; the app defaults to soft
on a large board, which is the only configuration where the primary objective is
reachable.

## 5. Objective 2 — Order-*n* structure

The tiling's own substitution hierarchy supplies the ladder.

- **Order 1** — complete a metatile entirely from tiles you own: **T** (1 tile),
  **P** (2), **F** (2), or **H** (4, *one of which must be reflected*).
- **Order 2** — complete a supertile: the level-2 forms H₂/T₂/P₂/F₂, each a
  specific arrangement of order-1 metatiles, all of them yours.
- **Order n** — recursively, one substitution level higher.

Scoring is geometric, matching the inflation factor: an order-*m* structure is
worth `base · φ^(4(m−1))`. A game is parameterised by a **target order N**:
completing an order-*N* structure wins outright; otherwise the game is decided on
points.

This single parameter drives everything else. Target order fixes the tile count
of the winning structure, which fixes sensible inventory sizes `n` and `k`, which
fixes board size and game length. `N = 1` is a 15-minute game; `N = 2` is an
evening.

## 6. The handedness economy

This is the heart of the design and the reason the Hat is worth building on.

- Reflected tiles are **structurally required** in any Hat tiling, at density
  1 in φ⁴ ≈ 6.854.
- Of the four metatiles, **only H contains a reflected hat**.

So off-hand tiles are simultaneously scarce, mandatory, and the exclusive key to
the H metatile — which is in turn the most common metatile in the hierarchy.
Spend a reflected tile on a cheap block and you have foreclosed an H.

**Default inventory.** Set `k/n ≈ φ⁻⁴`, so a player's inventory is exactly
tileable in principle. Presets: `n=27, k=4` (ratio 6.75) or `n=21, k=3` (7.0).
Both `n` and `k` stay configurable — asymmetric handicaps are a natural and
cheap way to balance uneven players.

**Mirrored inventories.** If P1 holds mostly right-handed and P2 mostly
left-handed tiles, the two players are building structurally different things
from the same patch, and each player's scarce tiles are the other's abundant
ones. Trading rules become possible: *"Cede an off-hand tile to your opponent to
take an extra turn."*

## 7. Spectre variant: the chirality war

Spectre tilings are homochiral — a patch mixing both handednesses can never be a
valid Spectre tiling. That makes a natural variant: P1 plays only left-handed
Spectres, P2 only right-handed, and each placement of yours degrades the
opponent's ability to extend their own homochiral region. Territory is measured
in maximal homochiral regions. Same engine, different shape module, completely
different feel.

## 8. Open design questions

Answer these with the simulation harness (ROADMAP Phase 5), not by argument:

1. Is capture achievable often enough to matter, given real neighbour counts?
2. Does Tier 3 legality shrink the move space so far that the game becomes
   forced?
3. What `n`/`k` makes the two objectives competitive rather than one dominating?
4. Is there a first-player advantage, and does a pie rule fix it?
5. Does capture-with-removal loop forever? (Probably needs a repetition rule —
   the Go superko lesson.)
