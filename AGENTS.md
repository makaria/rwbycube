# RWBY Cube Project Guidelines

`rwbycube` is a 3D magic cube game built with React 19, TypeScript, Tailwind CSS v4, Three.js, and Vitest, structured in small reviewable learning steps.

## Commands

- `pnpm dev` — start Vite dev server
- `pnpm typecheck` — run `tsc --noEmit`
- `pnpm test` — run Vitest unit tests
- `pnpm build` — typecheck and build production bundle into `dist/`

## Working Agreement

- **Small, reviewable steps**: build one focused change at a time, keep docs in sync with code, and commit on a non-default `bot/*` branch as `makaria-agent[bot]`.
- **Verify before finishing**: all TypeScript, engine, or scene changes must pass `pnpm typecheck`, `pnpm test`, and `pnpm build`.

## Doc Map

| Read when… | Document |
| :--- | :--- |
| You need the 4-layer architecture & milestones | [docs/architecture.md](docs/architecture.md) |
| You touch the Kociemba Two-Phase solver | [src/engine/solver/README.md](src/engine/solver/README.md) |
| You touch Three.js rendering, lighting, or camera | [src/scene/README.md](src/scene/README.md) |

## Three.js Best-Practice Guardrails

- **Isolate Three.js from React**: keep all Three.js code inside `src/scene/` (zero React imports); never store 60fps transforms or camera state in React state.
- **Zero per-frame allocations**: hoist reusable `Vector3` / `Quaternion` / `Matrix4` temporaries outside `renderFrame()` and animation loops.
- **Demand-driven render loop**: sleep at 0% GPU when idle; cap DPR at `<= 2`, clamp `dt <= 0.05s`, and pass `updateStyle = false` to `renderer.setSize(w, h, false)` when CSS sizes the canvas.
- **Cancel tweens on user input**: listen to controls `"start"` so user dragging immediately cancels camera reset tweens.
- **Explicit GPU disposal & texture caching**: `.dispose()` geometries, materials, textures, PMREM targets, controls, and renderer; cache per-face signatures to avoid redundant texture churn; clamp `anisotropy` to `renderer.capabilities.getMaxAnisotropy()`.
- **Color management**: use `SRGBColorSpace` on renderer and color/canvas textures, `NeutralToneMapping` for PBR, `toneMapped: false` on unlit `MeshBasicMaterial`, and normalized `[0, 1]` UVs on `ShapeGeometry`.
- **Camera `up` restoration**: always restore `camera.up.set(0, 1, 0)` when switching from `ArcballControls` (`free-tumble`) back to `OrbitControls` (`orbit`) or resetting the camera.
