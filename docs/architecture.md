# RWBY Cube — 3D Architecture

`rwbycube` is a 3D magic cube game built to learn and apply Three.js cleanly. Gameplay logic, timing/replay state, 3D rendering, and the React HUD are separated into four distinct layers so camera movement, slice animation, and UI never fight each other.

---

## 1. Four-Layer 3D Architecture

| Layer | Location | Responsibility |
| :--- | :--- | :--- |
| **A — Canonical Cube Engine** | `src/engine/` | Pure TypeScript 3×3×3 state (`26` exterior cubies), single-source-of-truth `MOVE_SPECS`, immutable `RotationMatrix3` (zero float drift), scrambles, `"color"` vs `"picture"` solved checks, and `src/engine/solver/` (Kociemba Two-Phase best-move solver + optional human hint solver, runnable in a Web Worker). Zero Three.js or React imports. |
| **B — 3D Timeline & Timing** | `src/engine/timeline.ts` | Records `scramble` + timestamped entries `{ move, atMs, gapMs, dragMs? }`. Supports WCA clock rules (starts on first move, stops on logical solve), 3 replay pacing modes (`smart`, `exact`, `uniform`), and future compact bit-packed URL sharing (`?r=v1_...`). |
| **C — 3D Interaction & Animation** *(Milestones 2–3)* | `src/scene/` | Explicit state machine (`IDLE → DRAG_PENDING → DRAG_SLICE → ANIMATING_TURN`) so raycasted face drags, camera orbiting, and queued turns never collide. |
| **D — Perspective View & Visuals** | `src/scene/CubeViewport.ts` | Standalone Three.js viewport isolated from React state. Renders rounded cubies + glossy stickers from `CubeState` + `CubeTheme`, handles `OrbitControls` (default) vs `ArcballControls` (`free-tumble`), responsive FOV framing, and WebGL lifecycle. |

---

## 2. Coordinate & Sign Conventions

- **Right-Handed Three.js Space**: `+X = R`, `-X = L`, `+Y = U`, `-Y = D`, `+Z = F`, `-Z = B`.
- **Shared `MOVE_SPECS` Table**: Both Layer A (`applyMove`) and Layer D (`moveSpecToAxisAngle`) read the exact same `axis`, `layer`, and `quarterTurns` right-hand-rule signs (`R: -90°`, `L: +90°`, `U: -90°`, `D: +90°`, `F: -90°`, `B: +90°`).
- **Canonical Upright `(u, v)` Face Orientation** *(for 3×3 RWBY Chibi image slicing in Milestone 5)*:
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
- **Camera Modes**: Standard `OrbitControls` (`"orbit"`, default) keeps `+Y` upright; opt-in `ArcballControls` (`"free-tumble"`) removes pole lock. Restoring `"orbit"` resets `camera.up` to `(0, 1, 0)`.

---

## 4. Milestones (Completed)

1. **Milestone 1**: Canonical cube engine (`src/engine/`), Kociemba Two-Phase solver (`src/engine/solver/`), standalone Three.js RWBY cube (`src/scene/`), and React HUD & Settings (`orbit` / `free-tumble`, `studio` / `glossy` / `unlit`).
2. **Milestone 2**: Pivot `Group` + `attach()` slice animations, move queue, keyboard controls, and camera-relative move mapping.
3. **Milestone 3**: Raycaster `DRAG_PENDING → DRAG_SLICE` continuous 3D sticker drag controls with flick velocity and snap-back.
4. **Milestone 4**: Speedrun WCA timer, persistent solver Web Worker, timestamped replay scrubber (`smart` / `exact` / `uniform`), `PB / Ao5 / Ao12` history, and bit-packed `?r=v1_...` URL sharing.
5. **Milestone 5**: RWBY Chibi 3×3 sliced image textures, IndexedDB custom image storage, Theme Customizer, Web Audio SFX, and solve particle burst.
