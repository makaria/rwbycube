# Three.js Best Practices Handbook (`rwbycube`)

Comprehensive reference for building a smooth, leak-free, 60fps Three.js game (targeting modern Three.js `r170+`). Examples map directly to `rwbycube`’s 4-layer architecture.

---

## 1. Architecture & React Isolation

- **Keep Three.js out of React**: Put all `THREE.*` imports, `WebGLRenderer`, and `requestAnimationFrame` loops inside `src/scene/`. React (`src/App.tsx`, `src/components/`) only mounts a container `<div>` and sends coarse commands (`setTheme`, `setCameraMode`, `setLightingMode`, `resetCamera`).
- **Never store 60fps state in React**: Camera positions, quaternions, and slice drag angles change every frame—storing them in `useState` triggers 60 React re-renders/sec and causes stutter.
- **Canonical state lives in pure TypeScript**: Keep game rules, move validation, and exact integer transforms (`RotationMatrix3`) in `src/engine/`. Sync 3D meshes *from* canonical state; never treat WebGL mesh positions as the source of truth.

---

## 2. Scene Graph, Pivots & Quaternions

- **Local vs. World Space**: Every `Object3D` stores `position` and `quaternion` relative to its **parent**.
- **Use `pivot.attach(child)` instead of `pivot.add(child)`** when grouping a rotating slice:
  - `add()` preserves *local* coordinates (so a cubie jumps if the pivot has a different transform).
  - `attach()` preserves **world** position and rotation automatically—and detaching back to `cubeGroup` via `cubeGroup.attach(cubie)` keeps the cubie in its new world spot.
- **Prefer Quaternions over Euler angles**:
  - Euler `(x, y, z)` rotations suffer from **gimbal lock** and order-dependent surprises when rotating arbitrary axes.
  - Use `Quaternion.setFromAxisAngle(axis, angle)` or `Quaternion.slerp()` for smooth 3D rotations.
- **Snap after every turn**: Floating-point multiplications accumulate tiny errors (`0.9999998`). After a slice turn finishes, overwrite each cubie’s `position` and `quaternion` directly from `src/engine/`’s exact `RotationMatrix3`.
- **Know the coordinate system**: Three.js is **Right-Handed** (`+X` Right, `+Y` Up, `+Z` Toward Viewer). Looking down `+X` (`R` face), clockwise is **`-90°`** (`-Math.PI / 2`); looking down `-X` (`L` face), clockwise is **`+90°`**. Share one `MOVE_SPECS` table between engine and scene.

---

## 3. Render Loop, Timing & Zero-GC Hot Paths

- **Demand-driven rendering (0% idle GPU)**:
  - Do not spin `requestAnimationFrame` when nothing is moving.
  - Call `requestRender()` on resize, theme/texture load, controls `"change"`, or active tweens; stop scheduling frames once damping settles (`delta < 1e-8`).
- **Clamp `dt` for visuals, never for gameplay clocks**:
  - Clamp animation delta time: `const dt = Math.min((now - last) / 1000, 0.05)` so switching browser tabs never explodes a tween.
  - Keep speedrun timers on raw monotonic `performance.now()` so alt-tabbing cannot pause a timed solve.
- **Zero per-frame allocations inside `renderFrame()`**:
  ```ts
  // Bad: allocates garbage every frame
  this.controls.target.lerp(new THREE.Vector3(0, 0, 0), t);

  // Good: hoist reusable temporaries at module or class scope
  const ORIGIN = new THREE.Vector3(0, 0, 0);
  this.controls.target.lerp(ORIGIN, t);
  ```
- **Honor `prefers-reduced-motion`**: Snap camera resets and shorten/skip non-essential transitions when `window.matchMedia("(prefers-reduced-motion: reduce)").matches` is true.

---

## 4. Renderer, DPR, Responsive Framing & Context Loss

- **Cap Device Pixel Ratio (DPR) at `2`**:
  - `renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))` — 3× phones render 9× pixels with negligible visual gain.
- **Use `ResizeObserver` (`device-pixel-content-box`) + `setSize(bufferW, bufferH, false)`**:
  - Observe with `{ box: "device-pixel-content-box" }` (with fallback to default `contentRect * dpr`) and pass exact integer device-pixel dimensions via `computeDrawingBufferSize()` with `renderer.setPixelRatio(1)` and `updateStyle = false` so Three.js avoids fractional-DPR rounding artifacts and CSS resize loops.
- **Frame against `min(vFOV, hFOV)` and preserve zoom across resizes**:
  - `PerspectiveCamera.fov` locks *vertical* FOV, which clips wide objects on tall portrait phones (`375×812`). Compute camera distance from `Math.min(vFov, hFov) / 2` against the object’s bounding sphere radius (`computeIdealCameraDistance`).
  - On `ResizeObserver`, `orientationchange`, or `visualViewport.resize` (including toggling the desktop sidebar), scale camera distance proportionally via `computeRescaledCameraDistance` and `cameraController.syncAfterResize()` so the player's relative zoom stays consistent.
