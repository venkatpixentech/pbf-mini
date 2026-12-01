// One translated Pixi text (textKey), so the test can see the canvas relabel when the language switches.
import { Container } from 'pixi.js';

import { buildElements } from 'pixi/buildView';
import type { PixiScene, SceneContext } from 'pixi/scene';
import type { ElementConfig } from 'pixi/viewConfig';

const ELEMENTS: ElementConfig[] = [
  {
    type: 'text',
    id: 'label',
    x: 160,
    y: 60,
    textKey: 'canvas',
    style: { font: 'body', size: 24, color: 'white' },
  },
];

export class ProbeScene implements PixiScene<Record<string, never>, never> {
  private root = new Container();

  init(ctx: SceneContext<never>) {
    this.root.addChild(buildElements(ELEMENTS));
    ctx.root.addChild(this.root);
  }

  update() {}

  resize() {}

  destroy() {}
}
