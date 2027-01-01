# RWBY Cube — 3D Architecture

`rwbycube` is a 3D magic cube game built to learn and apply Three.js cleanly. Gameplay logic, timing/replay state, 3D rendering, and the React HUD are separated into four distinct layers so camera movement, slice animation, and UI never fight each other.

---

## 1. Four-Layer 3D Architecture

| Layer | Location | Responsibility |
| :--- | :--- | :--- |
| **A — Canonical Cube Engine** | `src/engine/` | Pure TypeScript 3×3×3 state (`26` exterior cubies), single-source-of-truth `MOVE_SPECS`, immutable `RotationMatrix3` (zero float drift), scrambles, `"color"` vs `"picture"` solved checks, and `src/engine/solver/` (Kociemba Two-Phase solver + 2,048-state Dijkstra Supercube center solver in `supercube.ts` + `simplifyMoves`, running in a persistent Web Worker via `solverClient.ts`). Zero Three.js or React imports. |
| **B — Timeline, Replay & Persistence** | `src/engine/timeline.ts`, `src/engine/session.ts`, `src/engine/shareCodec.ts`, `src/libs/` | Records `scramble` + timestamped entries `{ move, atMs, gapMs, dragMs? }`, WCA clock rules (starts on first move, stops on logical solve), Auto-Solve separation (plays visually without saving to user History), 3 replay pacing modes (`smart`, `exact`, `uniform`), compact bit-packed `?r=v1_...` URL sharing, and unified IndexedDB persistence (`idb.ts`, `cubePersistence.ts`, `imageStore.ts`). |
| **C — 3D Interaction & Animation** | `src/scene/interaction/`, `src/scene/sliceAnimator.ts`, `src/scene/hintArrow.ts` | Explicit state machine (`IDLE → DRAG_PENDING → DRAG_SLICE → ANIMATING_TURN`), fast bounding-box hover proxy, critically damped spring snap with 0ms chained flicks (`flushActiveTurn()`), amber active-slice drag highlight, dual-layer 3D `HintArrowEffect`, explicit `MoveIntent` (`user \| silent \| autosolve`), and `alignCentersSmoothly()` post-solve center alignment. |
| **D — Perspective View & Visuals** | `src/scene/CubeViewport.ts`, `src/scene/cube/`, `src/scene/studioLighting.ts` | Standalone Three.js viewport isolated from React state. Renders rounded cubies, spherical inner core (`r = 1.38`), configurable `stickerGap` (`0%–100%`), transparent PNG compositing over theme colors with constructor `onTextureReady` so startup/shared image themes paint immediately, camera-grounded soft contact shadow, `ArcballControls` (`free-tumble`, default) vs `OrbitControls`, responsive zoom-preserving framing (`computeRescaledCameraDistance`), and WebGL lifecycle recovery. |

---

## 2. Coordinate & Sign Conventions

- **Right-Handed Three.js Space**: `+X = R`, `-X = L`, `+Y = U`, `-Y = D`, `+Z = F`, `-Z = B`.
- **Shared `MOVE_SPECS` Table**: Both Layer A (`applyMove`) and Layer D (`moveSpecToAxisAngle`) read the exact same `axis`, `layer`, and `quarterTurns` right-hand-rule signs (`R: -90°`, `L: +90°`, `U: -90°`, `D: +90°`, `F: -90°`, `B: +90°`).
- **Canonical Upright `(u, v)` Face Orientation** *(for 3×3 RWBY Chibi image slicing)*:
  - `F` (`+Z`): `+u = +X`, `+v = +Y`
  - `B` (`-Z`): `+u = -X`, `+v = +Y`
  - `R` (`+X`): `+u = -Z`, `+v = +Y`
  - `L` (`-X`): `+u = +Z`, `+v = +Y`
  - `U` (`+Y`): `+u = +X`, `+v = -Z`
  - `D` (`-Y`): `+u = +X`, `+v = +Z`

---

## 3. Rendering & Production Practices

- **Color Management**: `renderer.outputColorSpace = THREE.SRGBColorSpace`, `texture.colorSpace = THREE.SRGBColorSpace`, and `THREE.NeutralToneMapping` so Yang's yellow (`#FFCC00`), Ruby's red (`#CC0000`), and Weiss's white (`#FFFFFF`) stay true to palette.
- **Dark Sticker Legibility**: Cubie bodies use satin charcoal (`#1b1d22`) with chamfered `RoundedBoxGeometry` catching `RoomEnvironment` IBL reflections, while stickers use glossy `clearcoat` so Blake's `#111111` face remains crisp in both light and dark UI modes.
- **Demand-Driven Render Loop**: `requestRender()` schedules frames only while `needsRender` is true, `controls.update()` is damping, or a camera reset tween is active—sleeping at 0% GPU when idle.
- **Resource & Lifecycle Hygiene**: DPR capped at `2`, `dt` clamped to `<= 0.05s`, shared geometries/materials, explicit `.dispose()` on theme changes and unmount, `webglcontextlost` / `webglcontextrestored` recovery, and responsive distance framing from `min(vFOV, hFOV)`.
- **Camera Modes**: Smooth trackball `ArcballControls` (`"free-tumble"`, default, lazily imported with `dampingFactor: 8`) removes pole lock for natural 3D inspection; pole-locked `OrbitControls` (`"orbit"`) remains available as a Settings toggle and resets `camera.up` to `(0, 1, 0)`.

