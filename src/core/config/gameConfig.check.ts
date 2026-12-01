// Self-check: node --experimental-strip-types --no-warnings src/core/config/gameConfig.check.ts
// The five-config contract: validators accept good configs and reject each kind of broken one; the helpers.
import assert from 'node:assert/strict';

import {
  type AssetConfig,
  assetSrc,
  canMove,
  defineStates,
  firstSceneAssets,
  type GameConfig,
  roundPhases,
  type UIConfig,
  validateAssetConfig,
  validateGameConfig,
  validateGameConfigs,
  validateStatesConfig,
  validateUIConfig,
} from './gameConfig.ts';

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

const assets: AssetConfig = {
  assets: [
    { alias: 'badges', src: 'probe/images/badges.json', firstScene: true },
    { alias: 'flag', src: 'common/images/flag.svg' },
  ],
};
validateAssetConfig(assets, 'pixi', 'probe');
validateAssetConfig({ assets: [] }, 'dom', 'probe');
assert.throws(() => validateAssetConfig(assets, 'dom', 'probe'), /firstScene is for Pixi games/);
assert.throws(() => validateAssetConfig({ assets: [{ alias: 'x', src: 'other/a.png' }] }, 'dom', 'probe'), /common\//);
assert.throws(() => validateAssetConfig({ assets: [{ alias: 'x', src: '/probe/a.png' }] }, 'dom'), /assets root/);
assert.throws(() => validateAssetConfig({ assets: [{ alias: 'x', src: 'probe/../a.png' }] }, 'dom'), /assets root/);
assert.throws(() => validateAssetConfig({ assets: [{ alias: 'x', src: 'https://cdn/a.png' }] }, 'dom'), /assets root/);
assert.throws(
  () =>
    validateAssetConfig(
      {
        assets: [
          { alias: 'x', src: 'common/a' },
          { alias: 'x', src: 'common/b' },
        ],
      },
      'dom',
    ),
  /duplicate alias/,
);
assert.deepEqual(firstSceneAssets(assets), [{ alias: 'badges', src: 'probe/images/badges.json' }]);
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
  assetConfig: { assets: [] },
  soundLoadConfig: sound,
  statesConfig: round,
  uiConfig: ui,
});
assert.throws(
  () =>
    validateGameConfigs('probe', {
      gameConfig: game,
      assetConfig: { assets: [] },
      soundLoadConfig: { soundPath: 'other/sounds/', soundFiles: [] },
      statesConfig: round,
      uiConfig: ui,
    }),
  /soundPath must be under probe\//,
);

console.log('gameConfig.check: ok (game, asset, sound, states and UI configs; helpers)');
