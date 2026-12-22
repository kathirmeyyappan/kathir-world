// The world's named places, all in one list: a place is named here, and nowhere else. Its name is
// shown across the top of the screen as you move into it (and where you are when you join) and over
// its grounds on every map, and it's what /teleport takes you there by. The first that matches names
// a spot: anywhere over the main disc within a couple of metres of the terrace's deck or above it
// (the terrace, the sky bridge) is the terrace. The open floor between the buildings, the floor
// bridge and the roads are in no area, and keep the last name.
import { EYE_HEIGHT } from '../sim/constants';
import type { Vec3 } from '../sim/types';
import { partDistance, type Disc } from '../sim/ground';
import {
  ANNEX,
  BUILDING_GROUNDS,
  EAST_ISLAND,
  INNER_NORTH,
  INNER_SOUTH,
  KRUSTY_KRAB_GROUNDS,
  MAIN_DISC,
  NORTHWEST_ISLAND,
  NORTH_ISLAND,
  NORTH_LOOKOUT,
  ROAD_PLATEAU,
  SOUTHWEST_ISLAND,
  SOUTH_ISLAND,
  SOUTH_LOOKOUT,
  WEST_ISLAND,
  WORLDS_END,
  type Island,
} from '../sim/outline';
import type { Region } from '../sim/regions';
import { BUILDING_GROUND_FLOORS, BUILDING_NAMES } from './buildings';
import { KRUSTY_KRAB_FLOOR } from './krustyKrab';
import { TERRACE_DECK, TERRACE_RING } from './terrace';
import { TUNG_TUNG_TOWER_LEVELS } from './tower';

const NEAR_TERRACE = 2; // metres under the eyes of someone stood on the terrace that still count as on it

export interface Area {
  name: string;
  grounds: Disc;
  above?: number; // only with your eyes at least this many metres up
  arrival: Region; // where a teleport there puts you
}

// An island, arrived at where its roads meet.
const island = (name: string, grounds: Island): Area => ({
  name,
  grounds,
  arrival: { kind: 'disc', x: grounds.x, z: grounds.z, r: grounds.hub, y: 0 },
});

export const AREAS: Area[] = [
  { name: 'Tung Tung Tower', grounds: ANNEX, arrival: TUNG_TUNG_TOWER_LEVELS[0] },
  { name: 'Terrace', grounds: MAIN_DISC, above: TERRACE_RING.y + EYE_HEIGHT - NEAR_TERRACE, arrival: TERRACE_DECK },
  ...BUILDING_GROUNDS.map((grounds, n) => ({
    name: BUILDING_NAMES[n],
    grounds,
    arrival: BUILDING_GROUND_FLOORS[n],
  })),
  { name: 'The Krusty Krab', grounds: KRUSTY_KRAB_GROUNDS, arrival: KRUSTY_KRAB_FLOOR },
  island('Crossroads', ROAD_PLATEAU),
  island('North Island', NORTH_ISLAND),
  island('Northwest Island', NORTHWEST_ISLAND),
  island('West Island', WEST_ISLAND),
  island('Southwest Island', SOUTHWEST_ISLAND),
  island('South Island', SOUTH_ISLAND),
  island('East Island', EAST_ISLAND),
  island('Inner North Island', INNER_NORTH),
  island('Inner South Island', INNER_SOUTH),
  island('North Lookout', NORTH_LOOKOUT),
  island('South Lookout', SOUTH_LOOKOUT),
  island("World's End", WORLDS_END),
];

// The area at an eye position, or null between areas.
export function areaAt({ x, y, z }: Vec3): Area | null {
  return AREAS.find((a) => partDistance(x, z, a.grounds) <= 0 && y >= (a.above ?? -Infinity)) ?? null;
}

// A place's name as it's typed in a command: "SpongeBob's House" is spongebobs-house.
export function wordFor(name: string): string {
  return name
    .toLowerCase()
    .replace(/^the\s+/, '')
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-');
}

// The area a name stands for, typed as a word or as it's written.
export function areaCalled(name: string): Area | null {
  return AREAS.find((a) => wordFor(a.name) === wordFor(name)) ?? null;
}
