# 3D Scene Layer (`src/scene/`)

Standalone Three.js rendering layer (zero React imports). Reads canonical `CubeState` from `src/engine/` and visual `CubeTheme` from `src/themes/`.

## Folder Map

| Path | Responsibility |
| :--- | :--- |
| `CubeViewport.ts` | Orchestrates `Scene`, `WebGLRenderer`, `StudioLightingRig`, `CubeCameraRig`, `CubeAppearance`, `SliceAnimator`, `CubeDragController`, effects, and the demand-driven render loop. |
| `CubeViewport.framing.test.ts` | Pure-Node Vitest suite for `computeIdealCameraDistance`, `computeRescaledCameraDistance`, and `computeDrawingBufferSize`. |
| `index.ts` | Minimal 6-symbol public seam (`CubeViewport`, `CubeViewportOptions`, `CommitMeta`, `MoveIntent`, `CameraMode`, `LightingMode`). |
| `reducedMotion.ts` | Shared `prefersReducedMotion()` check used by camera, slice animator, hint arrow, and solve burst. |
| `sliceAnimator.ts` | Queues slice turns with `MoveIntent` (`user \| silent \| autosolve`), rotates 9 cubies via `pivot.attach()`, displays an amber rim highlight on the dragged slice, settles drags with critically damped spring inertia, exposes `flushActiveTurn()` for 0ms chained flicks, runs `alignCentersSmoothly()`, and snaps zero-alloc to canonical `CubeState`. |
| `sliceAnimator.test.ts` | Pure-Node Vitest suite for slice animation, `MoveIntent` propagation, and smooth center alignment. |
| `camera/cameraController.ts` | Deep `CubeCameraRig` owning `PerspectiveCamera`, zoom-preserving resize framing, overlay-inset smoothing/clamping, reset-view tween, `viewBasis` mapping, and switching between pole-locked `OrbitControls` (module default `"orbit"`; app prefs default `"free-tumble"`) and lazily imported `ArcballControls` (`dampingFactor: 8`) with persisted `enabled` state. |
| `camera/cameraController.test.ts` | Pure-Node Vitest suite for overlay inset clamping/smoothing, reduced motion, reset tween cancel, resize zoom preservation, and async Arcball `enabled` + stale-load guards. |
| `camera/viewBasis.ts` | Maps viewer-relative faces (`U/D/L/R/F/B` on screen) to canonical cube faces from the camera's quaternion. |
| `camera/viewBasis.test.ts` | Pure-Node Vitest suite for camera-basis face mapping. |
| `interaction/dragController.ts` | Raycaster state machine (`IDLE → DRAG_PENDING → DRAG_SLICE`) behind a narrowed `PointerSurface` + `onCameraEnabledChange` + `getHoverHalfExtent` seam with pointer-aware thresholds, 8-slot smoothed velocity window, detent haptics, cached rect, and corner-miss-safe 0ms chained flick flushing. |
| `interaction/dragController.test.ts` | End-to-end pure-Node Vitest suite exercising `CubeDragController` + `dragMath` + `SliceAnimator` + `CubeAppearance`. |
| `interaction/dragMath.ts` | Projects 2D pointer drag deltas onto 3D face tangents to select slice axis, rotation sign, and clamped screen-scaled `pxPerRad`. |
| `interaction/dragMath.test.ts` | Pure-Node Vitest suite for raycast drag tangent projection. |
| `hintArrow.ts` | Dual-layer glowing 3D curved arrow for the active `Hint` move: face-mounted when facing the camera, automatically switching to a camera-facing outer-rim arrow for back/bottom faces and middle slices. |
| `hintArrow.test.ts` | Pure-Node Vitest suite for `HintArrowEffect` move switching, visibility, and disposal. |
| `solveBurst.ts` | Lightweight `THREE.Points` solve celebration burst (`DynamicDrawUsage` positions) colored with the active theme's 6 faces. |
| `solveBurst.test.ts` | Pure-Node Vitest suite for `SolveBurstEffect` usage hint, animation lifecycle, and disposal. |
| `cube/cubeAppearance.ts` | Deep `CubeAppearance` owning `CubeMaterialBank` and `CubeMeshRig`, providing atomic `applyTheme()` / `setLightingMode()`, `getHoverHalfExtent()`, single `onVisualChange`, and dispose guard. |
| `cube/cubeAppearance.test.ts` | Pure-Node Vitest suite verifying atomic theme/lighting updates, hover half extent, and late async texture suppression after dispose. |
| `cube/cubeGeometry.ts` | Configurable `computeCubeGapMetrics()` + lazy 3×3 sliced UV geometries + spherical inner core + 26-cubie mesh hierarchy (`createCubeMeshRig`). |
| `cube/cubeGeometry.test.ts` | Pure-Node Vitest suite verifying spherical core clearances and gap metrics. |
| `cube/cubeMaterials.ts` | PBR (`MeshPhysicalMaterial`) + Unlit (`MeshBasicMaterial`) material bank, per-face async texture generations, injectable `resolveImageSrc`, transparent PNG compositing, 3×3 UV layouts, pill face-label overlays, and `.dispose()`. |
| `cube/cubeMaterials.test.ts` | Pure-Node Vitest suite for aspect-preserving `computeContainDrawRect`, constructor `onTextureReady`, `idb:` resolution, and stale generation cancellation. |
| `studioLighting.ts` | Switchable `studio` / `glossy` / `unlit` lighting owning `renderer.toneMapping` / `toneMappingExposure`, lazily baked 64px `RoomEnvironment` IBL, Hemisphere/Directional lights, and camera-grounded soft contact shadow. |
| `mathBridge.ts` | Zero-alloc conversion of Layer A `RotationMatrix3` → `THREE.Quaternion` and `MoveSpec` → `{ axis, angle }`. |
| `mathBridge.test.ts` | Pure-Node Vitest parity check verifying all 27 moves against Three.js quaternions. |

