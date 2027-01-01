# Lesson 08 — Raycasting & 3D Drag Interaction

- **Prerequisites**: [Lesson 06](./06-slice-animation-pivots-and-quaternions.md) & [Lesson 07](./07-camera-controls-and-view-relative-moves.md).
- **Files Covered**:
  - [src/scene/interaction/dragController.ts](../../src/scene/interaction/dragController.ts)
  - [src/scene/interaction/dragMath.ts](../../src/scene/interaction/dragMath.ts)
  - [src/scene/interaction/dragMath.test.ts](../../src/scene/interaction/dragMath.test.ts)
- **Key Concepts Learned**: Normalized Device Coordinates (NDC), `THREE.Raycaster`, fast `Box3` hover proxy, capture-phase event arbitration, multi-touch safety, normal matrix transform, **2D screen-space tangent projection**, cross-product rotation axis, and explicit drag state machines.

---

## 1. Mental Model: Shooting a Laser + Projecting Your Drag

When you click and drag a sticker in 3D, two distinct problems must be solved:

1. **Picking (Which sticker & which face did you touch?)**:
   Shoot an invisible laser ray from the camera through your cursor pixel (`THREE.Raycaster`) and see which mesh triangle it hits first.
2. **Direction (Which of the 2 slices should twist, and which way?)**:
   Every face lies in a 2D plane with **two possible tangent axes** (for example, on the Front `+Z` face you can drag **horizontally along `X`** to turn a row, or **vertically along `Y`** to turn a column).
   Project both 3D axes onto the 2D screen, see which one best lines up with your mouse drag `(deltaX, deltaY)`, and use the **right-hand rule cross product** `faceNormal × dragTangent` to find the exact rotation axis and sign!

```text
  pointerdown on sticker
         │
         ▼
   [ IDLE ] ──(hit cubie)──▶ [ DRAG_PENDING ]  (disable OrbitControls!)
      ▲                           │
      │                           ├──(hypot(dx,dy) < 7px)── wait (ignore clicks/jitter)
      │                           │
      │                           └──(hypot(dx,dy) >= 7px)──▶ resolveDragSlice()
      │                                                             │
      │                                                             ▼
      └──(pointerup: commit / double / snap-back; or cancel)── [ DRAG_SLICE ]
```

---

## 2. One-by-One Code Walkthrough

### A. Raycasting & State Machine: [src/scene/interaction/dragController.ts](../../src/scene/interaction/dragController.ts)

#### 1. Screen Pixels → Normalized Device Coordinates (NDC)
Three.js `Raycaster.setFromCamera()` expects **NDC** coordinates where the canvas spans `[-1, +1]` horizontally and **`[+1` top, `-1` bottom]** vertically (note the **flipped Y axis** vs DOM pixels!):

```ts
this.pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
this.pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
this.raycaster.setFromCamera(this.pointerNdc, this.camera);
```

#### 2. Performance: Cached `DOMRect` & 12-Triangle Hover Proxy
Calling `getBoundingClientRect()` forces browser layout recalculation, and raycasting all 81 rounded meshes on every single `pointermove` is wasteful just to change the mouse cursor!

- **`cachedRect`**: Cached until `invalidateRect()` is called on resize (and refreshed once on `pointerdown`).
- **`CUBE_HOVER_BOX`**: A simple `Box3(-1.475..+1.475)`. While hovering in `IDLE`, `raycaster.ray.intersectsBox(CUBE_HOVER_BOX)` runs an ultra-fast analytic slab test to swap `cursor: pointer` vs `grab`. Full mesh `intersectObjects(this.cubeRig.pickableMeshes, false)` runs **only** on `pointerdown`!

#### 3. Capture-Phase Preemption & Multi-Touch Safety
```ts
this.domElement.addEventListener("pointerdown", this.handlePointerDown, { capture: true });
```

- **`{ capture: true }`**: Runs *before* `OrbitControls`/`ArcballControls`! If the ray hits a cubie, `dragController` calls `this.cameraController.setEnabled(false)` so dragging a sticker twists the cube instead of orbiting the camera. If the ray misses the cube (background click), `cameraController` stays enabled and orbits smoothly.
- **`setPointerCapture(event.pointerId)`**: Keeps receiving `pointermove`/`pointerup` even if your cursor drags outside the `<canvas>`.
- **Multi-touch guard**: If a second finger touches down (`event.pointerId !== this.activePointerId`), `cancelActiveDrag()` snaps the slice back cleanly so pinch-to-zoom works on mobile!

#### 4. Transforming the Hit Face Normal to World Space
`hit.face.normal` is in the **mesh's local coordinates** (for a sticker on a rotated cubie, that normal might still read `(0, 0, 1)` locally!).

```ts
hit.object.updateWorldMatrix(true, false);
this.normalMatrix.getNormalMatrix(hit.object.matrixWorld);
this.worldNormal.copy(hit.face.normal).applyMatrix3(this.normalMatrix).normalize();

const snappedFace = snapNormalToFace(this.worldNormal);
this.faceNormal = FACE_NORMALS[snappedFace];
```

`getNormalMatrix` computes the inverse-transpose upper-3×3 of `matrixWorld`—the mathematically correct way to transform surface normals in 3D graphics. Then `snapNormalToFace()` snaps it cleanly to one of the 6 exact `FACE_NORMALS`.

#### 5. Threshold, Continuous Angle, Flick Velocity & Commit
- **`DRAG_THRESHOLD_PX = 7`**: Stays in `DRAG_PENDING` until movement ≥ `7px` so taps and micro-jitters don't trigger accidental moves.
- **Projected drag angle**:
  ```ts
  const projPx = dx * candidate.screenDirX + dy * candidate.screenDirY;
  const rawAngle = Math.max(-Math.PI, Math.min(Math.PI, projPx * RADIANS_PER_PIXEL));
  const angle = rawAngle * candidate.sign;
  ```
