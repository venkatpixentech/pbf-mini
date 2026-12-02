/* eslint-disable react-refresh/only-export-components -- a page entry, not a hot-reloaded module */
// Translation harness: a real GameBoot page with the test-only language `zz`, so no game has to ship one.
// Dictionaries are fixture files under public/assets; never shipped.
import { createRoot } from 'react-dom/client';

import { GameBoot } from 'core/app/GameBoot';
import { defineGame } from 'core/app/defineGame';
import { makeTranslator, useCoreT } from 'core/translations/react';
import { PixiStage } from 'pixi/stage/PixiStage';
import { pixiStartup } from 'pixi/stage/startup';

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
  // system fonts only: the fixture assets have no font files
  fonts: { display: 'system-ui', body: 'system-ui', faces: [] },
  preload: [],
  createApi: () => ({ init: async () => ({ balance: 100, currency: 'GBP', stakes: [1] }) }),
  loadScreen: async () => ProbeScreen,
});

createRoot(document.getElementById('root')!).render(<GameBoot game={game} />);
