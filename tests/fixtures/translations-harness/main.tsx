/* eslint-disable react-refresh/only-export-components -- a page entry, not a hot-reloaded module */
// The translation harness (tests/e2e/translations-languages.spec.ts): a real GameBoot page with a test-only second language, `zz`,
// so the whole workflow is exercised without shipping a language in any game. Its dictionaries are fixture files:
// public/assets/translationsprobe/locale/{en,zz}.json (its own text) and public/assets/common/locale/zz.json (a test translation of
// some shared keys; the rest falls back to English). The page shows one translated React text, one shared React text
// and one translated Pixi text, and is built into its own subfolder with versioned asset URLs. Never shipped.
import { createRoot } from 'react-dom/client';

import { GameBoot } from 'core/boot/GameBoot';
import { defineGame } from 'core/game/defineGame';
import { makeTranslator, useCoreT } from 'core/translations/react';
import { PixiStage } from 'pixi/PixiStage';
import { pixiStartup } from 'pixi/startup';

import { ProbeScene } from './ProbeScene';
import type en from './public/assets/translationsprobe/locale/en.json';

const { useT } = makeTranslator<typeof en>();
const createScene = () => new ProbeScene();

function ProbeScreen() {
  const t = useT();
  const core = useCoreT();
  return (
    <main>
      <h1 data-probe="game">{t('hello', { name: 'Sam' })}</h1>
      <p data-probe="core">{core('reload')}</p>
      <div style={{ width: 320, height: 120 }}>
        <PixiStage critical scene={createScene} props={{}} />
      </div>
    </main>
  );
}

const game = defineGame({
  id: 'translationsprobe',
  title: 'Translation harness',
  renderer: 'pixi',
  startup: pixiStartup,
  translations: { languages: ['en', 'zz'], gameText: true },
  // system fonts only: this page tests translations, not font loading (no font files in its fixture assets)
  fonts: { display: 'system-ui', body: 'system-ui', faces: [] },
  preload: [],
  createApi: () => ({ init: async () => ({ balance: 100, currency: 'GBP', stakes: [1] }) }),
  loadScreen: async () => ProbeScreen,
});

createRoot(document.getElementById('root')!).render(<GameBoot game={game} />);
