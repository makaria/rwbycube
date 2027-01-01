# Lesson 10 — React Shell, Themes, Persistence & PWA

- **Prerequisites**: [Lesson 01](./01-big-picture-and-architecture.md) through [Lesson 09](./09-solver-web-worker-timeline-and-sharing.md).
- **Files Covered**:
  - [src/hooks/useCubeSession.ts](../../src/hooks/useCubeSession.ts)
  - [src/components/PanelSurface.tsx](../../src/components/PanelSurface.tsx)
  - [src/themes/themeStore.ts](../../src/themes/themeStore.ts) & [src/themes/themeDraft.ts](../../src/themes/themeDraft.ts)
  - [src/libs/idb.ts](../../src/libs/idb.ts), [cubePersistence.ts](../../src/libs/cubePersistence.ts), [imageStore.ts](../../src/libs/imageStore.ts), [solveHistory.ts](../../src/libs/solveHistory.ts)
  - [src/libs/store.ts](../../src/libs/store.ts), [viewerPrefs.ts](../../src/libs/viewerPrefs.ts), [audio.ts](../../src/libs/audio.ts), [pwa.ts](../../src/libs/pwa.ts)
- **Key Concepts Learned**: Headless React viewport hook, StrictMode-safe async mounting, zero-re-render DOM timer, intent routing, floating sidebar vs native `<dialog>` bottom sheet, theme drafts & orphan image cleanup, unified IndexedDB, procedural Web Audio SFX, and offline PWA.

---

## 1. Mental Model: Connecting the Studio to the Dashboard

Lessons 02–09 built the entire 3D engine, solver, and timeline. Now **one headless hook** (`useCubeSession.ts`) glues them to React, persistence, audio, and the responsive UI shell:

```text
  src/App.tsx (thin HUD + lazy panels)
        │
        ├── useCubeSession()
        │     ├── viewportRef (CubeViewport — Three.js, mounted once in rAF)
        │     ├── solverClientRef (SolverClient — persistent Web Worker)
        │     ├── timerSpanRef (direct DOM textContent @ 60fps, 0 re-renders!)
        │     ├── cubePersistence (IndexedDB: active session + PB/Ao5/Ao12 history)
        │     └── audio.ts (Web Audio click & chime oscillators)
        │
        ├── themeStore (localStorage JSON + custom themes + live previewTheme)
        ├── viewerPrefsStore (localStorage JSON: camera, lighting, HUD toggles)
        └── PanelSurface (desktop floating glass sidebar | mobile native <dialog>)
```

---

## 2. One-by-One Code Walkthrough

### A. Headless Session Controller: [src/hooks/useCubeSession.ts](../../src/hooks/useCubeSession.ts)

Look at the key patterns holding everything together:

1. **Deferred, StrictMode-Safe Three.js Mount**:
   Inside `useEffect`, `CubeViewport.create()` runs inside `requestAnimationFrame` via dynamic `import("../scene/index.ts")`.
   - Why pass `() => cancelled`? In React 19 `StrictMode` dev mode, the effect mounts, cleans up (`cancelled = true`), and mounts again. Passing the cancellation flag ensures the discarded first viewport cleans up immediately—zero leaked WebGL contexts!
   - Also catches WebGL 2 creation errors cleanly into `webglError` so `App.tsx` shows a friendly fallback UI instead of a blank screen.
2. **Imperative Props Sync**:
   Four tiny effects push React changes directly into `viewportRef.current` **without** recreating the scene:
   - `displayedTheme` → `viewport.setTheme()` (so `previewTheme` in the Theme Editor updates the 3D cube live!)
   - `prefs.cameraMode` → `viewport.setCameraMode()`
   - `prefs.lightingMode` → `viewport.setLightingMode()`
   - `overlayInsetPx` → `viewport.setHorizontalOverlayInset()`
3. **Zero-Re-Render 60fps WCA Timer**:
   ```ts
   const tick = () => {
     if (timerSpanRef.current && solveStartPerfRef.current !== null) {
       timerSpanRef.current.textContent = formatDurationMs(
         performance.now() - solveStartPerfRef.current,
       );
     }
     rafId = requestAnimationFrame(tick);
   };
   ```
   Updating `textContent` directly on the `<span>` gives silky 60fps millisecond timing while React stays completely asleep!
4. **Intent Routing in `handleViewportCommit()`**:
   - `intent === "silent"` → return immediately (scrambles & replay scrubbing).
   - `intent === "autosolve"` → play click sound; when `batchRemaining === 0`, reset session, trigger `vp.triggerSolveBurst()`, chime, and toast `"Auto-solved ... (not saved to history)"`.
   - `intent === "user"` → play click + mobile `vibrate(10)`, start `solveStartPerfRef` on move #0, call `recordMove()`, check solved, trigger burst + chime + optional `alignCentersSmoothly()`, and persist to IndexedDB!
