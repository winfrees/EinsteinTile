# EinsteinTile — player's manual

A two-player abstract strategy game played on the **Hat**, the aperiodic
monotile discovered in 2023. One shape, two hands, thirteen sides. You place
tiles; you take your opponent's by surrounding them.

This manual describes the game as it is actually built today. Where a rule is
still unimplemented it says so.

---

## 1. The shape

The Hat is a 13-sided polygon assembled from eight kites of the [3.4.6.4]
Laves tiling. It has six sides of length √3, six of length 1, and one of
length 2 — the signature the code uses to identify it.

Two facts drive the whole game:

- The Hat is **chiral**. Its mirror image cannot be rotated back onto it, so
  tiles come in two hands: **right-handed** and **left-handed** (also called
  *reflected*).
- Every tiling of the plane by Hats **must** contain reflected tiles, at a
  density of exactly 1 in φ⁴ ≈ 6.854. You cannot tile with one hand alone.

That theorem is the reason the inventories are lopsided: **27 right-handed and
4 left-handed tiles** per player by default. Left tiles are scarce because the
mathematics makes them scarce, not because a designer decided so.

Counting rotations and reflections there are **12 orientations**: rotations
0°–300° in 60° steps, each in two hands.

---

## 2. Setting up

```sh
npm install
npm test          # the full suite, including a full re-derivation of the Hat
npm run serve     # http://localhost:5173/apps/web/index.html
```

Or run a packaged build from the Releases page:

| Platform | File | Notes |
| --- | --- | --- |
| Windows | `EinsteinTile-Setup-<version>.exe` | installer |
| Windows | `EinsteinTile-<version>-portable.exe` | no install needed |
| Linux, Steam Deck | `EinsteinTile-<version>-x86_64.AppImage` | `chmod +x`, then run |
| Linux | `EinsteinTile-<version>-linux-x64.tar.gz` | unpacked, if FUSE is unavailable |

The builds are unsigned, so Windows SmartScreen warns on first run.

### On a Steam Deck

Put the AppImage somewhere permanent — Steam stores the path, so a shortcut into
`~/Downloads` breaks the moment you tidy up. In Desktop Mode, mark it executable
and add it with *Games → Add a Non-Steam Game → Browse*. It then appears in
Gaming Mode like any other title.

