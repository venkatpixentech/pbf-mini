import type { ReactNode, Ref } from 'react';

import { type CanvasConfig, canvasHeight, validateCanvas } from '../config/viewConfig';

type Props = {
  config: CanvasConfig;
  className?: string;
  /** Fill the parent (a GameLayout slot) instead of the config's share of the screen height. */
  fill?: boolean;
  /** Overlays that sit on top of the canvas. */
  children?: ReactNode;
  innerRef?: Ref<HTMLDivElement>;
};

/** Sized by the view config's `canvas` standalone; use `fill` inside GameLayout. */
export function CanvasFrame({ config, className, fill, children, innerRef }: Props) {
  validateCanvas(config);
  const height = fill ? '100%' : canvasHeight(config);
  return (
    <div ref={innerRef} className={className} style={{ height, minHeight: 0, position: 'relative' }}>
      {children}
    </div>
  );
}
