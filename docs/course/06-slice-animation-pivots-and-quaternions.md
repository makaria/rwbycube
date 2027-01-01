# Lesson 06 — Slice Animation, Pivots & Quaternions

- **Prerequisites**: [Lesson 02](./02-3d-math-and-canonical-cube-engine.md) & [Lesson 04](./04-geometry-scene-graph-and-uv-slicing.md).
- **Files Covered**:
  - [src/scene/sliceAnimator.ts](../../src/scene/sliceAnimator.ts)
  - [src/scene/solveBurst.ts](../../src/scene/solveBurst.ts)
  - [src/scene/sliceAnimator.test.ts](../../src/scene/sliceAnimator.test.ts)
  - [src/scene/solveBurst.test.ts](../../src/scene/solveBurst.test.ts)
- **Key Concepts Learned**: `pivot.attach()` vs `pivot.add()`, why quaternions beat Euler angles, cubic ease-out, move queue & `MoveIntent`, post-turn zero-drift snapping, `slerp` center alignment, and GPU `THREE.Points` particles with `DynamicDrawUsage`.

---

## 1. Mental Model: Rotating 9 Cubies Around the Center

Suppose you want to turn the Right slice (`x = +1`, 9 cubies). Each cubie has its own position (like `(1, 1, 1)` or `(1, -1, 0)`). If you rotate each cubie individually, it just **spins in place** instead of orbiting around the cube's center!

The classic Three.js solution is a **temporary parent pivot `THREE.Group`** sitting at `(0, 0, 0)`:

```text
BEFORE TURN:
  cubeGroup
   ├── cubie (1, 1, 1)
   ├── cubie (1, 0, 1)
   └── ... (24 more cubies)

DURING TURN:
  cubeGroup
   ├── pivot  <── rotate pivot.quaternion by angle around axis!
   │    ├── cubie (1, 1, 1)   (all 9 cubies in layer x = +1 swing together!)
   │    └── ... (8 more)
   └── ... (17 stationary cubies)

AFTER TURN:
  1. cubeGroup.attach(cubie) for all 9 cubies (keeps their new world poses!)
  2. pivot.quaternion.identity()
  3. state = applyMove(state, move)
  4. snapMeshesToState(state)  (eliminates ANY floating-point drift!)
```

### Critical Three.js Rule: `.attach()` vs `.add()`

- **`parent.add(child)`** keeps `child`'s **local** position/rotation numbers unchanged—so if `parent` is rotated, `child` teleports to the wrong place!
- **`parent.attach(child)`** automatically recalculates `child`'s local matrix so its **world** position and rotation stay *pixel-identical* during reparenting!

### Why Quaternions Beat Euler Angles

`Object3D.rotation` uses Euler angles `(x, y, z)`, which suffer from **gimbal lock** (two axes aligning and losing a degree of freedom) and weird axis-order twists.

A **`THREE.Quaternion`** represents any 3D orientation as a single unit 4D vector `(x, y, z, w)` around one axis—no gimbal lock, fast composition, and smooth shortest-arc interpolation via **`.slerp()`** (*Spherical Linear Interpolation*).

---

## 2. One-by-One Code Walkthrough

### A. Slice Animator: [src/scene/sliceAnimator.ts](../../src/scene/sliceAnimator.ts)

#### Explicit Move Intent (`MoveIntent`)
Every move carries *why* it happened:
- **`"user"`**: Normal player turn (keyboard, pointer drag, or Hint Apply)—starts the timer, counts moves, plays click SFX, checks solved.
- **`"silent"`**: Scramble setup or replay scrubbing—animates visually without touching the timer or history.
- **`"autosolve"`**: Auto-Solve button—plays visually, fires celebration burst at the end (`batchRemaining === 0`), and **never** saves to user PB/Ao5/Ao12 history!

#### One Turn's Lifecycle
1. **`enqueueMove()` / `enqueueMoves()`**:
   - Cancels any active `centerAlign` animation cleanly (snapping to `this.state`).
   - Records `batchTotal` and `batchRemaining` for multi-move batches so React knows when an auto-solve finishes.
2. **`startNextTurn()`**:
   - Looks up `spec = MOVE_SPECS[next.move]` and `moveSpecToAxisAngle(spec)` (same table as Layer A!).
   - Smart adaptive duration:
     - `0` if `prefersReducedMotion()` is enabled (instant accessible snap!)
     - `0.08s` when `queue.length >= 2` (fast snappy bursts for scrambles/spamming keys!)
     - `0.21s` for `180°` double turns, `0.16s` for `90°` quarter turns.
   - Calls `attachLayerToPivot(spec.axis, spec.layer)` to move the 9 matching cubies into `this.pivot`.
3. **`update(dt)`**:
   - Progress `t = Math.min(1, elapsed / duration)`.
   - **Cubic ease-out**: `eased = 1 - Math.pow(1 - t, 3)`—starts fast and settles gently like a magnetic speedcube!
   - Sets `this.pivot.quaternion.setFromAxisAngle(this.axisVec, angle)` (zero heap allocations!).
   - When `t >= 1`:
     - Calls `detachCubies()` (`cubeGroup.attach(group)` + reset `pivot.quaternion.identity()`).
     - Calls `this.state = applyMove(this.state, committedMove)` (exact integer Layer A engine).
     - Calls `snapMeshesToState(this.state)` (writes exact integer `pos` and exact `rotationMatrixToQuaternion(cubie.orientation, group.quaternion)`).
     - Fires `this.onCommit?.(this.state, committedMove, meta)`.

