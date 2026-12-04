// npm run new-game <id> "<Game Title>" [-- --scene] [--sound]: scaffolds a placeholder game in src/games/<id>.
// No flag is React only; --scene adds a Pixi scene (renderer 'pixi'); --sound wires audio (never needs Pixi).
import { execSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { GAME_ASSET_FOLDERS, localAssetsRoot } from './assetsRoot.mjs';

const args = process.argv.slice(2);
const flags = new Set(args.filter((a) => a.startsWith('--')));
for (const flag of flags) {
  if (flag !== '--scene' && flag !== '--sound') {
    console.error(`Unknown option ${flag}. Options: --scene, --sound`);
    process.exit(1);
  }
}
const scene = flags.has('--scene');
const sound = flags.has('--sound');
const [id, ...titleParts] = args.filter((a) => !a.startsWith('--'));
const title = titleParts.join(' ') || id;
if (!id || !/^[a-z][a-z0-9]*$/.test(id)) {
  console.error(
    'Usage: npm run new-game <id> "<Game Title>" [-- --scene] [--sound]   (id: lowercase letters and digits only, e.g. new-game penaltyshootout "Penalty Shootout")',
  );
  process.exit(1);
}
if (/['"`\$]/.test(title)) {
  console.error('Title must not contain quotes, backticks, backslashes or $ (it is written into source files)');
  process.exit(1);
}
const dir = `src/games/${id}`;
const checksDir = `tests/checks/games/${id}`;
if (existsSync(dir) || existsSync(checksDir)) {
  console.error(`${dir} already exists`);
  process.exit(1);
}

// component name from the title ("Penalty Shootout" -> PenaltyShootout), falling back to the id
const Pascal =
  title
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join('') || id[0].toUpperCase() + id.slice(1);
const fill = (text) => text.replaceAll('__ID__', id).replaceAll('__TITLE__', title).replaceAll('__PASCAL__', Pascal);

// Each placeholder below becomes its piece when the flag is on, or nothing.
const pieces = {
  __STARTUP_IMPORT__: scene ? "import { pixiStartup } from 'pixi/stage/startup';\n" : '',
  __STARTUP__: scene
    ? '  startup: pixiStartup, // loads Pixi only through import()\n'
    : '',
  __RENDERER__: scene ? 'pixi' : 'dom',
  __SOUND_IMPORT__: sound ? "\nimport { useSound, useSoundSettings } from 'core/audio/react';" : '',
  __SCENE_SCREEN_IMPORT__: scene
    ? "import { CanvasFrame } from 'pixi/stage/CanvasFrame';\nimport { PixiStage } from 'pixi/stage/PixiStage';\n"
    : '',
  __LOCAL_IMPORTS__:
    (scene
      ? "import { CANVAS_CONFIG } from '../pixi/config/__PASCAL__Config';\nimport { __PASCAL__Scene } from '../pixi/views/__PASCAL__Scene';\n"
      : '') + (sound ? "import { soundLoadConfig } from '../config/SoundLoadConfig';\n" : ''),
  __SOUND_HOOKS__: sound
    ? "  // Audio loads lazily after the screen and unlocks on the first tap or key.\n  const sound = useSound(soundLoadConfig, { storageKey: uiConfig.storage.sound });\n  const settings = useSoundSettings(sound?.service ?? null);\n"
    : '',
  __ASSET_HINT__: scene
    ? '\n// Mark images the first scene draws preload: true so they load before the overlay lifts.'
    : '',
  __SOUND_STORAGE__: sound ? "  storage: { sound: 'pbf-__ID__:sound-v1' }, // where the player's mute choice is kept\n" : '',
  __SOUND_ENTRIES__: sound
    ? "    // one entry per file: public/assets/__ID__/sounds/mp3/<name>.mp3 and ogg/<name>.ogg\n    // { name: 'play', playEvents: ['PLAY'] },\n"
    : '',
  __SOUND_PLAY__: sound ? "      sound?.manager.handle('PLAY');\n" : '',
  __SCENE_STAGE__: scene
    ? "          <CanvasFrame config={CANVAS_CONFIG} fill className=\"__ID__-canvas\">\n            <PixiStage critical scene={createScene} props={{ result: last ? (last.won ? 'won' : 'lost') : null }} />\n          </CanvasFrame>\n"
    : '',
  __SOUND_BUTTON__: sound
    ? "          <button className=\"pbf-btn\" aria-pressed={!!settings?.muted} onClick={() => sound?.service.setMuted(!settings?.muted)}>\n            {settings?.muted ? 'Sound off' : 'Sound on'}\n          </button>\n"
    : '',
};
const withPieces = (text) => Object.entries(pieces).reduce((t, [key, value]) => t.replaceAll(key, value), text);

const files = {
  'index.ts': `// Game entry: the only file the core reads. The definition lives in app/GameApp.ts.
export { default } from './app/GameApp';
`,
  'app/GameApp.ts': `// Game definition and startup wiring. index.ts re-exports it, so it is in the boot bundle: keep imports light.
import { gameFonts, preloadAssets } from 'core/config/GameConfig';
import { defineGame } from 'core/app/defineGame';
__STARTUP_IMPORT__import { mockInitError } from 'core/services/mockTransport';

import { createMockServer } from '../api/mockServer';
import { assetConfig } from '../config/AssetConfig';
import { gameConfig } from '../config/GameConfig';

export default defineGame({
  id: gameConfig.id,
  title: gameConfig.title,
  renderer: gameConfig.renderer,
  translations: gameConfig.translations, // docs/08-TRANSLATIONS.md
  fonts: gameFonts(assetConfig),
__STARTUP__  preload: preloadAssets(assetConfig),
  // MOCK: select api/client.ts here after supplying the confirmed backend mapping (docs/09-BACKEND-INTEGRATION.md).
  createApi: (launch) => createMockServer({ currency: launch.currency ?? 'GBP', initError: mockInitError() }),
  loadScreen: () => import('../views/__PASCAL__Screen').then((m) => m.__PASCAL__Screen),
});
`,
  'config/GameConfig.ts': `// __TITLE__: identity and game settings, registered by app/GameApp.ts.
import type { GameConfig } from '../../../core/config/GameConfig.ts';

export const gameConfig = {
  id: '__ID__',
  title: '__TITLE__',
  version: '0.1.0',
  // 'pixi' when the first screen has a <PixiStage critical>; 'dom' keeps Pixi out of the build entirely
  renderer: '__RENDERER__',
  // a new language needs common/locale/<lang>.json and __ID__/locale/<lang>.json under public/assets
  translations: { languages: ['en'], gameText: true },
  // settings the screens share; outcomes, prices and the balance always come from the API
  settings: {},
} as const satisfies GameConfig;
`,
  'config/AssetConfig.ts': `// __TITLE__: every local file the game loads, under public/assets. A missing file fails the build.__ASSET_HINT__
import type { AssetConfig } from '../../../core/config/GameConfig.ts';

export const assetConfig = {
  // titles and numbers use display, everything else body (CSS and Pixi text follow both)
  fonts: { display: 'Degular', body: 'Avenir Next' },
  assets: [
    // a game's own font goes in public/assets/__ID__/fonts/
    { alias: 'degularBlack', src: 'common/fonts/Degular-Black.woff2', font: ['Degular', 900], preload: true },
    { alias: 'degularBold', src: 'common/fonts/Degular-Bold.woff2', font: ['Degular', 700], preload: true },
    { alias: 'avenirRegular', src: 'common/fonts/AvenirNextLTPro-Regular.woff2', font: ['Avenir Next', 400], preload: true },
    { alias: 'avenirDemi', src: 'common/fonts/AvenirNextLTPro-Demi.woff2', font: ['Avenir Next', 600] },
    { alias: 'avenirBold', src: 'common/fonts/AvenirNextLTPro-Bold.woff2', font: ['Avenir Next', 800], preload: true },
    // images, atlases, ...
  ],
} satisfies AssetConfig;
`,
  'config/SoundLoadConfig.ts': `// __TITLE__: sound files and playback mappings (core/audio). An empty list means a silent game.
import type { SoundLoadConfig } from '../../../core/config/GameConfig.ts';

export const soundLoadConfig = {
  soundPath: '__ID__/sounds/',
  soundFiles: [
__SOUND_ENTRIES__  ],
} satisfies SoundLoadConfig;
`,
  'config/StatesConfig.ts': `// __TITLE__: screen states and allowed moves. The API decides outcomes; states only follow its answers.
import { defineStates } from '../../../core/config/GameConfig.ts';

export const statesConfig = defineStates({
  initial: 'ready',
  states: {
    ready: { next: ['playing'] },
    playing: { next: ['result', 'ready'] }, // the API answered, or the call failed
    result: { next: ['playing'] },
  },
});

export type __PASCAL__State = keyof typeof statesConfig.states;
`,
  'config/UIConfig.ts': `// __TITLE__: what the React screen reads.
import type { UIConfig } from '../../../core/config/GameConfig.ts';

export const uiConfig = {
  // the smallest height the game can be played in (docs/06-RESPONSIVE-GAME-LAYOUT.md)
  layout: { playMin: 320 },
  // optional parts of the screen, e.g. { rules: true }
  sections: {},
__SOUND_STORAGE__} satisfies UIConfig;
`,
  'translations/index.ts': `// Typed translator: keys are public/assets/__ID__/locale/en.json plus the shared keys.
import { makeTranslator } from 'core/translations/react';

import type en from '../../../../public/assets/__ID__/locale/en.json';

export const { t, useT } = makeTranslator<typeof en>();
`,
  'views/__ID__.css': `/* the smallest playable-unit height is config/UIConfig.ts layout.playMin */
.__ID__-stage {
  height: 100%;
  display: grid;
  place-items: center;
}
.__ID__-result {
  padding: 16px;
  text-align: center;
  font: 900 22px/1.2 var(--font-display);
  text-transform: uppercase;
}
.__ID__-result.won {
  color: var(--status-win);
}
.__ID__-result.lost {
  color: var(--status-loss);
}
`,
  'views/__PASCAL__Screen.tsx': `import './__ID__.css';

import { useMemo, useState } from 'react';
__SOUND_IMPORT__
import { actionKey, createActionRunner } from 'core/api/actions';
import { canMove } from 'core/config/GameConfig';
import type { GameScreenProps } from 'core/app/defineGame';
import { useApiMessage } from 'core/hooks/useApiMessage';
import { useWallet } from 'core/hooks/useWallet';
__SCENE_SCREEN_IMPORT__import { formatMoney } from 'core/services/money';
import { GameHeader } from 'core/views/GameHeader';
import { GameLayout } from 'core/views/GameLayout';
import { StakeChips } from 'core/views/components/StakeChips';

import type { InitResponse, PlayResponse, __PASCAL__Api } from '../api/types';
import { type __PASCAL__State, statesConfig } from '../config/StatesConfig';
import { uiConfig } from '../config/UIConfig';
import { useT } from '../translations';
__LOCAL_IMPORTS__
const ERROR_TEXT: Record<string, string> = {
  INSUFFICIENT_BALANCE: 'Not enough balance for that stake.',
  INVALID_STAKE: 'That stake is not allowed.',
};

/** Placeholder screen: React owns UI, state and API calls. Replace with the real game. */
export function __PASCAL__Screen({ api, init }: GameScreenProps<__PASCAL__Api, InitResponse>) {
  const { currency, stakes } = init;
  const { balance, wallet } = useWallet(init); // every reply that carries the balance goes through wallet.apply
  const actions = useMemo(() => createActionRunner(api), [api]); // duplicate taps share one request; retries reuse its id
  const [stake, setStake] = useState(stakes[0]);
  const [busy, setBusy] = useState(false);
  const [last, setLast] = useState<PlayResponse | null>(null);
  const { message, setMessage, fail } = useApiMessage(ERROR_TEXT);
  const t = useT();
  // a move StatesConfig does not list is refused and logged
  const [, setState] = useState<__PASCAL__State>(statesConfig.initial);
  const go = (next: __PASCAL__State) =>
    setState((current) => {
      if (canMove(statesConfig, current, next)) return next;
      console.error(\`[__ID__] move \${current} -> \${next} is not in StatesConfig\`);
      return current;
    });
__SOUND_HOOKS__
  const play = async () => {
    setBusy(true);
    setMessage(null);
    go('playing');
    try {
      const r = await actions.money(actionKey('play', stake), (requestId) => api.play(stake, requestId));
      wallet.apply(r);
      setLast(r);
      go('result');
__SOUND_PLAY__    } catch (e) {
      go('ready');
      fail(e);
    } finally {
      setBusy(false);
    }
  };

  // Header, stage and controls fit about half the screen without scrolling; rules and history go in info.
  return (
    <GameLayout
      className="__ID__"
      playMin={uiConfig.layout.playMin}
      header={<GameHeader title="__TITLE__" balance={balance} currency={currency} />}
      stage={
        <div className="__ID__-stage">
__SCENE_STAGE__          {last && (
            <p className={\`__ID__-result \${last.won ? 'won' : 'lost'}\`} role="status">
              {last.won ? t('won', { amount: formatMoney(last.payout, currency) }) : t('lost')}
            </p>
          )}
        </div>
      }
      controls={
        <>
          <StakeChips stakes={stakes} value={stake} onChange={setStake} currency={currency} disabled={busy} />
          <button className="pbf-btn" disabled={busy} onClick={play}>
            {busy ? t('playing') : t('play')}
          </button>
          {message && <p className="pbf-footer-note">{message}</p>}
__SOUND_BUTTON__        </>
      }
      info={<p className="pbf-footer-note">{t('mockNote')}</p>}
    />
  );
}
`,
  'api/types.ts': `// __TITLE__ backend contract: the mock implements it now, the real backend must match.
// The client never decides outcomes, prices or balance.
import type { BalanceReply, CoreErrorCode, CoreInit, GameApi } from '../../../core/api/types.ts';

/** Add the game's own init fields here; balance, currency and stakes come from CoreInit. */
export type InitResponse = CoreInit;
export type PlayResponse = BalanceReply & { won: boolean; payout: number };

export type ApiErrorCode = CoreErrorCode;
export { ApiError } from '../../../core/services/apiError.ts';

export interface __PASCAL__Api extends GameApi<InitResponse> {
  /** Moves money: retries and repeats reuse the request id, so the stake is never taken twice. */
  play(stake: number, requestId: string): Promise<PlayResponse>;
}
`,
  'api/client.ts': `// Adapter template. Supply the confirmed backend mapping before selecting it in app/GameApp.ts.
import { createHttpTransport, type HttpTransportConfig } from '../../../core/api/transport.ts';
import type { InitResponse, PlayResponse, __PASCAL__Api } from './types.ts';

export type __PASCAL__ClientConfig = HttpTransportConfig & {
  /** Map each operation to the backend's URL, method and payload, including current session fields. */
  encode: NonNullable<HttpTransportConfig['encode']>;
  /** Enable only after the backend confirms that repeated request IDs cannot debit twice. */
  requestDedupe?: boolean;
};

export function createClient({ requestDedupe = false, ...config }: __PASCAL__ClientConfig): __PASCAL__Api {
  const transport = createHttpTransport(config);

  return {
    capabilities: { requestDedupe },
    init: () => transport.send<InitResponse>({ op: 'init' }),
    play: (stake, requestId) => transport.send<PlayResponse>({ op: 'play', payload: { stake }, requestId }),
  };
}
`,
  'api/mockServer.ts': `// MOCK BACKEND for __TITLE__ until the real contract exists (docs/09-BACKEND-INTEGRATION.md, Q1).
// It owns the wallet and every outcome, as the real server must.
import type { SessionErrorCode } from '../../../core/services/apiError.ts';
import { mockTransport } from '../../../core/services/mockTransport.ts';
import { roundMoney } from '../../../core/services/money.ts';
import type { PlayResponse, __PASCAL__Api } from './types.ts';

export const RTP = 0.96;
export const WIN_PROBABILITY = 0.48;
export const PAYOUT_MULTIPLIER = RTP / WIN_PROBABILITY;
export const STAKES = [1, 2, 5, 10, 20];

type Options = { latencyMs?: number; random?: () => number; currency?: string; initError?: SessionErrorCode | null };

export function createMockServer({
  latencyMs = 150,
  random = Math.random,
  currency = 'GBP',
  initError = null,
}: Options = {}): __PASCAL__Api {
  let balance = 1000;
  let ledger = 0; // wallet version, sent as balanceSeq so the client can order overlapping replies
  const applied = new Map<string, PlayResponse>(); // request ids already applied, with their first answer
  const { reply, fail } = mockTransport(latencyMs);

  return {
    capabilities: { requestDedupe: true }, // a request id is applied once

    init() {
      if (initError) return fail(initError);
      return reply({ balance, balanceSeq: ledger, currency, stakes: STAKES });
    },

    play(stake, requestId) {
      const earlier = applied.get(requestId);
      if (earlier) return reply(earlier);
      if (!STAKES.includes(stake)) return fail('INVALID_STAKE');
      if (roundMoney(stake) > roundMoney(balance)) return fail('INSUFFICIENT_BALANCE');
      balance = roundMoney(balance - stake);
      const won = random() < WIN_PROBABILITY;
      const payout = won ? roundMoney(stake * PAYOUT_MULTIPLIER) : 0;
      balance = roundMoney(balance + payout);
      ledger += 1;
      const response = { won, payout, balance, balanceSeq: ledger };
      applied.set(requestId, response);
      return reply(response);
    },
  };
}
`,
  'api/mockServer.check.ts': `// Self-check for the __TITLE__ mock backend. Run with \`npm run check\` (Node strips the types).
import assert from 'node:assert/strict';

import { createMockServer, RTP, STAKES } from '../../../../../src/games/__ID__/api/mockServer.ts';

let seed = 42;
const random = () => (seed = (seed * 1664525 + 1013904223) % 2 ** 32) / 2 ** 32;

// stakes are validated and the wallet is protected
const api = createMockServer({ latencyMs: 0, random });
await assert.rejects(api.play(3, 'bad-stake'), { code: 'INVALID_STAKE' });
const start = (await api.init()).balance;
assert.equal(start, 1000);

// the stake is taken and a win pays out; a loss does not
let staked = 0;
let returned = 0;
let balance = start;
for (let i = 0; i < 5000; i++) {
  const r = await api.play(STAKES[0], 'play-' + i);
  staked += STAKES[0];
  returned += r.payout;
  balance = Math.round((balance - STAKES[0] + r.payout) * 100) / 100;
  assert.equal(r.balance, balance, 'server balance matches stake minus payout');
  assert.equal(r.won, r.payout > 0);
}
const rtp = returned / staked;

// a repeat of a request id (a retry after a lost answer) returns the first answer and does not take the stake again
const replay = createMockServer({ latencyMs: 0, random });
const first = await replay.play(STAKES[0], 'same-id');
const again = await replay.play(STAKES[0], 'same-id');
assert.deepEqual(again, first);
assert.equal((await replay.init()).balance, first.balance, 'the stake was taken once');
assert.ok(rtp > RTP - 0.08 && rtp < RTP + 0.08, \`simulated RTP \${rtp}\`);

// an empty wallet rejects play
const poor = createMockServer({ latencyMs: 0, random: () => 0.99 });
for (let i = 0; i < 100; i++) await poor.play(20, 'poor-' + i).catch(() => undefined);
await assert.rejects(poor.play(20, 'poor-last'), { code: 'INSUFFICIENT_BALANCE' });

// a failing init is reported with its code
await assert.rejects(createMockServer({ latencyMs: 0, initError: 'MAINTENANCE' }).init(), { code: 'MAINTENANCE' });

console.log(\`__ID__ mockServer.check: ok (simulated RTP \${rtp.toFixed(4)})\`);
`,
};

if (scene) {
  files['pixi/config/PixiGameConfig.ts'] =
    `// Game-level Pixi config for __TITLE__: preload list and design size (view layout: __PASCAL__Config.ts).
import type { PixiGameConfig } from 'pixi/config/GameConfigProxy';

import { preloadAssets } from '../../../../core/config/GameConfig.ts';
import { assetConfig } from '../../config/AssetConfig.ts';

export const PIXI_GAME_CONFIG = {
  preload: preloadAssets(assetConfig),
  design: { width: 720, height: 360, fit: 'contain' },
} satisfies PixiGameConfig;
`;
  files['pixi/config/__PASCAL__Config.ts'] =
    `// Pixi view config for __TITLE__: canvas size and the scene's elements.
// The scene only builds these and reacts to props. Replace the placeholder panel with real art.
import type { CanvasConfig, ElementConfig } from 'pixi/config/viewConfig';

/** Canvas height as a percentage of the screen height, clamped in px. */
export const CANVAS_CONFIG: CanvasConfig = { heightPct: 30, minHeight: 160, maxHeight: 280 };

/** Placeholder art: one panel. The scene tints it on a result. */
export const ELEMENTS_CONFIG: ElementConfig[] = [
  {
    type: 'shape',
    id: 'panel',
    x: 360,
    y: 180,
    shape: 'roundRect',
    width: 520,
    height: 240,
    radius: 28,
    fill: 0x35507a,
    stroke: { width: 6, color: 'white' },
  },
];
`;
  files['pixi/config/__PASCAL__Config.check.ts'] =
    `// Self-check: node --experimental-strip-types --no-warnings tests/checks/games/__ID__/pixi/config/__PASCAL__Config.check.ts
// The game's Pixi config and its elements are valid.
import { validatePixiConfig } from '../../../../../../src/pixi/config/GameConfigProxy.ts';
import { validateCanvas, validateElements } from '../../../../../../src/pixi/config/viewConfig.ts';
import { CANVAS_CONFIG, ELEMENTS_CONFIG } from '../../../../../../src/games/__ID__/pixi/config/__PASCAL__Config.ts';
import { PIXI_GAME_CONFIG } from '../../../../../../src/games/__ID__/pixi/config/PixiGameConfig.ts';

validatePixiConfig(PIXI_GAME_CONFIG, 'PIXI_GAME_CONFIG');
validateCanvas(CANVAS_CONFIG, 'CANVAS_CONFIG');
validateElements(ELEMENTS_CONFIG, 'ELEMENTS_CONFIG');

console.log('__ID__ __PASCAL__Config.check: ok');
`;
  files['pixi/views/__PASCAL__Scene.ts'] = `import { Container, type Graphics } from 'pixi.js';

import { buildElements } from 'pixi/stage/buildView';
import { applyPlacement, stageFit } from 'pixi/display/layout';
import type { PixiScene, SceneContext } from 'pixi/stage/scene';

import { ELEMENTS_CONFIG } from '../config/__PASCAL__Config';
import { PIXI_GAME_CONFIG } from '../config/PixiGameConfig';

/** What React tells the scene. The scene never calls the backend and never decides an outcome. */
export type __PASCAL__SceneProps = { result: 'won' | 'lost' | null };

/** Placeholder scene: tints the panel by the result. Events go to React with ctx.emit. */
export class __PASCAL__Scene implements PixiScene<__PASCAL__SceneProps, never> {
  private root = new Container();

  init(ctx: SceneContext<never>, props: __PASCAL__SceneProps) {
    this.root.addChild(buildElements(ELEMENTS_CONFIG));
    ctx.root.addChild(this.root);
    this.update(props);
  }

  update(props: __PASCAL__SceneProps) {
    const panel = this.root.getChildByLabel('panel', true) as Graphics | null;
    if (panel) panel.tint = props.result === 'won' ? 0x66ee99 : props.result === 'lost' ? 0xee7777 : 0xffffff;
  }

  resize(width: number, height: number) {
    applyPlacement(this.root, stageFit(PIXI_GAME_CONFIG.design, { width, height }, PIXI_GAME_CONFIG.design.fit));
  }

  destroy() {}
}
`;
  files['views/__PASCAL__Screen.tsx'] = files['views/__PASCAL__Screen.tsx'].replace(
    '/** Placeholder screen:',
    'const createScene = () => new __PASCAL__Scene();\n\n/** Placeholder screen:',
  );
}
// sound files named in SoundLoadConfig are checked by scripts/check-configs.ts

for (const [name, content] of Object.entries(files)) {
  const root = name.endsWith('.check.ts') ? checksDir : dir;
  const path = `${root}/${fill(name)}`;
  mkdirSync(path.slice(0, path.lastIndexOf('/')), { recursive: true });
  writeFileSync(path, fill(withPieces(content)));
}

const gameAssetsDir = join(localAssetsRoot, id);
for (const folder of GAME_ASSET_FOLDERS) {
  const path = join(gameAssetsDir, folder);
  mkdirSync(path, { recursive: true });
  if (folder !== 'locale' && readdirSync(path).length === 0) writeFileSync(join(path, '.gitkeep'), '');
}

// English text: flat camelCase keys, with other languages next to it as <lang>.json.
const english = {
  play: 'Play',
  playing: 'Playing...',
  won: 'You won {amount}',
  lost: 'No win this time',
  mockNote: 'Mock backend: outcomes and balance are simulated. 18+',
};
writeFileSync(join(gameAssetsDir, 'locale/en.json'), `${JSON.stringify(english, null, 2)}\n`);

const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
const registerCheck = (file) =>
  (pkg.scripts.check += ` && node --experimental-strip-types --no-warnings ${checksDir}/${file}`);
registerCheck('api/mockServer.check.ts');
if (scene) registerCheck(fill('pixi/config/__PASCAL__Config.check.ts'));
writeFileSync('package.json', JSON.stringify(pkg, null, 2) + '\n');

execSync(`npx eslint --fix ${dir} ${checksDir}`, { stdio: 'inherit' });
console.log(`
Created ${dir}. Next:
  npm run dev -- ${id}      open the placeholder game
  npm run check             structure rules + this game's mock backend self-check
Then replace the placeholder play() rules and screen (docs/03-GAME-DEVELOPMENT-GUIDE.md).${scene ? `\nScene: edit pixi/config/${Pascal}Config.ts and pixi/views/${Pascal}Scene.ts.` : ''}${sound ? `\nSound: add files under public/assets/${id}/sounds/{mp3,ogg}/ and list them in config/SoundLoadConfig.ts.` : ''}`);
