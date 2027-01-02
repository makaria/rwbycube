# Best-Move Solver (`src/engine/solver/`)

Self-contained **Kociemba Two-Phase** 3×3×3 solver in pure TypeScript (zero external dependencies, zero Three.js/React imports).

## Module Map

| File | Purpose |
| :--- | :--- |
| `facelets.ts` | Converts `CubeState` → 54-char `U R F D L B` facelet string (`cubeStateToFacelets`). |
| `kociemba.ts` | `CubieCube` coordinates, precomputed move/pruning tables, and Two-Phase IDA\* search. |
| `supercube.ts` | Picture-mode center-orientation solver (2,048-state Dijkstra + `simplifyMoves`). |
| `solverProtocol.ts` | Shared wire types (`SerializedCubie`, `SolverWorkerRequest`, `SolverWorkerResponse`), `serializeCubies`/`deserializeCubeState`, and typed `SolverCancelledError`. Zero `kociemba` value imports so main bundle stays lean. |
| `solverWorkerHandler.ts` | Pure `handleSolverRequest()` delegating `WARMUP` to `warmUpSolver()` and `SOLVE` directly to `solveCube()` (single source of truth shared by worker and tests). |
| `solver.worker.ts` | Thin Web Worker adapter forwarding messages to `handleSolverRequest()`. |
| `solverClient.ts` | Worker lifecycle client with `requestId` stale-reply guard, typed `SolverCancelledError`, and cancellation-safe lazy fallback. |
| `index.ts` | Public API: `solveCube()`, `getBestNextMove()`, `warmUpSolver()`. |
| `solver.test.ts` | Vitest suite verifying solved states, single moves, 20-move scrambles, and `M/E/S` normalization. |
| `solverClient.test.ts` | Vitest suite verifying Worker lifecycle, in-process real `handleSolverRequest` serialization + Supercube picture-mode solving, typed cancellation, and fallback cancellation race. |
| `supercube.test.ts` | Vitest suite verifying Picture-mode center alignment, bounded move counts, and `simplifyMoves`. |

---

## Why Kociemba's Two-Phase Algorithm?

A 3×3×3 cube has $4.3 \times 10^{19}$ reachable states—far too many to search directly. Kociemba splits solving into two smaller searches using an intermediate subgroup **$G_1 = \langle U, D, R2, L2, F2, B2 \rangle$**:

1. **Phase 1 (`Any → G1`)**: Uses all 18 outer moves (`U, R, F, D, L, B` × `""`, `"2"`, `"'"`) to orient all corners/edges and move the 4 middle-layer edges (`FR, FL, BL, BR`) into the middle `E` slice.
2. **Phase 2 (`G1 → Solved`)**: Uses only the 10 `G1` moves (`U, U2, U', D, D2, D', R2, L2, F2, B2`) to permute all pieces home without ever breaking orientation or the `E` slice.

---

## 54-Facelet Index Net (`facelets.ts`)

`cubeStateToFacelets()` emits a 54-character string in `U, R, F, D, L, B` order (row-major top-left → bottom-right looking directly at each face):

```text
            +----------+
            | 0  1  2  |
            | 3  4  5  |  U (+Y)
            | 6  7  8  |
+-----------+----------+----------+----------+
| 36 37 38  | 18 19 20 | 9  10 11 | 45 46 47 |
| 39 40 41  | 21 22 23 | 12 13 14 | 48 49 50 |
| 42 43 44  | 24 25 26 | 15 16 17 | 51 52 53 |
  L (-X)      F (+Z)     R (+X)     B (-Z)
            +----------+
            | 27 28 29 |
            | 30 31 32 |  D (-Y)
            | 33 34 35 |
            +----------+
```

**Center normalization**: Before emitting the 54 characters, `cubeStateToFacelets()` maps each cubie's `homeFace` color to whichever face its center currently occupies. That way, even if the user made middle-slice turns (`M, E, S`), the solver still finds a valid outer-move solution relative to the current centers.

---

## Reading Guide for `kociemba.ts`

### 1. `CubieCube` & Single-Source-of-Truth Moves
- A `CubieCube` stores 4 tiny typed arrays: corner permutation/orientation (`cp[8]`, `co[8]`) and edge permutation/orientation (`ep[12]`, `eo[12]`).
- `multiplyCubie(a, b)` composes two states in ~20 array lookups.
- `buildMoveCubes()` derives the 6 basic quarter-turns (`U, R, F, D, L, B`) directly from `applyMove(createSolvedCube(), face)` in `cubeState.ts`, guaranteeing 100% sign/orientation parity with the main cube engine.

### 2. The 6 Integer Coordinates (All `0` When Solved)

