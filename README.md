# rwbycube

A 3D RWBY-inspired magic cube game built with **Three.js**, **React 19**, **TypeScript**, and **Tailwind CSS v4**.

## Commands

```bash
pnpm dev        # start Vite dev server
pnpm typecheck  # run tsc --noEmit
pnpm test       # run Vitest unit tests
pnpm check      # run typecheck + unit tests
pnpm build      # typecheck + production bundle into dist/
```

## Features

- **Interactive 3D Controls**: Drag any face directly in 3D space (raycasting + screen-space tangent projection) or use camera-relative keyboard moves (`U D L R F B`, `Shift` for `'`, `Ctrl/Cmd+Z` undo).
- **Camera, Lighting & Layout**: Standard `OrbitControls` or opt-in `Free-Tumble` (`ArcballControls`), `Studio` / `Glossy` / `Off (Unlit)` lighting, toggleable Action Bar / Replay Bar / Control Tips, and responsive desktop sidebar / mobile bottom-sheet panels.
- **Speedcubing & Replay**: Live WCA-style timer, TPS, unified IndexedDB `PB / Ao5 / Ao12` history (excluding Auto-Solve runs), timestamped move-lap replay (`Smart`, `Exact`, `Study` pacing), and compact `?r=v1_...` URL sharing.
- **Kociemba + Supercube Solver**: Persistent Web Worker solver powering **Hint** and **Solve**, including 2,048-state center orientation alignment for Picture Mode and image themes.
- **Custom Themes & RWBY Chibi 3×3 Picture Mode**: Built-in `RWBY (Cinder & Ozpin)`, `RWBY Chibi (3×3 Picture)` (transparent character portraits), and `Classic` presets, plus a dedicated Themes editor with live 3D preview, adjustable `Cell Gap` (`0%–100%`), per-theme `Face Labels` and `Auto-Align Centers on Solve`, IndexedDB image uploads, and JSON import/export.
- **Installable Cross-Platform PWA**: Generated base-aware `manifest.webmanifest`, crisp PNG/SVG/maskable/Apple touch icons with `?v=<hash>` versioning, revisioned offline precache Service Worker (`dist/sw.js`), and persistent storage request.

## Deployment & Hooks

- **GitHub Pages Deploy**: Pushes to `main`/`master` (or manual dispatch) deploy `dist/` via `.github/workflows/deploy.yml`, with `BASE_PATH` controlling the subpath (e.g. `BASE_PATH=/rwbycube/`).
- **CI**: Pull requests targeting `main`/`master` run `pnpm typecheck`, `pnpm test`, and `pnpm build` via `.github/workflows/ci.yml`.
- **Pre-commit Hook**: `pnpm install` runs `prepare` to set `git config core.hooksPath .githooks`, blocking commits when `pnpm check` fails.

## Documentation

- [docs/architecture.md](docs/architecture.md) — 4-layer 3D architecture & milestones
- [docs/threejs-best-practices.md](docs/threejs-best-practices.md) — Three.js patterns & guardrails
- [src/engine/solver/README.md](src/engine/solver/README.md) — Kociemba Two-Phase solver & Worker design
- [src/scene/README.md](src/scene/README.md) — Scene graph, PBR materials, & camera framing
