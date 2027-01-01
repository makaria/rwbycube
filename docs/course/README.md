# Learn Three.js & `rwbycube` — A Code-by-Code Course

Welcome! This is a **10-lesson, hands-on course** built directly from the real code in this repository. Instead of toy spinning cubes, you will read and understand **every layer, math trick, Three.js API, and production guardrail** that powers `rwbycube`—one file and one concept at a time.

---

## Who This Course Is For

- You want to **learn Three.js from scratch** (scenes, cameras, render loops, geometry, UVs, PBR lighting, textures, quaternions, controls, raycasting, and GPU memory disposal).
- You already know basic TypeScript/JavaScript and React, and you want to understand **how this exact codebase works** instead of guessing.

## How to Study Each Lesson

Follow the **Read → Run → Experiment → Check** loop:

1. **Read** the mental model and diagram first—don't skip straight to code.
2. **Trace** the walkthrough side-by-side with the actual file in your editor (every lesson has clickable links to `src/`).
3. **Run** the exact Vitest test command or live `pnpm dev` experiment in the Hands-On Lab.
4. **Check** your understanding with the collapsible `<details>` Q&A at the end before moving on.

> [!TIP]
> Most Three.js math in `rwbycube` is unit-tested in pure Node with zero WebGL! You can verify rotation parity, camera framing, drag math, UV/gap metrics, and slice animation in milliseconds with `pnpm test`.

---

## Learning Path

```mermaid
flowchart TD
  L1["01 Big Picture & Architecture"] --> L2["02 3D Math & Canonical Cube Engine"]
  L2 --> L3["03 WebGL Viewport, Camera & Render Loop"]
  L3 --> L4["04 Geometry, Scene Graph & UV Slicing"]
  L4 --> L5["05 Lighting, PBR Materials & Textures"]
  L5 --> L6["06 Slice Animation, Pivots & Quaternions"]
  L6 --> L7["07 Camera Controls & View-Relative Moves"]
  L7 --> L8["08 Raycasting & 3D Drag Interaction"]
  L8 --> L9["09 Solver, Web Worker, Timeline & Sharing"]
  L9 --> L10["10 React Shell, Themes, Persistence & PWA"]
```

---

## Lesson Index

| # | Lesson | Core Three.js & Engineering Focus | Primary Files |
| :-: | :--- | :--- | :--- |
| 01 | [Big Picture & Architecture](./01-big-picture-and-architecture.md) | 4-layer architecture, React vs Three.js separation, full drag lifecycle, Vite chunk splitting | `src/main.tsx`, `src/App.tsx`, `vite.config.ts` |
| 02 | [3D Math & Canonical Cube Engine](./02-3d-math-and-canonical-cube-engine.md) | Right-handed space, right-hand rule, integer `RotationMatrix3`, `MOVE_SPECS`, matrix→quaternion bridge | `src/engine/{types,rotationMatrix,moves,cubeState}.ts`, `src/scene/mathBridge.ts` |
| 03 | [WebGL Viewport, Camera & Render Loop](./03-webgl-viewport-camera-and-render-loop.md) | `Scene`/`PerspectiveCamera`/`WebGLRenderer`, DPR & `device-pixel-content-box`, FOV framing, `setViewOffset`, demand-driven 0%-GPU loop, context loss & disposal | `src/scene/CubeViewport.ts` |
| 04 | [Geometry, Scene Graph & UV Slicing](./04-geometry-scene-graph-and-uv-slicing.md) | Parent/child transforms, `RoundedBoxGeometry`, `SphereGeometry` core, Z-fighting, `ShapeGeometry`, UV `[0,1]` normalization & 3×3 image slicing, live cell gap | `src/scene/cube/cubeGeometry.ts` |
| 05 | [Lighting, PBR Materials & Textures](./05-lighting-pbr-materials-and-textures.md) | sRGB vs linear, `NeutralToneMapping`, `RoomEnvironment` PMREM IBL, `MeshPhysicalMaterial` clearcoat, `CanvasTexture` compositing, texture caching & leaks | `src/scene/studioLighting.ts`, `src/scene/cube/cubeMaterials.ts`, `src/themes/{types,presets,chibiAssets}.ts` |
| 06 | [Slice Animation, Pivots & Quaternions](./06-slice-animation-pivots-and-quaternions.md) | `pivot.attach()` vs `add()`, `Quaternion.setFromAxisAngle` & `slerp`, cubic ease-out, `MoveIntent`, center alignment, `THREE.Points` GPU particle burst | `src/scene/sliceAnimator.ts`, `src/scene/solveBurst.ts` |
| 07 | [Camera Controls & View-Relative Moves](./07-camera-controls-and-view-relative-moves.md) | `OrbitControls` vs lazy `ArcballControls`, `camera.up` pole-lock recovery, camera basis dot/cross products for keyboard turns | `src/scene/camera/{cameraController,viewBasis}.ts` |
| 08 | [Raycasting & 3D Drag Interaction](./08-raycasting-and-3d-drag-interaction.md) | NDC conversion, `Raycaster`, hover `Box3` proxy, capture-phase pointer events, normal matrix, 2D screen tangent projection, drag state machine | `src/scene/interaction/{dragController,dragMath}.ts` |
| 09 | [Solver, Web Worker, Timeline & Sharing](./09-solver-web-worker-timeline-and-sharing.md) | 54-facelet net, Kociemba Two-Phase IDA*, 2,048-state Supercube Dijkstra, persistent Web Worker, WCA timeline/replay pacing, bit-packed `?r=v1_` URLs | `src/engine/solver/*`, `src/engine/{timeline,session,shareCodec}.ts` |
| 10 | [React Shell, Themes, Persistence & PWA](./10-react-shell-themes-persistence-and-pwa.md) | Headless `useCubeSession`, zero-re-render DOM timer, StrictMode-safe `<dialog>`/`PanelSurface`, `ThemeStore`, IndexedDB, Web Audio SFX, PWA | `src/hooks/useCubeSession.ts`, `src/components/*`, `src/themes/*`, `src/libs/*` |

