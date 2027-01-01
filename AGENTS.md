# RWBY Cube Project Guidelines

`rwbycube` is a 3D magic cube game built with React 19, TypeScript, Tailwind CSS v4, Three.js, and Vitest, structured in small reviewable learning steps.

## Commands

- `pnpm dev` — start Vite dev server
- `pnpm typecheck` — run `tsc --noEmit`
- `pnpm test` — run Vitest unit tests
- `pnpm check` — run `typecheck` + `test` (also run by `.githooks/pre-commit`)
- `pnpm build` — typecheck, build production bundle into `dist/`, and generate `dist/sw.js`

## Working Agreement

- **Small, reviewable steps**: build one focused change at a time, keep docs in sync with code, and commit on a non-default `bot/*` branch as `makaria-agent[bot]`.
- **Verify before finishing**: all TypeScript, engine, or scene changes must pass `pnpm typecheck`, `pnpm test`, and `pnpm build`.

## Performance & Structure Guardrails

- **Isolate Three.js & keep the hot path allocation-free**: keep all `THREE.*` code in `src/scene/` (zero React imports), sleep at 0% GPU when idle, and never allocate `Vector3` / `Quaternion` / `Matrix4` in `renderFrame()` or per-turn snap loops.
- **Keep the initial bundle lean**: run heavy solver work (`kociemba` + `supercube`) inside `solver.worker.ts`, lazy-load heavy UI dialogs and `ArcballControls`, and keep vendor chunks separated from app code.
- **Protect React render locality**: never recompute `computeSessionState`, `isSolved`, or theme/history stats on unrelated UI renders; pass explicit move intent across the `CubeViewport` seam instead of timer/ref suppression hacks.
- **Respect unidirectional seams & flat folders**: `src/engine/` must never import `src/themes/`, `src/scene/`, or `react`; avoid single-file subdirectories and keep domain/persistence logic out of UI files.
- **Wire startup image callbacks & sync initial shares**: pass `onTextureReady` into the `CubeMaterialBank` constructor so startup/shared image themes render on the demand-driven loop, and resolve URL share theme overrides synchronously (`readInitialShareFromUrl()`) before mounting `CubeViewport`.
- **Keep key-capture UIs isolated**: attach recording listeners with `{ capture: true }` + `stopImmediatePropagation()` and pass `recordingShortcut` into `keyboardBlocked` (desktop panels are non-modal sidebars, and `Escape` must cancel recording instead of closing mobile `<dialog>`).
- **Preserve Safari & PWA update hygiene**: keep PNG manifest/touch icons opaque and query-string-free (with root `public/apple-touch-icon.png` and no SVG in `manifest.webmanifest`), and never call `self.skipWaiting()` automatically during `sw.template.js` install (`PWAUpdatePrompt` triggers updates explicitly).

## Doc Map

| Read when… | Document |
| :--- | :--- |
| You need the 4-layer architecture & milestones | [docs/architecture.md](docs/architecture.md) |
| You touch Three.js code (performance, disposal, colors, camera) | [docs/threejs-best-practices.md](docs/threejs-best-practices.md) |
| You touch the Kociemba + Supercube solver or Worker | [src/engine/solver/README.md](src/engine/solver/README.md) |
| You touch scene layout, lighting, materials, or camera setup | [src/scene/README.md](src/scene/README.md) |
