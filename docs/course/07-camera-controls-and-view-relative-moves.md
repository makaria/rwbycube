# Lesson 07 — Camera Controls & View-Relative Moves

- **Prerequisites**: [Lesson 03](./03-webgl-viewport-camera-and-render-loop.md).
- **Files Covered**:
  - [src/scene/camera/cameraController.ts](../../src/scene/camera/cameraController.ts)
  - [src/scene/camera/viewBasis.ts](../../src/scene/camera/viewBasis.ts)
  - [src/scene/camera/viewBasis.test.ts](../../src/scene/camera/viewBasis.test.ts)
- **Key Concepts Learned**: `OrbitControls` damping & pole lock, lazy-loading `ArcballControls`, `camera.up` recovery, `modeGeneration` race guards, dot-product axis matching, and cross-product right-handed basis calculation.

---

## 1. Mental Model: Two Ways to Hold a Camera + Smart Keyboard Keys

When orbiting around a 3D cube, users expect two very different behaviors:

1. **`ArcballControls` (`"free-tumble"`, default, lazily loaded)**: Like holding a glass snow globe in your hands. You can roll it smoothly in **any** direction with zero pole lock (`dampingFactor: 8`)—which freely tilts `camera.up`!
2. **`OrbitControls` (`"orbit"`)**: Like walking around a statue on a pedestal. The horizon stays upright (`+Y` is always Up), and you can't flip completely upside down over the north/south poles.

And when the user presses **`R`** on the keyboard, which face should turn?
- If you hard-coded `R` to always turn the Red (`+X`) face, pressing `R` after orbiting behind the cube would turn the face on the **left** side of your screen!
- **`viewBasis.ts`** fixes that by inspecting the camera's current quaternion and mapping screen-relative **Front / Up / Right** to the nearest canonical cube faces.

---

## 2. One-by-One Code Walkthrough

### A. Dual Camera Controller: [src/scene/camera/cameraController.ts](../../src/scene/camera/cameraController.ts)

#### Default `OrbitControls`
```ts
const orbit = new OrbitControls(this.camera, this.domElement);
orbit.enableDamping = true;
orbit.dampingFactor = 0.08;
orbit.enablePan = false;
orbit.minDistance = this.minDistance;
orbit.maxDistance = this.maxDistance;
orbit.addEventListener("start", this.onStart);
orbit.addEventListener("change", this.onChange);
```

- **`enableDamping: true`**: Gives drags smooth physical inertia. (Remember Lesson 03: `CubeViewport.renderFrame()` keeps calling `cameraController.update()` until velocity settles below `1e-8`, then sleeps at 0% GPU.)
- **`enablePan: false`**: Keeps the cube centered at `(0, 0, 0)` so users can't accidentally drag it off-screen.
- **`"start"` → `onStart`**: Cancels any running `Reset View` tween so user input wins instantly.
- **`"change"` → `onChange`**: Calls `requestRender()` to wake the demand-driven render loop.

#### Lazy-Loaded `ArcballControls` (`"free-tumble"`)
```ts
private async loadAndAttachArcball(generation: number): Promise<void> {
  if (!this.arcballCtor) {
    const mod = await import("three/addons/controls/ArcballControls.js");
    this.arcballCtor = mod.ArcballControls;
  }
  if (this.disposed || generation !== this.modeGeneration || this.mode !== "free-tumble") {
    return;
  }
  this.detachControls();
  this.controls = this.createArcballControls(this.arcballCtor);
  this.controls.update();
  this.onChange();
}
```

Notice two clean engineering details:
1. **Dynamic `import()`**: Remember `vite.config.ts` excluded `ArcballControls` from `vendor-three`! Users who never enable Free-Tumble never download it.
2. **`modeGeneration` guard**: If the user toggles `free-tumble → orbit` while the module chunk is still downloading, the stale promise returns without hijacking the camera back to Arcball!
3. **`arcball.setGizmosVisible(false)`**: Hides Arcball's default debug wireframe sphere so the cube stays clean.

#### The `camera.up` Recovery Gotcha
When switching **back** from `"free-tumble"` to `"orbit"`, `camera.up` might be pointing sideways or upside down (e.g. `(0.7, -0.7, 0)`). If you simply attached `OrbitControls` without resetting `up`:

```ts
this.detachControls();
// Restore +Y up before attaching OrbitControls so it never gets stuck upside down.
this.camera.up.copy(UP_VECTOR);
this.camera.lookAt(ORIGIN);
this.controls = this.createOrbitControls();
this.controls.update();
```

`OrbitControls` assumes `camera.up` is `(0, 1, 0)` when computing polar/azimuth angles—forgetting that line makes the camera behave strangely or flip upside down!

#### Resizing Sync (`syncAfterResize()`)
After `CubeViewport.resize()` adjusts `camera.position`, `OrbitControls` just needs `controls.update()`, whereas `ArcballControls` caches its own internal camera snapshot and needs `controls.setCamera?.(this.camera)`.