5. **No-Flicker Solver Spinner**:
   `handleHint()` and `handleAutoSolve()` delay `setHintBusy(true)` by `100ms`. When the warm worker replies in ~30ms, the spinner never even flickers!
6. **Freshness via Refs**:
   `sessionRef`, `activeThemeRef`, `soundEnabledRef`, and `pictureModeRef` let long-lived callbacks (`handleViewportCommit`, keyboard listeners) read the latest values without tearing down and re-creating `CubeViewport`!

### B. Unified Responsive Panel: [src/components/PanelSurface.tsx](../../src/components/PanelSurface.tsx)

`PanelSurface` renders the exact same Settings/Themes/History content in two layouts:
- **Desktop (`variant="sidebar"`, `lg+`)**: A floating glass `<aside>` (`fixed top-16 right-4 bottom-4 w-96`)—**zero canvas layout shift**, paired with `overlayInsetPx = 400` in `App.tsx` so `CubeViewport` glides the cube left via `camera.setViewOffset()`.
- **Mobile (`variant="sheet"`)**: A native modal **`<dialog>`** bottom sheet using `showModal()` / `close()`!
  - **React 19 `StrictMode` lesson**: Notice the `useEffect` syncs `dialog.showModal()` / `dialog.close()` *only* on `isSheet`/`open` transitions and **never** calls `dialog.close()` in the effect cleanup (removing the DOM node already exits the top layer, whereas calling `close()` in cleanup fires a spurious native `close` event during StrictMode's dev double-mount!).
  - Supports native `closedby="any"` light-dismiss with a clean `pointerdown`/`pointerup` outside-bounds fallback for older browsers.

### C. Themes, Drafts & Orphan Cleanup: [src/themes/themeStore.ts](../../src/themes/themeStore.ts) & [themeDraft.ts](../../src/themes/themeDraft.ts)

- **`ThemeStore`**: Built on `createJsonStore()` (`localStorage` key `"rwbycube:themes:v1"`), keeping built-in presets read-only and validating custom/imported themes with `isValidCubeTheme()`.
- **`themeDraft.ts`**:
  - `createThemeDraft()`: Forces a unique custom ID when editing a built-in preset.
  - `findLowContrastPair()`: Warns users in the Theme Editor when two non-image faces have RGB distance `< 0.22` (hard to distinguish under 3D lighting!).
  - `parseImportedThemeJson()`: Always assigns a fresh unique `id` on import so importing never overwrites an existing theme.
  - `extractThemeImageKeys()` + `findOrphanedImageKeys()`: When a custom theme is deleted, `App.tsx` deletes **only** the `idb:<key>` images no other theme still references!

### D. Unified IndexedDB Persistence: [src/libs/idb.ts](../../src/libs/idb.ts), [cubePersistence.ts](../../src/libs/cubePersistence.ts), [imageStore.ts](../../src/libs/imageStore.ts), [solveHistory.ts](../../src/libs/solveHistory.ts)

One database (`"rwbycube-db"`, version `1`) holds 3 object stores:

| Store | Key | Contents |
| :--- | :--- | :--- |
| **`config`** | `key` | Active in-progress solve snapshot (`"rwbycube:active-session"`) |
| **`history`** | auto `id` (+ `byGame` index) | Completed solves (capped at `100`, auto-migrates legacy `localStorage` history!) |
| **`images`** | custom key | Resized user-uploaded PNG data URLs (`<= 512px`) |

- **`runTx()`** in `idb.ts`: Handles iOS Safari PWA resume! If a cached `IDBDatabase` was closed/evicted by the OS, clears `dbPromise` and retries opening **once**.
- **`imageStore.ts`**: Adds a 24-entry **LRU memory cache** on top of IndexedDB and `resizeImageFileToDataUrl()` (revoking `URL.createObjectURL(file)` in `finally`).
- **`solveHistory.ts`**: Computes **WCA-style trimmed averages** (`computeSolveStats`): filters out `assisted` solves, finds `PB`, and computes `Ao5` / `Ao12` by sorting and dropping the fastest and slowest solve!

### E. Lightweight Settings & Stores: [src/libs/store.ts](../../src/libs/store.ts) & [viewerPrefs.ts](../../src/libs/viewerPrefs.ts)

`createJsonStore()` is compatible with React's `useSyncExternalStore`, safely tolerates private/restricted `localStorage`, and reports parse failures via `restoreNotice.ts` without wiping corrupted raw data.

### F. Procedural Web Audio SFX: [src/libs/audio.ts](../../src/libs/audio.ts)

Zero `.mp3`/`.wav` files to download!
- `playTurnClick()`: A crisp 45ms `triangle` oscillator sweeping `240Hz → 95Hz` with an exponential volume decay.
- `playSolvedChime()`: A 3-note C-major triad (`523.25Hz`, `659.25Hz`, `783.99Hz`) on `sine` oscillators.
- Resumes `AudioContext` safely when browsers suspend it prior to user gesture.

### G. Installable Offline PWA: [src/libs/pwa.ts](../../src/libs/pwa.ts)

- Skips registration on `file:`.
- Requests persistent storage (`navigator.storage.persist()`) so browsers are less likely to evict IndexedDB solve history or uploaded images.
- Registers `${base}sw.js` with `updateViaCache: "none"` and checks for updates on `visibilitychange` and `online` reconnect (throttled to once per hour).
- Tracks waiting SW revisions via an external store (`createPWAController()`) and renders [src/components/PWAUpdatePrompt.tsx](../../src/components/PWAUpdatePrompt.tsx) so users explicitly trigger `SKIP_WAITING` + single reload without disrupting active solves (secondary tabs clear the banner silently on `controllerchange`).
- `scripts/sw.template.js` revisions and prunes `rwbycube-runtime-*` caches alongside `rwbycube-precache-*` on activate, and bypasses static metadata/sourcemap routes (`sw.js`, `pwa-version.json`, `robots.txt`, `llms.txt`, `.well-known/`, `*.map`).

---

## 3. Hands-On Lab & Capstone Ideas

### Lab 1: Run the Persistence, History & Theme Tests
```bash
pnpm test src/libs/ src/themes/
```

Every store, IDB adapter, history stats calculator, theme validator, and PWA registration path runs deterministically in pure Node!

### Lab 2: Capstone Mini-Projects (Apply What You Learned!)

Now that you know how every file works, try implementing one small feature on a `bot/*` or personal learning branch:

1. **Beginner — Add a Debug Axes Toggle**:
   In `CubeViewport.ts`, add a `THREE.AxesHelper(3)` controlled by a boolean method `setShowAxes(visible)`. Remember to call `requestRender()` and `.dispose()` on teardown!
   *(Practices: Lesson 02 right-handed axes, Lesson 03 demand-driven loop & disposal.)*
2. **Intermediate — Add a Subtle Ground Contact Shadow Disc**:
   Place a flat `CircleGeometry` below the cube (`y = -2.2`) with a radial-gradient `CanvasTexture` and `transparent: true, depthWrite: false`.
   *(Practices: Lesson 04 geometry, Lesson 05 `CanvasTexture` & alpha blending.)*
3. **Challenge — Highlight the Hint Move's Face**:
   When `hintMove` is active (e.g. `"R'"`), pulse a faint highlight ring or emissive tint around the stickers on that face in `CubeViewport`, clearing it when the turn commits.
   *(Practices: Lesson 04 scene graph, Lesson 05 materials, Lesson 06 `SliceAnimator`, Lesson 10 `useCubeSession`.)*

---

## 4. Check Your Understanding

<details>
<summary><strong>1. Why does <code>useCubeSession.ts</code> update <code>timerSpanRef.current.textContent</code> inside <code>requestAnimationFrame</code> instead of calling <code>setElapsedMs(...)</code>?</strong></summary>

Updating React state 60 times a second would re-render the entire HUD tree every frame. Mutating the DOM text node directly delivers smooth 60fps millisecond timing with zero React re-renders.
</details>

<details>
<summary><strong>2. Why does <code>PanelSurface.tsx</code> NOT call <code>dialog.close()</code> inside its <code>useEffect</code> cleanup function?</strong></summary>

Under React 19 `StrictMode`, dev mode double-mounts effects. Calling `dialog.close()` in cleanup fires a native `close` event that prematurely closes the dialog (`onClose()`). When the `<dialog>` is actually unmounted, removing it from the DOM already exits the top layer automatically.
</details>

<details>
<summary><strong>3. How does <code>rwbycube</code> prevent deleting an uploaded face image that is still used by another custom theme?</strong></summary>

Before calling `deleteFaceImage(key)`, `App.tsx` passes the deleted theme's keys and all remaining themes to `findOrphanedImageKeys()` in `themeDraft.ts`, deleting only unreferenced keys.
</details>

<details>
<summary><strong>4. Why does <code>computeSolveStats()</code> filter out <code>assisted</code> records before calculating <code>PB</code>, <code>Ao5</code>, and <code>Ao12</code>?</strong></summary>

So using Hint, branching Undo, or Auto-Solve never pollutes a player's genuine speedcubing personal records (and Auto-Solve runs aren't even saved to history at all!).
</details>

---

[← Lesson 09](./09-solver-web-worker-timeline-and-sharing.md) · [Course Index](./README.md) · **Course Complete! 🎉**
