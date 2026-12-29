# Verification and validation

**Verification** asks whether the software does what
[REQUIREMENTS.md](REQUIREMENTS.md) says. **Validation** asks whether that gives
people what [USER-NEEDS.md](USER-NEEDS.md) says they need. A game can pass
every test and still be unclear or unfair, so the two are planned separately.

**Status:** draft for review. Baseline: commit `c026519`, release v1.5.1.

## 1. Where things stand

- All 71 automated tests pass (Node 22.24, 2026-12-28).
- The geometry and the core rules are well covered. The playing interface, the
  sandbox panel, the local server and the release scripts have no automated
  tests. Only the controller mapping does.
- The most important result is about the game, not the code. **The first player
  wins about 63% of decided games between equal normal opponents and 74% of deep
  ones.** In v1.5.1, deep against deep also replays one identical game. Many wins
  come down to who placed one more tile, which matches the playtest complaint.

## 2. Verification strategy

| Level | What it covers | Method | When |
| --- | --- | --- | --- |
| 1. Unit and property | Geometry, rules, opponent, statistics | `npm test`. Prefer properties checked over many seeded positions, and compare fast code with a naive version | Every pull request |
| 2. Browser | Input, preview, settings, end of game, layout | Playwright against `npm run serve`, at 1280×800 and one larger size. **New** | Every pull request |
| 3. Package | Builds, file names, licence, start-up | Existing `--dir` build, plus starting the Linux build and placing one tile. **Start-up check is new** | Every pull request; full on release |
| 4. Simulation | Balance and opponent strength | Seeded batches with stated sample sizes | When a rule or the opponent changes |
| 5. Hands-on | Steam Deck, Windows installer, a real controller | Checklist in section 5 | Before each release that touches them |

Working rules:

1. A requirement counts as verified only when a named check covers it.
2. A defect gets a failing test first, then the fix.
3. Tests that involve chance use fixed seeds. A failure must be repeatable.
4. A rule change updates the manual, the specification and the test together.

## 3. Verification checks

**Existing** checks are in the repository now. **New** ones are to be written.

| Check | Requirements | Pass criterion | State |
| --- | --- | --- | --- |
| V-01 Geometry | GEO-01…05 | `hat.test.ts` passes, including the full derivation. GEO-01 by code inspection | Existing |
| V-02 Legal moves | RUL-01…04 | `legality.test.ts` and `game.test.ts` pass. New: kite counts for radius 1–6 equal the formula | Existing, extend |
| V-03 End of game | RUL-05, RUL-11, RUL-12 | Hand-built positions for a win on points, a win on tiles held, a level game won by the second player, a draw when that option is on, and a dead position. Passing after the end is refused | New |
| V-04 Capture boundary | RUL-06, RUL-15 | A tile with 10 of 14 slots held survives a threshold of 11 and falls at 10, and likewise for each threshold from 1 to 14 | New |
| V-05 Capture behaviour | RUL-07…10 | `capture.test.ts` passes | Existing |
| V-06 Settings | RUL-13, RUL-14 | Each out-of-range value is refused with a reason. Defaults match the specification table | New |
| V-07 Opponent | AI-01, AI-02, AI-04 | `player.test.ts` passes. New: a position with a capture available, in which normal and deep both take it | Existing, extend |
| V-08 Opponent strength | AI-03 | At radius 4 over 100 games per pairing, the stronger level's win rate is above 50% by at least two standard errors | New, simulation |
| V-09 Opponent variety | AI-05, SIM-07 | Ten seeds of deep against deep give at least nine distinct games. The report states the count | New |
| V-10 Preview | UI-01…04 | Placed cells equal previewed cells. At turn start the preview overlaps no tile. Rotate and flip behave at dead angles and with an empty hand | New, browser |
| V-11 Undo and input | UI-05…08 | A full game is completed by keyboard alone, by touch alone and by a simulated controller. Keys in a focused field and right-clicks place nothing | New, browser. `gamepad.test.ts` exists |
| V-12 Settings on screen | UI-09, UI-10 | With `?radius=3`, choosing *small* gives 114 kites. After five quick new games, the computer still plays at the chosen speed | New, browser |
| V-13 Explanations | UI-11, UI-12 | Each kind of ending shows its reason. The outline's legend and slot counts are present | New, browser |
| V-14 Layout | UI-13…15 | No page scrolling at 1280×800 on any tab during play. Owners are distinguishable in a greyscale screenshot | New, browser |
| V-15 Responsiveness | AI-06, SIM-06 | No frame gap over 100 ms at radius 4 while deep thinks or a batch runs. Stopping keeps finished games | New, browser |
| V-16 Simulation | SIM-01…05, SIM-08 | `sim.test.ts` passes. SIM-01 by inspection. New: across 60 consecutive games, the first random draw is spread evenly from any starting seed, and successive draws show no fixed step | Existing, extend |
| V-17 Local server | DST-02, DST-07 | Only `127.0.0.1` is contacted. A malformed address gets 400 and the next request succeeds. Paths outside the app are refused | New |
| V-18 Packaging | DST-01, DST-03, DST-04, DST-05 | Four files with the right version. Licence inside each. The Linux build starts and accepts a move. The workflow refuses a used tag | Existing in part |
| V-19 Process | DST-06, DST-08, QUA-01…03 | Push triggers include the default branch. Documented commands run. No runtime dependencies. Documents reviewed against section 7 | New, inspection |
| V-20 Balance | RUL-16, RUL-17, RUL-21 | See section 4.2 | New, simulation |

