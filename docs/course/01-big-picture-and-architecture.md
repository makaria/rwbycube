# Lesson 01 — Big Picture & Architecture

- **Prerequisites**: Basic TypeScript and React (`useEffect`, `useRef`, `useState`). Zero Three.js needed yet!
- **Files Covered**:
  - [src/main.tsx](../../src/main.tsx)
  - [src/App.tsx](../../src/App.tsx)
  - [vite.config.ts](../../vite.config.ts)
  - [docs/architecture.md](../architecture.md)
- **Key Concepts Learned**: 4-layer architecture, unidirectional dependency seams, why Three.js stays outside React, end-to-end event lifecycle, and Vite bundle splitting.

---

## 1. Mental Model: Think of a Puppet Show

When building a 3D game in React, the single biggest beginner mistake is treating React state as your 3D world (storing camera angles, quaternions, or mesh positions inside `useState`).

React is great at **low-frequency UI**: buttons, timers, dialogs, and theme pickers. It works by comparing a virtual DOM tree and repainting HTML.

Three.js is an **imperative 60fps GPU engine**: it holds live objects in WebGL memory and draws triangles to a `<canvas>` pixel buffer. Calling `setState` 60 times per second to animate a cube rotation forces React to diff components every 16.6ms for zero benefit—causing stutter.

So `rwbycube` splits the entire app into **four clean layers**:

```mermaid
flowchart TB
  subgraph UI["React Shell (src/App.tsx, src/components/, src/hooks/)"]
    HUD["HUD, Dialogs, Timer span, Keyboard bindings"]
  end
  subgraph D["Layer D — 3D View (src/scene/CubeViewport.ts, cube/, studioLighting.ts)"]
    VP["Scene, Camera, WebGLRenderer, Lighting, Materials, Geometries"]
  end
  subgraph C["Layer C — Interaction & Animation (src/scene/interaction/, sliceAnimator.ts)"]
    CTRL["Raycaster Drag State Machine & Pivot Slice Animator"]
  end
  subgraph B["Layer B — Timeline & Persistence (src/engine/timeline, session, shareCodec, src/libs/)"]
    SESS["Move Timestamps, WCA Clock, IndexedDB, URL Share"]
  end
  subgraph A["Layer A — Canonical Cube Engine (src/engine/)"]
    ENG["26 Cubies, RotationMatrix3, MOVE_SPECS, Kociemba + Supercube Solver"]
  end

  UI -->|"coarse commands (enqueueMove, setTheme, resetCamera)"| VP
  VP --> CTRL
  CTRL -->|"applyMove(state, move)"| ENG
  CTRL -->|"onCommit(nextState, move, meta)"| UI
  UI --> B
  B --> ENG
```

### The Unidirectional Dependency Rule

Look at what each folder is **allowed** to import:

| Folder | May Import | Must NEVER Import |
| :--- | :--- | :--- |
| `src/engine/` | Only pure TypeScript (zero DOM/WebGL) | `three`, `react`, `src/scene/`, `src/themes/` |
| `src/themes/` | `src/engine/types.ts`, `src/libs/store.ts` | `three`, `react`, `src/scene/` |
| `src/scene/` | `three`, `src/engine/`, `src/themes/`, `src/libs/imageStore.ts` | `react` |
| `src/components/`, `src/App.tsx`, `src/hooks/` | React + coarse APIs from `src/scene/`, `src/engine/`, `src/themes/`, `src/libs/` | Direct `THREE.*` scene math |

> [!IMPORTANT]
> Because `src/engine/` knows nothing about Three.js or React, you can test **all game rules, scrambles, solver algorithms, and exact 3D rotation math** in Node using Vitest—no browser or GPU required!

---

## 2. One-by-One Code Walkthrough

### A. Entry Point: [src/main.tsx](../../src/main.tsx)

The app starts small and fast:

1. Mounts `<App />` inside React 19's `<StrictMode>` (`createRoot(document.getElementById("root")!).render(...)`).
   - Remember: in dev mode, `StrictMode` **intentionally mounts, unmounts, and remounts** components once to catch cleanup bugs! We'll see how `CubeViewport.create()` and `PanelSurface`'s `<dialog>` handle that safely in later lessons.
2. In production builds (`if (import.meta.env.PROD)`), waits for the `load` event before calling `registerPWA(import.meta.env.BASE_URL)` so Service Worker registration never competes with initial rendering.

### B. Thin UI Shell: [src/App.tsx](../../src/App.tsx)

`App.tsx` contains **zero `THREE.*` imports** and **zero game math**. Notice how it connects to Three.js using only **two refs**:

```tsx
const stageRef = useRef<HTMLElement | null>(null);
const timerSpanRef = useRef<HTMLSpanElement | null>(null);
```

- `stageRef` points to an empty `<main ref={stageRef} className="h-full w-full touch-none" />`. Three.js creates a `<canvas>` and appends it inside that element.
  - Why `touch-none` (`touch-action: none`)? So dragging your finger to twist a cube face on a phone never scrolls the page or triggers pull-to-refresh.
- `timerSpanRef` lets the live WCA timer update `timerSpanRef.current.textContent` at 60fps directly on the DOM node without triggering React re-renders.

Notice how heavy dialogs are loaded **lazily** with `React.lazy(...)`:

```tsx
const GuideDialog = lazy(() => import("./components/GuideDialog.tsx"));
const HistoryDialog = lazy(() => import("./components/HistoryDialog.tsx"));
const SettingsDialog = lazy(() => import("./components/SettingsDialog.tsx"));
const ThemesDialog = lazy(() => import("./components/themes/ThemesDialog.tsx"));
```