#### Continuous Pointer Drag Support
`SliceAnimator` also exposes three methods used by `CubeDragController` (Lesson 08):
- `beginDrag(axis, layer)` — attaches the 9 cubies once when the drag crosses the 7px threshold.
- `setDragAngle(angleRad)` — rotates `this.pivot.quaternion` live as your finger moves.
- `finishDrag(quarterTurns, move, dragMs)` — eases from the *current* dragged angle to `0`, `±90°`, or `180°` over `0.11s`.

#### Smooth Post-Solve Center Alignment (`alignCentersSmoothly()`)
In Standard color mode, solving a cube with an image theme (like `RWBY Chibi`) often leaves 1 or more center tiles rotated `90°` or `180°`.

`alignCentersSmoothly()`:
1. Finds a solved corner to determine the reference upright orientation `refOrient`.
2. Collects every center cubie (`|x|+|y|+|z| === 1`) whose orientation doesn't match `refOrient`.
3. Over `0.36s`, uses **`startQuat.slerp(targetQuat, eased)`** to rotate each twisted center smoothly *while* giving it a subtle outward pop (`lift = 0.08 * Math.sin(Math.PI * t)`).
4. Commits the aligned orientations directly into `this.state` **without** firing `onCommit`—so move count, TPS, and solve history stay untouched!

### B. GPU Particle Burst: [src/scene/solveBurst.ts](../../src/scene/solveBurst.ts)

When you solve the cube, `SolveBurstEffect` fires **96 glowing confetti dots** using **1 single draw call** (`THREE.Points`):

- **Typed arrays (zero GC)**:
  - `positions = new Float32Array(96 * 3)`
  - `velocities = new Float32Array(96 * 3)`
  - `colors = new Float32Array(96 * 3)`
- **`positionAttr.setUsage(THREE.DynamicDrawUsage)`**: Tells WebGL this buffer changes every frame (instead of the default `StaticDrawUsage`), letting the driver place it in fast streaming memory.
- **Material flags**:
  - `vertexColors: true` — reads each particle's RGB color from the `color` attribute (cycled across the active theme's 6 faces!).
  - `transparent: true`, `depthWrite: false` — prevents fading particles from punching invisible holes in particles behind them.
  - `toneMapped: false` — keeps celebration colors vivid.
  - `points.frustumCulled = false` — particles spread outward from the cube, so Three.js shouldn't cull them using the initial bounding sphere.
- **Uniform sphere direction sampling**:
  ```ts
  const theta = Math.random() * Math.PI * 2;
  const phi = Math.acos(2 * Math.random() - 1); // avoids clumping at the poles!
  ```
- **Update loop**: Integrates gravity (`velocities[y] -= 4.8 * dt`), updates `positions`, flags `needsUpdate = true`, fades `opacity = 1 - t * t`, and sets `points.visible = false` after `1.4s` so idle GPU drops back to 0%!

---

## 3. Hands-On Lab

### Lab 1: Run Both Animation Test Suites
```bash
pnpm test src/scene/sliceAnimator.test.ts src/scene/solveBurst.test.ts
```

Read [src/scene/sliceAnimator.test.ts](../../src/scene/sliceAnimator.test.ts) and [src/scene/solveBurst.test.ts](../../src/scene/solveBurst.test.ts) to see how animation timing, `MoveIntent` propagation, `alignCentersSmoothly()`, `DynamicDrawUsage`, and disposal are tested in pure Node!

### Lab 2: Spot `alignCentersSmoothly()` in Action
In `pnpm dev`, pick the **RWBY Chibi (3×3 Picture)** theme (with Picture Mode **off** in Settings), do `R U R' U'` or scramble with a few moves and solve so a center portrait is rotated, and watch the center tile gently lift outward, spin upright via `slerp`, and drop back flush!

---

## 4. Check Your Understanding

<details>
<summary><strong>1. What happens if <code>attachLayerToPivot()</code> uses <code>this.pivot.add(group)</code> instead of <code>this.pivot.attach(group)</code>?</strong></summary>

While `add()` works only when `pivot` is at identity, `detachCubies()` MUST use `cubeGroup.attach(group)` after rotating `pivot`—otherwise the cubies would forget the rotation `pivot` applied and snap back to their pre-turn coordinates! Using `attach()` symmetrically in both directions guarantees world transforms are always preserved.
</details>

<details>
<summary><strong>2. Why does <code>snapMeshesToState(this.state)</code> run after EVERY completed turn?</strong></summary>

Even though `attach()` preserves world transforms, repeated floating-point matrix inversions accumulate tiny rounding errors (`0.9999998`, `0.0000003`). Overwriting every cubie's `position` and `quaternion` from `src/engine/`'s exact integer state keeps the 3D cube mathematically crisp forever.
</details>

<details>
<summary><strong>3. Why does <code>SolveBurstEffect</code> use <code>Math.acos(2 * Math.random() - 1)</code> for <code>phi</code> instead of <code>Math.random() * Math.PI</code>?</strong></summary>

Picking `phi` uniformly in `[0, π]` crowds far more particles near the top and bottom poles (where circumference `sin(phi)` is small). Taking `acos` of a uniform value in `[-1, 1]` distributes particles evenly across the entire surface of a sphere!
</details>

<details>
<summary><strong>4. Why set <code>depthWrite: false</code> on the transparent particle material?</strong></summary>

Because transparent points shouldn't block other transparent points drawn behind them in the depth buffer. Disabling depth writes keeps overlapping fading confetti smooth.
</details>

---

[← Lesson 05](./05-lighting-pbr-materials-and-textures.md) · [Course Index](./README.md) · [Next: Lesson 07 — Camera Controls & View-Relative Moves →](./07-camera-controls-and-view-relative-moves.md)