RUL-18 to RUL-20 get checks when they are designed. RUL-20 should be tested
against generated tilings whose structure is already known.

## 4. Validation strategy

### 4.1 With people

These need real players. Simulation cannot replace them. The pass marks are
proposals.

| Session | Needs | Who and how | Pass mark |
| --- | --- | --- | --- |
| A. First game | UN-01, UN-02 | 5 people new to the game, no coaching, thinking aloud | 4 of 5 place a tile within 2 minutes and finish a game |
| B. Explain the result | UN-03 | Same people. After each game, ask who won, why, and what the red outline means | 4 of 5 answer all three correctly |
| C. Worth playing | UN-04, UN-05 | 3 or more people play 5 games each against levels they choose | Most ask for or agree to another game, and can name a decision that mattered |
| D. Every input | UN-06, UN-08 | One full game each by mouse, touch, keyboard and controller | No action unreachable, no accidental placement |
| E. Handheld | UN-07, UN-09 | One full game on a real Steam Deck in Gaming Mode, from the released AppImage | No setup beyond adding it to Steam, no scrolling to play |
| F. Designer's question | UN-10 | Answer one real balance question using only the sandbox and its export | The answer is reached, and a second run reproduces it |

Record for each session: the version, date, device, what happened and which pass
marks were met. Keep a problem even if the player worked around it.

UN-11 to UN-13 are validated by the verification evidence and by inspecting a
released package. UN-14 to UN-16 should be tried as paper or sandbox prototypes
**before** they are built, because the open question is whether they are fun.

### 4.2 Balance by simulation

| Question | Method | Pass mark |
| --- | --- | --- |
| Is either seat favoured? | 400 decided games, normal against normal, default settings, distinct seeds. Repeat for deep once F-02 is fixed | First-seat win rate between 45% and 55% |
| Do conversions matter? | The same games | At least 90% contain a conversion |
| Did a rule change help? | At least 200 decided games per setting, same seeds | Difference larger than two standard errors |

With 200 decided games the standard error is about 3.5 points, enough to detect
a 60:40 imbalance about four times in five. With 20 games it is about 11 points,
which settles very little.

Check that games are distinct before trusting any standard error. Until F-20 is
fixed, also repeat the batch from at least two starting seeds.

A rule chosen from several must be confirmed on new seeds, because the best of
many options tends to look a little better than it is.

A first-move strategy must pass the seat test at both normal and deep, and must
not push conversions below their target. If it asks a player to choose, as a
swap rule does, the computer must choose sensibly too, or the test says nothing
about real play. Session C then checks that people understand it and find it
fair.

## 5. Release checklist

A release is ready when:

- [ ] all automated checks pass on the commit being released
- [ ] no open finding is rated **High**
- [ ] any rule or opponent change has a balance result attached
- [ ] the Windows installer and portable build have been opened and a move made
- [ ] the AppImage has been opened on a Steam Deck, or the notes say it was not
- [ ] the manual matches the build

## 6. Traceability

Every need, the requirements that serve it, and how each side is checked.

