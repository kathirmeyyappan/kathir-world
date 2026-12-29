// Where the world's eaves are (sim/eaves.ts): found on everything drawn as it stands and on the
// hidden pieces listed here, the ones shaped as what's drawn in their place (a road's deck, the
// Krusty Krab's timbers, the stone round the YAML Mines' arches; never the pineapple's rooms, cut a quarter metre at a time), with the
// ones only a model has, listed by its landmark, and none inside a building.
import type { Eaved } from '../sim/eaves';
import { INTERIOR_BUILDINGS } from './interiors';
import { KRUSTY_KRAB } from './krustyKrab';
import { PINEAPPLE_EAVES } from './pineapple';
import { ROAD_BANKS } from './roads';
import { MINES_ARCHES } from './yamlMines';

export const EAVED: Eaved = {
  shaped: new Set([...KRUSTY_KRAB, ...ROAD_BANKS, ...MINES_ARCHES]),
  more: PINEAPPLE_EAVES,
  indoors: INTERIOR_BUILDINGS,
};
