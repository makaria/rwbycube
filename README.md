# rwbycube

A 3D [RWBY](https://en.wikipedia.org/wiki/RWBY)-inspired magic cube game built with **Three.js**, **React 19**, **TypeScript**, and **Tailwind CSS v4**.

## Commands

```bash
pnpm dev        # start Vite dev server
pnpm typecheck  # run tsc --noEmit
pnpm test       # run Vitest unit tests
pnpm check      # run typecheck + unit tests
pnpm build      # typecheck + production bundle into dist/
```

## Features

- **Interactive 3D Controls**: Drag any face directly in 3D space with 1:1 sticker-pinned projection, smoothed flick velocity, critically damped spring snap, 0ms chained flicks, layered speedcube Web Audio SFX, or customizable camera-relative keyboard shortcuts (Standard WCA `U D L R F B` / `Shift` = `'` and Speedcuber Heise/qCube presets, plus live key remapping in Settings).
- **Camera, Lighting & Layout**: Default `Free-Tumble` (`ArcballControls`, lazily loaded) or pole-locked `OrbitControls`, `Studio` / `Glossy` / `Off (Unlit)` lighting, minimal defaults (`Free-Tumble`, `Action Bar`, `Solved Banner`, and desktop-only `Keyboard Shortcuts` ON; `Custom Scramble`, `Hint`, `Solve`, `Replay Bar`, and `Control Tips` opt-in), vertical mobile Top HUD rail, and responsive desktop sidebar / mobile bottom-sheet panels.
- **Speedcubing, Custom Starts & Replay**: Live WCA-style timer, TPS, scramble length presets (`Easy 6` / `Medium 12` / `WCA 20`), optional manual **Custom Scramble** crafting mode (twist by hand or paste WCA notation, play or share as a challenge link), unified IndexedDB `PB / Ao5 / Ao12` history (excluding Auto-Solve runs), timestamped move-lap replay (`Smart`, `Exact`, `Study` pacing), and compact `?r=v1_...` URL sharing.
- **Kociemba + Supercube Solver**: Persistent Web Worker solver powering **Hint** (with a pulsing 3D curved arrow directly on the cube) and **Solve**, including 2,048-state center orientation alignment for Picture Mode and image themes.
- **Custom Themes & RWBY Chibi 3×3 Picture Mode**: Built-in `RWBY (Cinder & Ozpin)`, `RWBY Chibi (3×3 Picture)` (transparent character portraits), and `Classic` presets, plus a dedicated Themes editor with live 3D preview, adjustable `Cell Gap` (`0%–100%`), per-theme `Face Labels` and `Auto-Align Centers on Solve`, IndexedDB image uploads, and JSON import/export.
- **Installable Cross-Platform PWA**: Generated base-aware `manifest.webmanifest`, crisp opaque PNG/maskable icons, root `apple-touch-icon.png` (clean query-string-free URLs for Safari), revisioned offline precache Service Worker (`dist/sw.js`) with waiting-update prompt, and persistent storage request.

## Deployment & Hooks

- **GitHub Pages Deploy**: Pushes to `main`/`master` (or manual dispatch) deploy `dist/` via `.github/workflows/deploy.yml`, with `BASE_PATH` controlling the subpath (e.g. `BASE_PATH=/rwbycube/`).
- **CI**: Pull requests targeting `main`/`master` run `pnpm typecheck`, `pnpm test`, and `pnpm build` via `.github/workflows/ci.yml`.
- **Pre-commit Hook**: `pnpm install` runs `prepare` to set `git config core.hooksPath .githooks`, blocking commits when `pnpm check` fails.

## Documentation

- [docs/course/README.md](docs/course/README.md) — 10-lesson code-by-code course to learn Three.js & `rwbycube`
- [docs/architecture.md](docs/architecture.md) — 4-layer 3D architecture & milestones
- [docs/threejs-best-practices.md](docs/threejs-best-practices.md) — Three.js patterns & guardrails
- [src/engine/solver/README.md](src/engine/solver/README.md) — Kociemba Two-Phase solver & Worker design
- [src/scene/README.md](src/scene/README.md) — Scene graph, PBR materials, & camera framing