- **Velocity tracking**: `angularVelocity = (angle - lastAngle) / dtSec` (`dtSec` clamped `>= 0.004s` to prevent division by zero).
- **On `pointerup`**, pick `quarterTurns`:
  - `|angle| >= 135°` (`DOUBLE_TURN_ANGLE_RAD`) → **`2`** (180° double turn!)
  - `|angle| >= 0.44 rad` (`~25°`, `COMMIT_ANGLE_RAD`) **OR** fast flick (`|velocity| >= 2.2 rad/s` and `|angle| > 0.12`) → **`±1`**
  - Otherwise → **`0`** (elastic snap back to where it started!)

### B. 2D-to-3D Drag Projection Math: [src/scene/interaction/dragMath.ts](../../src/scene/interaction/dragMath.ts)

This is the cleanest 3D math function in the entire repo. Trace `resolveDragSlice()`:

1. Project the 3D hit point into 2D canvas pixels:
   ```ts
   out.copy(worldPoint).project(camera); // world -> NDC [-1, +1]
   out.x = (out.x * 0.5 + 0.5) * width;  // NDC -> pixels
   out.y = (-out.y * 0.5 + 0.5) * height;
   ```
2. Loop over the 3 world axes (`x`, `y`, `z`):
   - **Skip** the axis parallel to `faceNormal` (`|dot| > 0.1`)—pushing straight into a face can't twist it!
   - For each of the remaining **2 orthogonal tangents**, project `worldHitPoint + tangent` to screen pixels, giving the 2D direction vector `(sx, sy)` of that axis *as seen by the player right now* (normalized to length `1`).
   - Compute `dot = sx * deltaX + sy * deltaY`. Whichever tangent gives the larger `|dot|` matches the user's drag best!
3. If `dot < 0`, flip `_tangent` and `(sx, sy)` so the tangent points **in the same direction as the drag**.
4. **The Magic Cross Product** (right-hand rule!):
   ```ts
   // faceNormal × dragTangent = rotation axis & sign!
   _rotVec.crossVectors(_normal, _tangent);
   ```
   **Sanity-check it yourself!**
   - Suppose you click the **Front face** (`_normal = [0, 0, +1]`) on the **top row** (`cubiePos = [0, +1, +1]`), and drag **right** (`_tangent = [+1, 0, 0]`).
   - Compute `[0, 0, +1] × [+1, 0, 0]` = **`[0, +1, 0]` (`+Y`, `sign = +1`)**.
   - Look at the top slice from above (`+Y`): dragging the front edge to the right spins the top slice **counter-clockwise** (`U'`), which *is* a **positive (`+90°`)** rotation around `+Y`!
   - Every single face and camera angle works automatically!
5. Finally, `findMoveForSlice(axis, layer, quarterTurns)` looks up the matching canonical `Move` from `MOVE_SPECS`.

---

## 3. Hands-On Lab

### Lab 1: Run the Drag Math Tests
```bash
pnpm test src/scene/interaction/dragMath.test.ts
```

Read [src/scene/interaction/dragMath.test.ts](../../src/scene/interaction/dragMath.test.ts) to see how dragging horizontally and vertically on `F`, `R`, `U`, and angled views is verified against `MOVE_SPECS` without a browser!

### Lab 2: Feel Flick vs Snap-Back Live
Run `pnpm dev` and test three drags on the cube:
1. Drag a sticker just **~10°** slowly and release → snaps cleanly back (`quarterTurns = 0`).
2. Make a tiny **fast flick** (`> 2.2 rad/s`) → completes the `90°` turn!
3. Drag past **135°** (`~125px`+) and release → commits a **`180°` double turn** (`R2`, `U2`, etc.)!

---

## 4. Check Your Understanding

<details>
<summary><strong>1. Why is the Y coordinate negated when converting DOM pixels to Three.js NDC?</strong></summary>

Because DOM/CSS coordinates increase **downward** (`y = 0` at the top of the viewport), whereas Three.js NDC increases **upward** (`y = +1` at the top, `y = -1` at the bottom).
</details>

<details>
<summary><strong>2. Why does <code>CubeDragController</code> attach <code>pointerdown</code> with <code>{ capture: true }</code>?</strong></summary>

So it runs *before* `OrbitControls`/`ArcballControls`'s own `pointerdown` listener. When a raycast hits the cube, `dragController` disables camera controls immediately so dragging a face twists the slice rather than orbiting the scene.
</details>

<details>
<summary><strong>3. Why use <code>hit.face.normal</code> transformed by <code>normalMatrix.getNormalMatrix(hit.object.matrixWorld)</code> instead of reading <code>hit.face.normal</code> directly?</strong></summary>

Because `hit.face.normal` is stored in the sticker geometry's local space (always `(0, 0, 1)` for every `ShapeGeometry`!). Only after transforming by the mesh's world normal matrix does it point along the face's actual current world direction.
</details>

<details>
<summary><strong>4. Why does <code>resolveDragSlice()</code> test <code>|dot|</code> against projected 2D screen tangents instead of world-space drag vectors?</strong></summary>

Mouse and touch drags happen in **2D screen pixels**. Projecting the two candidate 3D tangent axes into screen space accounts automatically for perspective foreshortening and any camera orbit/tumble angle!
</details>

---

[← Lesson 07](./07-camera-controls-and-view-relative-moves.md) · [Course Index](./README.md) · [Next: Lesson 09 — Solver, Web Worker, Timeline & Sharing →](./09-solver-web-worker-timeline-and-sharing.md)
