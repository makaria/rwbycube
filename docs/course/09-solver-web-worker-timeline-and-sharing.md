# Lesson 09 — Solver, Web Worker, Timeline & Sharing

- **Prerequisites**: [Lesson 02](./02-3d-math-and-canonical-cube-engine.md).
- **Files Covered**:
  - [src/engine/solver/facelets.ts](../../src/engine/solver/facelets.ts)
  - [src/engine/solver/kociemba.ts](../../src/engine/solver/kociemba.ts)
  - [src/engine/solver/supercube.ts](../../src/engine/solver/supercube.ts)
  - [src/engine/solver/solver.worker.ts](../../src/engine/solver/solver.worker.ts)
  - [src/engine/solver/solverClient.ts](../../src/engine/solver/solverClient.ts)
  - [src/engine/solver/index.ts](../../src/engine/solver/index.ts)
  - [src/engine/timeline.ts](../../src/engine/timeline.ts)
  - [src/engine/session.ts](../../src/engine/session.ts)
  - [src/engine/shareCodec.ts](../../src/engine/shareCodec.ts)
- **Key Concepts Learned**: 54-facelet normalization, Kociemba Two-Phase IDA\*, 2,048-state Supercube center Dijkstra solver, keeping Three.js at 60fps with a persistent Web Worker, WCA session timeline & replay pacing, and compact bit-packed URL codecs.

---

## 1. Mental Model: Keeping Heavy Math Off the 60fps Render Thread

A 3D cube app only has **16.6ms per frame** to stay at 60fps. Building Kociemba's pruning tables takes **~500ms on desktop (1.5–2.5s on mobile)**! Running that on the main thread would freeze animations and touch input.

So Layer A + Layer B separate **heavy solving**, **replay timing**, and **sharing** cleanly:

```mermaid
flowchart LR
  State["CubeState (26 cubies)"] --> Facelets["cubeStateToFacelets() (54 chars)"]
  Facelets --> Worker["Persistent solver.worker.ts"]
  Worker --> K["Kociemba Two-Phase IDA* (<= 22 moves)"]
  K --> SC["Supercube Center Dijkstra (Picture Mode)"]
  SC --> Client["SolverClient (requestId stale guard)"]
  Client --> HUD["Hint / Auto-Solve (60fps uninterrupted!)"]
```

---

## 2. One-by-One Code Walkthrough

### A. 54-Facelet Conversion: [src/engine/solver/facelets.ts](../../src/engine/solver/facelets.ts)

Kociemba's algorithm expects a 54-character string in **`U R F D L B`** order (9 stickers per face, row-major top-left → bottom-right looking straight at each face).

- `buildFaceCoords(face)` generates the exact 9 `(x, y, z)` coordinates for each face in Kociemba's order.
- **Center normalization**: Before writing each character, `cubeStateToFacelets()` maps every sticker's original `homeFace` color to whichever face its *center* currently occupies (`homeToCurrentCenter`). That means even after middle-slice turns (`M`, `E`, `S`), the solver finds a valid outer-move solution!

### B. Kociemba Two-Phase Solver: [src/engine/solver/kociemba.ts](../../src/engine/solver/kociemba.ts)

A 3×3×3 cube has **4.3 × 10¹⁹** states. Searching them directly is impossible. Kociemba splits the solve through an intermediate subgroup **`G1 = <U, D, R2, L2, F2, B2>`**:

1. **`CubieCube`**: Compact typed-array representation (`cp[8]`, `co[8]`, `ep[12]`, `eo[12]`).
   - `buildMoveCubes()` builds all 18 outer moves *directly* from `applyMove(createSolvedCube(), face)` in `cubeState.ts`—guaranteeing **100% parity** with the engine and Three.js!
2. **6 Integer Coordinates (all `0` when solved)**:
   - **Phase 1 (`Any → G1`, all 18 moves)**:
     - `twist` (`0..2186`, $3^7 - 1$): corner orientations (`co[7]` forced by parity).
     - `flip` (`0..2047`, $2^{11} - 1$): edge orientations (`eo[11]` forced by parity).
     - `udSlice` (`0..494`, $\binom{12}{4} - 1$): combinadic index of where the 4 middle-layer edges (`8..11`) sit.
   - **Phase 2 (`G1 → Solved`, 10 `G1` moves)**:
     - `cp` (`0..40319`, $8! - 1$): Lehmer code of corner permutation.
     - `udEp` (`0..40319`, $8! - 1$): Lehmer code of `U/D` edge permutation.
     - `sliceEp` (`0..23`, $4! - 1$): Lehmer code of `E`-slice edge permutation.
