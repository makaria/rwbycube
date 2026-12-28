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

## Performance & Structure Guardrails

- **Isolate Three.js & keep the hot path allocation-free**: keep all `THREE.*` code in `src/scene/` (zero React imports), sleep at 0% GPU when idle, and never allocate `Vector3` / `Quaternion` / `Matrix4` in `renderFrame()` or per-turn snap loops.
- **Keep the initial bundle lean**: run heavy solver work (`kociemba` + `supercube`) inside `solver.worker.ts`, lazy-load heavy UI dialogs and `ArcballControls`, and keep vendor chunks separated from app code.
- **Protect React render locality**: never recompute `computeSessionState`, `isSolved`, or theme/history stats on unrelated UI renders; pass explicit move intent across the `CubeViewport` seam instead of timer/ref suppression hacks.
- **Respect unidirectional seams & flat folders**: `src/engine/` must never import `src/themes/`, `src/scene/`, or `react`; avoid single-file subdirectories and keep domain/persistence logic out of UI files.

## Doc Map

| Read when… | Document |
| :--- | :--- |
| You need the 4-layer architecture & milestones | [docs/architecture.md](docs/architecture.md) |
| You touch Three.js code (performance, disposal, colors, camera) | [docs/threejs-best-practices.md](docs/threejs-best-practices.md) |
| You touch the Kociemba + Supercube solver or Worker | [src/engine/solver/README.md](src/engine/solver/README.md) |
| You touch scene layout, lighting, materials, or camera setup | [src/scene/README.md](src/scene/README.md) |
