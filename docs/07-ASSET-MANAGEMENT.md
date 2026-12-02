# 07. Asset management

Where shared and game assets live, how they are addressed, versioned, built and loaded, and the rules that
keep them small.

## Where assets live

| Location | What | How it is served |
|---|---|---|
| `public/assets/common/fonts/*.woff2` | PBF fonts: Degular Black/Bold, Avenir Next Regular/Demi/Bold (lossless WOFF2 conversions of PBF's TTF/OTF) | Each game lists the faces it uses as assets in its `config/AssetConfig.ts` (`font: [family, weight]`, and `fonts: { display, body }`); `core/app/fonts.ts` registers them through `assetUrl()` at startup, and the faces marked `preload` are preloaded by the startup-hints plugin and briefly waited for by the boot. A game's own font goes in `public/assets/<id>/fonts/`. The build fails if a declared font file is missing |
| `public/assets/common/` | Shared art: `icon/` (stat icons), `images/countryIcons/` (flags) | Copied into every build; addressed with `assetUrl()` |
| `public/assets/<id>/` | One game's own art (today: `higherlower/images/badges.{json,png}`) | Copied only into that game's build |

Keep shared files in `public/assets/common/` and game files in `public/assets/<id>/` in this repository. A game uses
the same ID in `src/games/` and `public/assets/`. Each game has `images/`, `spines/`, `fonts/`, `locale/`,
`sounds/mp3/`, and `sounds/ogg/`. Add resolution and language subfolders when an asset needs them.
Use `assetUrl()` for runtime loads so URLs work from a deployed subfolder and carry a content hash.

`npm run new-game` creates these folders and an English dictionary. Empty folders use `.gitkeep` so Git tracks them.
The build omits these markers. Last Man Standing uses the shared dictionary and has an empty game `locale/` folder.

## Addressing: `assetUrl()`

`src/core/app/assetUrl.ts`:

```ts
assetUrl('common/images/countryIcons/BrazilIcon.svg')
// -> ./assets/common/images/countryIcons/BrazilIcon.svg?v=1a2b3c4d   (build)
```

- Relative to the page (`import.meta.env.BASE_URL` is `./`), so a build works from a domain root or any
  subfolder. Never write `/assets/...` in code or CSS: a subfolder deployment used to fail completely.
- `?v=` is an 8-character content hash computed at build time (`assetVersions()` in `vite.config.ts`,
  exposed as `__ASSET_VERSIONS__`). A changed file gets a new URL, so the host can cache these files as
  immutable. Pixi strips the query when it detects the file type.
- In dev there are no versions (`?v=` is omitted).

## Build

Vite serves `public/assets/` in dev. In production it copies only `common/` and the selected game's folder into
`../pbf-game-builds/<id>/assets/`. The Vite aliases `@common` and `@assets` point to those source folders.
`ASSETS_ROOT` can point the tools at an alternate copy during verification. It takes precedence over
the existing `PBF_ASSETS_ROOT` override.

The build validates that both folders exist. It checks declared assets and atlas images, required dictionaries,
and both audio formats for each declared sound. Game files cannot duplicate paths in `common/`. The
`locale/` folders are exempt because shared and game dictionaries have different keys.

## Caching (host configuration)

| Files | Header |
|---|---|
| `index.html` | `Cache-Control: no-cache` |
| Hashed JS, CSS, fonts | `public, max-age=31536000, immutable` |
| `assets/**` requested with `?v=` | the same immutable header (needs a host rule matching the `v` query) |
| Images referenced from inside a JSON atlas (`badges.png`) | revalidate (ETag); Pixi resolves them relative to the JSON, without `?v=` |

Without the `?v=` rule, warm loads revalidate every asset (one 304 round trip each): that cost up to 2 s on
Slow 4G before the change (doc 05).

## Loading

- Pixi assets the first screen draws go in `defineGame({ preload })`; the boot loads them through
  `pixi/stage/preload.ts` (bounded concurrency, retry, timeout). Stages list their own `assets`; those are
  ref counted per alias (`pixi/assets/stageAssets.ts`), so a texture shared by two stages survives one of them
  unmounting, and are released on unmount.
- DOM images (`<img>`) use `assetUrl()` too (Acca Crash flags).
- Everything not needed for the first screen loads after `pbf:playable`.

## Size rules (with the measured reasons)

| Rule | Why |
|---|---|
| Ship only the frames a game draws: cut a game atlas instead of loading a shared one | HL loaded a 150 KB, 1229x2032 atlas (a 10 MB GPU texture) for three 60x97 badges; the cut atlas is 28 KB PNG, lossless |
| Optimise SVGs (SVGO, float precision 2) | Spain flag 55.6 to 19.8 KB gz, Portugal 13.4 to 5.4, Brazil 7.9 to 2.7; visually identical at display size |
| WOFF2 for fonts | 162 to 119 KB for the four critical weights |
| Frame names must be unique across all atlases | Pixi registers spritesheet frame names globally; the same name in two atlases collides (not enforced by a check) |

## Known limitations and pending work

- Each game build has its own copy of `common`, fonts and React at its own path, so a player switching
  games downloads them again. A shared path for common files across games needs host support.
- No font subsetting yet (would save roughly 40 to 50% of font bytes; needs the glyph list per language).
- No sound assets or sound loading rules exist yet.
- `TurkeyIcon.svg` embeds a PNG (14 KB gz); SVGO cannot shrink it.
- Unreferenced atlases in the original PBF game (about 7.6 MB) are outside this repository; they need art
  sign-off before any removal there.
