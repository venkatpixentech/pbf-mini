# Mini Games Framework: Core Architecture Explained

Prepared 2026-12-04. Each point below says what it is, how it works and why it was designed that way.

## 1. What it is

A React + PixiJS 8 framework for server-authoritative casino-style mini games. Server-authoritative means the
server decides every outcome, balance and price; the client only renders, collects input and shows results. This
removes any way for the client to influence a result.

- One game per build: a build contains only that game's code and assets.
- Runtime dependencies are only `react` (18.3.1), `react-dom` and `pixi.js` (8.9.2). No router, state library,
  animation library, GraphQL or socket client. This keeps bundles small and the surface to maintain minimal.
- Built for any number of games, each added with one scaffold command, using a Pixi or a DOM-only renderer.

## 2. Ownership rules

| Owner | Owns | Why |
|---|---|---|
| React | screens, layout, controls, text, game state | one place for state and accessibility; no second copy of state in the canvas |
| Pixi | bounded visual scenes only (reveals, curves, effects) | canvas is used only where DOM and CSS cannot do the job |
| Each game | its rules, config, art | games differ too much for one shared rule set |
| Core | shared technical contracts and utilities | one tested implementation of what every game needs |

Folder rules, checked automatically:

```
src/core/       React only, never imports Pixi or a game
src/pixi/       Pixi layer (imports core, core never imports it)
src/games/<id>/ one folder per game, never imports another game
```

Why: a game can be added, changed or removed without touching another game; a DOM-only game never downloads Pixi;
shared code has exactly one home.

## 3. Core elements

### 3.1 `defineGame` (the game contract)

The single object a game gives the core: id, title, renderer (`'pixi'` or `'dom'`), translations, fonts, first-screen
preload list, `createApi(launch)` and `loadScreen()`. The game's own `Api` and `Init` types are preserved, so its
screen receives `{ api, init, launch }` fully typed. Why: the core can boot any game without knowing its rules, and
the compiler checks the game against the contract.

### 3.2 `GameBoot` (startup)

An inline CSS loader paints first. Then these run in parallel: launch params (token, language, currency),
translations, fonts, the game's session start, the game's screen code and, for Pixi games only, asset preload and WebGL warm-up.
The loader stays until the first canvas frame is actually drawn. Typed failures (maintenance, session expired or
invalid, timeout, assets failed) show blocking screens instead of a blank page. Why: fastest time to a playable
screen, and the player never sees a half-loaded game or a silent failure.

### 3.3 Round and time models

A server clock estimate (uses the lowest round-trip sample so the error is bounded), a round tracker that drops
stale or out-of-order server snapshots, a client phase engine, and a duplicate-action guard. Why: the client must
follow server time and server rounds, never its own device clock, or a player could change the clock to gain time.

### 3.4 Shared UI

`AppShell` (frame), `GameLayout` (header, stage, controls, info, overlays), `GameHeader` and `StakeChips`. Why:
every game has the same structure, scrolling and responsive behaviour, so a new game only fills the slots.

## 4. How a game is created

`npm run new-game <id> "<Title>"` creates a working placeholder game that already passes all checks; optional flags
add a Pixi scene or sound. The id is lowercase letters and digits only. Steps, in order:

1. **Game data contract (`api/types.ts`).** The typed description of what the game's screen receives and
   sends. Why first: it is the agreement the screen and the server side are both built against.
2. **Mock data source (`api/mockServer.ts`).** A stand-in that makes the game fully playable and testable before
   the real server side exists.
3. **Config (`config/`).** Five small files: game identity and renderer, assets, sounds, states, UI values. A
   missing capability is an empty config. Why: settings live in one predictable place and are validated.
4. **Registration (`app/GameApp.ts`).** One `defineGame({...})` call.
5. **Screen (`views/<Name>Screen.tsx`).** React; layout through `GameLayout`.
6. **Pixi (`pixi/`, optional).** Only if the game draws a canvas.

Replacing the stand-in with the real server client changes `createApi` only; screens do not change.

## 5. How Pixi runs inside React

`@pixi/react` is not used because it needs React 19 and the project is on 18.3.1. Instead a thin bridge,
`<PixiStage>`, owns one Pixi `Application` per mount and runs a typed scene inside it.

```tsx
<PixiStage critical scene={createScene} props={data} assets={ASSETS} onEvent={onSceneEvent} onError={onError} />
```

- **Data in, events out.** Game state stays in React. The scene gets the slice it draws as typed props and reports
  back with typed events. A scene never imports React, never calls the server and never plays sound, so it can be
  tested and reasoned about in isolation.
- **Scene contract.** `init`, `update(props)`, `resize(w, h)`, `destroy`. Every ticker callback and listener is
  registered for automatic disposal.
- **What the stage handles for every scene:**
  - sizing: follows the window and the layout slot without recreating the Application
  - hidden tab: pauses
  - WebGL context loss: stops, reports, redraws on restore, or after 3 s rebuilds from the latest props
  - React StrictMode and unmount during async init: teardown runs exactly once on every path
  - assets: leased before the scene starts, released after destroy
  - first frame: a `critical` stage draws one frame synchronously and tells the boot to remove the loader
- **Boot integration.** The boot imports no renderer. A Pixi game opts in with `startup: pixiStartup`, which loads
  Pixi, preloads textures and warms WebGL through dynamic imports. A DOM-only game never downloads Pixi.

## 6. How Pixi is used

- **Where.** Only for gameplay surfaces with state or events, plus short effects drawn inside the existing stage.
  Never a second Application for an effect. Buttons, panels, text and dialogs stay React and CSS.
- **Config plus scene.** Each canvas has a config (element list, positions, colours and fonts by theme name,
  timings, assets) and a scene that builds and animates from it. Editing the config changes the canvas; the scene
  contains no hard-coded sizes, colours or timings.
- **Pixi layer (`src/pixi`).**
  - Stage and scene contract, canvas frame, view builder, startup.
  - Ref-counted asset loader: two stages share one load, a file gets a timeout and one retry, failures are typed.
  - Display wrappers: sprite, text, bitmap text, graphics, animated sprite, Spine, particles, list and scroll box.
  - Layout: scenes lay out in a design size and letterbox-fit it on every resize.
  - Tween service with one ticker callback per stage; no animation library.
  - Tap interaction: artwork declares an interactive block and the scene reports typed events (press, release,
    tap, hover, cancel). Any essential action in the canvas must also exist as a keyboard-accessible React control.

## 7. Questions for the architect

Backend (the main open topic):

1. How will the backend be structured: one shared API for all games, or a separate API per game?
2. What protocol will it use (GraphQL, REST, sockets), and how will the player be authenticated?
3. How will the backend protect against a duplicated money request (for example a retry after a lost response)?
4. Will every balance response carry a version or timestamp, so the client can ignore a stale response?
5. For live rounds, will the backend offer polling, push (socket), or both?
6. What error code scheme and money format will it use?

Client architecture:

7. Is the `PixiStage` bridge (props in, typed events out, one Application per mount) the right pattern on React 18?
8. Is the split between core, the Pixi layer and per-game folders the right level of sharing?

