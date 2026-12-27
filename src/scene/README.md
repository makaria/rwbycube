# 3D Scene Layer (`src/scene/`)

Standalone Three.js rendering layer (zero React imports). Reads canonical `CubeState` from `src/engine/` and visual `CubeTheme` from `src/themes/`.

## Folder Map

| Path | Responsibility |
| :--- | :--- |
| `CubeViewport.ts` | Orchestrates `Scene`, `PerspectiveCamera`, `WebGLRenderer`, camera/lighting modes, responsive framing, and demand-driven rendering. |
| `animation/sliceAnimator.ts` | Queues slice turns, rotates 9 cubies via `pivot.attach()`, and snaps to canonical `CubeState` after each turn. |
| `camera/cameraController.ts` | Switches between `OrbitControls` (`"orbit"`, default) and `ArcballControls` (`"free-tumble"`), restoring `camera.up` on switch. |
| `camera/viewBasis.ts` | Maps viewer-relative faces (`U/D/L/R/F/B` on screen) to canonical cube faces from the camera's quaternion. |
| `interaction/dragController.ts` | Raycaster state machine (`IDLE → DRAG_PENDING → DRAG_SLICE`) for dragging any slice in 3D. |
| `interaction/dragMath.ts` | Projects 2D pointer drag deltas onto 3D face tangents to select slice axis and rotation sign. |
| `effects/solveBurst.ts` | Lightweight `THREE.Points` solve celebration burst colored with the active theme's 6 faces. |
| `cube/cubeGeometry.ts` | Cube dimension constants + 3 shared geometries + 26-cubie mesh hierarchy (`createCubeMeshRig`). |
| `cube/cubeMaterials.ts` | PBR (`MeshPhysicalMaterial`) + Unlit (`MeshBasicMaterial`) material bank, `CanvasTexture` labels, and `.dispose()`. |
| `lighting/studioLighting.ts` | Switchable `studio` / `glossy` / `unlit` lighting via baked `RoomEnvironment` IBL + Hemisphere/Directional lights. |
| `math/mathBridge.ts` | Converts Layer A `RotationMatrix3` → `THREE.Quaternion` and `MoveSpec` → `{ axis, angle }`. |
| `math/mathBridge.test.ts` | Pure-Node Vitest parity check verifying all 27 moves against Three.js quaternions. |

---

## Scene Graph Hierarchy

```text
THREE.Scene
├── scene.environment (baked RoomEnvironment PMREM)
├── keyLight (DirectionalLight 0xffffff, 0.85)
├── fillLight (DirectionalLight 0xdbeafe, 0.35)
└── cubeGroup
    ├── core (SphereGeometry r=1.38, matte dark interior)
    └── 26 × cubieGroup (keyed by cubie.id, positioned at {-1, 0, 1})
        ├── body (RoundedBoxGeometry 0.95³, satin charcoal #1b1d22)
        └── 1..3 × sticker (ShapeGeometry 0.78², offset +0.003 proud of face)
```

---

## Key Three.js Concepts Used Here

### 1. PBR Materials (`cube/cubeMaterials.ts`)
- `roughness` (`0` mirror → `1` chalk): stickers use `0.16` (glossy), cubie plastic uses `0.4` (satin), core uses `0.85` (matte).
- `metalness` (`0` plastic → `1` metal): kept low (`0.02–0.08`) because cube tiles are plastic/vinyl.
- `clearcoat` (`0.85` on stickers): adds a glossy top lacquer layer so even pure black (**Blake `#111111`**) catches studio highlights and stays distinct from the `#1b1d22` cubie body.

### 2. Geometry Proportions (`cube/cubeGeometry.ts`)
- Neighboring cubie centers sit `1.0` unit apart; `CUBIE_SIZE = 0.95` leaves a crisp `0.05` seam gap.
- `STICKER_SIZE = CUBIE_SIZE - 2 * CUBIE_BEVEL_RADIUS` (`0.95 - 2 * 0.085 = 0.78`) stops each sticker right where the cubie's rounded bevel starts.
- `STICKER_Z_OFFSET = 0.003` pushes stickers slightly proud of the cubie face (`0.475 → 0.478`) to eliminate GPU **Z-fighting** flicker.

### 3. Color Management & Studio IBL (`lighting/studioLighting.ts`, `CubeViewport.ts`)
- `outputColorSpace = THREE.SRGBColorSpace` + `NeutralToneMapping` (`exposure = 1.08`) keeps RWBY brand colors accurate instead of shifting yellows/whites.
- `PMREMGenerator` bakes `RoomEnvironment` once into a soft reflection map (`0.04` blur sigma), then immediately disposes the temporary `RoomEnvironment` and `PMREMGenerator`.

### 4. Responsive Framing & 0% Idle GPU (`CubeViewport.ts`)
- Computes camera distance from `min(vFOV, hFOV)` against `CUBE_BOUNDING_RADIUS = 2.6` (`(2.95 / 2) * √3 ≈ 2.55`) so tall portrait phones (`375×812`) never clip the cube.
- **Demand-driven loop**: `requestRender()` only schedules `requestAnimationFrame` when something changes (resize, theme load, camera tween, or `OrbitControls` damping > `1e-8`). Once settled, GPU usage drops to 0%.
- **Explicit `.dispose()`**: Three.js does not auto-GC GPU buffers/textures; `CubeViewport.dispose()` tears down controls, geometries, materials, textures, PMREM render target, and the renderer.

---

## Best-Practice Guardrails

- **Zero React imports** inside `src/scene/` and **zero per-frame allocations** inside `renderFrame()`.
- **Cap DPR `<= 2`**, **clamp `dt <= 0.05s`**, and pass `updateStyle = false` to `renderer.setSize(w, h, false)` with `ResizeObserver`.
- **Cancel camera tweens on `"start"`** so user drags never fight `Reset View`.
- **Cache per-face signatures** before rebuilding textures, and clamp `texture.anisotropy` to `renderer.capabilities.getMaxAnisotropy()`.
- **Restore `camera.up.set(0, 1, 0)`** when switching from `free-tumble` back to `orbit` or resetting the camera.

For the full 10-topic reference (raycasting, UVs, zero-GC hot paths, `renderer.info` leak auditing, tone mapping, and testing), see [docs/threejs-best-practices.md](../../docs/threejs-best-practices.md).
