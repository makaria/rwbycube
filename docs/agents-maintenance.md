# Maintaining `AGENTS.md`

Guidelines for keeping [AGENTS.md](../AGENTS.md) lean and cache-friendly.

---

## 1. When to Edit `AGENTS.md`

- **Avoid editing `AGENTS.md` mid-conversation**: `AGENTS.md` is injected into the agent's prompt prefix, so modifying it during an active session invalidates the prompt input cache.
- **Edit between sessions** (or as a standalone cleanup commit before starting a new conversation).

---

## 2. What Belongs in `AGENTS.md` vs. `docs/`

- **Keep in `AGENTS.md`** (~25–35 lines):
  - One-sentence repo overview
  - Core commands (`pnpm dev`, `pnpm typecheck`, `pnpm test`, `pnpm build`)
  - Working agreement (small reviewable steps, `bot/*` branch + `makaria-agent[bot]`, verification gates)
  - **Doc Map** linking to deeper guides
- **Keep out of `AGENTS.md`** (put in `docs/*.md` or module `README.md`):
  - Detailed Three.js / WebGL implementation rules → [docs/threejs-best-practices.md](threejs-best-practices.md)
  - Architecture & milestones → [docs/architecture.md](architecture.md)
  - Module internals → [src/engine/solver/README.md](../src/engine/solver/README.md), [src/scene/README.md](../src/scene/README.md)

---

## 3. Pending Cleanup for Next Session

When starting a fresh session (or cleaning up manually):
1. Remove the `## Three.js Best-Practice Guardrails` section from `AGENTS.md` (superseded by `docs/threejs-best-practices.md`).
2. Add `docs/threejs-best-practices.md` to the `## Doc Map` table.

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

## Doc Map

| Read when… | Document |
| :--- | :--- |
| You need the 4-layer architecture & milestones | [docs/architecture.md](docs/architecture.md) |
| You touch Three.js code (performance, disposal, colors, camera) | [docs/threejs-best-practices.md](docs/threejs-best-practices.md) |
| You touch the Kociemba Two-Phase solver | [src/engine/solver/README.md](src/engine/solver/README.md) |
| You touch scene layout, lighting, or camera setup | [src/scene/README.md](src/scene/README.md) |
```
