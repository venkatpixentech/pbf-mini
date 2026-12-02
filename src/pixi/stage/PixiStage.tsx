import { Application } from 'pixi.js';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';

import { markStartup, reportCriticalScene } from 'core/app/startup';
import { onLanguageChange } from 'core/translations';

import { relabelTexts } from './buildView';
import type { AssetLease } from '../assets/AssetRegistry';
import type { PixiScene, SceneFactory, StageInput } from './scene';
import { acquireStageAssets } from '../assets/stageAssets';
import type { AssetDef, SpineAssetDef } from '../config/viewConfig';
import type { SpineLease } from '../display/SpineAssets';
import { spineAssets } from '../display/SpineAssetBackend';
import { loadSpineRuntime } from '../display/SpineRuntime';

export type StageError = { kind: 'init' | 'assets' | 'scene' | 'context-lost'; error?: unknown };

/** After this, a lost WebGL context is given up and the stage rebuilt. */
const CONTEXT_RESTORE_TIMEOUT_MS = 3000;

type Props<P, E> = {
  scene: SceneFactory<P, E>;
  props: P;
  /** Loaded before the scene starts, held while mounted; stages listing the same alias share one load. */
  assets?: AssetDef[];
  /** Like `assets`; the Spine runtime is fetched only when this is not empty. */
  spine?: SpineAssetDef[];
  onEvent?: (event: E) => void;
  onError?: (error: StageError) => void;
  /** The stage is usable again after a `context-lost` error. */
  onRecovered?: () => void;
  transparent?: boolean;
  paused?: boolean;
  className?: string;
  /** One per game: GameBoot keeps its loading overlay up until this stage draws its first frame. */
  critical?: boolean;
};

/**
 * Owns one Pixi Application per mount; nothing is shared between mounts (see docs/04).
 * Teardown runs exactly once on every path, including unmount during async init.
 */
