// The guide's World tab: every place's photos (public/assets/guide/places/), each named for its
// file, with nobody in them but the tower's stalkers, who live there, each place in a kind of day of
// its own (`DAY_OF`, by the start of a shot's name). `PLACES_ONLY` (names of
// shots, or the start of them, comma separated) films only those.
import {
  ANNEX,
  BUILDING_GROUNDS,
  KRUSTY_KRAB_PLACEMENT,
  PINEAPPLE_PLACEMENT,
  SCOPED_SIGHT,
  atMines,
  type DayId,
  type Vec3,
} from '@world/shared';
import type { Camera } from '../../src/film/Director';
import { ahead, on, type Take } from '../take';

type Hour = 'day' | 'night';
interface Shot {
  camera: Camera;
  hour?: Hour; // day unless given
  day?: DayId; // its place's unless given
}

// The kind of day each place is filmed in, by the start of its shots' names; grassland otherwise.
const DAY_OF: Record<string, DayId> = {
  pineapple: 'desert',
  anime: 'tundra',
  'building-4': 'desert',
  tower: 'tundra',
};
const dayOf = (name: string, shot: Shot): DayId =>
  shot.day ?? Object.entries(DAY_OF).find(([place]) => name.startsWith(place))?.[1] ?? 'grassland';

const STOREY = 20;
const FOG_SECONDS = 3; // the fog comes round to a camera's sight over a second or two
const DEG = Math.PI / 180;

// A round keep: its middle and the bearing of its main door (radians from +x toward +z).
interface Keep {
  x: number;
  z: number;
  entrance: number;
}
const keepAt = ({ x, z }: { x: number; z: number }): Keep => ({ x, z, entrance: Math.atan2(-z, -x) });
const [, WELCOME, ANIME, FOURTH] = BUILDING_GROUNDS.map(keepAt);
const TOWER: Keep = { x: ANNEX.x, z: ANNEX.z, entrance: Math.PI };

// The spot `out` metres from a keep's middle and `y` up, `angle` degrees round from its main door
// as its wall frames are hung (to the right, stood in the middle facing the door).
function round(keep: Keep, angle: number, out: number, y: number): Vec3 {
  const bearing = keep.entrance - angle * DEG;
  return { x: keep.x + out * Math.cos(bearing), y, z: keep.z + out * Math.sin(bearing) };
}

// A room seen whole from inside its stair, looking across at the wall `angle` degrees round.
const across = (keep: Keep, angle: number, { floor = 0, up = 12, fov = 84 } = {}): Camera => ({
  from: round(keep, angle + 180, 12, floor + up),
  at: round(keep, angle, 18, floor + 8.5),
  fov,
});

// One thing on a room's wall, from the middle of its floor.
const facing = (keep: Keep, angle: number, { floor = 0, fov = 50 } = {}): Camera => ({
  from: round(keep, angle + 180, 3, floor + 4),
  at: round(keep, angle, 18, floor + 10),
  fov,
});

// A keep from the floor outside, three quarters on to its door.
const outside = (keep: Keep, side: number): Camera => ({
  from: round(keep, side, 72, 3),
  at: { x: keep.x * 0.92, y: 17, z: keep.z * 0.92 },
  fov: 55,
  sight: 380,
});

// A keep side on, `side` (1 or -1) of the line from it to the middle: it, its staircase and the
// terrace the staircase climbs to.
function climb(keep: Keep, side: number): Camera {
  const out = Math.hypot(keep.x, keep.z);
  const [ux, uz] = [keep.x / out, keep.z / out];
  const mid = 0.52 * out;
  return {
    from: { x: ux * mid - uz * side * 105, y: 44, z: uz * mid + ux * side * 105 },
    at: { x: ux * mid, y: 28, z: uz * mid },
    fov: 55,
    sight: SCOPED_SIGHT,
  };
}

const P = PINEAPPLE_PLACEMENT;
const K = KRUSTY_KRAB_PLACEMENT;
// A spot in the Krusty Krab's own frame: metres toward its door, to the door's right and up.
const krab = (forward: number, right: number, up: number): Vec3 => ({
  ...ahead({ x: K.x, y: 0, z: K.z }, K.yaw, forward, right),
  y: up,
});

// A spot on the YAML Mines' plan (content/yamlMines.ts), at a height.
const mines = (u: number, v: number, y: number): Vec3 => ({ ...atMines(u, v), y });
const MINES_FRONT: Camera = { from: mines(66, -46, 4), at: mines(53, 0, 6.5), fov: 60, sight: 380 };

const AIR: Camera = { from: { x: -260, y: 170, z: -260 }, at: { x: 0, y: 0, z: 0 }, fov: 55, sight: SCOPED_SIGHT };
const ROADS_WEST: Camera = {
  from: { x: -300, y: 34, z: 90 },
  at: { x: -440, y: 8, z: -20 },
  fov: 55,
  sight: SCOPED_SIGHT,
};
const TOWER_FRONT: Camera = {
  from: { x: 26, y: 1.8, z: -22 },
  at: { x: TOWER.x, y: 47, z: 0 },
  fov: 74,
  sight: 450,
};