| Phase | Coordinate | Range | Meaning |
| :--- | :--- | :--- | :--- |
| **1** | `twist` | `0..2186` ($3^7 - 1$) | Corner orientations (`co[0..6]`; `co[7]` is forced by parity) |
| **1** | `flip` | `0..2047` ($2^{11} - 1$) | Edge orientations (`eo[0..10]`; `eo[11]` is forced by parity) |
| **1** | `udSlice` | `0..494` ($\binom{12}{4} - 1$) | Combinadic index of where the 4 `E`-slice edges (`8..11`) sit |
| **2** | `cp` | `0..40319` ($8! - 1$) | Lehmer code of corner permutation |
| **2** | `udEp` | `0..40319` ($8! - 1$) | Lehmer code of `U/D`-layer edge permutation (`0..7`) |
| **2** | `sliceEp` | `0..23` ($4! - 1$) | Lehmer code of `E`-slice edge permutation (`8..11`) |

### 3. Move & BFS Pruning Tables (`initTables`)
- Precomputes transition tables (`twistMove`, `flipMove`, `sliceMove`, `cpMove`, `udEpMove`, `sliceEpMove`) so applying a move during search is **one array lookup** instead of a `CubieCube` multiplication.
- `buildPruneTable()` runs a fast Breadth-First Search (BFS) backward from `0` to fill 4 exact lower-bound distance tables (`sliceTwistPrune`, `sliceFlipPrune`, `sliceCpPrune`, `sliceUdEpPrune`).
- Tables are built lazily once (~500ms) and cached in memory; subsequent solves take a few milliseconds.

### 4. Two-Phase IDA\* Search (`solveCubieState`)
- **Phase 1 (`searchPhase1`)** runs Iterative Deepening A\* (IDA\*) on `(twist, flip, udSlice)`, pruning any branch where `max(sliceTwistPrune, sliceFlipPrune) > remainingDepth`.
- **Redundancy pruning (`isRedundantMove`)** skips consecutive turns of the same face (`R R'`) and enforces canonical ordering on commuting opposite faces (`U` before `D`, `R` before `L`, `F` before `B`).
- **Phase 2 (`enterPhase2` → `searchPhase2`)** triggers whenever Phase 1 hits `(0, 0, 0)`, computes `(cp, udEp, sliceEp)`, and runs IDA\* within `G1`.
- **25ms Anytime Refinement**: The *first* path into `G1` is not always the shortest total solution (for example, from state `R`, applying `R` reaches `G1` (`R2`) before `R'` is tested, which would give an 8-move Phase-2 fix instead of 1 move). After finding the first valid solution, `solveCubieState` shrinks `bestLength` and keeps searching for up to `25ms` (or until `depth1 >= bestLength`), guaranteeing optimal short solutions and tighter 20-move solves.

---

## Supercube (Picture Mode) Center Solver (`supercube.ts`)

When solving in `"picture"` mode (or auto-solving a theme with images), the 6 center cubies must also end upright, expanding the state space by $2048\times$ ($4^6 / 2$ reachable center orientations):

- **96 engine-verified center-only macros**: 45 eight-move 2-center commutators (`[A B A', X]`), 45 ten-move 4-center commutators (`[A B A', X Y]`), and 6 twelve-move single-face $180^\circ$ macros, all verified directly via `applyMoves(createSolvedCube(), seq)`.
- **Bucketed Dijkstra lookup**: Lazily builds a 4,096-entry shortest-path table (~20 ms once) covering all 2,048 reachable center twist states (**avg 21.8** center moves, **max 38**).
- **`simplifyMoves()`**: Combines/cancels adjacent same-axis moves (`U/D/E`, `R/L/M`, `F/B/S`) at macro and Kociemba-to-center boundaries.

---

## Benchmarks & Web Worker Architecture

Measured on desktop (Node v25, 20 random 20-move scrambles):

| Metric | Measured | 60fps Frame Budget (`16.6ms`) |
| :--- | :--- | :--- |
| One-time table init (`warmUpSolver`) | **~516 ms** | ~31 frames blocked (~1.5–2.5s on mobile) |
| Warm solve (median / p95) | **~31 ms / ~48 ms** | ~2–3 frames blocked (includes 25ms refinement) |
| Solution length | **20.6 avg moves** (max 22) | — |

Because cold table init exceeds the 16.6ms frame budget, Hint / Auto-Solve runs in **one persistent Web Worker** (`solver.worker.ts` managed by `SolverClient` in `solverClient.ts`):
- **Persistent worker**: keeps one Worker alive for the session so Kociemba pruning tables stay cached in RAM across hints.
- **Injectable `WorkerLike` interface**: makes request/abort/fallback logic unit-testable in Vitest (`solverClient.test.ts`) without a browser.
- **`requestId` stale-reply guard**: ignores outdated solves if the player turns the cube while a hint is computing.
- **Consistent Picture Mode & fallback**: `solverWorkerHandler.ts` delegates directly to `solveCube()` (which runs `appendSupercubeCenterMoves()` when `solveCheckMode === "picture"`) off the main thread; the lazy fallback dynamically imports `./index.ts` only if Workers are unavailable and guards against cancellation while loading. The UI delays any `"Thinking…"` indicator by `100ms` so fast warm hints never flicker.
