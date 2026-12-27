# rwbycube

A 3D RWBY-inspired magic cube game built with **Three.js**, **React 19**, **TypeScript**, and **Tailwind CSS v4**.

## Commands

```bash
pnpm dev        # start Vite dev server
pnpm typecheck  # run tsc --noEmit
pnpm test       # run Vitest unit tests
pnpm build      # typecheck + production bundle into dist/
```

## Features

- **Interactive 3D Controls**: Drag any face directly in 3D space (raycasting + screen-space tangent projection) or use camera-relative keyboard moves (`U D L R F B`, `Shift` for `'`, `Ctrl/Cmd+Z` undo).
- **Camera & Lighting Settings**: Standard `OrbitControls` or opt-in `Free-Tumble` (`ArcballControls`), plus `Studio`, `Glossy`, and `Off (Unlit)` lighting modes and toggleable face labels.
- **Speedcubing & Replay**: Live WCA-style timer, TPS, `PB / Ao5 / Ao12` history, timestamped move-lap replay (`Smart`, `Exact`, `Study` pacing), and compact `?r=v1_...` URL sharing.
- **Kociemba Two-Phase Solver**: Persistent Web Worker solver powering **Hint** and **Solve**.
- **Custom Themes & RWBY Chibi 3×3 Picture Mode**: Built-in `RWBY`, `Salem`, `RWBY Chibi (3×3 Picture)`, and `Classic` presets, plus a live Theme Customizer with hex pickers, IndexedDB-backed image uploads, and JSON import/export.

## Documentation

- [docs/architecture.md](docs/architecture.md) — 4-layer 3D architecture & milestones
- [docs/threejs-best-practices.md](docs/threejs-best-practices.md) — Three.js patterns & guardrails
- [src/engine/solver/README.md](src/engine/solver/README.md) — Kociemba Two-Phase solver & Worker design
- [src/scene/README.md](src/scene/README.md) — Scene graph, PBR materials, & camera framing
