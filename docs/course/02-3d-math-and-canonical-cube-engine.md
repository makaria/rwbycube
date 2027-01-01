# Lesson 02 — 3D Math & Canonical Cube Engine

- **Prerequisites**: [Lesson 01](./01-big-picture-and-architecture.md). Basic high-school vectors and 3×3 matrices help, but we will build intuition from scratch.
- **Files Covered**:
  - [src/engine/types.ts](../../src/engine/types.ts)
  - [src/engine/rotationMatrix.ts](../../src/engine/rotationMatrix.ts)
  - [src/engine/moves.ts](../../src/engine/moves.ts)
  - [src/engine/cubeState.ts](../../src/engine/cubeState.ts)
  - [src/scene/mathBridge.ts](../../src/scene/mathBridge.ts)
- **Key Concepts Learned**: Right-handed coordinates, the right-hand rule for rotation signs, 26-cubie representation, exact integer rotation matrices (zero float drift), world-space left multiplication, `MOVE_SPECS` single source of truth, and converting a matrix to a `THREE.Quaternion`.

---

## 1. Mental Model: Right-Handed 3D Space

Three.js uses a **right-handed coordinate system**. Point your right hand:
- Thumb along **`+X`** → **Right (`R`)**
- Index finger along **`+Y`** → **Up (`U`)**
- Middle finger along **`+Z`** → **Front (`F`)**, coming *out of the screen toward you*

```text
          +Y (U - Cinder)
           |
           |
           +----- +X (R - Ruby)
          /
         /
       +Z (F - Blake, toward viewer)

  Opposite faces:
    -X = L (Weiss)    -Y = D (Ozpin)    -Z = B (Yang)
```

### The Right-Hand Rule for Rotation Signs (Most Common Bug in 3D!)

How do you know whether a clockwise **`R`** turn is `+90°` or `-90°`?

Point your **right thumb** along the **positive axis** (`+X`, `+Y`, or `+Z`). Your curled fingers point in the direction of **`+90°` (positive rotation)**.

Let's check **`R` (Right face, at `x = +1`)**:
- Looking directly at the Right face (from `+X` looking toward the origin), a **clockwise** turn spins the face *the opposite way* from your right-hand curled fingers around `+X`!
- Therefore, **`R` clockwise = `-90°` (`cwQuarterTurn = -1`)**.

Now check **`L` (Left face, at `x = -1`)**:
- Looking directly at the Left face (from `-X` looking toward the origin), your view is reversed relative to `+X`. A **clockwise** turn on `L` matches your right-hand curled fingers around `+X`!
- Therefore, **`L` clockwise = `+90°` (`cwQuarterTurn = +1`)**.

That's why the sign table in `src/engine/moves.ts` alternates `±1` for every opposite pair:

| Face | Axis | Layer | Clockwise `cwQuarterTurn` | Right-Hand Angle |
| :-: | :-: | :-: | :-: | :-: |
| `R` | `x` | `+1` | `-1` | `-90°` |
| `L` | `x` | `-1` | `+1` | `+90°` |
| `M` | `x` | `0` | `+1` | `+90°` (follows `L`) |
| `U` | `y` | `+1` | `-1` | `-90°` |
| `D` | `y` | `-1` | `+1` | `+90°` |
| `E` | `y` | `0` | `+1` | `+90°` (follows `D`) |
| `F` | `z` | `+1` | `-1` | `-90°` |
| `B` | `z` | `-1` | `+1` | `+90°` |
| `S` | `z` | `0` | `-1` | `-90°` (follows `F`) |

> [!IMPORTANT]
> If Layer A (engine logic) and Layer D (Three.js animation) ever disagreed on one single sign above, the cube would animate one way and snap backward to the opposite face at the end of the turn! Sharing `MOVE_SPECS` eliminates that entire class of bugs.

---

## 2. One-by-One Code Walkthrough

### A. Domain Types: [src/engine/types.ts](../../src/engine/types.ts)

- `CubeFace`: `"U" | "D" | "F" | "B" | "R" | "L"` (and `CUBE_FACES`, `OPPOSITE_FACE`).
- `LayerCoord`: `-1 | 0 | 1`. A 3×3×3 cube lives on integer grid points in `{-1, 0, 1}³`.
- `Move`: Template literal union `` `${MoveBase}${MoveModifier}` `` producing all **27 moves**: 9 slices (`U D F B R L M E S`) × 3 modifiers (`""`, `"'"`, `"2"`).
- `CubieState`:
  - `id`: Fixed home identity string like `"1,1,1"` (used as the key into `cubieGroups` in Three.js).
  - `home`: Where this physical plastic piece started when solved.
  - `pos`: Where it currently sits in `{-1, 0, 1}³`.
  - `orientation`: Its exact `RotationMatrix3` rotation relative to solved.