3. **Move & BFS Pruning Tables (`initTables()`)**:
   - Precomputes transition arrays (`twistMove`, `flipMove`, `sliceMove`, `cpMove`, `udEpMove`, `sliceEpMove`) so making a move during search is **one array lookup**.
   - `buildPruneTable()` runs Breadth-First Search backward from `0` to store exact lower-bound distances (`sliceTwistPrune`, `sliceFlipPrune`, `sliceCpPrune`, `sliceUdEpPrune`).
4. **Two-Phase IDA\* (`solveCubieState()`)**:
   - `isRedundantMove()` skips same-face repeats (`R R'`) and enforces canonical order on commuting opposite faces (`U` before `D`, `R` before `L`, `F` before `B`).
   - **25ms anytime refinement**: After finding the *first* valid solution, `shouldStop()` keeps searching for up to `25ms` to tighten `bestLength`—so near-solved positions (like state `R`) return `R'` (1 move) instead of an awkward `R → G1 → 8-move fix`!

### C. Supercube Picture-Mode Center Solver: [src/engine/solver/supercube.ts](../../src/engine/solver/supercube.ts)

When solving in **Picture Mode** (or auto-solving a theme with images), all 6 center portraits must end upright too! That adds **$4^6 / 2 = 2,048$** reachable center-twist states:

- **`getCenterTwists(state)`**: Measures how many clockwise quarter-turns (`0..3`) each face's center needs to match the corner reference frame `refOrient`, bit-packed into a 12-bit integer (`0..4095`).
- **96 engine-verified center-only macros**: 45 eight-move 2-center commutators (`[A B A', X]`), 45 ten-move 4-center commutators (`[A B A', X Y]`), and 6 twelve-move single-face `180°` macros—every one verified against `applyMoves(solved, seq)` and `isSolved(st, "color")`.
- **Bucketed Dijkstra table (`ensureCenterTable()`)**: Precomputes shortest macro sequences once (~20ms) for all 2,048 reachable states (**avg 21.8** center moves, **max 38**).
- **`simplifyMoves(moves)`**: Combines and cancels consecutive moves on the same axis (`U/D/E`, `R/L/M`, `F/B/S`) across macro and Kociemba-to-center boundaries.

### D. Persistent Web Worker: [src/engine/solver/solver.worker.ts](../../src/engine/solver/solver.worker.ts) & [solverClient.ts](../../src/engine/solver/solverClient.ts)

- **`solver.worker.ts`**: Handles `{ type: "WARMUP" }` and `{ type: "SOLVE", requestId, facelets, cubies?, options? }`. In Picture Mode, it deserializes the 26 cubies and runs `appendSupercubeCenterMoves()` **off the main thread**.
- **`SolverClient`**:
  - Keeps **one persistent Worker** alive so Kociemba pruning tables stay hot in RAM across hints.
  - **`requestId` stale-reply guard**: If the user turns the cube while a solve is running, `cancel()` drops the old request and ignores any late reply with a mismatched ID.
  - **Injectable `WorkerLike` deps**: Lets `solverClient.test.ts` test cancellations, stale replies, and fallback paths in pure Node without real Workers!
  - **Lazy sync fallback**: Only dynamically `import("./index.ts")` if Web Workers are unavailable or fail.

### E. Session & Timeline Pacing: [src/engine/session.ts](../../src/engine/session.ts) & [src/engine/timeline.ts](../../src/engine/timeline.ts)

- **`SolveSession`**: Pure immutable record holding `{ scramble, entries, cursor, phase, assisted, totalMs }`.
- **`computeSessionState(scramble, entries, cursor)`**: Replays `scramble` plus the first `cursor` moves to derive the exact `CubeState` at any point in history (powering Undo, Redo, and Replay scrubbing!).
- **`recordMove()`**:
  - **Branching**: If the user undid moves (`cursor < entries.length`) and turns again, slices the timeline at `cursor` and marks `assisted = true`.
  - **WCA clock**: Move #0 starts at `atMs = 0`, `gapMs = 0`. Solving stops the clock and records `totalMs`.
- **`scaleGapMs(gapMs, mode, speed)`** gives 3 replay rhythms:
  - **`"exact"`**: Raw `gapMs / speed` (authentic speedcubing cadence).
  - **`"uniform"`**: Steady `280ms / speed` beat (great for studying algorithms).
  - **`"smart"`**: Keeps fast bursts (`<= 800ms`) 1:1 while smoothly compressing long pauses using **`threshold + Math.log2(safeGap / threshold) * 350`** (capped at `1800ms`).
