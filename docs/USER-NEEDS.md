# User needs

What people need from EinsteinTile, in their terms. This is the top of the
chain: [REQUIREMENTS.md](REQUIREMENTS.md) turns each need into testable
statements, [SPECIFICATION.md](SPECIFICATION.md) says how the software meets
them, and [VERIFICATION-AND-VALIDATION.md](VERIFICATION-AND-VALIDATION.md) says
how we find out whether it does.

**Status:** draft for review. Baseline: commit `c026519`, release v1.5.1.

## 1. Intended use

EinsteinTile is a two-player abstract strategy game played with the Hat, the
aperiodic monotile. It is played on a computer against another person at the
same screen or against the computer. It is also a test bench: its simulator is
how the designer decides whether a rule change made the game better.

It is a noncommercial hobby and educational project. It makes no safety,
medical or financial claims, holds no personal data and needs no account.

## 2. Users

| User | Situation | What matters most to them |
| --- | --- | --- |
| **New player** | Has never seen the Hat, wants to play within minutes | Knowing what to do and why they won or lost |
| **Regular player** | Knows the rules, plays the computer or a friend | Interesting decisions and a fair contest |
| **Handheld player** | Steam Deck, 1280×800, controller or touch | Everything reachable and visible without a mouse |
| **Designer** | Tunes rules and balance | Trustworthy, reproducible measurements |
| **Maintainer** | Changes, builds and releases the code | Knowing quickly whether something broke |

## 3. Needs

Sources: **D** = existing project documents, **P** = Seth's playtest feedback of
2026-12-28, **R** = this review. Status says whether today's build satisfies
the need.

| ID | The user needs to… | User | Source | Status |
| --- | --- | --- | --- | --- |
| UN-01 | start a game and learn the rules without reading the mathematics or the repository | New | D | Partly met |
| UN-02 | see where a tile can go, and trust that what is shown is what gets placed | All players | D, P1 | Partly met |
| UN-03 | understand the score, the warnings on the board, and why somebody won | All players | P2 | **Not met** |
| UN-04 | face meaningful choices, with captures that are achievable and no seat that wins by default | All players | D, P2 | **Not met** |
| UN-05 | play a computer opponent that suits their level and does not repeat itself | Players alone | D, R | Partly met |
| UN-06 | play entirely with whichever input they have: mouse, touch, keyboard or controller | All players | D | Partly met |
| UN-07 | run the game on Windows, Linux or a Steam Deck, offline, without developer tools | All players | D | Met in CI, not confirmed on a Deck |
| UN-08 | take back a mistake, and not trigger a move by accident | All players | D, R | Partly met |
| UN-09 | see the whole game on one screen, with setup, scoring and help one step away | All players, handheld especially | P3, P4 | Met since PR 20, not tried on a Deck |
| UN-10 | answer balance questions with data that can be reproduced and exported | Designer | D | Partly met |
| UN-11 | trust that the tile is the real Hat and that the rules are applied exactly | Players, designer | D | Met |
| UN-12 | change, build and release the game and learn quickly if something broke | Maintainer | D | Partly met |
| UN-13 | know the licence terms wherever they got their copy | Everyone | D | Met |
| UN-14 | score by building the tiling's own larger structures, not only by capturing | Regular | D | Planned |
| UN-15 | see their linked pieces evolve into new shapes as the game develops | All players | P5 | Proposed, needs design |
| UN-16 | play a solo version whose colours merge towards white as space and edge contact are used better | Players alone | P6 | Proposed, needs design |
| UN-17 | play with physical tiles that know their neighbours | All players | D | Deferred |

## 4. How the playtest feedback was read

| Feedback | Read as | Need |
| --- | --- | --- |
| P1. The next player's tile starts on top of the last piece | The preview should start outlined beside the last piece, at a legal spot | UN-02 |
| P2. Scoring is unclear and too hard; what is the red line; why does someone win with no conversions | Three things: explain the outline, state the reason for each win, and make conversions happen more often | UN-03, UN-04 |
| P3. Fit the suggestion popup inside the window. "Setup and scoring, etc should…" (cut off) | Messages stay inside the window, and setup and scoring fit there too. **The second half is an assumption.** | UN-09 |
| P4. Everything on one screen, tabbed | No page scrolling during play | UN-09 |
| P5. Piece and shape evolution of linked pieces | A new mechanic. Needs a design before it can have testable requirements | UN-15 |
| P6. Solo version merging to white | A new mode with the same caveat | UN-16 |

## 5. Not needed

Stated so that they are not assumed: online or networked play, accounts, more
than two players, mobile app stores, macOS builds, and commercial use.
