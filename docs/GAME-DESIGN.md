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

You may pass on any turn, even with a legal move available. Two consecutive passes, or both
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

A tile is **captured** when an opponent holds enough of its perimeter. Perimeter
is counted in *slots* — one per adjacency between a cell of the tile and a cell
outside it — so a tile pressing along a long shared border counts for more than
one sharing a short one. Touching only at a corner counts for nothing.

Two rules, selectable:

- **Soft** (default): the opponent must hold at least `captureShare` of the
  perimeter, 10 of its 14 slots by default. **Only their slots count towards it.**
  The defender's own tiles, empty space, and slots facing off the board all
  count against the attacker.
- **Strict**: every slot must be occupied and every one belong to a single
  opponent.

On capture the tile **converts**: it changes to the capturer's colour and stays
on the board. That makes every capture a two-tile swing — one leaves your
opponent's column and joins yours — and it leaves the finished board as a record
of the whole fight rather than of who happened to place last.

Conversions **cascade**. A turned tile now counts towards the perimeter of its
neighbours, so one placement can set off a chain. Resolution repeats until
nothing more falls, which terminates because every pass hands at least one tile
to the capturer and their own tiles are never candidates.

Scoring has two parts:

- `captureValue` points per conversion, banked immediately.
- A **conversion bonus**: the final total is multiplied by
  `1 + conversionBonus × conversions`, 5% per tile by default. Turning tiles is
  meant to compound, so a player who wins several exchanges is rewarded beyond
  the raw count.

`captureMode: "remove"` restores the older behaviour, where the tile is taken off
and leaves a Hat-shaped hole either player may refill. That is the mahjong-like
clear-and-refill rhythm, and it makes capture a tempo decision rather than a
gain; conversion instead makes it an accumulation.

**Conversion changes the tempo of the game.** A converted tile immediately
defends itself — its new owner's tiles now count against re-capture, and it
shields its neighbours too. Measured over greedy self-play at radius 4 with
`captureShare` 0.75: conversion yields **2.6 captures per game** against 11.1
under removal, and every game was decided on points (10/10). Captures become
rarer and much weightier.

**Why soft capture has no enclosure requirement.** An earlier formulation asked
for a closed ring *and* a majority. That made defending suicidal: filling the
last gap beside your own threatened tile completed the encirclement and handed
it to the opponent. Any full-enclosure gate has this property, because the
defender's own placement is what closes the ring. Removing the gate and counting
only the attacker's slots gives the property the rule needs — **reinforcing your
own tile always helps and can never hand it over.** Verified in
`packages/rules/test/capture.test.ts` over thousands of positions: a player's own
placement never raises the threat on their own tiles, and never captures them.

**Threshold under removal.** An early sweep over AI self-play at radius 4, in
removal mode — captures per game, and the share of placed tiles taken:

| `captureShare` | captures/game | tiles taken |
| --- | --- | --- |
| 0.55 | 30.8 | 58% |
| 0.67 | 24.0 | 49% |
| 0.80 | 13.8 | 32% |
| 0.90 | 0.4 | 1% |

Below about 0.7 the board churns — tiles are taken as fast as they are placed.
At 0.9 capture stops happening and games fall back to the tile-count tiebreak,
which is decided by parity rather than play.

**Threshold under conversion.** The default is **0.7**, which is 10 of 14
slots. It replaced 0.75 (11 slots) because it nearly doubles conversions, from
2.2 to 4.1 per game, and leaves the seats closer to even.

**Level games go to the second player.** Points decide, then tiles held, then
having gone second. The first player often places one more tile, which used to
win level games. The comparison behind both rules is in
[SCORING-OPTIONS.md](SCORING-OPTIONS.md).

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

Soft capture revives it, and once it did, the game got a real strategic spine:
the computer opponent's search went from losing to greedy (19%) to beating it
(75%), because there was finally something worth looking ahead about.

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

1. ~~Is capture achievable often enough to matter?~~ **Answered.** Not under
   strict rules — 0.00 per game. Under soft rules it is the main event.
2. Does Tier 3 legality shrink the move space so far that the game becomes
   forced?
3. What `n`/`k` makes the two objectives competitive rather than one dominating?
4. ~~Is there a first-player advantage?~~ **Yes.** Giving level games to the
   second player removes most of it; see section 4. A pie rule is untested.
5. Does capture-with-removal loop forever? (Probably needs a repetition rule —
   the Go superko lesson.)
