# Piece and shape evolution

**Status:** design proposal, not built. It answers point 5 of Seth's playtest
feedback of 2026-12-28: *"Map out a piece and shape evolution that transforms
linked player pieces."*

## The idea

When your tiles link in the right arrangement, they fuse into a larger piece
with one outline and more capturing strength. There are three stages.

![A Hat, a Pair and a Crown](figures/evolution-ladder.svg)

| Stage | Made from | Strength |
| --- | --- | --- |
| **Hat** | Any single tile | 1 |
| **Pair** | Two tiles of the same hand, in the arrangement shown | 2 |
| **Crown** | Three tiles of one hand around one of the other, in the arrangement shown | 3 |

These shapes come from the Hat tiling itself. The Crown is the four-tile cluster
called the H metatile, and the Pair is the two-tile cluster inside the P and F
metatiles. The Crown's centre is the scarce tile: with 27 right-handed and 4
left-handed tiles, the usual Crown spends one left-handed tile. This gives the
left-handed tiles a clear purpose.

## Rules

1. **Linking.** Tiles evolve when one player owns every tile of a Pair or Crown.
   Any rotation or mirror image counts. Touching in another arrangement does
   not.
2. **Stage.** A tile has the highest stage of any shape it belongs to. It can
   belong to several, so Pairs can chain into longer pieces.
3. **Strength.** Each perimeter slot that an attacker holds adds that attacking
   tile's strength to the pressure. A tile converts when the pressure on it
   reaches 11. Today every slot adds 1, which is the same rule with every
   strength set to 1.
4. **Breaking.** Tiles are still captured one at a time. If a tile in a shape is
   captured, the shape breaks and the remaining tiles return to whatever stage
   they still qualify for.
5. **Joining.** A captured tile can complete a shape for its new owner. This
   happens at once and can continue the cascade.

### Example

![One placement completes a Crown and converts a tile](figures/evolution-turn.svg)

This position is from a computer game played under these rules. Amber holds four
slots of Teal's dashed tile, for a pressure of 4. Amber's next tile completes a
Crown without touching the dashed tile. The same four slots now press at 3 each,
which makes 12, and the tile converts.

## How it looks

- **Seams:** the lines between fused tiles fade, and one heavy outline surrounds
  the whole piece.
- **Colour:** each player's colour deepens by stage. A mark on each tile also
  shows the stage, so it can be read without colour.
- **Preview:** before you place a tile, the preview shows the shape it would
  complete and any tiles that would convert.
- **Motion:** fusing takes about a third of a second, from the new tile outward.
  Breaking reverses it.

The kites a tile covers never change. Shapes such as the Turtle, a relative of
the Hat, would not fit the space the Hat leaves, so reshaping one tile would
overlap its neighbours or open gaps.

## Why these rules are safe

- **Your own move never hurts you.** Placing a tile cannot lower the stage of
  your other tiles or raise the pressure on them. The game makes this promise
  today, and it held on every move of the trial games.
- **Captures always finish.** Every capture gives the mover one more tile, and
  the mover's tiles cannot fall during their own turn.
- **Order does not matter.** During a capture the mover's strength only grows, so
  the result is the same whichever tile is checked first. This requires
  recalculating stages after every capture.
- **A Crown's centre is protected.** Its own arms hold 12 of its 14 slots. The
  other two can add at most 6 pressure, so an arm must fall first.

## What the trial games showed

Each row is 200 computer games on the default board. The *fighter* bot plays for
captures. The *builder* bot also values Pairs and Crowns.

| Strengths (Hat, Pair, Crown) | Bot | Conversions per game | Games with none | Games with a Crown | First player wins |
| --- | --- | --- | --- | --- | --- |
| 1, 1, 1 (today) | fighter | 2.06 | 4.0% | 2.5% | 52.0% |
| 1, 1, 1 (today) | builder | 1.39 | 27.5% | 13.5% | 64.2% |
| 1, 2, 2 | fighter | 2.50 | 18.5% | 8.0% | 58.7% |
| 1, 2, 2 | builder | 2.44 | 7.0% | 31.0% | 58.6% |
| **1, 2, 3 (proposed)** | fighter | 2.55 | 18.5% | 8.0% | 58.7% |
| **1, 2, 3 (proposed)** | builder | **3.58** | **6.5%** | **31.5%** | 60.7% |

- **Building pays off.** For the builder, conversions rise from 1.39 to 3.58 per
  game, and games with none fall from 27.5% to 6.5%.
- **It does not fix every quiet game.** For the fighter, games with no
  conversion rise from 4.0% to 18.5%.
- **The first player may gain.** The first player wins about 59 to 61% of
  decided games under the proposal. The draft requirement is at most 55%. Each
  figure is uncertain by about 4 points either way.
- **Pairs are common and Crowns are rare.** In fighter games under today's rules,
  a Pair could be made on 66% of turns and a Crown on 0.5%. A Crown has to be
  planned.

Both bots look only one move ahead, so these numbers compare rule settings. They
do not show how people will play.

## Choices made

| Question | Choice | Reason |
| --- | --- | --- |
| Should any touching group evolve? | No, only the two shapes | Tiles touch their own side almost all the time, so evolution would be automatic |
| Should a shape be captured as one piece? | No, tile by tile | Joining a new tile to a threatened one could then lose both |
| Should evolving score points? | Not yet | Early trials with 1 point per Pair tile and 3 per Crown tile left more games without a conversion |
| Is there a fourth stage? | Not yet | The next cluster in the tiling needs roughly 25 to 30 tiles, and each player places about 15 |

## Building it

1. Add shape recognition and strengths to the rules engine as an option, off by
   default, with tests for the four safety properties above.
2. Draw fused outlines and stage marks, and add the preview.
3. Teach the computer opponent to value Pairs and Crowns.
4. Playtest, then compare strengths and first-player balance in the simulator
   before turning it on by default.

Stage is always worked out from the board and never stored, so undo and saved
games need no extra data. Recognising Crowns is also the first step towards
scoring by structure ([GAME-DESIGN.md](GAME-DESIGN.md), section 5).

### Draft requirements

| Draft | Requirement |
| --- | --- |
| EVO-1 | With evolution off, every capture shall match the current game. |
| EVO-2 | A tile shall be a Crown tile, a Pair tile or a Hat according to rules 1 and 2. |
| EVO-3 | A tile shall convert when the summed strength of the opponent's slots reaches the capture threshold. |
| EVO-4 | A player's own placement shall never lower the stage of, or raise the pressure on, their own tiles. |
| EVO-5 | The result of a capture shall not depend on the order in which tiles are checked. |
| EVO-6 | The preview shall show the shape a placement completes and the tiles it converts. |
| EVO-7 | Stage shall be readable without relying on colour. |

## Reproducing this

The figures, checks and table come from a prototype that is separate from the
game:

```sh
npm run build
node tools/evolution-study.js check
node tools/evolution-study.js simulate 200 1,2,3 builder
node tools/evolution-study.js figures
```

The shapes were converted from the
[hatviz reference implementation](https://github.com/isohedral/hatviz). As a
separate check, all 4 left-handed Hats in the interior of two patches from this
repository's own packer sat at the centre of a Crown. With every strength set to
1, the prototype matched the current engine on all 632 positions compared.
