// The ice an icy day (modes/scenery.ts ICY) lays over the ground while it's light: patches that
// form as the day's ground comes up at dawn, swell and shrink all day, each at its own pace, and
// are gone by dusk. Along a road they keep to its sides, reaching its middle only here and there;
// out on the floor they're few and big. It's ice underfoot like any (surfaces.ts), to a walker and
// a kart alike, and it's kept nowhere: whether a spot is iced is `iced`, worked out from where it
// is and an `Ice`, the day's ice at a tick, which the Room and every client work out alike
// (`iceAt`), and the client's ground draws from the same rule in GLSL (render/scenery/ice.ts),
// which reads the numbers here.
import { dayAt, daylightAt, ICY, turnAt, type Scenery } from '../modes/scenery';
import { TICK_RATE } from './constants';
import { onOutsideGround } from './ground';
import { LATTICE, latticeNoise, type Shift } from './lattice';
import { ROADS, ROAD_WIDTH } from './outline';
import { offRoad } from './roadMiddles';
import { isUnevenFloor, type Structure } from './structures';

export interface Ice {
  cover: number; // how much of a full day's ice there is: above 0, up to 1
  time: number; // seconds into the turn its patches swell and shrink by
  shift: Shift; // where in the noise this day's ice lies
}

export const ICE = {
  // The light (0 night to 1 day) ice first forms at, and is whole at: after the day's ground shows.
  forms: 0.6,
  whole: 0.95,
  breath: 60, // seconds a patch takes to swell and shrink
  paces: 1.5, // breaths between one cell of the noise and a neighbour, at the most
  // What a spot's noise has to come to for ice: `need` with a full day's cover, `melt` more with
  // none, and `sway` either way as a patch swells and shrinks.
  need: 1,
  melt: 0.7,
  // On a road: metres to a cell of the noise, and how much being at the road's side adds to it,
  // falling away with the square of the way to the middle.
  road: { scale: 9, side: 0.55, sway: 0.16 },
  // On the floor: bigger cells, and a little added everywhere.
  land: { scale: 34, lift: 0.17, sway: 0.07 },
} as const;

const ROAD_HALF = ROAD_WIDTH / 2;

let roads: Set<Structure> | null = null;
const banks = (): Set<Structure> => (roads ??= new Set(ROADS.flatMap((road) => road.bank)));

// Where in the noise an icy day's ice lies at `tick`, by day and by night, somewhere else each turn
// of the clock; null on any other day.
export function iceShift(scenery: Scenery, tick: number): Shift | null {
  if (!ICY[dayAt(scenery, tick)]) return null;
  const seed = scenery.seed + turnAt(scenery.time, tick);
  return [seed % LATTICE.cells, Math.floor(seed / LATTICE.cells) % LATTICE.cells];
}

// An icy day's ice at `tick`, or null with none: by night, at twilight and on any other day.
export function iceAt(scenery: Scenery, tick: number): Ice | null {
  const shift = iceShift(scenery, tick);
  if (!shift) return null;
  const cover = Math.min(1, (daylightAt(scenery, tick).light - ICE.forms) / (ICE.whole - ICE.forms));
  return cover > 0 ? { cover, time: (tick / TICK_RATE) % ICE.breath, shift } : null;
}

// Whether the ground at (x, z), `y` high, is iced: a bare floor's (`on` null, and not the ground
// past the edge, or its uneven ground) or the top of a piece, which only a road's bank or deck has
// ice on.
export function icedAt(ice: Ice, x: number, y: number, z: number, on: Structure | null): boolean {
  const floor = on === null || isUnevenFloor(on);
  if (floor ? onOutsideGround(y) : !banks().has(on)) return false;
  const off = offRoad(x, y, z);
  return iced(ice, x, z, floor ? off : Math.min(off, ROAD_HALF));
}

// Whether ground at (x, z) is iced: a road's, `off` its middle in metres, or with `off` past half
// a road's width the floor's.
export function iced(ice: Ice, x: number, z: number, off: number): boolean {
  const on = off <= ROAD_HALF;
  const kind = on ? ICE.road : ICE.land;
  const lift = on ? ICE.road.side * (off / ROAD_HALF) ** 2 : ICE.land.lift;
  const [u, v] = [x / kind.scale, z / kind.scale];
  const over = latticeNoise(u, v, ice.shift) + lift - ICE.need - (1 - ice.cover) * ICE.melt;
  if (Math.abs(over) >= kind.sway) return over > 0;
  const turn = ice.time / ICE.breath + ICE.paces * latticeNoise(u, v, ice.shift, true);
  return over > kind.sway * (Math.abs((turn % 1) * 2 - 1) * 2 - 1);
}
