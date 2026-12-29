# EinsteinTile

A two-player abstract strategy game played on the aperiodic monotile — the **Hat**
and the **Spectre** — with a digital implementation first and interactive physical
"intelligent" tiles second.

## The idea in one paragraph

Players alternately place tiles onto a shared, growing patch. Tiles come in two
handednesses (left / right), and each player holds an asymmetric inventory: `n`
of one hand and `k` of the other. Two ways to score:

1. **Encirclement** — completely surround an opponent's tile so that every one of
   its edges touches a tile you own.
2. **Order-*n* structure** — assemble a complete unit of the tiling's own
   hierarchy: a metatile (order 1), a supertile of metatiles (order 2), and so on.

The mathematics does the game design for us. Hat tilings *must* contain reflected
tiles, at a density of exactly 1 in φ⁴ ≈ 6.854, and the only metatile that
contains a reflected hat is **H**. So the scarce off-hand tiles in your inventory
are precisely the ones that gate the highest-value structures. Scarcity, tension,
and the win condition all fall out of the tiling theorem rather than being bolted
on.

## Documents

| Doc | What's in it |
| --- | --- |
| [docs/MANUAL.md](docs/MANUAL.md) | **Player's manual** — setup, turns, capture, scoring, controls, the sandbox, tactics. Start here to actually play. |
| [docs/GEOMETRY.md](docs/GEOMETRY.md) | The mathematical substrate: kite grid, exact coordinates, placements, adjacency, the substitution hierarchy. Verified facts and open verification tasks. |
| [docs/GAME-DESIGN.md](docs/GAME-DESIGN.md) | Rules: turn structure, legality tiers, the two win conditions, the handedness economy, variants. |
| [docs/SOLO-MODE.md](docs/SOLO-MODE.md) | Design sketch for a one-player version, with a playable page: hues merge to white as the shape gets better. |
| [docs/ROADMAP.md](docs/ROADMAP.md) | Phased implementation plan, architecture, deliverables, risks. |
| [docs/HARDWARE.md](docs/HARDWARE.md) | The path from software to physical interactive tiles. |
| [docs/EVOLUTION.md](docs/EVOLUTION.md) | Design proposal, not built: linked tiles fuse into Pairs and Crowns with more capturing strength. |
| [docs/USER-NEEDS.md](docs/USER-NEEDS.md) | Who the game is for and what they need from it. |
| [docs/REQUIREMENTS.md](docs/REQUIREMENTS.md) | Testable requirements, each traced to a need, with current status. |
| [docs/SPECIFICATION.md](docs/SPECIFICATION.md) | How the software meets the requirements, and the changes still needed. |
| [docs/VERIFICATION-AND-VALIDATION.md](docs/VERIFICATION-AND-VALIDATION.md) | Test and playtest strategy, traceability, and known findings. |

## Running it

```sh
npm install          # typescript + @types/node, nothing else
npm test             # 53 tests, including a full re-derivation of the Hat
npm run serve        # http://localhost:5173/apps/web/index.html
```

Each turn opens with your tile outlined on a legal spot beside the last one
placed. Move the mouse and it follows, snapping to the nearest legal spot in your
colour and floating free in grey when none is in range. A readout beside the
board shows the same tile at its true orientation with the number of places it
fits, so handedness and rotation are readable without moving the mouse.
<kbd>R</kbd> rotates — skipping orientations that fit nowhere — and <kbd>F</kbd>
switches handedness, refusing when that hand is empty.

The game is one screen that never scrolls: the board, turn and scores are always
visible, with tabs for Play, Setup, Scoring, Sandbox and Help.

Inventory, board size and the capture threshold can be set from the query string
for playtesting, e.g. `?right=27&left=4&radius=3&share=0.7`.

## Desktop builds

`.github/workflows/desktop-build.yml` validates the desktop build for Windows
and Linux on every push and pull request, and produces binaries when you cut a
release.

| Platform | Targets |
| --- | --- |
| Windows x64 | NSIS installer, portable `.exe` |
| Linux x64 | AppImage, `tar.gz` |

