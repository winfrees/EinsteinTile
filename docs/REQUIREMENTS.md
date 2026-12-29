# Requirements

Testable statements of what EinsteinTile shall do. Each traces up to a need in
[USER-NEEDS.md](USER-NEEDS.md) and across to a check in
[VERIFICATION-AND-VALIDATION.md](VERIFICATION-AND-VALIDATION.md).

**Status:** draft for review. Statuses describe release v1.5.1 (commit
`c026519`) unless they name a later pull request.

## How to read the status column

| Status | Meaning |
| --- | --- |
| **Tested** | Met, and an automated test in the repository would fail if it broke |
| **Observed** | Met by inspection, measurement or a run of the app in this review, but nothing automated guards it |
| **Not met** | Today's build does something else. `F-nn` is the finding in the V&V document |
| **Proposed** | New, from playtest feedback or this review. Needs Seth's agreement |
| **Agreed** | New, and accepted by Seth |
| **Planned** | Already in the roadmap, not built |

IDs are permanent. A dropped requirement is marked withdrawn, never reused.

## 1. Geometry

| ID | Requirement | Need | Status |
| --- | --- | --- | --- |
| GEO-01 | Game logic shall use exact integer coordinates. Floating point shall be used only for drawing and for the capture threshold comparison. | UN-11 | Observed |
| GEO-02 | The tile shall be the Hat: eight kites with a 13-sided outline of six √3 edges, six unit edges and one edge of length 2. | UN-11 | Tested |
| GEO-03 | The tile definition shall be reproducible by derivation, with exactly one candidate surviving. | UN-11 | Tested |
| GEO-04 | There shall be 12 distinct orientations: 0–5 right-handed, 6–11 left-handed. | UN-11 | Tested |
| GEO-05 | Every kite shall have exactly four neighbours, and adjacency shall be symmetric. | UN-11 | Tested |

## 2. Rules

| ID | Requirement | Need | Status |
| --- | --- | --- | --- |
| RUL-01 | The board shall be every kite of the hexagons within a radius of 1 to 6. | UN-01 | Observed |
| RUL-02 | A placement shall be legal only if all eight kites are on the board and free and, after the opening move, it shares an edge with a placed tile. | UN-02 | Tested |
| RUL-03 | The list of legal placements shall be complete and contain nothing illegal. | UN-02, UN-11 | Tested |
| RUL-04 | Each player shall start with a configurable stock, 27 right and 4 left by default. Placing shall spend one of that hand, and an empty hand shall offer no moves. | UN-04 | Tested |
| RUL-05 | Players shall alternate. A player may pass on any turn. Two passes in a row, or a position where neither player can move, shall end the game. | UN-01 | Tested for two passes; dead position not asserted directly |
| RUL-06 | Under soft capture, a tile shall fall when the opponent holds at least the configured share of its 14 perimeter slots. Friendly tiles, empty slots and the board wall shall not count. | UN-04 | Tested in part: the exact boundary is not |
| RUL-07 | A player's own placement shall never raise the threat on, or lose, one of their own tiles. | UN-04 | Tested |
| RUL-08 | A captured tile shall change owner and stay in place. Captures shall cascade until nothing more falls, and shall always terminate. | UN-04 | Tested |
| RUL-09 | Strict capture and capture by removal shall remain available as options. | UN-10 | Tested |
| RUL-10 | The final score shall be 10 points per conversion × (1 + 0.05 × conversions), rounded. Both values shall be configurable. | UN-03 | Tested |
| RUL-11 | The higher final score shall win. Equal scores shall go to the player holding more tiles, and equality on both shall go to the player who moved second. An option shall allow a draw instead. | UN-03, UN-04 | Agreed for the last step; in v1.5.1 it is a draw. PR 24 changes it |
| RUL-12 | Illegal moves shall be rejected, and a finished game shall not change. | UN-11 | **Not met** for passing (F-08) |
| RUL-13 | Settings outside their valid range shall be rejected with a reason. | UN-10 | **Not met** (F-09) |
| RUL-14 | The engine's default settings shall be the documented defaults. | UN-10, UN-12 | **Not met** (F-10) |
| RUL-15 | The capture threshold shall be set and shown as a whole number of slots out of 14. The default shall be 10. | UN-03, UN-10 | Default agreed, 11 in v1.5.1; setting it in slots is proposed (F-03) |
| RUL-16 | Neither seat shall win more than 55% of decided games between equal opponents at default settings. | UN-04 | Agreed; **not met** in v1.5.1. With PR 24: met at normal (47% ± 2), inside the target but not proven at deep (53% ± 3) (F-01) |
| RUL-17 | At default settings, at least 90% of games between equal computer opponents, at every level, shall contain a conversion. | UN-04 | Agreed; **not met** at deep in v1.5.1 (about half) or with PR 24 (76%). Met at normal in both (F-02) |
| RUL-21 | The default rules shall include a way to offset the advantage of moving first. It shall be explained to players on screen and work both against a person and against the computer. | UN-04 | Agreed: the second player wins when points and tiles held are both level. **Not met** in v1.5.1, built in PR 24 (F-01) |
| RUL-18 | Tier 2 legality shall forbid placements that leave a gap no tile can fill. | UN-14 | Planned |
| RUL-19 | Tier 3 legality shall keep the patch extendable to a true Hat tiling. | UN-14 | Planned |
| RUL-20 | Completed metatiles and supertiles shall be recognised and scored by order and owner. | UN-14 | Planned |