---

## Scene Graph Hierarchy

```text
THREE.Scene
├── scene.environment (baked RoomEnvironment PMREM)
├── hemisphereLight (HemisphereLight 0xffffff / 0xcbd5e1)
├── keyLight (DirectionalLight 0xffffff, 0.65 studio / 0.95 glossy)
├── fillLight (DirectionalLight 0xdbeafe, 0.45 studio / 0.35 glossy)
├── contactShadow (camera-grounded soft radial shadow mesh)
└── cubeGroup
    ├── core (SphereGeometry r=1.38, matte dark MeshBasicMaterial 0x0e1014)
    ├── dragHighlight (amber rim LineSegments on active dragged slice)
    ├── hintArrow (dual-layer glowing curved Hint arrow / rim fallback)
    └── 26 × cubieGroup (keyed by cubie.id, positioned at {-1, 0, 1})
        ├── body (RoundedBoxGeometry 0.95³, satin charcoal #1b1d22)
        └── 1..3 × sticker (ShapeGeometry 0.78², offset +0.003 proud of face)
```

---

## Key Three.js Concepts Used Here

### 1. PBR Materials (`cube/cubeMaterials.ts`)
- `roughness` (`0` mirror → `1` chalk): stickers use `0.22` in studio (`0.14` in glossy); cubie plastic uses `0.4` (satin); the inner core uses unshaded matte `MeshBasicMaterial` (`0x0e1014`).
- `metalness` (`0` plastic → `1` metal): kept low (`0.02–0.08`) because cube tiles are plastic/vinyl.
- `clearcoat` (`0.55` in studio, `0.92` in glossy on stickers; `0.22` on cubie body): adds a glossy top lacquer layer so even pure black (**Blake `#111111`**) catches studio highlights and stays distinct from the `#1b1d22` cubie body.