const SHOTS: Record<string, Shot> = {
  'world-home': { camera: AIR },
  'world-home-night': { hour: 'night', camera: AIR },
  'world-home-tundra': { day: 'tundra', camera: AIR },
  'world-home-desert': { day: 'desert', camera: AIR },
  'world-roads': { camera: ROADS_WEST },
  'world-roads-night': { hour: 'night', camera: ROADS_WEST },

  'pineapple-far': {
    camera: { from: { x: 12, y: 2.2, z: 42 }, at: { x: P.x, y: 21, z: P.z }, fov: 58, sight: 380 },
  },
  'pineapple-aerial': {
    camera: { from: { x: -24, y: 66, z: 52 }, at: { x: P.x, y: 21, z: P.z }, fov: 56, sight: SCOPED_SIGHT },
  },

  'krusty-krab-outside': { camera: { from: krab(46, 30, 4), at: krab(0, -2, 8), fov: 55, sight: 380 } },
  'krusty-krab-end': { camera: { from: krab(20, -42, 5), at: krab(0, -16, 8), fov: 50, sight: 380 } },
  'krusty-krab-inside': { camera: { from: krab(5, -15, 4), at: krab(2, 8, 2.4), fov: 70 } },
  'krusty-krab-boat': { camera: { from: krab(9, 6, 3), at: krab(-1, -3, 2.6), fov: 55 } },

  'yaml-mines-outside': { camera: MINES_FRONT },
  'yaml-mines-outside-night': { hour: 'night', camera: MINES_FRONT },
  'yaml-mines-hall': { camera: { from: mines(53, 36.5, -10.5), at: mines(72, 27, -13), fov: 65 } },
  'yaml-mines-scribbles': { camera: { from: mines(62, 11, -22.3), at: mines(66, 2, -21.2), fov: 65 } },
  'yaml-mines-desks': { camera: { from: mines(59, 26, -12.4), at: mines(58.6, 19, -12.8), fov: 70 } },
  'yaml-mines-deep': { camera: { from: mines(72, 9, -22.2), at: mines(48, 9, -20), fov: 75 } },

  'welcome-building-outside': { camera: outside(WELCOME, -38) },
  'welcome-building-climb': { camera: climb(WELCOME, 1) },
  'welcome-building-inside': { camera: across(WELCOME, 235) },
  'welcome-building-spotify': { camera: facing(WELCOME, 313) },

  'anime-building-outside': { camera: outside(ANIME, 38) },
  'anime-building-climb': { camera: climb(ANIME, -1) },
  'anime-building-inside': { camera: across(ANIME, 60) },
  'anime-building-anime': { camera: facing(ANIME, 85) },

  'building-4-outside': { camera: outside(FOURTH, -38) },
  'building-4-climb': { camera: climb(FOURTH, -1) },
  'building-4-inside': { camera: { from: round(FOURTH, 45, 14, 1.6), at: round(FOURTH, 225, 9, 14), fov: 84 } },

  'tower-outside': { camera: TOWER_FRONT },
  'tower-outside-night': { hour: 'night', camera: TOWER_FRONT },
  'tower-aerial': {
    camera: { from: { x: 30, y: 100, z: -95 }, at: { x: 72, y: 42, z: 0 }, fov: 55, sight: SCOPED_SIGHT },
  },
  'tower-inside': {
    camera: { from: round(TOWER, 45, 9, 1.2), at: round(TOWER, 262, 12, 7), fov: 70 },
  },
  'tower-stalker': {
    camera: { from: round(TOWER, 250, 9, 2 * STOREY + 5), at: round(TOWER, 70, 4, 2 * STOREY + 2.4), fov: 66 },
  },
  'tower-bridge': {
    camera: {
      from: { x: 36, y: 3 * STOREY + 1.7, z: 1.2 },
      at: { x: TOWER.x, y: 3 * STOREY + 9, z: -1 },
      fov: 58,
      sight: 450,
    },
  },
  'tower-roof': {
    camera: { from: { x: 133, y: 4 * STOREY + 9, z: 12 }, at: { x: 0, y: 28, z: -6 }, fov: 66, sight: SCOPED_SIGHT },
  },

  'terrace-overview': {
    camera: { from: { x: -78, y: 112, z: -100 }, at: { x: 12, y: 40, z: 0 }, fov: 55, sight: SCOPED_SIGHT },
  },
  'terrace-deck': {
    camera: {
      from: { x: -27, y: 3 * STOREY + 3.2, z: -8 },
      at: { x: TOWER.x, y: 3 * STOREY + 2, z: 6 },
      fov: 68,
      sight: SCOPED_SIGHT,
    },
  },
  'terrace-below': {
    camera: { from: { x: -34, y: 1.7, z: 22 }, at: { x: 12, y: 58, z: -6 }, fov: 80, sight: 450 },
  },
};

export default async function places(take: Take): Promise<void> {
  const only = process.env.PLACES_ONLY?.split(',');
  const wanted = (name: string) => !only || only.some((o) => name.startsWith(o));

  // The tower's stalkers, in the middle of each of its lower three floors, as its rooms have them.
  for (const floor of [0, 1, 2]) {
    const feet = on(TOWER.x, TOWER.z, 0, floor * STOREY + 5);
    await take.cast(`stalker-${floor}`, { avatar: 'sahur' }, feet, round(TOWER, floor === 0 ? 45 : 250, 16, 0));
  }

  const shots = Object.entries(SHOTS).filter(([name]) => wanted(name));
  const sceneries = new Set(shots.map(([name, shot]) => `${dayOf(name, shot)} ${shot.hour ?? 'day'}`));
  for (const scenery of sceneries) {
    const [day, hour] = scenery.split(' ') as [DayId, Hour];
    await take.scenery(day, hour);
    for (const [name, shot] of shots) {
      if (dayOf(name, shot) !== day || (shot.hour ?? 'day') !== hour) continue;
      await take.camera(shot.camera);
      await take.wait(FOG_SECONDS);
      await take.settle({ still: true });
      await take.shoot(name, { now: true });
    }
  }
}