## 3. Computer opponent

| ID | Requirement | Need | Status |
| --- | --- | --- | --- |
| AI-01 | There shall be three levels: easy, normal and deep. Each shall return only legal moves, and no move only when none exists. | UN-05 | Tested |
| AI-02 | Choosing a move shall not change the live game. | UN-11 | Tested |
| AI-03 | Normal shall beat easy, and deep shall beat normal, at radius 4 under default rules. | UN-05 | Tested for normal over easy (radius 3); deep over normal observed |
| AI-04 | Given the same position and random source, the choice shall be the same. | UN-10 | Tested |
| AI-05 | Deep shall not play the same game every time it meets the same opening. | UN-05, UN-10 | Proposed; currently **not met** (F-02) |
| AI-06 | The computer's thinking shall not freeze the page for more than 100 ms. | UN-02 | Proposed; currently **not met** (F-11) |

## 4. Playing interface

| ID | Requirement | Need | Status |
| --- | --- | --- | --- |
| UI-01 | The preview shall snap to the nearest legal placement in range, and placing shall place exactly what is previewed. | UN-02 | Observed |
| UI-02 | When a turn starts, the preview shall appear outlined at a legal placement next to the last tile, never on top of a placed tile. | UN-02 | Agreed; met since PR 20 (F-04) |
| UI-03 | Rotate shall skip orientations that fit nowhere. Flip shall be refused with a message when that hand is empty. | UN-02 | Observed for flip; skipping by inspection |
| UI-04 | The hand, rotation and number of places the tile fits shall always be visible. | UN-02 | Observed |
| UI-05 | Undo shall return to the previous position in which a person was to move. | UN-08 | Observed |
| UI-06 | Aim, place, rotate, flip, undo and pass shall each be reachable from mouse or touch with on-screen buttons, from the keyboard, and from a standard controller. | UN-06 | Controller mapping tested; rest observed in part |
| UI-07 | Keys pressed while a form control or button has focus shall operate that control and nothing else. | UN-06, UN-08 | Met since PR 20 (F-05) |
| UI-08 | Only the primary mouse button, a tap, or a place command shall place a tile. | UN-08 | **Not met** (F-06) |
| UI-09 | Changing a setting on screen shall take effect, and controls shall show the settings in force, however the game was opened. | UN-01 | **Not met** (F-07) |
| UI-10 | At most one computer move shall be pending at any time. | UN-05 | **Not met** (F-12) |
| UI-11 | At the end of a game the screen shall state the winner and the reason: conversion points, or tiles held when points are equal. | UN-03 | Proposed; currently **not met** (F-13) |
| UI-12 | The red outline shall be explained on the game screen, with the slots held and slots needed for a tile. | UN-03 | Proposed; currently **not met** (F-13) |
| UI-13 | At 1280×800, the board, turn, score and messages shall all be visible without scrolling the page. | UN-09 | Agreed; met since PR 20 (F-14) |
| UI-14 | Play, setup, scoring, sandbox and help shall be reachable as tabs on one screen. | UN-09 | Agreed; met since PR 20 |
| UI-15 | Tile ownership shall be readable without relying on colour alone. | UN-02 | Proposed; currently **not met** (F-15) |

