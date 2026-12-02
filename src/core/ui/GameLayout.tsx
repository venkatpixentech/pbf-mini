import type { CSSProperties, ReactNode } from 'react';
import { useCoreT } from 'core/translations/react';

type Props = {
  /** Game root class; game CSS hangs off it. */
  className?: string;
  header?: ReactNode;
  /** Takes all height the header and controls leave. */
  stage: ReactNode;
  /** Never scrolls. */
  controls?: ReactNode;
  /** Scrolls on its own, below or beside the playable unit. */
  info?: ReactNode;
  infoLabel?: string;
  overlays?: ReactNode;
  /** In px; sets --pbf-play-min. */
  playMin?: number;
};

/**
 * Sized from its own container, not the window, so it works standalone and inside an operator iframe.
 * See styles.css "game layout" and docs/06.
 */
export function GameLayout({ className, header, stage, controls, info, infoLabel, overlays, playMin }: Props) {
  const t = useCoreT();
  const style = playMin === undefined ? undefined : ({ '--pbf-play-min': `${playMin}px` } as CSSProperties);
  return (
    <main className={`pbf-layout${className ? ` ${className}` : ''}`} style={style}>
      <section className="pbf-play">
        {header && <div className="pbf-play-head">{header}</div>}
        <div className="pbf-play-stage">{stage}</div>
        {controls && <div className="pbf-play-controls">{controls}</div>}
      </section>
      {info && (
        <section className="pbf-info" aria-label={infoLabel ?? t('info')}>
          {info}
        </section>
      )}
      {overlays}
    </main>
  );
}