| Need | Requirements | Verified by | Validated by |
| --- | --- | --- | --- |
| UN-01 | RUL-01, RUL-05, UI-09, QUA-03 | V-02, V-03, V-12, V-19 | A |
| UN-02 | RUL-02, RUL-03, AI-06, UI-01…04, UI-15 | V-02, V-10, V-14, V-15 | A |
| UN-03 | RUL-10, RUL-11, RUL-15, UI-11, UI-12 | V-03, V-04, V-05, V-13 | B |
| UN-04 | RUL-04, RUL-06…08, RUL-11, RUL-16, RUL-17, RUL-21 | V-02…05, V-20 | C, balance |
| UN-05 | AI-01, AI-03, AI-05, UI-10 | V-07, V-08, V-09, V-12 | C |
| UN-06 | UI-06, UI-07 | V-11 | D |
| UN-07 | DST-01…03, DST-07 | V-17, V-18 | E |
| UN-08 | UI-05, UI-07, UI-08 | V-11 | D |
| UN-09 | UI-13, UI-14, DST-03 | V-14, V-18 | E |
| UN-10 | RUL-09, RUL-13…15, AI-04, AI-05, SIM-01…08, QUA-02 | V-04…07, V-09, V-15, V-16, V-19 | F |
| UN-11 | GEO-01…05, RUL-03, RUL-12, AI-02, QUA-02 | V-01…03, V-07, V-19 | Verification evidence |
| UN-12 | RUL-14, DST-05, DST-06, DST-08, QUA-01, QUA-03 | V-06, V-18, V-19 | Release checklist |
| UN-13 | DST-04 | V-18 | Package inspection |
| UN-14 | RUL-18…20 | When designed | Prototype |
| UN-15, UN-16 | None yet | When designed | Prototype |
| UN-17 | Deferred | — | — |

## 7. Findings from this review

Found by reading the code, then confirmed by running it unless marked
*(read)*. Apart from one
document correction noted under F-19, nothing was fixed as part of the review.

| ID | Severity | Finding | Evidence |
| --- | --- | --- | --- |
| F-01 | **High** | The first player has a large advantage. | Share of decided games: 63% ± 3 at normal (400 games) and 74% ± 5 at deep once F-02 was fixed (100 games). From PR 24. This review first measured 70% ± 4 over 120 normal games; F-20 explains part of the difference. |
| F-02 | **High** | Deep has no randomness, so deep against deep repeats one game whatever the seed. A batch reports it as many, with a misleading standard error. That game has no conversions at radius 4, and the first player wins it. | Four seeds gave one distinct game at radius 2 and at radius 3. At radius 4, 11 of 11 games ended the same way with no conversions. |
| F-03 | Medium | The capture share moves in steps of one slot in 14. 0.65 and 0.70 are the same rule, and so are 0.80 and 0.85, so sweeps between them compare noise. | Section 3.3 of the specification, computed from the engine. |
| F-04 | Medium | After a placement the next player's preview sits on top of the tile just placed. | Browser: grey preview overlapping the new tile. Playtest item P1. |
| F-05 | **High** | Board keys act while a control has focus. Enter in a sandbox field, or on *New game*, places a tile instead. Arrow keys do not work in number fields or menus. | Browser: Enter in *Games* placed a tile; Enter on *New game* placed a tile and did not start a game. |
| F-06 | Medium | A right-click places a tile. | Browser. |
| F-07 | Medium | If the address contains `radius`, the *Board* menu does nothing and shows the wrong size. | Browser: `?radius=3` showed *large*; choosing *small* left 222 kites. |
| F-08 | Low | Passing after the game has ended still changes the state. The app guards against it; the engine does not. | Engine script. |
| F-09 | Medium | Invalid settings are accepted. A sandbox batch with radius 0 and share 0 reports a normal-looking draw. | Engine script and browser. |
| F-10 | Medium | The engine defaults to strict capture; the documents say soft. Code using the defaults gets a game in which captures almost never happen. | `DEFAULT_CONFIG` in `packages/rules/src/game.ts`. |
| F-11 | Low | The page freezes briefly while deep thinks. | Longest frame gap 205 ms at radius 4 and 608 ms at radius 6 on the review machine. |
| F-12 | Medium | *New game* during a computer move leaves the old timer running. With two computer players, each press adds another chain of moves. | Browser, slow speed: 5 moves in 4 s before, 24 after three presses. |
| F-13 | **High** | The screen never says why a player won, and never explains the red outline. | Code and browser. Playtest item P2. Deep against normal: 4 of 18 games were decided with no conversions at all. |
| F-14 | Medium | The page is taller than a 1280×800 screen. | Browser: 1037 px with the sandbox closed, 1510 px with it open. Playtest items P3 and P4. |
| F-15 | Medium | Ownership is shown by colour alone. | Style sheet *(read)*. |
| F-16 | Medium | Tests do not run on pushes to the default branch. The workflow watches `main`, but the default is `claude/master`. Pull requests are covered. | `desktop-build.yml` and the repository settings. |
| F-17 | Medium | One malformed address stops the local server. It only listens on the same machine. | `curl http://127.0.0.1:5173/%` ended the process. |
| F-18 | Low | The README's `npm run dist:linux` does not exist at the repository root. | "Missing script". |
| F-19 | Low | Documents disagree with the build or each other. See below. | Comparison. |
| F-20 | Medium | The simulator samples openings unevenly in small batches, so results depend on the starting seed more than the standard error suggests. | 60 games of the same rule gave the first seat 72% from seed 100003 and 49% from seed 1. Found in the PR 24 work. Each game's seed moves the generator's first value by a constant 0.069. |