- `SolveCheckMode`: `"color" | "picture"`.

### B. Exact Integer Math: [src/engine/rotationMatrix.ts](../../src/engine/rotationMatrix.ts)

Why not store Three.js quaternions in the engine? Because repeated floating-point multiplications drift: after 1,000 turns, `1.0` becomes `0.9999994`, and equality checks like `pos[0] === 1` fail.

Since a Rubik's Cube only ever rotates by multiples of `90°`, `cos(90°) = 0` and `sin(90°) = ±1`! Every rotation matrix has **only exact integers `-1`, `0`, or `1`**:

```ts
// Rotation by +90° around +X (right-hand rule):
//   x' =  x
//   y' = -z
//   z' =  y
[1, 0,  0,
 0, 0, -1,
 0, 1,  0]
```

Walk through `RotationMatrix3`:
- `static readonly IDENTITY`: `[1,0,0, 0,1,0, 0,0,1]` (no rotation).
- `static fromAxisQuarterTurns(axis, quarterTurns)`:
  - For `quarterTurns === 2` (`180°`), multiplies the `+90°` matrix by itself.
  - For `±1`, returns the exact row-major integer entries for `x`, `y`, or `z`.
- `multiply(other)`: Standard 3×3 matrix product `this * other`, returning a new **immutable** `RotationMatrix3` (its `entries` array is `Object.freeze`d).
- `transformVector(vector)`: Computes `this * vector` to rotate either a cubie's grid `pos` or a sticker's face normal.
- `equals(other)`: Exact `===` comparison across 9 integers—no epsilon hacks needed!

### C. Single Source of Truth: [src/engine/moves.ts](../../src/engine/moves.ts)

- `FACE_NORMALS`: Unit outward vectors for each face (`R: [1,0,0]`, `U: [0,1,0]`, `F: [0,0,1]`, etc.).
- `MOVE_SPECS`: Built programmatically by `buildMoveSpecs()` from `BASE_SPECS`, deriving the prime (`'`) by flipping `cwQuarterTurn` and double (`2`) with `quarterTurns: 2`.
- `ALL_MOVES` (27 moves) vs `OUTER_MOVES` (18 moves, excluding `M/E/S`).
- `invertMove(move)`: `"R"` → `"R'"`, `"R'"` → `"R"`, `"R2"` → `"R2"`.
- `generateScramble(length = 20, rng)`: WCA-style scramble generator preventing:
  1. Two consecutive turns of the same face (`R R'`), and
  2. Three consecutive turns on the same axis across opposite faces (`R L R`).

### D. Canonical Cube State: [src/engine/cubeState.ts](../../src/engine/cubeState.ts)

- `createSolvedCube()`: Nested loops over `x, y, z ∈ {-1, 0, 1}`, skipping `(0, 0, 0)` (the invisible center inside the cube). That produces **27 − 1 = 26 exterior cubies**:
  - 6 **centers** (`|x|+|y|+|z| === 1`, 1 sticker each)
  - 12 **edges** (`|x|+|y|+|z| === 2`, 2 stickers each)
  - 8 **corners** (`|x|+|y|+|z| === 3`, 3 stickers each)
  - Total stickers: `6×1 + 12×2 + 8×3 = 54`!
- `getCubieHomeFaces(home)`: Tells which faces a cubie originally had stickers on (e.g. `[1, 1, 1]` → `["R", "U", "F"]`).
- **`applyMove(state, move)`** — the heart of the entire game:

```ts
if (cubie.pos[axisIdx] !== spec.layer) return cubie;
return {
  ...cubie,
  pos: rot.transformVector(cubie.pos),
  orientation: rot.multiply(cubie.orientation),
};
```