- **Use `powerPreference: "default"` for lightweight scenes**:
  - Avoid waking discrete GPUs on dual-GPU laptops when a demand-driven scene of ~81 meshes runs comfortably on integrated graphics.
- **Handle WebGL context loss, restoration, and creation failures**:
  - Listen for `webglcontextlost` (`event.preventDefault()`, set a `contextLost` guard to keep `requestRender()` / `renderFrame()` paused, cancel `rAF`, show status) and `webglcontextrestored` (clear the guard, call `lighting.rebakeEnvironment()` to re-render the GPU-only PMREM `WebGLRenderTarget`, and re-render). Because canonical state lives in `src/engine/`, zero game progress is lost.
  - Wrap `CubeViewport.create()` in `try/catch` and surface an accessible fallback UI if WebGL 2 context creation fails.
  - On permanent teardown (`dispose()`), call `renderer.forceContextLoss()` after removing listeners and calling `renderer.dispose()` (never in an `unload` handler) to release GPU contexts eagerly.
- **Mobile touch hygiene**:
  - Set `touch-action: none` on the canvas (`touch-none` in Tailwind) so swiping never scrolls or pull-to-refreshes the page.
  - Track `activePointerId` and handle `pointercancel`; abort pending slice drags if a second finger touches down (pinch-zoom).

---

## 5. Camera Controls (`OrbitControls` vs. `ArcballControls`)

- **Enable damping + call `controls.update()`**: Inertia makes camera motion feel physical (`dampingFactor: 0.08` for `OrbitControls`).
- **Set distance bounds**: Lock `minDistance` and `maxDistance` relative to `idealDistance` so users can’t clip inside the cube or lose it in deep space.
- **Cancel tweens on user input**: Listen to controls `"start"` (`resetTween = null`) so dragging immediately interrupts any `Reset View` animation.
- **Always restore `camera.up.set(0, 1, 0)`**:
  - `ArcballControls` (`free-tumble`) rotates `camera.up` freely. Always reset `camera.up.set(0, 1, 0)` when switching back to `OrbitControls` (`orbit`) or resetting the camera.
- **Project camera axes for keyboard play**: Map the camera’s current `Right / Up / Forward` basis to the nearest canonical `±X / ±Y / ±Z` axes so pressing `R` turns the face currently on the player’s right regardless of orbit angle.

---

## 6. Raycasting & 3D Pointer Interaction

- **Convert pointer events to NDC (`[-1, +1]`) accurately**:
  ```ts
  const rect = canvas.getBoundingClientRect();
  pointerNdc.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
  pointerNdc.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
  ```
- **Reuse `Raycaster` and `Vector2` instances** (never allocate on `pointermove`).
- **Raycast only pickable sticker/cubie meshes**, not helpers or background props.
- **Transform hit normals to world space** via `hit.face.normal.clone().transformDirection(hit.object.matrixWorld)` before projecting a 2D drag vector onto the two candidate slice tangent axes.
- **Use pointer-aware drag thresholds (`7px` mouse / `10px` touch)**: Enter `DRAG_PENDING` on `pointerdown` over a cubie and lock into `DRAG_SLICE` only after movement exceeds `7px` (mouse) or `10px` (touch) so taps and micro-jitters don’t fire accidental turns.

---

## 7. Geometry, UVs & Draw-Call Discipline

- **Share `BufferGeometry` instances**: All 26 cubies share 1 `RoundedBoxGeometry` and 1 sticker `ShapeGeometry` (disposed once on unmount).
- **Know when to instance vs. group**:
  - Use `InstancedMesh` / `BatchedMesh` / `mergeGeometries()` for thousands of static or uniform objects.
  - Keep 26 separate cubie `THREE.Group`s here so `pivot.attach(cubieGroup)` works cleanly; ~81 meshes is tiny for WebGL.
- **Prevent Z-fighting**:
  - Never place coplanar stickers at the exact same depth as the cubie face (`0.475`). Offset stickers slightly outward (`+0.003` → `0.478`) and keep `camera.near` reasonable (`0.1`, never `0.0001`).
- **Use a spherical inner core**: Replace any interior box core with `SphereGeometry(1.38, 32, 24)` so outer corners of rotating slices never clip through the inner core during turns.
- **Dynamic cell gap (`setStickerGap()`)**: Compute cubie size, bevel radius, and sticker size from `computeCubeGapMetrics(gap)` (`0` = `0.992` seamless stickers, `1` = `0.78` standard speedcube stickers) and dispose old shared geometries before swapping.
- **Normalize `ShapeGeometry` UVs to `[0, 1]`**:
  - `ShapeGeometry` defaults UVs to raw shape coordinates (`[-half, +half]`). Remap them to `(x + half) / size` so `CanvasTexture` labels and images align 1:1.
  - For 3×3 sliced **RWBY Chibi** and custom image faces, compute per-tile UV `(offset, repeat)` (`repeat = 1/3`) for `full-face` layout or full `[0, 1]` for `per-sticker` layout instead of generating 9 separate cropped images.