Details for F-19:

- README and MANUAL §2 say 53 tests. There are 71.
- MANUAL §4's threshold table mixes two rules. Its 0.55 figure (30.8) comes from
  the older removal mode, and its 0.75 figure (2.6) from conversion mode. A
  like-for-like run in conversion mode gave about 7.2, 2.1 and 0.3 captures per
  game at 0.55, 0.75 and 0.90 (normal against normal, 20 games each).
- MANUAL §6 says the red outline starts when an attacker holds 55% of the
  perimeter. It starts at 6 of 14 slots, or 43%. The heavy outline starts at 9
  of 14, or 64%, not 85%.
- GAME-DESIGN §2 forbade passing with a move available. The manual and the code
  allow it. *Corrected with this document, after Seth's decision.*
- GAME-DESIGN §4 says corner contact counts a little. It counts for nothing.
- ROADMAP names `windows-build.yml`; the file is `desktop-build.yml`.
- The comment above `resolveCaptures` still describes strict removal.

Two existing tests are weaker than their names. "An available capture is taken"
never asks the opponent to make a capture, and "capture fires exactly at the
configured share" only checks that a lower share captures more. V-04 and V-07
close those gaps.

### Progress on fixes

As of 2026-12-29. The findings above and the requirement statuses describe
v1.5.1. They change when a fix is merged, not when it is written.

| Findings | State | Evidence |
| --- | --- | --- |
| F-04, F-05, F-14 | Fixed in PR 20, merged | Re-run in a browser on PR 23, which includes PR 20: no overlap, Enter on *New game* places nothing, page height 800 px at 1280×800 |
| F-06, F-07, F-12, F-17 | Fixed in PR 23, not merged | The review's own checks re-run on PR 23: right-click places nothing, *small* gives 114 kites, 6 moves in 4 s after three presses of *New game*, malformed address answered with 400 |
| F-08, F-09, F-10 | Fixed in PR 23, not merged | New automated tests; all 84 pass |
| F-11, F-15, F-16, F-18, F-19 | Fixed in PR 23, not merged | Reported by that pull request; not re-run here. The manual's red-outline text is left to the scoring work |
| F-02, F-13 | Fixed in PR 24, not merged | Reported by that pull request: every game in every batch was distinct, and the screen gives the reason for a win. Not re-run here. At deep, 76% of games have a conversion under the new rule, short of RUL-17's 90% |
| F-01 | Fixed in PR 24 by the rule Seth chose, not merged | Checked by that thread on new seeds, before and after. Normal: 60% ± 2 to 47% ± 2 (600 games). Deep: 80% ± 3 to 53% ± 3 (240 games), inside the target but not proven below 55%. Not re-run here |
| F-20 | Fixed in PR 24, not merged | The simulator uses a better generator, with a test for SIM-08. Results from v1.5.1 seeds, including the 120-game figure in F-01, will not replay afterwards |
| F-03 | Open | — |

The browser checks behind V-10 to V-12, V-14 and V-15 were run by script but
are not in the repository, so those checks remain to be written. The two weak
capture tests are also unchanged.

### Not checked in this review

The Windows builds, the packaged Linux app, a Steam Deck, a physical controller
and a physical touchscreen. A simulated tap did place a tile correctly.
