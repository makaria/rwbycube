# Maintaining `AGENTS.md`

Guidelines for keeping [AGENTS.md](../AGENTS.md) lean, cache-friendly, and aligned with current performance and folder-structure conventions.

---

## 1. When to Edit `AGENTS.md`

- **Avoid editing `AGENTS.md` mid-conversation**: `AGENTS.md` is injected into the agent's prompt prefix, so modifying it during an active session invalidates the prompt input cache.
- **Edit between sessions** (or as a standalone cleanup commit before starting a new conversation).

---

## 2. What Belongs in `AGENTS.md` vs. `docs/`

- **Keep in `AGENTS.md`** (~35–45 lines):
  - One-sentence repo overview
  - Core commands (`pnpm dev`, `pnpm typecheck`, `pnpm test`, `pnpm build`)
  - Working agreement (small reviewable steps, `bot/*` branch + `makaria-agent[bot]`, verification gates)
  - High-level **Performance & Structure Guardrails** (code-splitting, zero per-render recomputation, unidirectional `engine ← themes ← scene ← app` imports)
  - **Doc Map** linking to deeper guides
- **Keep out of `AGENTS.md`** (put in `docs/*.md` or module `README.md`):
  - Detailed Three.js / WebGL rules → [docs/threejs-best-practices.md](threejs-best-practices.md)
  - Architecture & milestones → [docs/architecture.md](architecture.md)
  - Solver & Supercube internals → [src/engine/solver/README.md](../src/engine/solver/README.md)
  - Scene graph, materials & framing → [src/scene/README.md](../src/scene/README.md)

---

## 3. Pending Update for Next Fresh Session

At the start of a fresh session, replace `AGENTS.md` with the target below to:
1. Remove the verbose `## Three.js Best-Practice Guardrails` section (already covered in `docs/threejs-best-practices.md`).
2. Add `docs/threejs-best-practices.md` to `## Doc Map` and update the solver row to include the Supercube solver & Web Worker.
3. Add concise **Performance & Folder-Structure Guardrails** so future changes keep bundle size, render loops, and module seams healthy.

Target `AGENTS.md`:

```markdown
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
```
