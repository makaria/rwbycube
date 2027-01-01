# Lesson 03 — WebGL Viewport, Camera & Render Loop

- **Prerequisites**: [Lesson 02](./02-3d-math-and-canonical-cube-engine.md).
- **Files Covered**:
  - [src/scene/CubeViewport.ts](../../src/scene/CubeViewport.ts)
  - [src/scene/CubeViewport.framing.test.ts](../../src/scene/CubeViewport.framing.test.ts)
- **Key Concepts Learned**: The Three.js "Big Four" (`Scene`, `PerspectiveCamera`, `WebGLRenderer`, `domElement`), color management & tone mapping, DPR & `device-pixel-content-box`, FOV framing math, `setViewOffset()`, demand-driven 0%-GPU render loop, staged async startup, WebGL context loss recovery, and `.dispose()`.

---

## 1. Mental Model: Setting Up a Photography Studio

Every Three.js app is built from the same **four core objects**:

```text
  THREE.Scene              --> The empty studio room holding lights & the cube
  THREE.PerspectiveCamera  --> The camera lens (FOV, aspect ratio, near/far clip)
  THREE.WebGLRenderer      --> The camera sensor & darkroom that renders pixels
  renderer.domElement      --> The HTML <canvas> inserted into <main ref={stageRef}>
```

`CubeViewport` is the **director** of that studio. It wires together lighting, materials, geometry, camera controls, slice animation, raycast dragging, and the solve particle burst—all behind one clean class with zero React imports.

---

## 2. One-by-One Code Walkthrough: [src/scene/CubeViewport.ts](../../src/scene/CubeViewport.ts)

### A. Camera & Renderer Setup

```ts
const CAMERA_FOV_DEG = 38;
const CAMERA_NEAR = 0.1;
const CAMERA_FAR = 100;
```

- **Why `38°` vertical FOV?** Standard games use `60°–75°`, which makes close objects look fish-eyed and distorted. A narrower `38°` FOV mimics a **~50mm studio portrait lens**, keeping the cube's faces looking square and crisp.
- **Why `near = 0.1, far = 100`?** The depth buffer has finite precision spread across `[near, far]`. Setting `near` too tiny (like `0.0001`) ruins depth precision and causes **Z-fighting flicker** between cubies and stickers.

```ts
this.renderer = new THREE.WebGLRenderer({
  antialias: true,
  alpha: true,
  powerPreference: "default",
});
this.renderer.outputColorSpace = THREE.SRGBColorSpace;
this.renderer.toneMapping =
  lightingMode === "unlit" ? THREE.NoToneMapping : THREE.NeutralToneMapping;
this.renderer.toneMappingExposure = 1.08;
```

- **`alpha: true`**: Leaves the WebGL background transparent so the app's CSS light/dark theme shows seamlessly behind the cube.
- **`powerPreference: "default"`**: Avoids waking a power-hungry discrete GPU on dual-GPU laptops when rendering ~81 meshes.
- **`SRGBColorSpace` + `NeutralToneMapping`**: Modern Three.js does lighting math in **linear** light and converts back to sRGB for monitors. `NeutralToneMapping` preserves brand colors (Yang's `#FFCC00` yellow and Weiss's `#FFFFFF` white) accurately, unlike `ACESFilmicToneMapping` which pushes yellows toward orange.

### B. Crisp Drawing Buffer & DPR Capping: `computeDrawingBufferSize()`

On a Retina/3× phone, `window.devicePixelRatio` can be `3` or more—rendering `3² = 9×` as many pixels for almost no visible gain.

`computeDrawingBufferSize()` caps DPR at **`maxDpr = 2`** and prefers exact integer `ResizeObserverEntry.devicePixelContentBoxSize` pixels when the browser provides them (avoiding fractional-DPR blurriness):

```ts
this.renderer.setPixelRatio(1);
this.renderer.setSize(initialSize.bufferWidth, initialSize.bufferHeight, false);
```

Notice the third argument **`false`** (`updateStyle = false`). CSS already sizes the canvas to `width: 100%; height: 100%`. Telling Three.js *not* to overwrite inline CSS dimensions prevents `ResizeObserver` feedback loops!

### C. Responsive Framing Math: `computeIdealCameraDistance()`

