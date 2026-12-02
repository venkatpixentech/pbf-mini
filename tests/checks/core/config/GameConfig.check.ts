// Self-check: node --experimental-strip-types --no-warnings tests/checks/core/config/GameConfig.check.ts
// The five-config contract: validators accept good configs and reject each kind of broken one; the helpers.
import assert from 'node:assert/strict';

import {
  type AssetConfig,
  assetSrc,
  canMove,
  defineStates,
  gameFonts,
  type GameConfig,
  preloadAssets,
  roundPhases,
  type UIConfig,
  validateAssetConfig,
  validateGameConfig,
  validateGameConfigs,
  validateStatesConfig,
  validateUIConfig,
} from '../../../../src/core/config/GameConfig.ts';

const game: GameConfig = {
  id: 'probe',
  title: 'Probe',
  version: '0.1.0',
  renderer: 'dom',
  translations: { languages: ['en', 'pt', 'cnr'], gameText: true },
  settings: {},
};
validateGameConfig(game, 'probe');
const langs = (languages: string[]) => ({ ...game, translations: { languages, gameText: true } });
assert.throws(() => validateGameConfig(langs(['fr'])), /must include 'en'/);
assert.throws(() => validateGameConfig(langs(['en', 'en-GB'])), /not a language code/);
assert.throws(() => validateGameConfig(langs(['en', 'FR'])), /not a language code/);
assert.throws(() => validateGameConfig(langs(['en', 'xx'])), /pseudo-language/);
assert.throws(() => validateGameConfig(langs(['en', 'fr', 'fr'])), /twice/);
assert.throws(() => validateGameConfig(game, 'other'), /does not match the folder/);
assert.throws(() => validateGameConfig({ ...game, id: 'Probe-1' }), /lowercase/);
assert.throws(() => validateGameConfig({ ...game, title: ' ' }), /title/);
assert.throws(() => validateGameConfig({ ...game, version: '1.0' }), /semver/);
assert.throws(() => validateGameConfig({ ...game, renderer: 'canvas' as 'dom' }), /renderer/);