Users who just want to spin the cube don't download dialog code until they click a button.

Also notice the prop passed to `useCubeSession`:

```tsx
overlayInsetPx: isDesktop && activePanel !== null ? 400 : 0,
```

On desktop, opening Settings/Themes/History shows a floating right-side glass drawer (`w-96` = `384px` + `right-4` = `16px` → `400px`). Instead of shrinking the `<main>` container (which would resize the WebGL canvas and cause layout shift), `App.tsx` tells Three.js to smoothly shift the **camera frustum** left using `camera.setViewOffset()`! We'll study that in Lesson 03.

### C. Trace One Full User Action: Dragging a Cube Face

Before reading any 3D math, follow a single mouse drag on the Red (`R`) face from start to finish:

```mermaid
sequenceDiagram
  participant User as Browser Pointer
  participant DC as CubeDragController (Layer C)
  participant SA as SliceAnimator (Layer C)
  participant ENG as cubeState.ts (Layer A)
  participant VP as CubeViewport (Layer D)
  participant HOOK as useCubeSession (React)

  User->>DC: pointerdown on sticker mesh
  DC->>DC: Raycast pickableMeshes -> cubieId & worldNormal
  User->>DC: pointermove > 7px
  DC->>SA: beginDrag(axis, layer)
  Note over SA: pivot.attach(9 cubies)
  User->>DC: pointermove
  DC->>SA: setDragAngle(angleRad)
  DC->>VP: requestRender()
  User->>DC: pointerup (angle >= 25 deg or flick)
  DC->>SA: finishDrag(quarterTurns, move, dragMs)
  SA->>SA: Ease-out animation finishes
  SA->>ENG: applyMove(state, move)
  SA->>SA: cubeGroup.attach(9 cubies) & snap exact pose
  SA->>HOOK: onCommit(nextState, move, { source: "drag", intent: "user" })
  HOOK->>HOOK: recordMove() -> update timer, HUD, IndexedDB
```

Look how clean that contract is:
- **During the drag** (60fps): React hears **nothing**. Only Three.js moves vertices.
- **When the turn snaps**: `applyMove()` updates the canonical pure-TypeScript state, meshes snap to that exact state, and React gets **one** callback to update the move counter, play a click sound, and check if the cube is solved.

### D. Keeping the Initial Bundle Lean: [vite.config.ts](../../vite.config.ts)

Three.js is fairly large compared to app code, so `vite.config.ts` optimizes how Vite bundles it:

1. **`manualChunks(id)`**:
   - Puts `node_modules/three/` into `vendor-three` **except** `ArcballControls` (which is dynamically `import()`ed only when the user enables *Free-Tumble* mode).
   - Puts `react`, `react-dom`, and `scheduler` into `vendor-react`.
   - Why? When you tweak app code and redeploy, returning users keep the cached `vendor-three` and `vendor-react` chunks!
2. **`inlineEntryCssPlugin()`**:
   - After Vite builds `dist/`, finds the entry stylesheet `<link rel="stylesheet" href="...css">` in `index.html`, replaces it with an inline `<style>...</style>`, and removes the standalone CSS file—eliminating one render-blocking network round trip.
3. **`test: { environment: "node", include: ["src/**/*.test.ts"] }`**:
   - Vitest runs pure Node tests with no jsdom overhead, so the entire test suite finishes quickly.

---

## 3. Hands-On Lab

### Lab 1: Run the Full Test Suite & Build
Run these commands to verify your environment works:

```bash
pnpm check   # runs tsc --noEmit + all Vitest unit tests
pnpm build   # builds dist/ so you can inspect the vendor-three / vendor-react chunks
```

Look at the build output chunk list: notice `vendor-three`, `vendor-react`, `ArcballControls`, `GuideDialog`, `HistoryDialog`, `SettingsDialog`, and `ThemesDialog` are separate chunks!

### Lab 2: Prove the Seam Yourself
Search `src/engine/` for any import of `three` or `react`, and search `src/scene/` for `react`:
- You should find **0** matches. That architectural boundary is the foundation for every lesson ahead.

---

## 4. Check Your Understanding

<details>
<summary><strong>1. Why doesn't <code>rwbycube</code> store the cube's 3D rotation angles in React <code>useState</code>?</strong></summary>

Because slice drags and damped camera orbits change every frame (60+ times/sec). Updating React state every frame triggers React component reconciliation and wastes CPU time, whereas Three.js mutates live GPU objects imperatively inside `requestAnimationFrame`. React only receives coarse `onCommit` events when a turn finishes.
</details>

<details>
<summary><strong>2. What happens when the user opens the Settings sidebar on desktop? Does the <code>&lt;canvas&gt;</code> shrink?</strong></summary>

No! Shrinking the canvas would cause layout shift and resize the WebGL drawing buffer repeatedly. Instead, `App.tsx` renders a floating right-side overlay (`384px` + `16px` margin) and passes `overlayInsetPx: 400` to `CubeViewport`, which smoothly shifts the camera's projection window using `camera.setViewOffset()`.
</details>

<details>
<summary><strong>3. Why is <code>ArcballControls</code> explicitly excluded from the <code>vendor-three</code> chunk in <code>vite.config.ts</code>?</strong></summary>

Because most users stay on the default `OrbitControls` mode. Excluding `ArcballControls` keeps it in its own lazy chunk that is only fetched if the user switches to `Free-Tumble` mode in Settings.
</details>

---

[← Course Index](./README.md) · [Next: Lesson 02 — 3D Math & Canonical Cube Engine →](./02-3d-math-and-canonical-cube-engine.md)