- **`computeReplayTurnMs()`**: Sizes each 3D slice turn animation to `85%` of the upcoming scaled gap (clamped to `[55ms, 180ms / speed]`) so fast bursts never pile up and slow pauses settle cleanly.

### F. Bit-Packed URL Sharing: [src/engine/shareCodec.ts](../../src/engine/shareCodec.ts)

How does `rwbycube` pack an entire scramble + 60-move solve + lap timestamps + theme colors into a tiny `?r=v1_...` link with zero backend database?

- **`BitWriter` / `BitReader`**: Reads and writes arbitrary bit widths into a `Uint8Array` and encodes with URL-safe Base64 (`-`, `_`, no `=` padding).
- **Binary format (`v1_`)**:
  1. `version` (`8 bits`, value `1`)
  2. `flags` (`8 bits`: bit 0 = `assisted`, bit 1 = `hasLaps` when `<= 450` moves, bit 2 = `hasCustomColors`)
  3. `totalMs` (`32 bits`)
  4. Either `presetIndex` (`8 bits` for built-in presets) OR `6 × 3 = 18 bytes` of raw RGB hex colors!
  5. `scrambleLen` (`8 bits`) + `entryLen` (`16 bits`)
  6. **5 bits per move** (`ALL_MOVES.length = 27 <= 32`—saves 37.5% over 1 byte per move!)
  7. **Non-linear 1-byte gap quantization (`quantizeGapMs`)**:
     - `0..1200ms`: `10ms` resolution (`0..120`)
     - `1200..5000ms`: `50ms` resolution (`121..196`)
     - `> 5000ms`: `250ms` resolution (`197..255`)
     Because human speedcubing happens mostly in fast sub-second bursts!

---

## 3. Hands-On Lab

### Lab 1: Run All Solver, Session & Share Codec Tests
```bash
pnpm test src/engine/solver/ src/engine/session.test.ts src/engine/shareCodec.test.ts
```

Watch the Kociemba solver solve 20-move scrambles, `supercube.test.ts` align twisted centers, `solverClient.test.ts` verify stale-reply dropping, and `shareCodec.test.ts` round-trip bit-packed URLs!

### Lab 2: Inspect a Real `?r=v1_...` Share URL
Run `pnpm dev`, hit **New Game**, make 5–6 moves, click **Share**, and paste the URL in a new tab. Notice how the Replay Bar auto-opens with your exact scramble, moves, timing rhythm, and theme colors!

---

## 4. Check Your Understanding

<details>
<summary><strong>1. Why does <code>buildMoveCubes()</code> in <code>kociemba.ts</code> call <code>applyMove()</code> from <code>cubeState.ts</code> instead of hard-coding permutation tables?</strong></summary>

Single source of truth: deriving the 6 quarter-turn `CubieCube` permutations directly from `cubeState.ts` guarantees the solver can never drift out of sign/orientation sync with the cube engine or Three.js animations.
</details>

<details>
<summary><strong>2. Why does <code>SolverClient</code> keep a single persistent Web Worker instead of creating a new Worker per Hint click?</strong></summary>

Because building Kociemba's move and pruning tables takes ~500ms on desktop (~1.5–2.5s on mobile). Keeping one Worker alive keeps those tables cached in RAM so subsequent hints return in a few milliseconds.
</details>

<details>
<summary><strong>3. Why does <code>shareCodec.ts</code> use 5 bits per move instead of 8 bits?</strong></summary>

There are `27` possible moves (`9 slices × 3 modifiers`). $2^5 = 32 \ge 27$, so every move fits cleanly in 5 bits—cutting move storage by 37.5% inside the URL.
</details>

<details>
<summary><strong>4. Why does <code>quantizeGapMs()</code> allocate 10ms steps below 1200ms and 250ms steps above 5000ms?</strong></summary>

Human replay fidelity matters most during fast bursts (`100–800ms` between turns). During a 10-second pause to look for the next pair, losing ±125ms is invisible—so non-linear quantization keeps great pacing inside a single byte per move!
</details>

---

[← Lesson 08](./08-raycasting-and-3d-drag-interaction.md) · [Course Index](./README.md) · [Next: Lesson 10 — React Shell, Themes, Persistence & PWA →](./10-react-shell-themes-persistence-and-pwa.md)