---

## 8. Materials, Lighting, Color Management & Tone Mapping

- **Color space rules (`ColorManagement.enabled = true`)**:
  - Set `renderer.outputColorSpace = THREE.SRGBColorSpace`.
  - Set `texture.colorSpace = THREE.SRGBColorSpace` on all color/photo/canvas textures.
  - Leave data textures (normal, roughness, metalness, AO) linear (`NoColorSpace`).
- **Pick the right tone mapping**:
  - `NeutralToneMapping` preserves brand/theme hex colors accurately (whereas `ACESFilmicToneMapping` shifts bright yellows toward orange and dims pure whites).
  - For glare-free **Unlit** mode (`MeshBasicMaterial`), set `toneMapped: false` and `renderer.toneMapping = THREE.NoToneMapping` so hex colors and Chibi portraits render 1:1.
- **sRGB vs. Linear contrast trap**:
  - Three.js converts sRGB hex into Linear-sRGB before lighting (`c^2.2`). Mid-low green channels (like `#FF4500`, `G ≈ 5.6%` linear) collapse toward red under bright lights—test theme palettes under real 3D lighting (e.g. `#FF7A00` separates cleanly from `#CC0000`).
- **Cheap, clean studio lighting**:
  - Bake `RoomEnvironment` once with `PMREMGenerator` (`0.04` blur sigma) and immediately `.dispose()` the temporary `RoomEnvironment` and `PMREMGenerator`.
  - Combine IBL with a cheap `HemisphereLight` + `DirectionalLight`s; avoid shadow-casting `PointLight`s (6 shadow passes each).
  - Give dark faces (Blake `#111111`) glossy `clearcoat` over a slightly lighter satin charcoal cubie body (`#1b1d22`) so stickers catch highlights and stay distinct from seams.

---

## 9. Textures, VRAM Disposal & Leak Auditing

- **Explicitly `.dispose()` everything**: JS garbage collection does **not** free GPU buffers. On unmount or theme change, dispose geometries, materials, textures, PMREM `WebGLRenderTarget`s, controls, and `renderer` (plus `renderer.forceContextLoss()` on permanent teardown).
- **Use `THREE.DynamicDrawUsage` for animated attributes**: Mark per-frame updated buffers (such as `SolveBurstEffect` particle positions) with `DynamicDrawUsage` instead of the default `StaticDrawUsage`.
- **Cache per-face signatures & guard async loads**:
  - Skip rebuilding/disposing a face’s texture when `${color}|${imageSrc}|${label}` hasn’t changed.
  - Increment a `themeGeneration` counter so if an async `TextureLoader` callback finishes after a newer theme was selected, the stale texture is immediately `.dispose()`d instead of leaking.
- **Clamp anisotropy**: Set `texture.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy())` for crisp angled stickers without exceeding GPU limits.
- **Composite transparent images over theme colors**: Draw loaded PNG/WebP images onto an offscreen canvas filled with `faceTheme.color` using aspect-preserving `computeContainDrawRect()`, and render face labels as high-contrast pill overlays when an image is present so labels stay readable.
- **Custom user images**: Resize uploaded images, store them in `IndexedDB` (`imageStore.ts`) rather than `localStorage`, and revoke temporary handles cleanly.
- **Audit with `renderer.info`**: Check `renderer.info.memory.textures`, `renderer.info.memory.geometries`, and `renderer.info.render.calls` during development to confirm zero leaks across theme switches.

---

## 10. Testing & Debugging Three.js

- **Unit-test 3D math in pure Node/Vitest**: `THREE.Vector3`, `THREE.Quaternion`, `THREE.Matrix4`, and `THREE.PerspectiveCamera` run without WebGL—verify engine-to-Three.js rotation parity (`mathBridge.test.ts`), camera-basis mapping (`viewBasis.test.ts`), raycast drag math (`dragMath.test.ts`), slice/center animation (`sliceAnimator.test.ts`), geometry/material helpers (`cubeGeometry.test.ts`, `cubeMaterials.test.ts`), and responsive framing (`CubeViewport.framing.test.ts`) deterministically in milliseconds.
- **Visual debug helpers**: Temporarily add `THREE.AxesHelper` or `THREE.GridHelper` when debugging rotation signs or raycast normals.
- **Browser verification**: Use `agent-browser` (or Playwright) to verify WebGL canvas rendering and responsive layout at desktop (`1280×800`) and mobile (`375×812`) viewports.