---

## Source File → Lesson Map

Use this index whenever you open a file in `src/` and want to jump straight to its explanation:

### `src/scene/` (Three.js — Layers C & D)
- `src/scene/CubeViewport.ts` → [Lesson 03](./03-webgl-viewport-camera-and-render-loop.md)
- `src/scene/mathBridge.ts` → [Lesson 02](./02-3d-math-and-canonical-cube-engine.md)
- `src/scene/cube/cubeGeometry.ts` → [Lesson 04](./04-geometry-scene-graph-and-uv-slicing.md)
- `src/scene/cube/cubeMaterials.ts` → [Lesson 05](./05-lighting-pbr-materials-and-textures.md)
- `src/scene/studioLighting.ts` → [Lesson 05](./05-lighting-pbr-materials-and-textures.md)
- `src/scene/sliceAnimator.ts` → [Lesson 06](./06-slice-animation-pivots-and-quaternions.md)
- `src/scene/solveBurst.ts` → [Lesson 06](./06-slice-animation-pivots-and-quaternions.md)
- `src/scene/camera/cameraController.ts` → [Lesson 07](./07-camera-controls-and-view-relative-moves.md)
- `src/scene/camera/viewBasis.ts` → [Lesson 07](./07-camera-controls-and-view-relative-moves.md)
- `src/scene/interaction/dragController.ts` → [Lesson 08](./08-raycasting-and-3d-drag-interaction.md)
- `src/scene/interaction/dragMath.ts` → [Lesson 08](./08-raycasting-and-3d-drag-interaction.md)

### `src/engine/` (Pure TypeScript — Layers A & B)
- `src/engine/types.ts`, `rotationMatrix.ts`, `moves.ts`, `cubeState.ts` → [Lesson 02](./02-3d-math-and-canonical-cube-engine.md)
- `src/engine/timeline.ts`, `session.ts`, `shareCodec.ts` → [Lesson 09](./09-solver-web-worker-timeline-and-sharing.md)
- `src/engine/solver/facelets.ts`, `kociemba.ts`, `supercube.ts`, `solver.worker.ts`, `solverClient.ts`, `index.ts` → [Lesson 09](./09-solver-web-worker-timeline-and-sharing.md)

### `src/themes/`
- `src/themes/types.ts`, `presets.ts`, `chibiAssets.ts` → [Lesson 05](./05-lighting-pbr-materials-and-textures.md)
- `src/themes/themeStore.ts`, `themeDraft.ts` → [Lesson 10](./10-react-shell-themes-persistence-and-pwa.md)

### `src/hooks/`, `src/components/`, `src/libs/`, Root
- `src/main.tsx`, `src/App.tsx`, `vite.config.ts` → [Lesson 01](./01-big-picture-and-architecture.md) & [Lesson 10](./10-react-shell-themes-persistence-and-pwa.md)
- `src/hooks/useCubeSession.ts` → [Lesson 10](./10-react-shell-themes-persistence-and-pwa.md)
- `src/components/PanelSurface.tsx` & dialogs/bars → [Lesson 10](./10-react-shell-themes-persistence-and-pwa.md)
- `src/libs/idb.ts`, `cubePersistence.ts`, `imageStore.ts`, `solveHistory.ts`, `viewerPrefs.ts`, `store.ts`, `audio.ts`, `pwa.ts` → [Lesson 10](./10-react-shell-themes-persistence-and-pwa.md)

---

## Companion Reference Docs

- [Architecture Overview](../architecture.md) — concise 4-layer summary and milestone log
- [Three.js Best Practices Handbook](../threejs-best-practices.md) — 10-topic quick reference checklist
- [Scene Layer README](../../src/scene/README.md) — scene graph diagram and folder map
- [Solver README](../../src/engine/solver/README.md) — facelet net and Kociemba benchmarks

Start with **[Lesson 01: Big Picture & Architecture →](./01-big-picture-and-architecture.md)**
