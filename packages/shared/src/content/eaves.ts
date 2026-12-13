// Where the world's eaves are (sim/eaves.ts): found on everything drawn as it stands and on the
// hidden pieces listed here, the ones shaped as what's drawn in their place (a road's deck, the
// Krusty Krab's timbers; never the pineapple's rooms, cut a quarter metre at a time), with the
// ones only a model has, listed by its landmark.
import type { Eave } from '../sim/eaves';
import type { Structure } from '../sim/structures';
import { KRUSTY_KRAB } from './krustyKrab';
import { PINEAPPLE_EAVES } from './pineapple';
import { ROAD_BANKS } from './roads';

export const EAVED: { shaped: ReadonlySet<Structure>; more: readonly Eave[] } = {
  shaped: new Set([...KRUSTY_KRAB, ...ROAD_BANKS]),
  more: PINEAPPLE_EAVES,
};