export function PixiStage<P, E>({
  scene,
  props,
  assets = [],
  spine,
  onEvent,
  onError,
  onRecovered,
  transparent,
  paused,
  className,
  critical,
}: Props<P, E>) {
  const host = useRef<HTMLDivElement>(null);
  const live = useRef<{
    app: Application;
    scene: PixiScene<P, E>;
    notifyBlocked: () => void;
    isBlocked: () => boolean;
  } | null>(null);
  // Bumped to rebuild the Application when a lost context is not restored in time.
  const [generation, setGeneration] = useState(0);
  // Latest values without re-running the mount effect.
  const latest = useRef({ props, onEvent, onError, onRecovered, paused });
  useLayoutEffect(() => {
    latest.current = { props, onEvent, onError, onRecovered, paused };
  });

  useLayoutEffect(() => {
    const el = host.current!;
    const app = new Application();
    const instance = scene();
    const disposers: Array<() => void> = [];
    let cancelled = false;
    let done = false;
    let step: StageError['kind'] = 'init';
    const started = { app: false, scene: false };
    let assetLease: AssetLease | undefined;
    let spineLease: SpineLease | undefined;
    // Input is blocked whenever the ticker stops: paused, hidden tab, lost context.
    let contextLost = false;
    let lastBlocked = false;
    const blockedListeners = new Set<(blocked: boolean) => void>();
    const isBlocked = () => !!latest.current.paused || document.hidden || contextLost;
    const notifyBlocked = () => {
      const blocked = isBlocked();
      if (blocked === lastBlocked) return;
      lastBlocked = blocked;
      for (const listener of [...blockedListeners]) listener(blocked);
    };
    const input: StageInput = {
      get blocked() {
        return isBlocked();
      },
      onBlockedChange(listener) {
        blockedListeners.add(listener);
        return () => blockedListeners.delete(listener);
      },
    };

    const teardown = () => {
      if (started.scene) instance.destroy();
      disposers.splice(0).forEach((dispose) => dispose());
      if (started.app) app.destroy({ removeView: true }, { children: true });
      assetLease?.release();
      spineLease?.release(); // after the Application, so no PixSpine still draws from these textures
    };

    (async () => {
      try {
        if (spine?.length) {
          // A renderer only picks up render pipes registered before it is created, so Spine loads first.
          step = 'assets';
          await loadSpineRuntime();
          step = 'init';
        }
        await app.init({
          resizeTo: el,
          backgroundAlpha: transparent ? 0 : 1,
          resolution: Math.min(window.devicePixelRatio || 1, 2),
          autoDensity: true,
          antialias: true,
        });
        started.app = true;
        if (critical) markStartup('renderer');

        step = 'assets';
        assetLease = acquireStageAssets(assets); // taken now so teardown releases them even if loading fails
        if (spine?.length) spineLease = spineAssets.acquire(spine);
        await Promise.all([assetLease.ready, spineLease?.ready]);
        if (cancelled) return;

        el.appendChild(app.canvas);
        const canvas = app.canvas;
        // preventDefault lets the browser restore the context; if it does not in time, the stage is rebuilt.
        let restoreTimer: ReturnType<typeof setTimeout> | undefined;
        const onLost = (e: Event) => {
          e.preventDefault();
          app.ticker.stop();
          contextLost = true;
          notifyBlocked();
          latest.current.onError?.({ kind: 'context-lost' });
          clearTimeout(restoreTimer);
          restoreTimer = setTimeout(() => setGeneration((g) => g + 1), CONTEXT_RESTORE_TIMEOUT_MS);
        };
        const onRestored = () => {
          clearTimeout(restoreTimer);
          contextLost = false;
          instance.resize(app.screen.width, app.screen.height);
          app.render();
          if (!document.hidden && !latest.current.paused) app.ticker.start();
          notifyBlocked();
          latest.current.onRecovered?.();
        };
        canvas.addEventListener('webglcontextlost', onLost);
        canvas.addEventListener('webglcontextrestored', onRestored);
        disposers.push(() => {
          clearTimeout(restoreTimer);
          canvas.removeEventListener('webglcontextlost', onLost);
          canvas.removeEventListener('webglcontextrestored', onRestored);
        });

        const onResize = () => instance.resize(app.screen.width, app.screen.height);
        app.renderer.on('resize', onResize);
        disposers.push(() => app.renderer.off('resize', onResize));
        // resizeTo follows window resizes only; the host box can change without one.
        if (typeof ResizeObserver !== 'undefined') {
          const observer = new ResizeObserver(() => app.queueResize());
          observer.observe(el);
          disposers.push(() => observer.disconnect());
        }

        const onVisibility = () => {
          // a lost context keeps the ticker stopped even when the tab comes back
          if (isBlocked()) app.ticker.stop();
          else app.ticker.start();
          notifyBlocked();
        };
        document.addEventListener('visibilitychange', onVisibility);
        disposers.push(() => document.removeEventListener('visibilitychange', onVisibility));
        disposers.push(() => blockedListeners.clear());

        disposers.push(onLanguageChange(() => relabelTexts(app.stage)));

        step = 'scene';
        started.scene = true;
        const initProps = latest.current.props;
        await instance.init(
          { app, root: app.stage, emit: (e) => latest.current.onEvent?.(e), track: (d) => disposers.push(d), input },
          initProps,
        );
        if (cancelled) return;
        // the update effect skipped props that changed during init
        if (latest.current.props !== initProps) instance.update(latest.current.props);
        onResize();
        if (critical) {
          markStartup('scene');
          app.render(); // draw now, so readiness means drawn
          markStartup('first-render');
          reportCriticalScene(true);
        }
        if (latest.current.paused) app.ticker.stop();
        lastBlocked = isBlocked();
        live.current = { app, scene: instance, notifyBlocked, isBlocked };
        // a rebuilt stage replaces a context that never came back
        if (generation > 0) latest.current.onRecovered?.();
      } catch (error) {
        if (!cancelled) {
          if (critical) reportCriticalScene(false); // never leave the boot overlay up on a failed stage
          latest.current.onError?.({ kind: step, error });
        }
      } finally {
        done = true;
        if (cancelled) teardown();
      }
    })();

    return () => {
      cancelled = true;
      live.current = null;
      if (done) teardown(); // otherwise the finally block does it
    };
    // Rebuilt only when the scene factory changes; props flow through update().
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scene, generation]);

  useEffect(() => {
    live.current?.scene.update(props);
  }, [props]);

  useEffect(() => {
    const app = live.current?.app;
    if (!app) return;
    if (paused || live.current?.isBlocked()) app.ticker.stop();
    else app.ticker.start();
    live.current?.notifyBlocked();
  }, [paused]);

  return <div ref={host} className={className} style={{ width: '100%', height: '100%', position: 'relative' }} />;
}
