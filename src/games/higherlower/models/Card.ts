// A player card, shared by the API contract, the mock data, the screen and the card reveal scene.
import type { Nation } from './Nation.ts';
import type { Tier } from './Tier.ts';

export type Card = {
  name: string;
  club: string;
  position: string;
  nation: Nation;
  ovr: number;
  attack: number;
  creativity: number;
  defence: number;
  tier: Tier;
};
