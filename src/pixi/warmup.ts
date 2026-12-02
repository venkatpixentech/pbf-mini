// Runs Pixi's cached WebGL probe while boot waits on the network: it starts the GPU process,
// a large part of a 0.5 to 1.2 s main-thread task on the first stage otherwise.
import { isWebGLSupported } from 'pixi.js';

export function warmRenderer(): boolean {
  return isWebGLSupported();
}