## 5. Simulation

| ID | Requirement | Need | Status |
| --- | --- | --- | --- |
| SIM-01 | The app and the command line shall run batches through the same engine and runner. | UN-10 | Observed |
| SIM-02 | A game shall be fully determined by its setup and seed. | UN-10 | Tested |
| SIM-03 | Contestants shall swap seats on alternate games by default, and results shall be reported by contestant and by seat. | UN-10 | Tested |
| SIM-04 | Reports shall give the win rate with its standard error, and the mean, median, range and spread of each measure. | UN-10 | Tested in part |
| SIM-05 | Results shall export as JSON, one CSV row per game and, on request, one CSV row per move. | UN-10 | Tested |
| SIM-06 | A batch in the app shall not block the page, and stopping it shall keep the finished games. | UN-10 | Observed |
| SIM-07 | A report shall say how many distinct games it contains, and shall not print a standard error for repeated ones. | UN-10 | Proposed; currently **not met** (F-02) |
| SIM-08 | Openings shall be sampled evenly even in small batches, so that a batch's result does not depend on its starting seed beyond ordinary chance. | UN-10 | Proposed; currently **not met** (F-20) |

## 6. Distribution and quality

| ID | Requirement | Need | Status |
| --- | --- | --- | --- |
| DST-01 | Each release shall provide a Windows installer, a portable Windows build, a Linux AppImage and a Linux archive, named with the release version. | UN-07 | Observed (v1.5.1) |
| DST-02 | The game shall run offline, and its server shall listen only on the local machine. | UN-07 | Observed for the web build |
| DST-03 | The desktop window shall open no larger than the display's work area. | UN-07, UN-09 | Observed by inspection; not on a Deck |
| DST-04 | Every package shall contain the licence, and the app shall show the licence notice. | UN-13 | Observed by inspection |
| DST-05 | A release shall be refused if its version tag already exists. | UN-12 | Observed by inspection |
| DST-06 | The full test suite shall run on every pull request, on every push to the default branch, and before any release is packaged. | UN-12 | **Not met** for default-branch pushes (F-16) |
| DST-07 | A malformed request shall not stop the local server. | UN-07 | **Not met** (F-17) |
| DST-08 | Every build command in the documentation shall work as written. | UN-12 | **Not met** (F-18) |
| QUA-01 | The core packages shall have no runtime dependencies. | UN-12 | Observed |
| QUA-02 | The rules engine shall do no input or output and use no clock or randomness of its own. | UN-10, UN-11 | Observed |
| QUA-03 | Documents shall agree with the software and with each other. | UN-01, UN-12 | **Not met** (F-19) |

## 7. Needs without requirements yet

UN-15 (shape evolution) and UN-16 (solo mode) need a design first. "Evolves",
"linked", "merges to white" and "best solution" have to become rules before
anything can be tested. UN-17 (physical tiles) stays deferred; see
[HARDWARE.md](HARDWARE.md).

## 8. Decisions

Agreed by Seth on 2026-12-28:

1. **Passing is allowed on any turn**, even with a move available (RUL-05).
2. **The balance targets stand:** no seat above 55% of decided games (RUL-16),
   and conversions in at least 90% of games (RUL-17).
3. **Easier scoring is chosen by comparison.** Deep is fixed first. Then fewer
   slots to convert, points for tiles held, and a different tiebreak are
   compared in the simulator.
4. **The game needs a way to even out who goes first** (RUL-21).

5. **A tile converts at 10 of 14 slots, and the second player wins when points
   and tiles held are both level.** Chosen from the comparison in
   `docs/SCORING-OPTIONS.md` (PR 24).

Still open: RUL-17 at deep. No setting tested reached 90%, down to 8 slots
(89%), so it needs either a further rule change or a lower target for deep.