`THREE.PerspectiveCamera.fov` controls only the **vertical** FOV. On a tall portrait phone (`375 × 812`, `aspect ≈ 0.46`), the **horizontal** FOV shrinks dramatically—so a naive fixed distance clips the left and right corners of the cube!

Look at the exact trigonometry in `CubeViewport.ts`:

```ts
const vFov = THREE.MathUtils.degToRad(fovDeg);
const hFov = 2 * Math.atan(Math.tan(vFov / 2) * aspect);
const limitingHalfFov = Math.min(vFov, hFov) / 2;

const hudPadding = safeH < 520 ? 1.26 : 1.15;
return (CUBE_BOUNDING_RADIUS / Math.sin(limitingHalfFov)) * hudPadding;
```

```text
          camera
            /\
           /  \  limitingHalfFov = min(vFov, hFov) / 2
          /    \
         /  ()  \  bounding sphere radius = 2.6
        /________\

   sin(limitingHalfFov) = radius / distance
   => distance = radius / sin(limitingHalfFov)
```

- Using `Math.min(vFov, hFov)` guarantees the cube fits inside **both** tall phones and ultrawide monitors.
- `hudPadding` adds `15%` breathing room normally (or `26%` on short landscape phones `< 520px` so the HUD bars never cover the cube).
- When the user zooms in/out and then resizes the window, `computeRescaledCameraDistance()` preserves their **relative zoom ratio** clamped to `[0.55, 2.1]`.

### D. Shifting the Cube Without Resizing: `applyCameraViewOffset()`

When the desktop floating sidebar (`400px`) opens on the right, the cube would sit half-behind it. Instead of changing the `<canvas>` width, `CubeViewport` uses Three.js's built-in off-axis frustum shift:

```ts
const offsetX = Math.min(this.currentOverlayInsetPx / 2, this.lastWidth * 0.28);
this.camera.setViewOffset(
  this.lastWidth, this.lastHeight,
  offsetX, 0,
  this.lastWidth, this.lastHeight,
);
```

Think of sliding a cardboard frame slightly right in front of your camera lens—the cube smoothly glides into the center of the open left space while the `<canvas>` stays full-screen and layout shift is **zero**.

### E. Demand-Driven Render Loop: `requestRender()` & `renderFrame()`

A naive Three.js tutorial writes:

```ts
// Bad: spins GPU at 100% forever even when nothing moves!
function animate() {
  requestAnimationFrame(animate);
  renderer.render(scene, camera);
}
```

`rwbycube` sleeps at **0% GPU when idle**:

1. Nothing schedules a frame unless `requestRender()` is called (user drags, slice animates, window resizes, texture finishes loading, or `OrbitControls` fires `"change"`).
2. Inside `renderFrame(nowMs)`:
   - **Clamp `dt` to `<= 0.05s`**: If the user switches browser tabs for 10 seconds and comes back, animations advance smoothly by 50ms instead of teleporting.
   - **Smoothly interpolate**:
     - `resetTween`: Cubic ease-out (`1 - (1 - t)³`) back to `DEFAULT_CAMERA_DIR = (1, 0.85, 1.15).normalize()`.
     - `currentOverlayInsetPx`: Frame-rate-independent exponential smoothing (`1 - Math.exp(-14 * dt)`).
     - `sliceAnimator.update(dt)` and `solveBurst.update(dt)`.
   - **Check if the camera actually moved** (comparing against hoisted `prevCamPos` and `prevCamQuat` with threshold `1e-8`).
   - Only call `this.renderer.render(this.scene, this.camera)` when something changed.
   - Only schedule the *next* `requestAnimationFrame` if damping, a tween, an animation, or particles are still active!

Notice how **zero** `new THREE.Vector3()` or `new THREE.Quaternion()` calls happen inside `renderFrame()`. All scratch vectors (`prevCamPos`, `prevCamQuat`, `tweenTarget`, `resizeTarget`, `resizeOffset`, `ORIGIN`, `UP_VECTOR`) are pre-allocated once on the class/module.

### F. Staged Async Startup: `CubeViewport.create()`

Building the scene, baking the studio lighting environment (`PMREMGenerator`), and compiling WebGL shaders in one synchronous block can freeze the browser's first paint.

