import './accaCrash.css';

import { useEffect, useMemo, useRef, useState } from 'react';

import { actionKey, createActionRunner } from 'core/api/actions';
import { ApiError } from 'core/api/errors';
import { liveRoundSource } from 'core/api/liveFeed';
import { assetUrl } from 'core/app/assetUrl';
import { assetSrc, roundPhases } from 'core/config/GameConfig';
import type { GameScreenProps } from 'core/app/defineGame';
import { useApiMessage } from 'core/hooks/useApiMessage';
import { useWallet } from 'core/hooks/useWallet';
import { useRoundEngine } from 'core/hooks/useRoundEngine';
import { useStageStatus } from 'pixi/hooks/useStageStatus';
import { CanvasFrame } from 'pixi/stage/CanvasFrame';
import { PixiStage } from 'pixi/stage/PixiStage';
import { useAtServerTime, useCountdown } from 'core/hooks/useServerClock';
import { createServerClock, timed } from 'core/models/serverClock';
import { formatMoney } from 'core/services/money';
import { GameHeader } from 'core/views/GameHeader';
import { GameLayout } from 'core/views/GameLayout';
import { StakeChips } from 'core/views/components/StakeChips';

import type { AccaCrashApi, Bet, GoalEvent, InitResponse, Panel, StatusResponse } from '../api/types';
import { type AccaKey, useT } from '../translations';
import { assetConfig, flagAlias } from '../config/AssetConfig';
import { statesConfig } from '../config/StatesConfig';
import { uiConfig } from '../config/UIConfig';
import { CRASH_CURVE_CONFIG } from '../pixi/config/CrashCurveConfig';
import { CrashCurveScene } from '../pixi/views/CrashCurveScene';

// The phases of config/StatesConfig.ts (the server owns the round; these only follow it).
const PHASES = roundPhases(statesConfig);
const POLL_MS = uiConfig.timing.pollMs;
const PANELS: Panel[] = [0, 1];
const createScene = () => new CrashCurveScene();

// backend error code -> translation key (INSUFFICIENT_BALANCE and INVALID_STAKE come from the shared core keys)
const ERROR_TEXT: Record<string, AccaKey> = {
  ROUND_CLOSED: 'errorRoundClosed',
  ROUND_NOT_OPEN: 'errorRoundNotOpen',
  ROUND_NOT_STARTED: 'errorRoundNotStarted',
  ROUND_NOT_READY: 'errorRoundNotReady',
  INVALID_AUTO: 'errorInvalidAuto',
  NO_BET: 'errorNoBet',
  BET_EXISTS: 'errorBetExists',
};

