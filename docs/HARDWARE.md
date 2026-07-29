# From software to intelligent tiles

The goal: physical tiles that know where they are, who their neighbours are, and
what the game state is — with light feedback for legal placements, capture
threats, and completed structures.

## Why the Spectre for hardware

The Hat has three different edge lengths (√3, 1, and one of length 2), which
would need three connector variants and three mating geometries. **Tile(1,1) /
the Spectre is equilateral** — 14 identical edges, one universal connector
design, one mating geometry, every edge interchangeable. For a physical build
this is decisive, and it is worth accepting the Spectre's harder coordinate maths
to get it.

Consequence: the physical game is most naturally the chirality-war variant
(GAME-DESIGN §7), since Spectre tilings are homochiral.

## The key enabling property

A tile only needs to answer one question: **"which of my edges is touching which
edge of which tile?"**

Because tile outline and edge indexing are known, one such fact pins the complete
relative transform between two tiles. Anchor one tile, BFS the neighbour graph,
and every tile's absolute position follows. Two BFS paths disagreeing is a
misplacement, reported for free.

So tiles never need absolute position sensing, and they never need to run the
rules. They report local adjacency; the hub reconstructs the board and runs the
same engine the digital game uses. Implement and test this reconstruction in
software (ROADMAP Phase 2) where ground truth exists, long before any hardware.

## Sensing options, cheapest first

### A. Vision (recommended MVP — Phase 8)

Passive laser-cut or printed tiles with a fiducial marker (ArUco/AprilTag) each;
overhead camera; pose detection feeds the hub. Zero electronics, zero power, zero
protocol. Enough to playtest the physical game and validate reconstruction
against reality. Feedback comes from a screen, or later a projector onto the
play surface.

### B. Sensing playmat

Passive tiles with NFC tags or coded magnets; the mat holds the readers. Cheap
per tile, cost concentrated in one object, no per-tile power or charging. Weak
point: the mat imposes a fixed play area, which sits awkwardly with an unbounded
aperiodic patch.

### C. Active tiles (Phase 9)

Each tile: MCU (nRF52840 or ESP32-C3), LiPo with Qi charging, RGB edge lighting,
optional IMU, BLE to the hub, and per-edge contacts.

Edge sensing candidates, in increasing order of cost and fidelity:

- **Pogo/magnetic pads on a 1-Wire-style bus.** Each tile pulses its ID and edge
  index; a neighbour hears it and learns `(myEdge, theirEdge, theirId)`. One
  wire pair per edge, multiplexed through a GPIO expander. Fewest parts.
- **Hall sensors + coded magnets.** Passive on one side, robust, no contact
  reliability problems; lower information rate.
- **NFC per edge.** Highest fidelity, 14 readers per tile — too expensive at this
  edge count.
- **IR emitter/detector per edge.** No contact needed, but crosstalk between
  adjacent edges is a real problem at these angles.

Recommendation: pogo-pad 1-Wire, validated on a **two-tile rig** before anything
is scaled up.

## Staging

1. **Two tiles.** Prove the edge protocol: mate them in every relative
   orientation and confirm the reported `(myEdge, theirEdge, theirId)` is always
   correct.
2. **Nine tiles.** One metatile set. Prove multi-hop reconstruction, latency, and
   error detection with a real neighbour graph.
3. **Full inventory.** Battery life, charging, hub throughput, and how it feels
   to actually play.

## Hardware-in-the-loop

`packages/protocol` defines a `TileTransport` interface with three
implementations: `VirtualTransport` (replays digital games as if they were
hardware), `SerialTransport`, and `BleTransport`. The rules engine is identical
across all three, so physical tiles are only an input device plus a display —
never a second implementation of the game. Any hardware bug is then, by
construction, isolated to the hardware.
