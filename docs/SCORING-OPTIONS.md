# Scoring and first-move options

What the simulator says about making scoring easier and going first fair.

**Status:** decided. Seth chose the recommendation on 2026-12-29, and it is now
the default. "Today" below means the rules before that.

## The rule chosen

1. **A tile converts at 10 of its 14 contacts, not 11.**
2. **If points and tiles held are both level, the player who went second wins.**

Checked afterwards on new seeds, 600 normal and 240 deep games per rule:

| | Target | Normal v normal | Deep v deep |
| --- | --- | --- | --- |
| First player's share of wins, before | 45–55% | 60% ± 2 | 80% ± 3 |
| First player's share of wins, now | 45–55% | **47% ± 2** | **53% ± 3** |
| Games with a conversion, before | 90% | 96% | 48% |
| Games with a conversion, now | 90% | **100%** | **76%** |
| Conversions per game, before → now | | 2.2 → 4.0 | 0.6 → 1.2 |

Two cautions. Deep still misses the 90% conversion target, because it defends
well enough to prevent them. And 53% ± 3 for deep is inside the target but not
proof of it: the true figure could be a little above 55%.

Deep still beats normal under the new rule: 50 of 60 games.

## Why the first player wins today

Tiles are placed in turn, so whoever goes first often places one more. When
points are level, that extra tile decides the game. In 100 deep games, 56 ended
level on points, and the first player won every one of those that was not drawn.
Giving an exact tie to the second player offsets the extra tile.

## Making scoring easier

Normal: 400 games per row. Deep: 100 games at 11 contacts and for the points
rows, 200 for the others. "Level" means points were equal at the end.

| Rule | Normal: conversions, level, first wins | Deep: any conversion, level, first wins |
| --- | --- | --- |
| 11 contacts (today) | 2.2, 22%, 63% ± 3 | 53%, 56%, 74% ± 5 |
| **10 contacts** | 4.1, 14%, 53% ± 3 | 79%, 41%, 66% ± 4 |
| 9 contacts | 5.6, 9%, 37% ± 2 | 87%, 30%, 75% ± 3 |
| 8 contacts | not run | 89%, 31%, 57% ± 4 |
| 1 point per tile held | 2.2, 9%, 58% ± 3 | 54%, 27%, 74% ± 5 |
| 3 points per tile held | 2.2, 9%, 57% ± 3 | 54%, 27%, 74% ± 5 |

- **Fewer contacts** is the only option that produces more conversions. At 9 the
  advantage swings hard, to the second player in normal games and to the first
  in deep ones, so 10 is the safer step.
- **Points for tiles held** changes the score shown, but almost never who wins,
  because tiles held already settle level games.
- **A different tiebreak** does not add conversions, but the right one removes
  most of the first player's advantage. See below.

The points rows and the deep 11-contact row come from an earlier batch, in which
today's rule gave normal games 57% ± 3 rather than 63% ± 3.

## Making the first move fair

First player's share of wins, normal games, 400 per row:

| Strategy | 11 contacts | 10 contacts | 9 contacts |
| --- | --- | --- | --- |
| Nothing | 63% | 53% | 37% |
| **Second player wins exact ties** | 56% | **49%** | 35% |
| First player's extra tile not counted | 57% | 49% | 34% |
| Second player starts 1.5 tiles ahead | 45% | 43% | 31% |
| Level points go to the largest joined group | 59% | 50% | 36% |
| Level points are a draw | 57% | 49% | 34% |
| First tile must be near the centre | 58% | 49% | 39% |
| First tile must be near the edge | 49% | 38% | 39% |
| One tile first, then two each turn | 45% | 57% | 75% |

Each is ± 2 or 3 points. Winning exact ties is preferred because it also means
no game is drawn, it is one sentence to explain, and it was the best of the
deep results at 10 contacts (53%, against 60% for the largest group). Not
counting the extra tile gives similar shares but leaves 41% of deep games drawn.

**Not tested:** a swap rule, where the second player may take over the first
tile. The computer would first have to learn when to swap.

## Method

Radius 4, soft capture, 27 right and 4 left tiles each, and the same seeds for
every rule in a batch. The figure after ± is one standard error. All games in
every row were distinct. Tiebreaks were applied to finished games, since they do
not affect how the computer plays. The best of many options tends to look a
little better than it is, so the chosen rule was checked again on new seeds.

The simulator's old random numbers sampled openings unevenly in small batches:
60 games of today's rule gave the first player 72% from one starting seed and 49%
from another. The simulator now uses a better generator, as the first-move and
8–10 contact batches did. The earlier batch used the old one, so rerunning it
gives slightly different figures.

```sh
npm run build
node build/tools/scoring-options.js --set chosen --games 600 --seed 1000000
node build/tools/scoring-options.js --set chosen --games 240 --seed 2000000 --level search
node build/tools/scoring-options.js --set first --games 400
node build/tools/scoring-options.js --set contacts --games 200 --level search
node build/tools/scoring-options.js --set scoring --games 100 --level search
```
