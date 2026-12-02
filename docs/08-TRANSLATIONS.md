# 08 · Translations

Every text a player reads comes from a dictionary, in React and in Pixi alike. Dictionaries are JSON files under
`public/assets`, so text can change without a code change, and only the selected language is downloaded.

## Files

```
public/assets/common/locale/en.json        shared text every game shows (loading, errors, balance, stake)
public/assets/common/locale/<lang>.json
public/assets/<id>/locale/en.json          a game's own text
public/assets/<id>/locale/<lang>.json
```

Keys are flat camelCase names, with no prefix and no dots: the folder already says whose text it is.

```json
{
  "splashJoin": "Join game",
  "ftue1Title": "Higher or lower",
  "ftue1Cta": "Got it",
  "errorRoundClosed": "Betting has closed for this round."
}
```

Shared and game text are looked up by the same name, so a game key never reuses a shared key (`reload`,
`balance`, ...); the build rejects one that does. Keys made at run time follow the same style: a backend error code
`INSUFFICIENT_BALANCE` is shown with the shared key `errorInsufficientBalance`, a boot error screen with
`boot<Screen>Title` and `boot<Screen>Body`.

- **English is the source and the fallback.** A missing key in another language shows the English text.
- **Shared English is built in.** `common/locale/en.json` is the one source of the shared text and is also embedded in
  the boot bundle (`vite-plugins/sharedEnglish.mjs`, in dev and in builds), so the loading bar and the error screens
  have text even when nothing can be fetched. Every other file is fetched through `assetUrl`, with a content-hash
  version, from wherever the game is deployed.
- **Values** are plain text with `{name}` placeholders filled in at run time (`t('won', { amount })`).

## Declaring languages

A game lists its languages in `config/GameConfig.ts`; `app/GameApp.ts` passes them to the boot (`translations: gameConfig.translations`):

```ts
translations: { languages: ['en'], gameText: true }, // gameText: the game has public/assets/<id>/locale/
```

- Language codes are 2 or 3 lowercase letters; `en` is always listed. `xx` is reserved for the pseudo-language.
- The language comes from the launch parameter (`?lang=` or `?language=`, also in the hash as PBF passes it).
  Regional codes are normalised (`pt-BR` becomes `pt`). A language the game does not list falls back to English.
- Changing the language in the hash switches it live, without a reload: React text re-renders and Pixi `textKey`
  texts are relabelled in place. The latest switch always wins, even if an older one answers later.

To add a language: add `public/assets/common/locale/<lang>.json` and `public/assets/<id>/locale/<lang>.json` with exactly
the English keys, and list the code in the game's `translations.languages`.

## When a file cannot be loaded

| What fails | What the player sees |
|---|---|
| A selected language's file (network error, missing, not a valid dictionary) | English, including the game's English text; the next switch tries the file again |
| The game's own English file | Shared English still works; the game's keys are reported in development |
| Nothing can be fetched at all | Shared English (built in): the loading and error screens still have text |

## Using text in code

- React: the game's `translations/index.ts` creates a typed translator from its English file
  (`makeTranslator<typeof en>()`, with `import type en from '.../public/assets/<id>/locale/en.json'`). Keys are checked
  at compile time, shared keys included. Shared-only components use `useCoreT()`.
- Pixi: a text element with `textKey` (`pixi/config/viewConfig.ts`) is translated when built and relabelled on a switch.
- The pseudo-language `xx` (bracketed, stretched English) is a development tool for spotting untranslated text and
  overflow; production builds ignore it.

## Checks

- `scripts/check-configs.ts` (in `npm run check` and before every build): for each language a game lists, the shared
  and (with `gameText`) the game dictionary exist; every value is non-empty text; keys are camelCase and a game key
  never reuses a shared key; every language other than English has exactly the English keys with the same placeholders
  (`src/core/translations/dictionary.ts`). A failure stops the build before Vite runs (`tests/build-assets.check.mjs`).
- `tests/checks/core/translations/translations.check.ts`: lookup, fallback, failed fetches, the latest switch winning, the dictionary rules, and
  that every key used in game code exists.
- `tests/e2e/translations-languages.spec.ts`: versioned dictionary URLs from a game subfolder, and a test-only second language
  (`zz`, only in `tests/fixtures/translations-harness`) through React and Pixi text, live switching, failed and broken files,
  and a slow switch losing to a newer one. `tests/e2e/translations.spec.ts`: English fallback and the pseudo-language staying
  out of production.

## Not covered yet

Last Man Standing's screens still have hard-coded English text (its `gameText` is `false`); moving it into
`public/assets/lastmanstanding/locale/` is a separate step. Text drawn into images, per-language fonts and
per-language sounds are added when a game needs them.