// AssetConfig: every file the game loads, fonts included
const black = {
  alias: 'black',
  src: 'common/fonts/Degular-Black.woff2',
  font: ['Degular', 900] as const,
  preload: true,
};
const sans = { alias: 'sans', src: 'probe/fonts/ProbeSans-Regular.woff2', font: ['Probe Sans', 400] as const };
const fonts = { display: 'Degular', body: 'Probe Sans' };
const assets: AssetConfig = {
  fonts,
  assets: [
    black,
    sans,
    { alias: 'badges', src: 'probe/images/badges.json', preload: true },
    { alias: 'flag', src: 'common/images/flag.svg' },
  ],
};
validateAssetConfig(assets, 'pixi', 'probe');
const only = (...list: AssetConfig['assets']): AssetConfig => ({ fonts, assets: [black, sans, ...list] });
validateAssetConfig(only(), 'dom', 'probe'); // a React game: fonts only
assert.throws(() => validateAssetConfig(assets, 'dom', 'probe'), /preloading an image is for Pixi games/);
assert.throws(() => validateAssetConfig(only({ alias: 'x', src: 'other/a.png' }), 'dom', 'probe'), /common\//);
assert.throws(() => validateAssetConfig(only({ alias: 'x', src: '/probe/a.png' }), 'dom'), /assets root/);
assert.throws(() => validateAssetConfig(only({ alias: 'x', src: 'probe/../a.png' }), 'dom'), /assets root/);
assert.throws(() => validateAssetConfig(only({ alias: 'x', src: 'https://cdn/a.png' }), 'dom'), /assets root/);
assert.throws(() => validateAssetConfig(only({ alias: 'black', src: 'common/b.png' }), 'dom'), /duplicate alias/);
// font rules
assert.throws(() => validateAssetConfig({ fonts, assets: [] }, 'dom'), /at least one font/);
assert.throws(
  () => validateAssetConfig({ ...assets, fonts: { ...fonts, display: 'Nope' } }, 'pixi'),
  /fonts.display "Nope"/,
);
assert.throws(() => validateAssetConfig({ ...assets, fonts: { ...fonts, body: 'Nope' } }, 'pixi'), /fonts.body "Nope"/);
assert.throws(
  () => validateAssetConfig(only({ ...black, alias: 'b2', font: ['Degular', 950] }), 'dom'),
  /weight must be/,
);
assert.throws(
  () => validateAssetConfig(only({ ...black, alias: 'b2', src: 'common/fonts/D.ttf', font: ['X', 400] }), 'dom'),
  /\.woff2/,
);
assert.throws(() => validateAssetConfig(only({ ...black, alias: 'b2' }), 'dom'), /declared twice/);
// helpers
assert.deepEqual(
  preloadAssets(assets),
  [{ alias: 'badges', src: 'probe/images/badges.json' }],
  'fonts are not stage assets',
);
assert.deepEqual(gameFonts(assets), {
  display: 'Degular',
  body: 'Probe Sans',
  faces: [
    { family: 'Degular', weight: 900, file: 'common/fonts/Degular-Black.woff2', firstScreen: true },
    { family: 'Probe Sans', weight: 400, file: 'probe/fonts/ProbeSans-Regular.woff2', firstScreen: false },
  ],
});
assert.equal(assetSrc(assets, 'flag'), 'common/images/flag.svg');
assert.throws(() => assetSrc(assets, 'missing'), /not declared/);

// a branching graph (a screen-driven game) and a linear one (a round engine)
const views = defineStates({
  initial: 'setup',
  states: {
    setup: { next: ['play'] },
    play: { next: ['match', 'banked'] },
    match: { next: ['play', 'banked', 'setup'] },
    banked: { next: ['setup'] },
  },
});
validateStatesConfig(views);
assert.equal(canMove(views, 'match', 'banked'), true);
assert.equal(canMove(views, 'banked', 'play'), false);
assert.throws(() => roundPhases(views), /exactly one next state/);
const round = defineStates({ initial: 'open', states: { open: { next: ['closed'] }, closed: { next: ['open'] } } });
assert.deepEqual(roundPhases(round), { open: { next: 'closed' }, closed: { next: 'open' } });
assert.throws(() => validateStatesConfig({ initial: 'x', states: { a: { next: ['a'] } } }), /initial "x"/);
assert.throws(() => validateStatesConfig({ initial: 'a', states: { a: { next: ['b'] } } }), /next "b" is not a state/);
assert.throws(() => validateStatesConfig({ initial: 'a', states: { a: { next: [] } } }), /at least one state/);
assert.throws(
  () => validateStatesConfig({ initial: 'a', states: { a: { next: ['a'] }, b: { next: ['a'] } } }),
  /unreachable from "a": b/,
);

const ui: UIConfig = { layout: { playMin: 400 }, sections: { guide: true }, timing: { matchMs: 9000 } };
validateUIConfig(ui);
assert.throws(() => validateUIConfig({ ...ui, layout: { playMin: 99 } }), /playMin/);
assert.throws(() => validateUIConfig({ ...ui, sections: { guide: 'yes' as unknown as boolean } }), /true or false/);
assert.throws(() => validateUIConfig({ ...ui, timing: { matchMs: -1 } }), /0 or more/);

const sound = { soundPath: 'probe/sounds/', soundFiles: [] };
validateGameConfigs('probe', {
  gameConfig: game,
  assetConfig: only(),
  soundLoadConfig: sound,
  statesConfig: round,
  uiConfig: ui,
});
assert.throws(
  () =>
    validateGameConfigs('probe', {
      gameConfig: game,
      assetConfig: only(),
      soundLoadConfig: { soundPath: 'other/sounds/', soundFiles: [] },
      statesConfig: round,
      uiConfig: ui,
    }),
  /soundPath must be under probe\//,
);

console.log('gameConfig.check: ok (game, asset, sound, states and UI configs; helpers)');