> [!WARNING]
> **Order of multiplication matters!** Matrix multiplication is **not commutative**.
> - `rot.multiply(cubie.orientation)` (**left-multiply**) applies `rot` in **world/cube space** (turning the slice around the cube's fixed `U` or `R` axis).
> - `cubie.orientation.multiply(rot)` (right-multiply) would spin the cubie around its own *local* twisted axis—completely wrong!

- `getFaceStickers(state, face)`: Loops over the 9 cubies sitting in `face`'s layer, transforms each sticker's original normal by `cubie.orientation`, and returns the sticker whose world normal now matches `FACE_NORMALS[face]`.
- `isSolved(state, mode)`:
  - **`"color"` mode**: Each of the 6 faces simply needs 9 stickers sharing the same `homeFace` color. Center rotation doesn't matter.
  - **`"picture"` mode**: Every single cubie must share **one rigid-body orientation `refOrient`** (so even if the whole cube was rotated by middle-slice `M/E/S` turns, every portrait piece aligns upright relative to every other piece!).

### E. Bridging Engine ↔ Three.js: [src/scene/mathBridge.ts](../../src/scene/mathBridge.ts)

This tiny 36-line file is the *only* translator between Layer A's `RotationMatrix3` and Three.js's `THREE.Quaternion`:

```ts
const _mat4 = new THREE.Matrix4(); // Hoisted to avoid GC allocations!

export function rotationMatrixToQuaternion(
  matrix: RotationMatrix3,
  out: THREE.Quaternion = new THREE.Quaternion(),
): THREE.Quaternion {
  const m = matrix.toTuple();
  _mat4.set(
    m[0], m[1], m[2], 0,
    m[3], m[4], m[5], 0,
    m[6], m[7], m[8], 0,
    0, 0, 0, 1,
  );
  return out.setFromRotationMatrix(_mat4);
}
```

Notice two classic Three.js patterns here:
1. **`_mat4` is hoisted at module scope**: Converting 26 cubies after every turn creates **zero** temporary `Matrix4` garbage objects.
2. **Optional `out` parameter**: Callers like `SliceAnimator.snapMeshesToState()` pass `group.quaternion` directly as `out`, mutating it in place with zero heap allocation!
3. **`moveSpecToAxisAngle(spec)`**: Converts `spec.axis` (`"x" | "y" | "z"`) into a unit `THREE.Vector3` and `spec.quarterTurns * (Math.PI / 2)` radians.

---

## 3. Hands-On Lab

### Lab 1: Run the Pure-Node Math Parity Tests
```bash
pnpm test src/engine/cubeState.test.ts src/scene/mathBridge.test.ts
```

`mathBridge.test.ts` actually verifies **all 27 moves** by rotating positions and orientations with Three.js `Quaternion.setFromAxisAngle` and proving they match `src/engine/`'s exact integer `RotationMatrix3`!

### Lab 2: Trace One Corner by Hand (`[1, 1, 1]`)
Trace the **RUF corner** starting at `pos = [1, 1, 1]`, `orientation = IDENTITY`, through move **`R`** (`axis: "x"`, `layer: 1`, `quarterTurns: -1`):
1. `fromAxisQuarterTurns("x", -1)` = `[1, 0, 0, 0, 0, 1, 0, -1, 0]`.
2. Multiply by `[1, 1, 1]`:
   - `x' = 1`
   - `y' = z = 1`
   - `z' = -y = -1`
3. Result: The RUF corner moves to `[1, 1, -1]` (the **URB** slot)! Visualize turning the Right face clockwise toward the back—top-front indeed goes to top-back!

---

## 4. Check Your Understanding

<details>
<summary><strong>1. Looking at the Front face (<code>+Z</code>), why is a clockwise <code>F</code> turn <code>-90°</code> instead of <code>+90°</code>?</strong></summary>

By the right-hand rule, pointing your right thumb along `+Z` (toward you) makes your fingers curl **counter-clockwise**. So clockwise `F` is negative (`-Math.PI / 2`).
</details>

<details>
<summary><strong>2. What breaks if <code>applyMove</code> does <code>cubie.orientation.multiply(rot)</code> instead of <code>rot.multiply(cubie.orientation)</code>?</strong></summary>

After a cubie has already been rotated once, right-multiplying rotates it around its *own local* axes instead of the cube's fixed world axes, so its stickers point in the wrong directions even though `pos` is correct.
</details>

<details>
<summary><strong>3. Why does <code>createSolvedCube()</code> skip <code>[0, 0, 0]</code> and produce 26 cubies instead of 27?</strong></summary>

Because `(0, 0, 0)` sits completely hidden inside the center of the 3×3×3 cube—it has no stickers and never needs to be rendered or tracked. The visual void inside is instead filled by a single matte spherical core (Lesson 04).
</details>

<details>
<summary><strong>4. In <code>isSolved(state, "picture")</code>, why compare against <code>state.cubies[0].orientation</code> instead of <code>RotationMatrix3.IDENTITY</code>?</strong></summary>

Because middle-slice turns (`M`, `E`, `S`) can rotate the entire cube's solved frame relative to world axes. Comparing every cubie against a reference cubie (`cubies[0]`) recognizes a picture-solved cube at *any* whole-cube orientation!
</details>

---

[← Lesson 01](./01-big-picture-and-architecture.md) · [Course Index](./README.md) · [Next: Lesson 03 — WebGL Viewport, Camera & Render Loop →](./03-webgl-viewport-camera-and-render-loop.md)
