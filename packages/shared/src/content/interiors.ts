// Every building with interiors (sim/interiors.ts): Tung Tung Tower, and the buildings round the main
// disc (content/buildings.ts), SpongeBob's house among them, and the YAML Mines. The Krusty Krab has none: its glazed
// front shows the dining room from anywhere before it, so it's drawn whole.
import type { InteriorBuilding } from '../sim/interiors';
import { BUILDING_INTERIORS } from './buildings';
import { TUNG_TUNG_TOWER_INTERIORS } from './tower';
import { YAML_MINES_INTERIORS } from './yamlMines';

export const INTERIOR_BUILDINGS: InteriorBuilding[] = [
  TUNG_TUNG_TOWER_INTERIORS,
  ...BUILDING_INTERIORS,
  YAML_MINES_INTERIORS,
];