`CubeViewport.create()` yields to the main thread (`scheduler.yield()` with `setTimeout(..., 0)` fallback) across three stages:
1. Construct scene, camera, renderer, and cube meshes (`deferStartup: true`).
2. Yield → `viewport.lighting.warmEnvironment()` (bake studio IBL reflections).
3. Yield → `await viewport.renderer.compileAsync(scene, camera)` (compile GLSL shaders without stalling the first frame).
4. Call `viewport.requestRender()`.

It also checks `isCancelled?.()` between every stage so React 19 `StrictMode`'s dev double-mount immediately calls `dispose()` on the discarded first viewport!

### G. WebGL Context Loss & Full Disposal

GPU drivers can reclaim WebGL contexts (backgrounded mobile tabs, GPU resets). `CubeViewport` listens to:
- `webglcontextlost`: Calls `event.preventDefault()`, sets `this.contextLost = true`, cancels any queued `rAF`, and tells React to show a recovery notice.
- `webglcontextrestored`: Clears `contextLost`, calls `this.lighting.rebakeEnvironment()` (GPU-only render targets are wiped during context loss!), and triggers `requestRender()`.

And `dispose()` releases **everything** in reverse order because JavaScript's garbage collector does **not** free GPU buffers:
- Cancels `rAF`, disconnects `ResizeObserver`, removes all window/canvas listeners.
- Calls `.dispose()` on `dragController`, `sliceAnimator`, `solveBurst`, `cameraController`, `cubeRig`, `materials`, `lighting`, and `renderer`.
- Calls `renderer.forceContextLoss()` on permanent teardown (only when not already lost) to eagerly free the browser's limited WebGL context slots.

---

## 3. Hands-On Lab

### Lab 1: Run the Framing Math Tests
```bash
pnpm test src/scene/CubeViewport.framing.test.ts
```

Read through the assertions in [src/scene/CubeViewport.framing.test.ts](../../src/scene/CubeViewport.framing.test.ts) to see how `computeIdealCameraDistance`, `computeRescaledCameraDistance`, and `computeDrawingBufferSize` are verified without WebGL.

### Lab 2: Check Zero-Idle-GPU & Resize in DevTools
Run `pnpm dev`, open the app, and resize the browser window from desktop (`1280×800`) down to mobile (`375×812`). Watch the cube smoothly stay framed—never clipped on either narrow portrait or short landscape screens. Open the Settings panel on desktop and notice the cube glide left while the canvas border stays still.

---

## 4. Check Your Understanding

<details>
<summary><strong>1. Why does <code>CubeViewport</code> pass <code>false</code> as the third argument to <code>renderer.setSize(bufferWidth, bufferHeight, false)</code>?</strong></summary>

Because the third argument is `updateStyle`. CSS (`width: 100%; height: 100%`) already owns the display size; letting Three.js write inline pixel widths/heights can trigger fractional rounding artifacts and `ResizeObserver` loops.
</details>

<details>
<summary><strong>2. On a tall mobile portrait screen (<code>375×812</code>), which FOV limits the cube's size—vertical or horizontal?</strong></summary>

The **horizontal** FOV! Because `aspect = 375/812 ≈ 0.46 < 1`, `hFov` is much narrower than `vFov = 38°`. Using `Math.min(vFov, hFov) / 2` pulls the camera back far enough so left and right corners never clip.
</details>

<details>
<summary><strong>3. Why is <code>dt</code> clamped to <code>0.05</code> seconds in <code>renderFrame()</code>?</strong></summary>

If a user switches tabs and returns 5 seconds later, `nowMs - lastFrameMs` would be `5000ms`. Clamping visual `dt` prevents tweens and particle bursts from jumping past completion in one frame. (By contrast, the *speedrun timer* uses raw `performance.now()` so alt-tabbing can't pause a solve!)
</details>

<details>
<summary><strong>4. Why must <code>handleContextRestored</code> call <code>this.lighting.rebakeEnvironment()</code>?</strong></summary>

Because the `PMREMGenerator` environment map is a GPU-only `WebGLRenderTarget`. When WebGL loses context, GPU memory is wiped—so even though our TypeScript state and scene graph are intact, the environment reflection map must be re-rendered on restore.
</details>

---

[← Lesson 02](./02-3d-math-and-canonical-cube-engine.md) · [Course Index](./README.md) · [Next: Lesson 04 — Geometry, Scene Graph & UV Slicing →](./04-geometry-scene-graph-and-uv-slicing.md)