### B. View-Relative Keyboard Mapping: [src/scene/camera/viewBasis.ts](../../src/scene/camera/viewBasis.ts)

How do you turn the camera's 3D rotation (`cameraQuat`) into a discrete cube face mapping (`{ F, B, U, D, R, L }`)?

```text
  Local camera axes:
    camera looks down  -Z   ==>   +Z points FROM the cube TOWARD the viewer!
    camera top is      +Y   ==>   +Y points UP on screen!
```

Step by step inside `mapViewFaceToCanonical(viewFace, cameraQuat)`:

1. **Rotate camera local axes into world space** (using hoisted `_camFront`, `_camUp` for zero allocation):
   ```ts
   _camFront.set(0, 0, 1).applyQuaternion(cameraQuat).normalize();
   _camUp.set(0, 1, 0).applyQuaternion(cameraQuat).normalize();
   ```
2. **Snap `_camFront` to the nearest cube face** using **dot product** (`findClosestFace`):
   - Recall: the dot product of two unit vectors equals `cos(θ)`—it's **`+1`** when pointing the exact same way, `0` when perpendicular, and `-1` when opposite.
   - Whichever of the 6 `FACE_NORMALS` gives the largest dot product with `_camFront` is `frontFace`!
3. **Snap `_camUp` to the nearest *orthogonal* cube face**:
   - Passes `_frontVec` as `excludeNormal`, skipping any face where `|dot(n, _frontVec)| > 0.01`.
   - That guarantees `upFace` is always strictly `90°` perpendicular to `frontFace`—even if the camera is staring almost straight down at the top face!
4. **Compute `rightFace` with the Cross Product**:
   ```ts
   // Right-handed basis: Up × Front = Right  (check: +Y × +Z = +X!)
   _rightVec.crossVectors(_upVec, _frontVec);
   const rightFace = findExactFace(_rightVec);
   ```
5. **Opposite faces are trivial**: `B = OPPOSITE_FACE[frontFace]`, `D = OPPOSITE_FACE[upFace]`, `L = OPPOSITE_FACE[rightFace]`.

---

## 3. Hands-On Lab

### Lab 1: Run the Camera-Basis Mapping Tests
```bash
pnpm test src/scene/camera/viewBasis.test.ts
```

Inspect [src/scene/camera/viewBasis.test.ts](../../src/scene/camera/viewBasis.test.ts) to see tests covering default front view, orbited side/back views, and upside-down rolled views.

### Lab 2: Try Upside-Down Keyboard Moves Live
Run `pnpm dev`, open **Settings → Camera Mode → Free-Tumble**, tumble the cube so **Weiss (White, `L`)** faces you and **Ozpin (Green, `D`)** is on top, then press **`R`**, **`U`**, and **`F`**. Watch the faces on your **screen's** right, top, and front turn every single time! Then switch back to **Orbit** and watch `camera.up` smoothly return to upright.

---

## 4. Check Your Understanding

<details>
<summary><strong>1. Why does <code>mapViewFaceToCanonical()</code> transform <code>(0, 0, 1)</code> instead of <code>(0, 0, -1)</code> for <code>_camFront</code>?</strong></summary>

In Three.js, a camera looks down its local **`-Z`** axis. So local **`+Z`** points *back from the cube toward the viewer*—which matches the outward normal of the cube face closest to the viewer (`FACE_NORMALS["F"] = [0, 0, +1]`).
</details>

<details>
<summary><strong>2. Why does <code>findClosestFace(_camUp, _frontVec)</code> exclude faces not orthogonal to <code>_frontVec</code>?</strong></summary>

When viewing near a 45° edge, `_camUp` could otherwise snap to the same face as `_frontVec` (or its opposite), producing a degenerate basis where `Up × Front = (0, 0, 0)`. Filtering to orthogonal faces guarantees a valid 3D right-handed basis at every camera angle.
</details>

<details>
<summary><strong>3. What goes wrong if you don't restore <code>camera.up.set(0, 1, 0)</code> when switching from <code>ArcballControls</code> back to <code>OrbitControls</code>?</strong></summary>

`ArcballControls` rotates `camera.up` freely as you tumble. `OrbitControls` relies on `camera.up` being `(0, 1, 0)` to define the horizon, so leaving a rolled `up` vector causes tilted or inverted orbit controls.
</details>

<details>
<summary><strong>4. Why does <code>CubeCameraController.syncAfterResize()</code> call <code>setCamera()</code> for Arcball?</strong></summary>

Because `ArcballControls` maintains internal camera state that must be re-synced when `CubeViewport.resize()` adjusts `camera.position` to preserve zoom.
</details>

---

[← Lesson 06](./06-slice-animation-pivots-and-quaternions.md) · [Course Index](./README.md) · [Next: Lesson 08 — Raycasting & 3D Drag Interaction →](./08-raycasting-and-3d-drag-interaction.md)