**In Gaming Mode, nothing needs binding.** The game reads the controller
itself, so the Deck's own sticks and buttons work the moment it starts — see
[Controls](#7-controls) for the layout. The touchscreen works too: a tap places
a tile where you tapped.

**In Desktop Mode the buttons will do desktop things instead.** That is Steam
Input, not the game. On the Linux desktop Steam applies its desktop layout,
which turns the pad into a mouse and keyboard before any application sees it,
so <kbd>A</kbd>, <kbd>B</kbd>, <kbd>X</kbd> and <kbd>Y</kbd> arrive as clicks
and keystrokes that the desktop acts on, and the game is handed no controller
at all.

There is a quick way to tell which is happening: **look at the hint line in the
readout beside the board.** If it shows button names, the game has a controller. If it
still shows <kbd>↑↓←→</kbd> and <kbd>R</kbd>, no controller is reaching it,
whatever the pad is doing.

Two ways round it:

- **Play in Gaming Mode**, and if the buttons still do not reach the game, open
  the controller settings for the shortcut and choose a **gamepad** template
  rather than a keyboard-and-mouse one. That makes Steam present a real pad.
- **Or use the keyboard controls**, which reach every action: arrows aim,
  <kbd>Enter</kbd> places. Any Steam layout built on the keyboard template can
  therefore play the game, as can a plain keyboard with no controller at all.

#### A layout for Desktop Mode

If you would rather not chase the template, bind the keys to the **back grip
buttons**. They are the right target for two reasons: nothing is competing for
them, unlike <kbd>X</kbd> with its on-screen-keyboard binding; and the Deck
does not hand the grips to games as gamepad buttons at all, so keystrokes are
the *only* way they can ever reach a game.

| Control | Bind to | Does |
| --- | --- | --- |
| D-pad | arrow keys | aim |
| R4 | <kbd>Enter</kbd> | place |
| R5 | <kbd>R</kbd> | rotate |
| L4 | <kbd>F</kbd> | flip hand |
| L5 | <kbd>U</kbd> | undo |
| L1 | <kbd>Shift</kbd>+<kbd>R</kbd> | rotate the other way |
| R1 | <kbd>P</kbd> | pass |
| right trackpad | mouse, as it already is | aim directly; click places |

That is a complete game from the buttons alone — including passing, which is
not a convenience: when nothing in either hand fits, it is the only legal move.

Reports differ on what the grips do by default, and it varies by Steam
version. One worth trying before you configure anything: some layouts send
<kbd>Space</kbd> from R4, which already places. *Settings → Controller* has a
test screen showing which buttons register.

The window is clamped to the screen's work area, so on the Deck's 1280×800 panel
it opens at full size rather than running off the bottom. Gaming Mode runs it
fullscreen either way.

**Board size** is chosen from the *Board* dropdown:

| Setting | Radius | Feel |
| --- | --- | --- |
| small | 2 | quick, cramped, captures come fast |
| medium | 3 | the engine default |
| **large** | 4 | the app default — room to manoeuvre |

Changing the board starts a new game.

**Seats.** *Amber* moves first, *Teal* second. Either seat can be a human or
one of three computer opponents (§7). Two humans is hot-seat; two computers is
a demonstration you can watch.

---

## 3. A turn

On your turn you place exactly one tile, or you pass.

A placement is legal when both of these hold:

1. **Free ground.** All eight kites the tile covers are inside the board and
   unoccupied. Tiles never overlap and never hang off the edge.
2. **Contact.** After the opening move, the tile must share at least one edge
   with a tile already on the board — either player's. The first tile of the
   game has nothing to touch and so may go anywhere.

Placing a tile spends one from your inventory of that hand. When you have no
tiles of a hand left, you cannot place that hand.

**Passing** is always available. Two passes in a row end the game. So does a
position in which neither player has any legal move at all — the engine detects
that and stops rather than making you pass twice into a dead board.

Passing does not have to be a concession: with the board nearly full and your
last left-handed tile in hand, holding it can be better than spending it.

---

## 4. Capture

The point of the game is to take enough of an opponent tile's perimeter that it
changes sides.

### The perimeter

Each tile's boundary is divided into **slots**, one for every place another
tile could sit against it. A slot is held by whichever player owns the tile on
the far side. A slot is unheld if it faces empty ground, and unheld if it faces
off the board.

### Soft capture — the default

An opponent tile falls to you when you hold **10 of its 14 slots**.

Only *your* edges count towards that number. The defender's own tiles, empty
space and the board wall all count against you. That has a consequence worth
stating plainly:

> **Reinforcing your own threatened tile always helps, and can never hand it
> over.** Adding your tile next to your own tile takes a slot away from the
> attacker.

This was not true of an earlier formulation, in which filling the last gap
around your own tile completed the ring and captured it for the enemy. It is
true now, and there is a regression test for it.

### Conversion, and cascades

A captured tile does not disappear. It **changes colour and stays on the
board.** Every capture is therefore a two-tile swing: one off their count, one
onto yours.

Because the turned tile now belongs to you, it immediately counts towards the
perimeters of its neighbours — so a single placement can start a **cascade**,
flipping a chain of tiles in one move. The engine resolves cascades to a fixed
point before the turn ends.

### Strict capture — the historical rule

The *Capture* dropdown also offers **strict**: every neighbour of a tile must
be yours, with no gaps and no board wall.

It essentially never fires. In measured self-play, 91% of tiles end up touching
one of their own owner's tiles, and that alone makes them permanently immune.
Captures per game under strict: **0.00**. It is kept for comparison, not for
play.

### The threshold

Ten was chosen by comparing rules in the simulator, with normal playing normal
over 400 games each:

| slots needed | conversions per game | |
| --- | --- | --- |
| 9 | 5.6 | the second player wins too often |
| **10** | 4.1 | close to even |
| 11 | 2.2 | the rule before; the first player wins too often |

You can try another with `?share=0.75` in the URL, or test it in the Sandbox's
*Share* field. The share is a fraction of the 14 slots, rounded up: 0.7 means
10. [SCORING-OPTIONS.md](SCORING-OPTIONS.md) has the full comparison.

---

## 5. Scoring and winning

| Quantity | How it is worked out |
| --- | --- |
| **Base score** | 10 points per tile you converted |
| **Conversion bonus** | +5% of your base score per conversion |
| **Final score** | base × (1 + 0.05 × conversions), rounded |
| **Tiles held** | tiles currently your colour — the tiebreak |

So conversions compound: two of them score 2 × 10 × 1.10 = 22, five score
5 × 10 × 1.25 = 62.

The game ends on two consecutive passes, or when nobody can move. The higher
**final score** wins. Equal scores are broken by **tiles held**, which is a
real measure under conversion, since taking a tile moves it from one column to
the other. If those are equal too, **the player who went second
wins**. Going first often means placing one more tile, and this makes up for it.

The screen says which of these is deciding the game: a line under the score
table during play, and the reason with the result at the end.

A game with no captures at all is therefore decided purely on tiles held —
which usually means on who got more tiles down before the board filled.

---

## 6. Reading the screen

Everything is on one screen, which never scrolls. The board is on the left, with
a line under it for hints and messages. On the right, the turn, the tile you are
holding, both scores and the tiles each side holds are always visible. Below
them are five tabs:

| Tab | What is in it |
| --- | --- |
| **Play** | rotate, flip, undo, pass and new game; tiles left; tiles close to converting |
| **Setup** | board size, who plays each seat, computer speed, capture rule |
| **Scoring** | the full score breakdown and how conversion works |
| **Sandbox** | computer-against-computer batches (section 9) |
| **Help** | a short version of the rules, and the licence |

The board stays in view whichever tab is open. In a small window a long tab
scrolls inside itself.

**The board.** Each turn opens with your tile outlined on a legal spot beside the
last tile placed, turned if necessary so that it fits there. It never switches
hand to do so. If nothing in that hand fits beside the last tile, the outline
appears at the nearest spot that does fit.

Move the mouse and the tile follows it, snapping to the nearest legal position in
your colour; when no legal position is within reach it floats free in grey. What
you see is what gets placed — clicking places the previewed tile, so there is
never a mismatch between preview and result.

**Whose tile.** Amber tiles are plain and Teal tiles are striped, so telling
them apart does not depend on colour. Left-handed tiles are paler.

**Tile numbers.** Every placed tile carries its number, so the final position
can be discussed and read back. Hovering a tile reports its owner, its hand,
and how many of the contacts needed to convert it the opponent has. (*Contacts*
is the on-screen word for the slots of §4. Every tile has 14.)

**Tiles under pressure** are outlined in red. An outlined tile is close to
changing sides, and shows a count such as *9/10*: the opponent has 9 of the 10
contacts needed. At the default share the outline is thin from 6 contacts and
thick from 9. The legend on the game screen follows the share you play with.

**The orientation readout** sits under the turn, beside the board. It draws the
tile you are holding at its true orientation and states:

- **Right-handed** / **Left-handed** — left-handed tiles are drawn in a paler
  fill with a heavy outline, on the board and in the readout alike
- the rotation in degrees, and **how many places this exact orientation fits**

That last number is the one to watch. "0 fits" means rotating or flipping is
required — not that the game is refusing a legal move.

**Close to converting** lists the five outlined tiles nearest to changing
hands, each with its number and its count of contacts. It counts only the attacker's
edges, so a tile that merely happens to be ringed by its own side never appears
there.

**Legal placements available** shows two numbers: how many placements exist in
the orientation you are holding, and how many exist in all orientations
together. If the first is 0 and the second is not, press <kbd>R</kbd>.

---

## 7. Controls

| Control | Effect |
| --- | --- |
| move the mouse | the held tile follows and snaps to the nearest legal spot |
| click | place the previewed tile; the second click of a double-click is ignored |
| tap (touchscreen) | aims at the tap and places there, with no hover needed first |
| <kbd>↑</kbd> <kbd>↓</kbd> <kbd>←</kbd> <kbd>→</kbd> | step the selection to the next legal placement that way |
| <kbd>Enter</kbd> or <kbd>Space</kbd> | place the selected tile |
| <kbd>R</kbd> | rotate 60°, **skipping orientations that fit nowhere** |
| <kbd>Shift</kbd>+<kbd>R</kbd> | rotate the other way |
| <kbd>F</kbd> | switch hand — refused, with a message, when that hand is empty |
| <kbd>U</kbd> | undo; against a computer this steps back over its reply too |
| <kbd>P</kbd> | pass |
| *Pass* | pass the turn |
| *New game* | restart at the current settings |

While a button, menu or number field has focus, the keys work that control and not
the board. Using a control with the mouse hands the keyboard straight back to the
board; from the keyboard, press <kbd>Esc</kbd>. <kbd>←</kbd> and <kbd>→</kbd>
move between tabs when a tab has focus.

### With a controller

Plug in a controller, or play on a Steam Deck, and the bindings below are live
immediately — there is nothing to configure. The readout swaps its
keyboard hints for button names as soon as a controller is seen.

| Button | Effect |
| --- | --- |
| left stick / d-pad | step the selection to the next legal placement that way |
| **A** | place |
| **X**, or **RB** | rotate 60°, skipping orientations that fit nowhere |
| **LB** | rotate the other way |
| **Y** | switch hand |
| **B** | undo |
| **Start** | pass |

A controller does not push a pointer around the board. It steps between the
legal placements themselves, so every press lands on a playable square and the
fiddly business of nudging a stick until a tile snaps never arises. Push a
direction and the selection moves to the nearest legal placement that way;
at the edge of the board it stays put rather than wrapping round to the far
side. Hold the direction to repeat.

Rotating or flipping replaces the whole set of legal placements, so the
selection re-acquires the nearest one rather than vanishing.

Button names follow the Xbox layout, which is what a Deck reports. On a
PlayStation pad, **A** is ✕, **B** is ○, **X** is □ and **Y** is △.

The arrows and <kbd>Enter</kbd> mean the game is playable with no pointer at
all. That matters beyond accessibility: a controller is not always delivered to
a game *as* a controller — on a Linux desktop Steam Input may be translating it
into keystrokes first — so the keyboard has to reach everything, or the game
becomes unplayable exactly where a controller was supposed to help.

Arrows step between legal placements rather than sliding a pointer, in the same
way the stick does, and with the same rule at the board's edge: the selection
stays put rather than wrapping round.

Two of the keys deserve a note, because both exist to stop the game *appearing*
to forbid legal moves:

- **R skips dead angles.** In a typical position roughly half of the twelve
  orientations fit nowhere. Cycling blindly through them looked like the board
  was full. R now always lands somewhere playable, and the readout shows the
  true rotation so the jump is visible rather than mysterious.
- **F refuses an empty hand.** There are only four left-handed tiles. Silently
  entering a hand you cannot place from reads exactly like a bug.

---

## 8. Playing the computer

Three strengths, set per seat:

| Level | What it does |
| --- | --- |
| **easy** | plays a legal move at random |
| **normal** | plays the best position after one move |
| **deep** | searches a ply further, weighing the opponent's best reply |

Measured at radius 4, **deep beats normal 83% of the time** (60 games). The *Speed* dropdown controls how long the computer pauses
before moving — instant, fast, normal, slow — purely for watchability.

The evaluation weighs, in descending order: captures available, pressure it can
apply, its own exposure, left-handed tiles spent, and raw board presence. Threat
terms are squared, so a tile at 90% matters much more than two at 45%.

---

## 9. Sandbox — running batches

Set both seats to an AI and press play to watch a single game. To gather data
instead, open the **Sandbox** tab.

Pick the two levels, the number of games, a seed, and any rule settings you want
to vary — radius, capture share, rule, conversion mode, bonus, and both
inventories. Tick *per-move data* to record every ply.

Batches run in a Web Worker, so the page stays responsive and **Stop** takes
effect immediately; a stopped run still reports and exports what it finished.
The panel shows a progress bar, elapsed time, an estimate once the first game
lands, and a running win tally. Expect roughly **3.9 s per game** for deep vs
normal at radius 4, and **0.9 s** for normal vs normal.

Results export three ways: **JSON** (setup, summary and every record), **CSV**
(one row per game), and **per-move CSV** (one row per ply, when collected).

Every run is reproducible: a game is fully determined by its setup and its seed,
so a surprising result can be replayed exactly.

The same harness runs on the command line:

```sh
npm run simulate -- --games 40 --a search --b greedy --radius 4
npm run simulate -- --sweep share=0.65,0.7,0.75,0.8 --games 30
npm run simulate -- --sweep mode=convert,remove --games 30 --out runs/
npm run simulate -- --games 20 --moves --out runs/
```

A sweep varies one setting and prints the runs side by side:

```
captureShare   win A   ± s.e.   conv  placed  margin  leads   on pts
0.65           50.0%    15.8%    4.0    31.0    29.8    0.0     8/10
0.75           37.5%    17.1%    2.0    30.9     9.0    0.0     6/10
0.85           44.4%    16.6%    1.0    31.7    11.0    0.0     7/10
```

The standard error is printed because at 20 games a 60% win rate is not
evidence of much.

---

## 10. Settings from the query string

For playtesting, the web app reads four parameters:

```
?right=27&left=4&radius=3&share=0.7
```

| Parameter | Range | Meaning |
| --- | --- | --- |
| `radius` | 1–6 | board size; the dropdown covers 2–4 |
| `share` | 0–1 | fraction of perimeter needed to capture |
| `right` | ≥ 0 | right-handed tiles per player |
| `left` | ≥ 0 | left-handed tiles per player |

`right` and `left` are read together: give either one and both are applied,
with the default filling in for whichever you omitted.

---

## 11. Tactics

**Attack from the outside in.** The board wall counts against you, so a tile
against the rim is *harder* to take than one in the open, not easier. The
juicy targets are tiles your opponent pushed into the middle.

**Reinforce, don't retreat.** Because only the attacker's edges count, adding
your own tile beside a threatened one directly reduces the fraction against it.
A defensive placement is a real move, not a wasted tempo.

**Watch for cascades.** Before placing, check what the tile you are about to
turn is itself touching. A conversion that lands next to two more tiles at 60%
can take all three.

**Hoard the left hand.** Four tiles, and they are the only way into the H
metatile — the only metatile that contains a reflected Hat. Even before
order-*n* scoring exists (§12), left-handed tiles open placements no right-handed
tile can reach, which matters most on a crowded board.

**Count the fits.** "0 fits in this orientation, 43 in all" is the single most
useful line on the screen. If you feel stuck, you are almost certainly holding
a dead angle.

**Passing is a move.** Two passes end the game. If you are ahead on tiles held
and the only placements available would expose you, ending it is a legitimate
win condition.

---

## 12. What is not built yet

The manual describes a complete, playable game, but the design goes further:

| Piece | State |
| --- | --- |
| Tier-1 legality (free kites + contact) | built |
| Objective 1 — encirclement, soft capture, conversion | built |
| Objective 2 — order-*n* structure scoring | **not built** |
| Tier-2/3 legality (tiling-consistent placement) | **not built** |
| The Spectre monotile | **not built** |
| Physical interactive tiles | **not started** |

Objective 2 — assembling a complete metatile (order 1), a supertile of
metatiles (order 2), and so on — is the half of the design that makes the
left-handed tiles score rather than merely enable. See
[ROADMAP.md](ROADMAP.md) Phase 2.

---

## 13. Licence

EinsteinTile is free for **noncommercial** use under the [PolyForm Noncommercial
1.0.0](https://polyformproject.org/licenses/noncommercial/1.0.0) licence; the
full terms are in [../LICENSE.md](../LICENSE.md).

Use it, change it, share it and build on it for personal projects, study,
research, teaching, hobby work, charities, schools and public institutions.
Selling it, or shipping it inside a commercial product or service, is not
covered. If you want it for something commercial, ask.

Passing the terms along is itself a condition of the licence to distribute, so
`LICENSE.md` travels inside the packaged builds and the notice appears in the
app's *Help* tab.

## 14. Further reading

| Document | Contents |
| --- | --- |
| [GEOMETRY.md](GEOMETRY.md) | the kite grid, exact ℤ[√3] coordinates, placements, adjacency, the substitution hierarchy |
| [GAME-DESIGN.md](GAME-DESIGN.md) | full rules, legality tiers, the handedness economy, capture measurements, variants |
| [ROADMAP.md](ROADMAP.md) | phased plan, architecture, benchmarks |
| [HARDWARE.md](HARDWARE.md) | the path to physical tiles |
| [../README.md](../README.md) | build, test, package, release |

A closing note on the geometry: the Hat in this program was never transcribed
from a paper. The code enumerates every eight-kite polyform, keeps those whose
outline matches the published edge signature, and applies the theorem that
defines the shape — it tiles the plane, and no tiling of it uses a single
handedness. Exactly one candidate survives, and the test suite re-runs that
derivation every time it is invoked. The tile you are playing with is the tile
the mathematics produces.
