# Geometry: the mathematical substrate

Everything the game engine does — legality, adjacency, capture, structure
detection — should reduce to **exact integer combinatorics on a cell grid**. No
floating-point geometry predicates at runtime. This document records the facts
that make that possible, and the ones we still need to verify.

## 1. Verified facts

### The Hat

- The Hat is a **13-gon**: 6 edges of length √3, 6 edges of length 1, 1 edge of
  length 2. Equivalently a 14-gon with two adjacent collinear edges (6 × √3,
  8 × 1).
- It is a **polykite of 8 kites** drawn from the [3.4.6.4] Laves tiling
  (deltoidal trihexagonal tiling), in which each hexagon of a hex lattice is
  subdivided into **6 kites** by its centre, its vertices, and its edge midpoints.
- The Hat has **no symmetry**, so a placement has 6 rotations × 2 reflections =
  **12 distinct orientations** on the kite grid.
- **Every** tiling of the plane by Hats contains both handednesses. The reflected
  tiles occur at density exactly **1 in φ⁴ = 6.8541…**.

### The metatiles

Hats cluster into four metatiles, and those clusters substitute upward:

| Metatile | Shape | Hats | Reflected hats |
| --- | --- | --- | --- |
| **H** | irregular hexagon | 4 | **1** |
| **T** | equilateral triangle | 1 | 0 |
| **P** | parallelogram | 2 | 0 |
| **F** | pentagon | 2 | 0 |

A full H+T+P+F set is 9 hats containing exactly 1 reflected hat. The substitution
inflates area by **φ⁴** per level — the same constant as the reflected-tile
density, which is not a coincidence.

### The Spectre

- **Tile(1,1)** is the equilateral member of the Hat's continuum: a **14-gon with
  all edges equal**. It is *weakly chiral* — it tiles aperiodically under
  translation and rotation alone, with reflections forbidden.
- Replacing the straight edges with curves gives the **Spectre**, *strictly*
  chiral: its mirror image cannot participate at all.
- The aperiodicity proof uses **nine meta-tiles**: the substituted Mystic **Γ**
  plus eight collared substituted Hats **Δ Θ Λ Ξ Π Σ Φ Ψ**, all combinatorial
  hexagons meeting edge-to-edge, grouped as (Δ Γ Σ), (Λ Θ), (Π Ξ), Φ, Ψ.

**Equal edge lengths make the Spectre the right shape for physical tiles** — one
universal edge connector, one mating geometry, 14 identical positions. The Hat's
three different edge lengths would need three connector variants. See
[HARDWARE.md](HARDWARE.md).

## 2. The computational model

### Cells, not polygons

Represent a Hat placement as the **set of 8 kite cells it occupies**. A kite cell
is addressed as `(q, r, k)` — axial hex coordinate plus kite index 0–5.

This buys us:

| Operation | Implementation | Cost |
| --- | --- | --- |
| Overlap test | set intersection over 8 cells | O(8) |
| Adjacency | shared kite-edge between cell sets | O(8) with an edge index |
| Placement identity | canonical sorted cell tuple → hash | O(8) |
| Move generation | enumerate free-cell anchors × 12 orientations | bounded |
| Board state | hash map cell → tile id | exact, serializable |

No epsilon comparisons, no polygon clipping, fully deterministic, trivially
hashable for transposition tables in the AI, and directly serializable for replay
and for the physical-tile protocol.

### Exact coordinates for rendering

Rendering needs real vertices. Kite vertices sit at hex centres, hex vertices, and
edge midpoints, all of which live in the ring **ℤ[√3]** over a scaled triangular
basis. Store each vertex as an integer pair `(a, b)` meaning `a + b√3` per basis
direction, scale by a common factor (6 is sufficient to clear the thirds and
halves), and convert to float **only at the drawing boundary**. Transforms
(rotate by 60°, reflect, translate) are then exact integer matrix operations.

### Spectre coordinates

The Spectre does not sit on a comparably convenient integer lattice. Plan to
handle it in a separate module using either exact algebraic coordinates or
combinatorial (neighbour-graph) coordinates. This is deliberately deferred behind
the Hat implementation — see ROADMAP Phase 6.

### Reconstruction from adjacency alone

Because each tile's outline and edge indexing are known, a **single** adjacency
fact — "my edge *i* meets their edge *j*, and we have handedness *h*" — pins down
the complete relative transform between two tiles. Therefore the neighbour graph
plus edge indices determines every tile's position up to one global transform:
anchor any tile, breadth-first search the graph, compose transforms.

This is the bridge to physical tiles. Tiles that can only sense *who is on which
edge* are enough to reconstruct the whole board. It also gives free error
detection: if two BFS paths to the same tile disagree, someone is misplaced.
Implement and test this in software first, where ground truth is available.

## 3. Open verification tasks (Phase 0)

These need confirmation against primary sources before they are baked into code.
Network access in the current environment is restricted, so this is a Phase 0
task, not something to guess at.

1. **Exact substitution rules** — the precise expansion of H, T, P, F into
   metatiles one level down, including relative placement and orientation. Needed
   for order-≥2 win detection. Source: Smith–Myers–Kaplan–Goodman-Strauss, and
   the `isohedral/hatviz` reference implementation.
2. **Substitution matrix and eigenvector** — gives the asymptotic ratio of
   H:T:P:F, which sets fair inventory sizes for the order-*n* objective.
3. **Neighbour-count distribution** — how many tiles surround a Hat in a real
   tiling (needed to know how hard encirclement is). Compute empirically from
   generated patches rather than looking it up.
4. **Spectre orientation set** — how many distinct orientations Spectre tiles take
   in a tiling, and whether the substitution introduces a rotation per level.
5. **Hat vertex coordinates** — exact values, differentially tested against a
   reference implementation's output.

## References

- Smith, Myers, Kaplan, Goodman-Strauss, *An aperiodic monotile* — https://arxiv.org/abs/2303.10798
- Smith, Myers, Kaplan, Goodman-Strauss, *A chiral aperiodic monotile* — https://arxiv.org/abs/2305.17743
- *Direct Construction of Aperiodic Tilings with the Hat Monotile* — https://arxiv.org/abs/2306.06512
- *On the long-range order of the Spectre tilings* — https://arxiv.org/pdf/2411.15503
- Kaplan, *Aperiodic monotiles* — https://isohedral.ca/aperiodic-monotiles/
- `isohedral/hatviz` reference implementation — https://github.com/isohedral/hatviz
- Tatham, *Combinatorial coordinates for the aperiodic Spectre tiling* — https://www.chiark.greenend.org.uk/~sgtatham/quasiblog/aperiodic-spectre/
