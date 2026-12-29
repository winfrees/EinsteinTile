# Solo mode: make it white

A design sketch for a one-player version, from Seth's playtest feedback of
2026-12-28, point 6. Nothing here is in the game yet. To try the idea, open
[solo-sketch.html](solo-sketch.html) in a browser.

![One set of seven tiles at 49%, 74%, 94% and 100% of the best score, going from separate hues to white](img/solo-stages.png)

## The idea

You get a small set of Hats and build one connected shape. Every tile starts as
a single hue with its own texture. As the shape uses its space better and its
tiles share more edge, the hues blend, the textures fade and the shape
brightens. The best possible shape is pure white with no seams.

There is no opponent, clock or turn limit. Placed tiles can be picked up and
moved, so it plays as a puzzle you improve rather than a game you lose.

## How it was read

The feedback said the shape "merges to white if the. Best solution of space and
edge contact sum is maximized". This design takes that as: **add a space score
and an edge contact score, and turn white when the sum is the highest that set
of tiles can reach.**

## Score

For a set of N tiles with n placed so far:

| Part | In words | Formula |
| --- | --- | --- |
| **Space** | Stretch an elastic band around the shape. How much of the inside is tile? | n/N × tile area ÷ convex hull area |
| **Contact** | How much of all the tiles' edge is touching another tile? | 2 × shared edge length ÷ (N × one Hat's perimeter) |
| **Score** | The two added together | space + contact |

Unplaced tiles count as zero, so the score cannot peak before the set is used
up. The player sees the score as a percentage of the best one.

The two parts pull in different directions often enough to matter. Contact
rewards locking tiles into each other's notches. Space rewards a rounded outline
without spurs. A hole costs both: it is empty area and unshared edge.

## Sets and targets

`tools/solo-best.ts` finds the best score for each set:

| Set | Right + left | Best score | Space | Contact | Runner-up, % of best | Random play, median | Best single move each turn, median |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 3 | 3 + 0 | 1.206 | 80% | 41% | 95.9% | 71% | 92% |
| 4 | 3 + 1 | 1.331 | 83% | 50% | 99.6% | 62% | 96% |
| 7 | 6 + 1 | 1.469 | 85% | 61% | 99.1% | 56% | 94% |
| 12 | 10 + 2 | 1.563 | 86% | 70% | 99.6% | 52% | 94% |

- **3 and 4 are proven**: every arrangement was checked.
- **7 and 12 are the best found**, not proven. For 7, a search more than three
  times wider found the same answer. If a player beats a target, the shape still
  turns white and the game says it is a new best.
- Each set has only one best shape found so far, ignoring turns and slides. In
  400 random games per set, luck reached it only with the 3-tile set.
- Taking the best-looking spot each time usually gets to about 94%. The last few
  points need a rethink, which is where the puzzle is.
- The left-handed tiles follow the tiling's own ratio of about one in seven.

## Color

1. **Turning a tile changes its hue.** The six rotations are red, yellow, green,
   cyan, blue and magenta. Left-handed tiles sit halfway between those. A pale
   mix therefore also shows that the shape uses many directions.
2. **Light crosses shared edges.** Each tile adds its neighbours' hues to its
   own, in proportion to the edge they share. This is mixing light, not paint,
   so more colors means brighter, not muddier.
3. **The whole shape lifts towards white** as the score nears the best. The lift
   starts at 45% of best, stays gentle until about 75%, and stops at 85% white.
   The last step happens only at the best shape, so white is never a near miss.

## Texture

Right-handed tiles carry stripes at an angle set by their rotation. Left-handed
tiles carry dots. The texture fades with the score, and faster on tiles with more
shared edge, so the tile still showing its pattern is the one to move. At white,
textures and seams disappear and the set becomes one shape.

Texture and the percentages carry the same information as the color, so the mode
does not depend on color vision.

## Playing it

![The sketch with five of seven tiles placed and the next one outlined](img/solo-play.png)

- The next tile starts as an outline beside the last one, never on top of it.
- Click to place. Click a placed tile to pick it up.
- On touch, the first tap aims and a tap on the outline places.
- Rotate, flip and undo have buttons and keys (R, F, U). Arrow keys aim and
  Enter places.
- "Show the best" gives up and reveals the answer.

## Proposed requirements

To move into REQUIREMENTS.md under UN-16 once agreed.

| ID | Requirement |
| --- | --- |
| SOL-01 | Solo mode shall give one player a fixed set of tiles and let them place, lift and re-place tiles without limit. |
| SOL-02 | The score shall be the sum of space and contact as defined above, and both parts shall be shown. |
| SOL-03 | A shape shall be drawn pure white if and only if its score equals or beats the target for its set. |
| SOL-04 | Every target shall be reproducible from the repository and marked as proven or best found. |
| SOL-05 | A score above the target shall be accepted, celebrated and kept as the new target on that device. |
| SOL-06 | Progress shall be readable without color. |

## Building it for real

- The scoring moves into the rules package with tests. The sketch and the search
  tool each have their own copy today, and they agree on all four targets.
- Solo becomes one of the tabs planned for the single-screen layout.
- The controller scheme from the two-player game carries over; picking a tile
  back up needs a button.
- Later: a daily set, larger sets, and a limit on moves as a harder option.

## Open questions

1. **Should space and contact count equally?** They do here. Weighting them
   changes which shape is white, so it should be settled before targets are.
2. **Should hue come from rotation?** The alternative is one hue per tile in the
   set, which is simpler to read but says nothing about the shape.

## Regenerating the sketch

```
npm run build
node build/tools/solo-best.js three > three.json   # likewise four, seven, twelve
node tools/build-solo-sketch.js three.json four.json seven.json twelve.json
```

The seven and twelve sets take one to three minutes each and can run side by side.