/** Acca Crash: React owns UI, state and API calls; Pixi only renders the curve. Booted by the core. */
export function AccaCrashScreen({ api, init }: GameScreenProps<AccaCrashApi, InitResponse>) {
  const { currency, stakes, autoOptions } = init;
  const { balance, wallet } = useWallet(init);
  const [round, setRound] = useState(init.round);
  const [history, setHistory] = useState(init.history);
  const [panelStake, setPanelStake] = useState<[number, number]>([stakes[0], stakes[0]]);
  const [panelAuto, setPanelAuto] = useState<[number | null, number | null]>([null, null]);
  // micro frames: which panel's stake/Auto settings are open (kept in React, so a resize never loses them)
  const [settingsOpen, setSettingsOpen] = useState<[boolean, boolean]>([false, false]);
  const [bets, setBets] = useState<Bet[]>([]);
  const [live, setLive] = useState<{ points: Array<[number, number]>; multiplier: number; crashed: boolean }>({
    points: [],
    multiplier: 1,
    crashed: false,
  });
  const [goals, setGoals] = useState<GoalEvent[]>([]);
  const [flash, setFlash] = useState<{ id: number; scorer: string; boost: number } | null>(null);
  // one request at a time per panel: the two panels are independent
  const [busy, setBusy] = useState<[boolean, boolean]>([false, false]);
  const setPanelBusy = (p: Panel, value: boolean) => setBusy((v) => (p === 0 ? [value, v[1]] : [v[0], value]));
  const { message, setMessage, fail } = useApiMessage(ERROR_TEXT);
  // Splash shown every load, matching the prototype (componentDidMount always sets splash: true).
  const [splash, setSplash] = useState<boolean>(uiConfig.sections.intro);
  const stageRef = useRef<HTMLDivElement>(null);
  const crashShown = useRef(false);
  const stopFeed = useRef<(() => void) | null>(null);
  const goalsSeen = useRef(0);
  const money = (n: number) => formatMoney(n, currency);
  const t = useT();
  // pbfShake from the prototype, played with the Web Animations API so the Pixi stage is not remounted
  const shake = (ms: number) =>
    stageRef.current?.animate(
      [0, -5, 5, -3, 3, 0].map((px) => ({ transform: `translateX(${px}px)` })),
      { duration: ms, easing: 'cubic-bezier(0.2, 0.6, 0.2, 1)' },
    );
  const stopPolling = () => {
    stopFeed.current?.();
    stopFeed.current = null;
  };
  useEffect(() => stopPolling, []);
  const [nextRoundOpensAt, setNextRoundOpensAt] = useState<number | null>(null);
  const seqRef = useRef(0);
  const clock = useMemo(() => {
    const c = createServerClock();
    c.observeApprox(init.round.timing.serverTime);
    return c;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // duplicate-tap protection and request ids; keys include the round and the panel, so panels stay independent
  const actions = useMemo(() => createActionRunner(api), [api]);
  // polled today (push when the backend offers `subscribe`); every update goes through `apply`
  const source = useMemo(() => liveRoundSource(api, POLL_MS), [api]);

  const { engine, phase } = useRoundEngine(PHASES, statesConfig.initial, ({ from, to }) => {
    if (to === 'running') {
      const id = round.id;
      setLive({ points: [[0, 1]], multiplier: 1, crashed: false });
      seqRef.current = 0;
      stopPolling();
      stopFeed.current = source.start(id, apply, fail);
    }
    if (to === 'betting' && from === 'ended') {
      // round reset was done in the useAtServerTime callback below
    }
  });

  function apply(s: StatusResponse) {
    clock.observeApprox(s.serverTime);
    if (s.seq <= seqRef.current) return;
    // a status overtaken by a bet, cancel or cash-out reply is older than what is shown: it must not roll balance or bets back
    if (wallet.apply(s) === 'stale') return;
    seqRef.current = s.seq;
    setBets(s.bets);
    if (s.goals.length > goalsSeen.current) {
      const boosted = s.goals.slice(goalsSeen.current).filter((g) => g.mine && g.boost > 0);
      goalsSeen.current = s.goals.length;
      setGoals(s.goals);
      const g = boosted[boosted.length - 1];
      if (g) {
        setFlash({ id: s.goals.length, scorer: g.scorer, boost: g.boost });
        shake(420);
      }
    }
    setLive((prev) => {
      if (prev.crashed) return prev;
      const points = [...prev.points, [s.elapsedMs, s.multiplier] as [number, number]].slice(-600);
      return { points, multiplier: s.multiplier, crashed: s.crashed };
    });
    if (s.crashed) {
      if (s.nextOpensAt) setNextRoundOpensAt(s.nextOpensAt);
      if (!crashShown.current) {
        crashShown.current = true;
        shake(520);
      }
      stopPolling();
      if (engine.phase === 'running') engine.advance();
    }
  }

  useAtServerTime(clock, phase === 'betting' ? round.timing.closesAt : null, () => {
    if (engine.phase === 'betting') engine.advance();
  });
  useAtServerTime(clock, phase === 'ended' ? nextRoundOpensAt : null, () => {
    if (engine.phase !== 'ended') return;
    const fetchNext = (): void => {
      api.next().then(
        (r) => {
          clock.observeApprox(r.serverTime);
          setRound(r.round);
          setHistory(r.history);
          setBets([]);
          goalsSeen.current = 0;
          setGoals([]);
          setFlash(null);
          crashShown.current = false;
          setMessage(null);
          setLive({ points: [], multiplier: 1, crashed: false });
          setNextRoundOpensAt(null);
          seqRef.current = 0;
          engine.advance();
        },
        (e) => {
          if (e instanceof ApiError && e.code === 'ROUND_NOT_READY') setTimeout(fetchNext, 200);
          else fail(e);
        },
      );
    };
    fetchNext();
  });
  const { secondsLeft } = useCountdown(clock, round.timing.opensAt, round.timing.closesAt);

  const { onError: onSceneError, onRecovered: onSceneRecovered } = useStageStatus(setMessage);

  const placeBetAction = async (p: Panel) => {
    if (busy[p] || phase !== 'betting') return;
    setPanelBusy(p, true);
    try {
      const stake = panelStake[p];
      const auto = panelAuto[p];
      const r = await actions.money(actionKey('placeBet', round.id, p, stake, auto), (requestId) =>
        timed(
          clock,
          () => api.placeBet(round.id, p, stake, auto, requestId),
          (x) => x.serverTime,
        ),
      );
      if (wallet.apply(r) === 'applied') setBets(r.bets);
      setMessage(null);
    } catch (e) {
      fail(e);
    } finally {
      setPanelBusy(p, false);
    }
  };

  const cancelBetAction = async (p: Panel) => {
    if (busy[p] || phase !== 'betting') return;
    setPanelBusy(p, true);
    try {
      const r = await actions.money(actionKey('cancelBet', round.id, p), (requestId) =>
        timed(
          clock,
          () => api.cancelBet(round.id, p, requestId),
          (x) => x.serverTime,
        ),
      );
      if (wallet.apply(r) === 'applied') setBets(r.bets);
      setMessage(null);
    } catch (e) {
      fail(e);
    } finally {
      setPanelBusy(p, false);
    }
  };

  const doCashOut = async (p: Panel) => {
    if (busy[p]) return;
    setPanelBusy(p, true);
    try {
      const r = await actions.money(actionKey('cashOut', round.id, p), (requestId) =>
        timed(
          clock,
          () => api.cashOut(round.id, p, requestId),
          (x) => x.serverTime,
        ),
      );
      apply(r);
    } catch (e) {
      fail(e);
    } finally {
      setPanelBusy(p, false);
    }
  };

  const betting = phase === 'betting';
  const countdown = betting ? secondsLeft : null;

  const latestGoal = goals[goals.length - 1];
  const setAuto = (p: Panel, a: number | null) => setPanelAuto((v) => (p === 0 ? [a, v[1]] : [v[0], a]));
  const setStakeFor = (p: Panel, s: number) => setPanelStake((v) => (p === 0 ? [s, v[1]] : [v[0], s]));
  const stepStake = (p: Panel, dir: 1 | -1) => {
    const i = stakes.indexOf(panelStake[p]);
    setStakeFor(p, stakes[Math.min(stakes.length - 1, Math.max(0, i + dir))]);
  };

  const splashCards = round.cards.slice(0, 3);
  return (
    <GameLayout
      className="acca"
      playMin={uiConfig.layout.playMin}
      overlays={
        <>
          {splash && (
            <div className="acca-splash" role="dialog" aria-label={t('splashAria')}>
              <div className="acca-splash-title">
                <span>{t('splashTitle1')}</span>
                <span className="accent">{t('splashTitle2')}</span>
              </div>
              <div className="acca-splash-badge">{t('splashBadge')}</div>
              <div className="acca-splash-preview">
                <strong>4.86x</strong>
                <div className="acca-splash-cards">
                  {splashCards.map((c) => (
                    <div key={c.id} className={`acca-card ${c.tier}`}>
                      <img
                        className="acca-card-flag"
                        src={assetUrl(assetSrc(assetConfig, flagAlias(c.nation)))}
                        alt=""
                      />
                      <b>{c.name}</b>
                      <small>{c.club}</small>
                      <span>+{c.boost.toFixed(2)}x</span>
                    </div>
                  ))}
                </div>
              </div>
              <ul className="acca-splash-steps">
                <li>
                  <b>{t('splashStep1Title')}</b>
                  <span>{t('splashStep1Body')}</span>
                </li>
                <li>
                  <b>{t('splashStep2Title')}</b>
                  <span>{t('splashStep2Body')}</span>
                </li>
                <li>
                  <b>{t('splashStep3Title')}</b>
                  <span>{t('splashStep3Body')}</span>
                </li>
                <li>
                  <b>{t('splashStep4Title')}</b>
                  <span>{t('splashStep4Body')}</span>
                </li>
              </ul>
              <button className="pbf-btn" onClick={() => setSplash(false)}>
                {t('splashPlay')}
              </button>
              <p className="pbf-footer-note">{t('splashNote')}</p>
            </div>
          )}
        </>
      }
      header={
        <>
          <GameHeader
            eyebrow="Playbook"
            title={
              <>
                {t('title1')} <em>{t('title2')}</em>
              </>
            }
            balance={balance}
            currency={currency}
          >
            <span className="pbf-pill info">{t('pillBtts')}</span>
            {phase === 'running' && <span className="pbf-pill live">{t('pillLive')}</span>}
          </GameHeader>

          <div className="acca-history" aria-label={t('historyAria')}>
            {history.map((m, i) => (
              <span key={i} className={m < 2 ? 'low' : 'high'}>
                {m.toFixed(2)}x
              </span>
            ))}
          </div>
        </>
      }
      stage={
        <div className="acca-stagewrap">
          <CanvasFrame
            config={CRASH_CURVE_CONFIG.canvas}
            fill
            innerRef={stageRef}
            className={`acca-stage ${phase ?? ''} ${live.crashed ? 'crashed' : ''}`}
          >
            <PixiStage
              critical
              scene={createScene}
              props={{
                points: live.points,
                multiplier: live.multiplier,
                crashed: live.crashed,
                waiting: countdown !== null,
                boost: goals.reduce((sum, g) => (g.mine ? sum + g.boost : sum), 0),
              }}
              onError={onSceneError}
              onRecovered={onSceneRecovered}
              transparent
            />
            {countdown !== null && (
              <div className="acca-countdown">
                <span key={countdown} className="pbf-count-pop">
                  {countdown}
                </span>
                <small>{t('countdownLabel')}</small>
              </div>
            )}
            {flash && (
              <div key={flash.id} className="acca-goal" aria-live="assertive">
                <i className="acca-strobe" />
                <i className="acca-rays" />
                <i className="acca-rays late" />
                <b className="acca-goal-banner">{t('goalScores', { scorer: flash.scorer })}</b>
                <span className="acca-goal-boost">+{flash.boost.toFixed(2)}x</span>
              </div>
            )}
            {live.crashed && <i key={`crash-${round.id}`} className="accacrash-strobe" />}
          </CanvasFrame>
          <section key={round.id} className="acca-cards" aria-label={t('cardsAria')}>
            {round.cards.map((c, i) => {
              const scored = goals.some((g) => g.mine && g.scorer === c.name && g.boost > 0);
              return (
                <div key={c.id} className={`acca-card ${c.tier} deal-${i} ${scored ? 'scored' : ''}`}>
                  <img className="acca-card-flag" src={assetUrl(assetSrc(assetConfig, flagAlias(c.nation)))} alt="" />
                  <b>{c.name}</b>
                  <small>{c.club}</small>
                  <span>{scored ? t('cardGoal') : `+${c.boost.toFixed(2)}x`}</span>
                </div>
              );
            })}
          </section>
        </div>
      }
      controls={
        <>
          <section className="acca-panels">
            {PANELS.map((p) => {
              const bet = bets.find((b) => b.panel === p);
              const locked = !betting || !!bet;
              const value = phase === 'running' && bet?.status === 'placed' ? bet.stake * live.multiplier : 0;
              const open = settingsOpen[p] && !locked;
              const label = p === 0 ? 'A' : 'B';
              return (
                <div
                  className="acca-panel pbf-card pbf-rise"
                  style={{ animationDelay: `${p * 120}ms` }}
                  data-settings={open ? 'open' : 'closed'}
                  key={p}
                >
                  <div className="acca-panel-head">
                    <b>{label}</b>
                    <span>
                      {money(bet?.stake ?? panelStake[p])}
                      {panelAuto[p] !== null ? ` · ${panelAuto[p]}x` : ''}
                    </span>
                    <button
                      type="button"
                      aria-label={t('betSettingsAria', { label })}
                      aria-expanded={open}
                      disabled={locked}
                      onClick={() => setSettingsOpen((s) => (p === 0 ? [!s[0], s[1]] : [s[0], !s[1]]))}
                    >
                      {open ? '✓' : '⚙'}
                    </button>
                  </div>
                  <div className="acca-settings">
                    <div className="acca-auto">
                      <label className="acca-switch">
                        <input
                          type="checkbox"
                          checked={panelAuto[p] !== null}
                          disabled={locked}
                          onChange={(e) => setAuto(p, e.target.checked ? autoOptions[1] : null)}
                        />
                        <span aria-hidden="true" />
                        {t('autoLabel')}
                      </label>
                      {panelAuto[p] !== null && (
                        <select
                          aria-label={t('autoPanelAria', { panel: p + 1 })}
                          value={panelAuto[p] ?? ''}
                          disabled={locked}
                          onChange={(e) => setAuto(p, Number(e.target.value))}
                        >
                          {autoOptions.map((a) => (
                            <option key={a} value={a}>
                              {a}x
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                    <div className="acca-stepper">
                      <button
                        type="button"
                        aria-label={t('lowerStakeAria')}
                        disabled={locked}
                        onClick={() => stepStake(p, -1)}
                      >
                        −
                      </button>
                      <b>{money(bet?.stake ?? panelStake[p])}</b>
                      <button
                        type="button"
                        aria-label={t('raiseStakeAria')}
                        disabled={locked}
                        onClick={() => stepStake(p, 1)}
                      >
                        +
                      </button>
                    </div>
                    <StakeChips
                      stakes={stakes.slice(0, 4)}
                      value={panelStake[p]}
                      onChange={(s) => setStakeFor(p, s)}
                      currency={currency}
                      disabled={locked}
                      label={t('quickStakeAria', { panel: p + 1 })}
                    />
                  </div>
                  <div className="acca-action">
                    {betting && !bet && (
                      <button className="pbf-btn" disabled={busy[p]} onClick={() => placeBetAction(p)}>
                        {t('betCta', { amount: money(panelStake[p]) })}
                      </button>
                    )}
                    {betting && bet && (
                      <button className="pbf-btn secondary" disabled={busy[p]} onClick={() => cancelBetAction(p)}>
                        {t('cancelCta')}
                      </button>
                    )}
                    {phase === 'running' && bet?.status === 'placed' && (
                      <button className="pbf-btn coin" onClick={() => doCashOut(p)}>
                        {t('cashOutCta', { amount: money(value) })}
                      </button>
                    )}
                    {bet?.status === 'cashed' && (
                      <p className="acca-result win">
                        {t('resultWon', { amount: money(bet.payout), multiplier: bet.cashedAt!.toFixed(2) })}
                      </p>
                    )}
                    {bet?.status === 'lost' && (
                      <p className="acca-result lose">{t('resultLost', { amount: money(bet.stake) })}</p>
                    )}
                    {!betting && !bet && (
                      <button className="pbf-btn" disabled>
                        {t('waitCta')}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </section>
          {message && <p className="acca-message">{message}</p>}
        </>
      }
      infoLabel={t('infoLabel')}
      info={
        <>
          <div className={`acca-ticker ${latestGoal ? '' : 'empty'}`} aria-live="polite">
            {latestGoal
              ? `${t('tickerGoal', { minute: latestGoal.minute, scorer: latestGoal.scorer, club: latestGoal.club })}${latestGoal.mine && latestGoal.boost > 0 ? `  ${t('tickerBoost', { boost: latestGoal.boost.toFixed(2) })}` : ''}`
              : t('tickerEmpty')}
          </div>
          <div className="acca-tiers" aria-label={t('tiersAria')}>
            <span className="bronze">{t('tierBronze')}</span>
            <span className="silver">{t('tierSilver')}</span>
            <span className="gold">{t('tierGold')}</span>
          </div>
          <p className="pbf-footer-note">{t('footerMock')}</p>
        </>
      }
    />
  );
}
