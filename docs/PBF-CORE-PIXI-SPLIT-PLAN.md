# PBF: core (React only) and pixi (React + Pixi) split plan

Status: PLAN ONLY. Nothing changed. Each phase needs approval before work starts, and nothing is committed without approval.

## Rule

- `src/core/` is React only. It never imports `pixi.js`, `@pixi/*`, the Spine runtime or `src/pixi`.
- `src/pixi/` is the layer for React + Pixi projects. It may import `core/`; `core/` never imports it.
- `src/games/<game>/` is a React game. Only games with `renderer: 'pixi'` may touch `src/pixi`, and only through their `pixi/` folder and the screen that mounts `PixiStage`.
- A `renderer: 'dom'` game never loads Pixi (Last Man Standing is the reference).

## Current state (checked)

- `src/core/` has no Pixi imports. `scripts/check-games.mjs` already enforces this (rules 5, 8, 10, 11, 14, with a self-proof on planted violations).
- `src/pixi/` holds the Pixi layer: stage, asset loader, layout, `wrapper/` (Pix* classes, Spine, particles), `CanvasFrame.tsx`, `PixiStage.tsx`, `hooks/`.
- Games are started by `defineGame({ renderer, startup })`; Pixi games use `startup: pixiStartup`, DOM games have no `startup`.
- `scripts/new-game.mjs` already scaffolds React-only by default and `--scene` for Pixi.
- Gap 1: higherlower `api/mockData.ts`, `api/types.ts` and `config/AssetConfig.ts` import data and types from the game's own `pixi/` folder (`NATIONS`, `Card`). This works today but ties the React side to the Pixi folder.
- Gap 2: no automated check that a `dom` game's production build contains no Pixi chunk.
- Gap 3: the docs do not state the two-folder rule in one place.

## Phases

### Phase 1: Guard the game-level boundary (check script only)
Files: `scripts/check-games.mjs`.
- New rule: in any game, `api/**`, `config/**` and `index.ts` must not import from that game's `pixi/` folder, except a documented allow-list.
- Keep the planted-violation self-proof pattern used by rule 10.
Acceptance: `npm run check:games` passes after Phase 2 and fails on a deliberate bad import.

### Phase 2: Move shared types and data out of `pixi/` (higherlower, then accacrash)
Files: `src/games/higherlower/{api/mockData.ts, api/types.ts, config/AssetConfig.ts, pixi/config/cardReveal.config.ts, pixi/view/CardRevealScene.ts}`, plus a new Pixi-free file in the game (for example `cards.ts`) that holds `Card` and `NATIONS`. The scene then imports from it.
- Only a move of definitions and import paths. No behaviour change.
- Repeat the audit for accacrash.
Acceptance: `api/` and `config/` have zero imports from `pixi/`; `npm run typecheck`, `npm run check` and `npm run build` pass.

### Phase 3: Prove a DOM game ships no Pixi
Files: `scripts/bundle-report.mjs` (or a new check wired into `npm run check`).
- Fail if the `lastmanstanding` build output contains Pixi or Spine code or loads a Pixi chunk.
Acceptance: passes today; fails when a Pixi import is planted in a DOM game.

### Phase 4: Scaffold confirmation
Files: `scripts/new-game.mjs`, `scripts/verify-scaffold.mjs`.
- Confirm default output is React only (core) and `--scene` adds the `pixi/` folder, `pixiStartup` and `PixiStage` (React screen first, scene second).
- Confirm the scaffolded Pixi game keeps its shared types and data outside `pixi/`.
Acceptance: `npm run verify-scaffold` covers both variants.

### Phase 5: Docs
Files: `docs/01-ARCHITECTURE.md`, `docs/03-GAME-DEVELOPMENT-GUIDE.md`, `docs/04-RENDERING-REACT-PIXI.md`.
- State the rule above, the allowed import directions and the checks that enforce them.
Acceptance: the three docs agree and name the checks.

## Out of scope
- Renaming existing files. Old PBF filenames in `src/pixi/` stay (project working rules).
- Adding ESLint `no-restricted-imports`: `check:games` already enforces the boundary with a self-test, so a second mechanism would duplicate it. Revisit only if you want editor-time feedback.
- Using any other client's codebase as a reference.