---

## 4. UI & Responsive Layout (`src/components/`, `src/hooks/useCubeSession.ts`, `src/App.tsx`)

- **Headless Session & Lazy Panels**: `useCubeSession` owns `CubeViewport`, `SolverClient`, WCA timer RAF, replay playback, IndexedDB persistence, and customizable keyboard shortcuts (`src/libs/shortcuts.ts` + inline `ShortcutEditor.tsx`, shown only when `Keyboard Shortcuts` is ON) behind a thin `App.tsx` shell; `App.tsx` resolves `readInitialShareFromUrl()` synchronously so shared preset/custom themes render on first frame; `ThemesDialog`, `HistoryDialog`, `SettingsDialog` (with About → GitHub link), and `GuideDialog` (with Open Source → GitHub link) are `React.lazy()`-loaded on open.
- **Desktop vs. Mobile Panels & Minimal Defaults**: Unified `PanelSurface` renders a floating right-side glass drawer (`384px`, zero HUD/canvas layout shift, with `camera.setViewOffset()` smoothly shifting only the 3D cube left into open space) on `lg+` screens, and a native `<dialog>` bottom sheet on mobile launched from `MobileBottomBar`. Defaults keep the viewport calm: only `Free-Tumble Camera`, `Action Bar`, `Solved Banner`, and `Keyboard Shortcuts` (desktop `min-width: 1024px` only) start ON, while `Custom Scramble`, `Hint`, `Solve`, `Replay Bar`, `Control Tips`, `Sound`, and `Picture Mode` default to OFF.
- **Dedicated `ThemesDialog` (`src/components/themes/`)**: Browse view shows Active Faces, Presets (`RWBY`, `RWBY Chibi`, `Classic`), and Custom Themes (`ThemeBrowser`); Edit view (`ThemeEditor` + `themeDraft.ts`) provides live 3D preview, sticky `Reset / Cancel / Save`, `Cell Gap` slider (`0%` Seamless ↔ `100%` Standard), per-theme `Face Labels`, and `Auto-Align Centers on Solve`.
- **Top HUD, Action Bar, Custom Scramble & Lifecycle**: `TopHud` renders a single-line status pill on the left and vertical action rail on mobile (with icon-only `+ New Game` on mobile); `CustomScrambleBar` supports manual twisting, WCA notation paste, undo/clear/cancel, and scramble-only share challenges; `CubeActionBar` focuses on play (`Undo / Redo / Retry` + opt-in `Hint / Solve`); `SolvedBanner` offers `Retry / Share / New Game`; History `Replay` resets to move 0 without auto-play; and `PWAUpdatePrompt` surfaces waiting Service Worker updates cleanly.

---

## 5. Milestones & Polish

1. **Milestone 1**: Canonical cube engine (`src/engine/`), Kociemba Two-Phase solver (`src/engine/solver/`), standalone Three.js RWBY cube (`src/scene/`), and React HUD & Settings (`orbit` / `free-tumble`, `studio` / `glossy` / `unlit`).
2. **Milestone 2**: Pivot `Group` + `attach()` slice animations, move queue, keyboard controls, and camera-relative move mapping.
3. **Milestone 3**: Raycaster `DRAG_PENDING → DRAG_SLICE` continuous 3D sticker drag controls with flick velocity and snap-back.
4. **Milestone 4**: Speedrun WCA timer, persistent solver Web Worker, timestamped replay scrubber (`smart` / `exact` / `uniform`), `PB / Ao5 / Ao12` history, and bit-packed `?r=v1_...` URL sharing.
5. **Milestone 5**: RWBY Chibi 3×3 sliced image textures, IndexedDB custom image storage, Theme Customizer, Web Audio SFX, and solve particle burst.
6. **Post-Milestone Polish**: Spherical inner core (`r = 1.38`), 2,048-state Dijkstra Supercube center solver (`<= 38` center moves), unified IndexedDB storage + mobile-first UI, transparent PNG compositing with compressed RWBY Chibi portraits (`src/assets/chibi/`), and Auto-Solve history exclusion.