The Linux target exists for the **Steam Deck** — see
[Steam Deck](#steam-deck) below.

### Actions storage

Workflow artifacts count against the account's Actions storage quota — 0.5 GB on
the free plan — while **GitHub Release assets do not**. An Electron installer is
around 85 MB, so uploading both targets on every push fills the quota in about
three runs. The workflow is arranged around that:

| Trigger | What it does | Actions storage |
| --- | --- | --- |
| pull request, push to `main` | packages with `--dir`, validating the config, icon and asar globs without building installers | **none** |
| release (version input or `v*` tag) | builds every target and publishes straight to the Release from the same job | **none** |
| dispatch with `keep_artifact` | builds and uploads them, expiring in 5 days | ~300 MB for 5 days |

The binaries are no longer handed between jobs through an artifact — that
hand-off was itself storing a full copy of each. Releases remain the way to get
a build you intend to keep.

To reclaim space already used, run the **Prune artifacts** workflow. It reports
what is stored and how old it is; untick `dry_run` to delete. It also runs weekly
so the quota does not creep back up.

### Cutting a release

Run the **Desktop build** workflow from the Actions tab and enter a version:

| Input | Effect |
| --- | --- |
| `version` | A version that has **not** been released yet, e.g. `1.4.0`, `1.4.0-rc.1`, or `v1.4.0`. Leave blank to build without releasing. |
| `prerelease` | Marks the GitHub Release as a pre-release. |
| `draft` | Creates the release as a draft. |

The version is stamped into every manifest *before* packaging, so the filenames
match the release; the workflow then creates tag `v<version>` at the built
commit and publishes a release carrying all four binaries:

```
EinsteinTile-Setup-1.4.0.exe            Windows installer
EinsteinTile-1.4.0-portable.exe         Windows, no install needed
EinsteinTile-1.4.0-x86_64.AppImage      Linux / Steam Deck, single file
EinsteinTile-1.4.0-linux-x64.tar.gz     Linux, unpacked
```

Both platform legs publish to the same tag. Whichever finishes first creates the
release and the other appends its files to it.

It refuses to run if the tag already exists, rather than silently replacing a
published release — and when it refuses it reports the latest released version
and suggests the next patch and minor, so you do not have to go and look. Check
[the releases page](https://github.com/winfrees/EinsteinTile/releases) for where
the numbering currently stands.

Pushing a `v*` tag directly also releases, using that tag as the version.

The desktop shell is Electron, kept in `apps/desktop` **outside** the root
install so that `npm install` at the root stays small — the core packages have
no runtime dependencies and that should remain true for anyone who only wants to
run the tests.

To build locally — Windows targets need Windows (or Wine), Linux targets need
Linux:

```sh
npm run dist:win      # NSIS installer + portable exe
npm run dist:linux    # AppImage + tar.gz
```

The app icon is not checked in. It is rendered at build time from the *derived*
Hat outline by `tools/make-icon.js`, which rasterises the polygon and writes PNG
and ICO by hand — so the icon can never drift from the shape the engine
actually uses.

## The manual

[docs/MANUAL.md](docs/MANUAL.md) is the player's manual. An illustrated edition
lives at `docs/manual.html`, rendered from `docs/manual.src.html` by:

```sh
npm run manual
```

Nothing on that page is drawn by hand. The masthead patch is a real packing from
`pack()`, the twelve orientation outlines come from `HAT_ORIENTATIONS`, and the
cascade figure is an actual position replayed from a seed — including the
perimeter counts quoted in its caption, so the prose and the picture cannot
disagree. If the derivation, the packer or the capture rule changes, the build
either follows or fails loudly.

Two tools reproduce the geometry from scratch:

```sh
npm run build && node build/tools/derive-hat.js    # enumerate + filter octakites
npm run build && node build/tools/confirm-hat.js   # identify and confirm the Hat
```

## Steam Deck

The Deck runs SteamOS, which has an **immutable root filesystem** — a package
manager is not a real option there, and anything you install the ordinary way is
liable to be wiped by the next system update. So the Linux target is an
**AppImage**: one executable file that carries its own runtime and can live in
your home directory, which does persist.

In **Desktop Mode**:

```sh
chmod +x EinsteinTile-*-x86_64.AppImage
./EinsteinTile-*-x86_64.AppImage
```

Then add it to your library with *Games → Add a Non-Steam Game → Browse*, and it
appears in Gaming Mode like anything else. Put the file somewhere permanent
first — Steam stores the path, so a shortcut to `~/Downloads` breaks the moment
you tidy up.

Details that matter on a Deck specifically:

| Thing | How it is handled |
| --- | --- |
| 1280×800 panel | The window is clamped to the display's work area, so it never opens taller than the screen. Gaming Mode runs it fullscreen regardless. |
| Touchscreen | A tap places a tile. The press position is read from the tap itself, so touch does not depend on a prior mouse-style hover. |
| Controls | In Gaming Mode, nothing to configure: the game reads the controller directly. The stick steps between legal placements, **A** places, **X**/**RB** rotate, **Y** flips hand, **B** undoes, **Start** passes. In **Desktop Mode** Steam Input turns the pad into a mouse and keyboard before any app sees it, so the buttons hit the desktop instead — play in Gaming Mode with a gamepad template, or bind the keys to the back grip buttons (D-pad → arrows, R4 → <kbd>Enter</kbd>, R5 → <kbd>R</kbd>, L4 → <kbd>F</kbd>, L5 → <kbd>U</kbd>, R1 → <kbd>P</kbd>) — the grips are never exposed to games as gamepad buttons, so keystrokes are the only route, and the keyboard reaches every action. The hint beside the board shows button names only when a controller is actually reaching the game. |
| FUSE | AppImages self-mount using FUSE. If yours refuses to start, run it as `./EinsteinTile-*.AppImage --appimage-extract-and-run`, or use the `tar.gz` instead. |
| Sandbox | The AppImage launches with `--no-sandbox`, which is electron-builder's default for this format and what lets it run from an unprivileged path. |

The AppImage is x86-64, which is what the Deck's Zen 2 APU is. It has not been
tested on Deck hardware — it was built and launched on x86-64 Linux at the
Deck's exact panel size, which is as far as this repo can verify on its own.

## Licence

**EinsteinTile is free for noncommercial use. Commercial use is not licensed.**

The terms are the [PolyForm Noncommercial
1.0.0](https://polyformproject.org/licenses/noncommercial/1.0.0) licence, in
full in [LICENSE.md](LICENSE.md). In short: use it, change it, share it, build
on it — for personal projects, study, research, teaching, hobby work, charities,
schools and public institutions. Selling it, or using it as part of a commercial
product or service, is not covered.

PolyForm's *Notices* section makes passing the terms along a condition of the
licence to distribute at all, so `LICENSE.md` ships inside the packaged builds
and the notice is shown in the app's Help tab. `tools/stage-desktop.js` puts
it there; the Windows installer shows it on its licence page.

If you want the software for something commercial, ask — this is a licence
choice, not a refusal.

## The Hat is derived, not copied

Outbound network was unavailable when this was written, so instead of
transcribing vertex coordinates on faith, the code **derives** the Hat: it
enumerates every free octakite on the kite grid, keeps those whose outline
matches the published edge signature (six √3, six unit, one double), and then
applies the theorem that defines the shape — it tiles the plane, and no tiling
uses a single handedness. Exactly one candidate survives, and
`packages/geometry/test/hat.test.ts` re-runs that derivation on every test run.

## Status

| Phase | State |
| --- | --- |
| 0 — Verify and specify | done, by derivation |
| 1 — Geometry core | done |
| 2 — Tiling and recognition (Objective 2) | next |
| 3 — Rules engine | done for Tier-1 legality and Objective 1 |
| 4 — Playable web app | done — hot-seat, verified in-browser |
| 5 — AI opponent | done — three strengths, benchmarked |
| 5b — Sandbox and simulation | done — batches, statistics, export |
| 6-9 — Spectre, hardware | not started |
| Windows + Linux packaging | done — CI workflow, Electron shell, generated icon, AppImage for the Steam Deck |

## Playing the computer

Pick an opponent for Teal in the *Setup* tab: *easy* plays at random, *normal* takes
the best position after one move, *deep* searches a ply further. Measured at
radius 4 with soft capture, *deep* beats *normal* 75% of the time and *easy*
100%. See [docs/ROADMAP.md](docs/ROADMAP.md) Phase 5.

```sh
npm run build && node build/tools/ai-arena.js 16 4 soft   # games, radius, rule
```

## Sandbox and simulation

Two AIs can play each other, both to watch and to gather data.

**In the app**: set both seats to an AI to watch a game play itself, with a
speed control. The *Sandbox* tab runs headless batches — pick the two levels,
the number of games and any rule settings, and it reports win rates with a
standard error, conversions, placements, score margins, lead changes and left-
tile usage. Results export as JSON, per-game CSV, or per-ply CSV.

Batches run in a worker, so the page stays responsive and Stop takes effect
immediately; a stopped run still reports and exports what it finished. Expect
roughly 3.9s per game for deep vs normal at radius 4, and 0.9s for normal vs
normal — the panel shows elapsed time and an estimate once the first game
lands.

**On the command line**, the same simulation package:

```sh
npm run simulate -- --games 40 --a search --b greedy --radius 4
npm run simulate -- --sweep share=0.65,0.7,0.75,0.8 --games 30
npm run simulate -- --sweep mode=convert,remove --games 30 --out runs/
npm run simulate -- --games 20 --moves --out runs/     # keep per-ply data
```

A sweep varies one setting and prints the runs side by side, which is the shape
most balance questions take:

```
captureShare   win A   ± s.e.   conv  placed  margin  leads   on pts
0.65           50.0%    15.8%    4.0    31.0    29.8    0.0     8/10
0.75           37.5%    17.1%    2.0    30.9     9.0    0.0     6/10
0.85           44.4%    16.6%    1.0    31.7    11.0    0.0     7/10
```

Every run is reproducible: a game is fully determined by its setup and seed, so
a surprising result can be replayed. `--out` writes JSON, CSV and the text
report; the standard error is printed because at 20 games a 60% win rate is not
evidence of much.

## A note on capture

The strict rule — every neighbouring tile must be yours — fires essentially
never: 91% of tiles end up touching one of their owner's own tiles, which makes
them permanently immune. Measured captures per game: **0.00**.

The default soft rule instead asks that an opponent hold three quarters of a
tile's perimeter, counting **only their own edges** towards it. The defender's
tiles, empty space and the board wall all count against the attacker, so
reinforcing your own threatened tile always helps and can never hand it over —
a property an earlier majority-plus-enclosure formulation got backwards, since
filling the last gap yourself completed the ring.

A captured tile **converts** rather than disappearing: it changes colour and
stays, so each capture is a two-tile swing, and conversions cascade into
neighbours. Each one also lifts the final total by 5%. Measured at radius 4,
conversion gives 2.6 captures per game against 11.1 under removal — rarer but
far weightier, since a turned tile immediately defends itself. Details, the
threshold sweep and the regression tests are in
[docs/GAME-DESIGN.md](docs/GAME-DESIGN.md) section 4.

What is **not** built yet: Tier-2/3 legality, order-*n* structure scoring
(Objective 2), and the Spectre. See [docs/ROADMAP.md](docs/ROADMAP.md).

## Layout

```
packages/geometry   exact kite-grid arithmetic, polyforms, the Hat
packages/tiling     placement enumeration, backtracking packer
packages/rules      game state, legality, capture, scoring
packages/ai         evaluation and the computer opponent
packages/sim        simulation harness, statistics, export
apps/web            hot-seat UI (SVG, no framework, no bundler)
apps/desktop        Electron shell for the Windows build (separate install)
tools/              derivation scripts, icon generator, static server
```