### 2. Geometry Proportions & Dynamic Cell Gap (`cube/cubeGeometry.ts`)
- Neighboring cubie centers sit `1.0` unit apart; standard `CUBIE_SIZE = 0.95` leaves a crisp `0.05` seam gap with `STICKER_SIZE = 0.78`.
- `computeCubeGapMetrics(gap)` interpolates from `0%` seamless (`cubieSize = 0.996`, `bevelRadius = 0.002`, `stickerSize = 0.992`) to `100%` standard (`0.78`), updated live via `setStickerGap()`.
- `STICKER_Z_OFFSET = 0.003` pushes stickers slightly proud of the cubie face to eliminate GPU **Z-fighting** flicker, and the inner core uses `SphereGeometry(1.38, 32, 24)` so rotating slice corners never clip through it.

### 3. Color Management, Images & Studio IBL (`cube/cubeMaterials.ts`, `studioLighting.ts`, `CubeViewport.ts`)
- `outputColorSpace = THREE.SRGBColorSpace` + `NeutralToneMapping` (`exposure = 1.08`) keeps RWBY brand colors accurate instead of shifting yellows/whites.
- `CubeViewport.create()` stages scene setup, 64px `RoomEnvironment` PMREM bake, and `renderer.compileAsync()` across `scheduler.yield()` checkpoints so startup stays non-blocking.
- `PMREMGenerator` bakes `RoomEnvironment` once at 64px (`0.04` blur sigma) when first needed, then immediately disposes the temporary `RoomEnvironment` and `PMREMGenerator`.
- Transparent PNG/WebP face images are composited over `faceTheme.color` using aspect-preserving `computeContainDrawRect()`, supporting both `full-face` (3×3 UV slicing) and `tile` layouts, with high-contrast pill overlays when `showFaceLabels` is enabled.

### 4. Responsive Framing & 0% Idle GPU (`CubeViewport.ts`)
- Computes camera distance from `min(vFOV, hFOV)` against `CUBE_BOUNDING_RADIUS = 2.6` (`(2.95 / 2) * √3 ≈ 2.55`) so tall portrait phones (`375×812`) never clip the cube, and rescales proportionally via `computeRescaledCameraDistance` + `syncAfterResize()` on resize, orientation, or sidebar toggles.
- **Demand-driven loop**: `requestRender()` only schedules `requestAnimationFrame` when something changes (resize, theme load, camera tween, or `OrbitControls` damping > `1e-8`). Once settled, GPU usage drops to 0%.
- **Explicit `.dispose()`**: Three.js does not auto-GC GPU buffers/textures; `CubeViewport.dispose()` tears down controls, geometries, materials, textures, PMREM render target, and the renderer.

---

## Best-Practice Guardrails

- **Zero React imports** inside `src/scene/` and **zero per-frame allocations** inside `renderFrame()`.
- **Cap DPR `<= 2`**, **clamp `dt <= 0.05s`**, use `powerPreference: "default"`, observe `device-pixel-content-box` via `computeDrawingBufferSize()` with `renderer.setPixelRatio(1)` and `setSize(bufferW, bufferH, false)`.
- **Handle context lifecycle cleanly**: guard `requestRender()` / `renderFrame()` while lost, call `lighting.rebakeEnvironment()` on `webglcontextrestored`, surface WebGL creation errors in UI, and call `renderer.forceContextLoss()` on permanent `dispose()`.
- **Cancel camera tweens on `"start"`** so user drags never fight `Reset View`.
- **Cache per-face signatures** before rebuilding textures, and clamp `texture.anisotropy` to `renderer.capabilities.getMaxAnisotropy()`.
- **Restore `camera.up.set(0, 1, 0)`** when switching from `free-tumble` back to `orbit` or resetting the camera.

For the full 10-topic reference (raycasting, UVs, zero-GC hot paths, `renderer.info` leak auditing, tone mapping, and testing), see [docs/threejs-best-practices.md](../../docs/threejs-best-practices.md).
