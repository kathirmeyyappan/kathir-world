// The YAML Mines: a cave in a hill on the north island, its mouth open to the roads. From the mouth
// a throat goes down round a bend into the main hall, a tunnel climbs back out of each side of the
// hill, and a way down out of the hall doubles back under the mouth to the Deep.
//
// It's rock worked out from a plan (atMines: u along the hill's flat front, v back into it): the
// hill's outside, and two levels of rooms in it, each room a floor and a roof that curve together
// into its walls. The sim is given that as three hidden terrains on one grid, the rock under both
// levels, the rock between them and the rock over them, and the client draws the same triangles
// (client render/mines/).
import { EYE_HEIGHT } from '../sim/constants';
import type { InteriorBuilding, Opening } from '../sim/interiors';
import { latticeNoise, type Shift } from '../sim/lattice';
import { MINES_HOLLOW, MINES_YAW, atMines, onMinesPlan } from '../sim/outline';
import type { Region } from '../sim/regions';
import { hashSeed, createRng } from '../sim/rng';
import type { Structure, Terrain } from '../sim/structures';
import type { Vec3 } from '../sim/types';

// The plan's grid: metres between its samples, and where it starts and stops.
export const MINES_CELL = 1.5;
export const MINES_GRID = { u0: -12, u1: 123, v0: -9, v1: 55.5 } as const;

type Spot = readonly [u: number, v: number];

const clamp = (v: number, min: number, max: number): number => Math.max(min, Math.min(max, v));
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const smooth = (from: number, to: number, v: number): number => {
  const t = clamp((v - from) / (to - from), 0, 1);
  return t * t * (3 - 2 * t);
};
// Rock's unevenness at a spot of the plan, -1 to 1, `cell` metres to a lump.
const LUMPS: Shift = [31, 57];
const lumps = (u: number, v: number, cell: number, second = false): number =>
  2 * latticeNoise(u / cell, v / cell, LUMPS, second) - 1;

// --- The hill --------------------------------------------------------------------------------

// Round its foot, from the left end of its front.
export const HILL_FOOT: readonly Spot[] = [
  [1, 0],
  [-3, 11],
  [-2, 24],
  [2, 36],
  [15, 42.5],
  [28, 41],
  [38, 45],
  [50, 49],
  [62, 48.5],
  [74, 49],
  [88, 47],
  [103, 44],
  [113, 32],
  [113, 17],
  [110, 6],
  [101, 0],
];
const HILL_HEIGHT = 17; // metres at its highest, before its lumps
const SLOPE = 15; // metres in from its foot it's climbed to its height over
const FRONT = 4.5; // the same up its front, a cliff
const SUNK = 0.5; // metres down for each out past its foot that its rock goes on under the ground

// Signed metres in from the hill's foot, negative outside it: from its sides and back alone, or,
// with `all`, its front too.
export function insideHill(u: number, v: number, all = true): number {
  let near = Infinity;
  let inside = false;
  HILL_FOOT.forEach(([au, av], k) => {
    const [bu, bv] = HILL_FOOT[(k + 1) % HILL_FOOT.length];
    if (av > v !== bv > v && u < au + ((v - av) * (bu - au)) / (bv - av)) inside = !inside;
    if (all || k < HILL_FOOT.length - 1) near = Math.min(near, segment([u, v], [au, av], [bu, bv]).off);
  });
  return inside ? near : -near;
}

// How high the hill's outside is, over the island's floor.
function hillTop(u: number, v: number): number {
  // Its front is a line for the measure of its sides: behind it they're all there is.
  const side = insideHill(u, Math.max(v, 0.01), false) + 1.2 * lumps(u, v, 9);
  const front = v + 1 + 0.9 * lumps(u, 3, 7);
  if (side <= 0 || front <= 0) return SUNK * Math.min(side, front);
  const crest = HILL_HEIGHT + 3.5 * lumps(u, v, 26) + 1.2 * lumps(u, v, 11, true) + 0.5 * lumps(u, v, 5);
  return crest * Math.min(smooth(0, SLOPE, side), smooth(0, FRONT, front));
}

// --- The rooms -------------------------------------------------------------------------------

// A spot's place in a room: metres in from its wall, negative in the rock, with the height of its
// floor and how high over that its roof is in the middle, `half` metres in.
interface Place {
  in: number;
  half: number;
  floor: number;
  high: number;
}
type Room = (u: number, v: number) => Place;

const SPRING = 1.7; // metres over its floor that a room's floor and roof meet, at its wall
const CURB = 2; // metres in from its wall that a floor starts to curve up into it
const BEHIND = 3; // metres past where they meet that the floor and the roof carry on into the rock, at most

function floorOf(p: Place): number {
  const up = SPRING * Math.max(0, 1 - p.in / CURB) ** 2;
  return p.floor + Math.min(up, SPRING + BEHIND);
}
function roofOf(p: Place): number {
  if (p.in < 0) return p.floor + SPRING + Math.max(3 * p.in, -BEHIND);
  const round = Math.sqrt(Math.max(0, 1 - (1 - Math.min(1, p.in / p.half)) ** 2));
  return p.floor + SPRING + (p.high - SPRING) * round;
}

// Where a spot is against the line from a to b: metres off it, and the share of the way along.
function segment([u, v]: Spot, [au, av]: Spot, [bu, bv]: Spot): { off: number; at: number } {
  const [du, dv] = [bu - au, bv - av];
  const at = clamp(((u - au) * du + (v - av) * dv) / (du * du + dv * dv), 0, 1);
  return { off: Math.hypot(u - au - du * at, v - av - dv * at), at };
}

// A way through the rock: a line through its spots and the heights its floor is at there, rounded off.
type Bend = readonly [u: number, v: number, height: number];
type Way = readonly Bend[];
function way(...bends: Bend[]): Way {
  let line: Way = bends;
  // Each corner cut, twice over (Chaikin's): a curve near enough at a grid's cell.
  for (let pass = 0; pass < 2; pass++) {
    const at = (k: number, t: number): Bend => {
      const [a, b] = [line[k], line[k + 1]];
      return [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
    };
    line = [line[0], ...line.slice(1).flatMap((_, k) => [at(k, 0.25), at(k, 0.75)]), line[line.length - 1]];
  }
  return line;
}
// Metres a spot is off a way, and where it's nearest the way's height and the metres along it.
function beside(line: Way, u: number, v: number): { off: number; height: number; along: number } {
  let best = { off: Infinity, height: 0, along: 0 };
  let along = 0;
  for (let k = 1; k < line.length; k++) {
    const [au, av, from] = line[k - 1];
    const [bu, bv, to] = line[k];
    const { off, at } = segment([u, v], [au, av], [bu, bv]);
    const length = Math.hypot(bu - au, bv - av);
    if (off < best.off) best = { off, height: mix(from, to, at), along: along + length * at };
    along += length;
  }
  return best;
}
const tunnel =
  (line: Way, half: number, high: number): Room =>
  (u, v) => {
    const { off, height } = beside(line, u, v);
    const lumpy = 0.12 * half * lumps(u, v, 5);
    return { in: half - off + lumpy, half, floor: height, high: high * (1 + 0.12 * lumps(u, v, 6, true)) };
  };
// A room round an ellipse, `ru` by `rv` metres about its middle.
const chamber =
  ([mu, mv]: Spot, ru: number, rv: number, floor: (u: number, v: number) => number, high: number): Room =>
  (u, v) => {
    const out = Math.hypot((u - mu) / ru, (v - mv) / rv);
    const reach = Math.hypot(u - mu, v - mv);
    const half = Math.min(ru, rv);
    const wall = out < 1e-6 ? half : Math.min(half, (reach / out) * (1 - out));
    return {
      in: wall + 0.9 * lumps(u, v, 7),
      half,
      floor: floor(u, v),
      high: high * (1 + 0.1 * lumps(u, v, 12)) + 0.8 * lumps(u, v, 5, true),
    };
  };

export const HALL = { u: 69, v: 30, ru: 27, rv: 13, floor: -14, high: 19 } as const;
export const DEEP = { u: 58, v: 8.5, ru: 17, rv: 7, floor: -24, high: 13.5 } as const;
export const MOUTH = { u: 55, v: 0, ru: 31, rv: 14, high: 12 } as const;

const THROAT_TOP = -1.4;
const SILL = 0.2; // metres over the island's floor that a way out comes up to
const throat = way(
  [35, 6, THROAT_TOP],
  [22, 12, -2.2],
  [15, 21, -3.4],
  [19, 30, -7],
  [30, 33, -11],
  [46, 31, HALL.floor],
);
// Up out of the throat, and out of the hill's back left.
const westWay = way([15, 21, -3.4], [9, 23, -2.4], [4.5, 27, 0], [1.5, 31, SILL], [-3, 37, SILL]);
// Up the hall's back wall as a ledge, and on out of its back right.
const eastWay = way(
  [45, 33, HALL.floor],
  [56, 40, -11],
  [70, 42, -8],
  [83, 40, -5],
  [94, 35.5, -3],
  [102, 29, -1.4],
  [106, 34, 0],
  [102, 40, SILL],
  [100, 49, SILL],
);
const wayDown = way([90, 26, HALL.floor], [101, 18, -16.5], [97, 9, -18.6], [85, 6, -21.2], [71, 8, DEEP.floor]);

// Each way's size, and the metres daylight gets into it before it's down to a third.
const THROAT = { half: 5.2, high: 8, lights: 9 };
const WEST = { half: 2.6, high: 4, lights: 4 };
const EAST = { half: 2.8, high: 4.5, lights: 4 };
const LEDGE_HALF = 2; // metres either side of its middle that the ledge is walked on
const LEDGE_DROP = 3; // metres it drops for each past that, down to the hall's floor

const hallFloor = (u: number, v: number): number => {
  const { off, height } = beside(eastWay, u, v);
  return Math.max(HALL.floor, height - LEDGE_DROP * Math.max(0, off - LEDGE_HALF));
};
const mouthFloor = (u: number, v: number): number =>
  THROAT_TOP * smooth(0, 9, v) + 0.25 * lumps(u, v, 6) * smooth(0, 4, v) - SUNK * Math.max(0, -v);

const UPPER: Room[] = [
  chamber([MOUTH.u, MOUTH.v], MOUTH.ru, MOUTH.rv, mouthFloor, MOUTH.high),
  tunnel(throat, THROAT.half, THROAT.high),
  chamber([HALL.u, HALL.v], HALL.ru, HALL.rv, hallFloor, HALL.high),
  tunnel(westWay, WEST.half, WEST.high),
  tunnel(eastWay, EAST.half, EAST.high),
];
const LOWER: Room[] = [
  tunnel(wayDown, 3.6, 5.5),
  chamber([DEEP.u, DEEP.v], DEEP.ru, DEEP.rv, () => DEEP.floor, DEEP.high),
];

// A level's floor and roof at a spot: of all its rooms there, the lowest floor and the highest roof,
// and in the rock (its roof no higher than its floor) those of the nearest carried on past its wall,
// so the wall between two samples is where they'd have met.
interface Gap {
  floor: number;
  roof: number;
}
const open = (g: Gap): boolean => g.roof > g.floor;
function levelAt(rooms: Room[], u: number, v: number): Gap {
  const gap = { floor: Infinity, roof: -Infinity };
  let nearest = { in: -Infinity, floor: 0, roof: 0 };
  for (const room of rooms) {
    const place = room(u, v);
    const [floor, roof] = [floorOf(place), roofOf(place)];
    if (roof > floor) {
      gap.floor = Math.min(gap.floor, floor);
      gap.roof = Math.max(gap.roof, roof);
    }
    if (place.in > nearest.in) nearest = { in: place.in, floor, roof };
  }
  return open(gap) ? gap : { floor: nearest.floor, roof: nearest.roof };
}

// Everything the plan has at a spot, in metres over the island's floor: the hill's outside and each
// level's floor and roof.
export interface Rock {
  hill: number;
  upper: Gap;
  lower: Gap;
}
function rockAt(u: number, v: number): Rock {
  const upper = levelAt(UPPER, u, v);
  const lower = levelAt(LOWER, u, v);
  // Where only one of the levels is open, the rock of the other keeps out of it.
  if (open(upper) && !open(lower)) {
    lower.floor = Math.min(lower.floor, upper.floor);
    lower.roof = Math.min(lower.roof, upper.floor);
  } else if (open(lower) && !open(upper)) {
    upper.floor = Math.max(upper.floor, lower.roof);
    upper.roof = Math.max(upper.roof, lower.roof);
  } else if (open(upper) && lower.roof > upper.floor) {
    // The lower opens into the upper, and the floor there is whichever's is lower.
    lower.floor = Math.min(lower.floor, upper.floor);
  }
  const hill = hillTop(u, v);
  // None of the rock under a level's roof comes out of the hill, and out past its foot a way out's
  // floor goes under the ground with the rest of it.
  if (hill < 0 || !open(upper)) upper.floor = Math.min(upper.floor, hill + (open(upper) ? SILL : 0));
  return { hill, upper, lower };
}

const cols = Math.round((MINES_GRID.u1 - MINES_GRID.u0) / MINES_CELL) + 1;
const rows = Math.round((MINES_GRID.v1 - MINES_GRID.v0) / MINES_CELL) + 1;
// The rock at every sample of the grid, a row to each v.
export const MINES_ROCK: Rock[][] = Array.from({ length: rows }, (_, j) =>
  Array.from({ length: cols }, (_, i) => rockAt(MINES_GRID.u0 + i * MINES_CELL, MINES_GRID.v0 + j * MINES_CELL)),
);

// A layer of the rock: everything from one surface of it up to another, to the centimetre.
const middle = atMines((MINES_GRID.u0 + MINES_GRID.u1) / 2, (MINES_GRID.v0 + MINES_GRID.v1) / 2);
function layer(top: (r: Rock) => number, under?: (r: Rock) => number): Terrain {
  const over = (height: number) => Math.round(100 * Math.max(0, height - MINES_HOLLOW.floor)) / 100;
  return {
    kind: 'terrain',
    ...middle,
    yaw: MINES_YAW,
    w: MINES_GRID.u1 - MINES_GRID.u0,
    d: MINES_GRID.v1 - MINES_GRID.v0,
    y: MINES_HOLLOW.floor,
    heights: MINES_ROCK.map((row) => row.map((r) => over(top(r)))),
    ...(under && { undersides: MINES_ROCK.map((row) => row.map((r) => over(under(r)))) }),
    hidden: true,
  };
}

// --- What grows in it --------------------------------------------------------------------------

// Rock grown down from the roofs and up from the floors by the walls, longer the deeper in it is:
// `long` metres from its foot, sunk in the rock, down where that's negative. The client draws each
// as a cone in the rock's own mesh; the tall ones off a floor are solid (below), and nothing that
// hangs comes low enough to be walked into.
export interface Spike {
  u: number;
  v: number;
  y: number; // its foot, over the island's floor
  long: number;
  radius: number; // at its foot
  upper: boolean; // which level it's in
}
const APART = 2; // metres between the spots one could grow at
const HEADROOM = 4; // metres clear under whatever hangs
const FOOT = 0.5; // metres of one that's in the rock
const OFF_WAY = 1.6; // metres clear of the sides of a way that one grows up at
const SOLID = 1.1; // metres tall that one is solid from

function spikes(rooms: Room[], ways: readonly { line: Way; half: number }[], upper: boolean): Spike[] {
  const grown: Spike[] = [];
  const dice = createRng(hashSeed(upper ? 'yaml-mines' : 'yaml-mines-deep'));
  for (let gu = MINES_GRID.u0; gu < MINES_GRID.u1; gu += APART)
    for (let gv = MINES_GRID.v0; gv < MINES_GRID.v1; gv += APART) {
      const [du, dv, hangs, length, grows, height] = Array.from({ length: 6 }, () => dice());
      const [u, v] = [gu + APART * du, gv + APART * dv];
      if (v < 1.5) continue; // the mouth's own lip
      const { floor, roof } = levelAt(rooms, u, v);
      const inside = Math.max(...rooms.map((room) => room(u, v).in));
      if (roof - floor < 2 || inside < 0.4) continue;
      const deep = clamp(-floor / -DEEP.floor, 0.12, 1);
      const thick = 0.5 + 0.5 * lumps(u, v, 9, true); // they grow in clumps
      if (hangs < 0.25 + 0.6 * thick) {
        const long = Math.min(roof - floor - HEADROOM, (0.5 + 4.2 * length ** 2.2) * (0.6 + 0.7 * thick));
        if (long > 0.4) grown.push({ u, v, y: roof + FOOT, long: -(long + FOOT), radius: 0.14 + 0.13 * long, upper });
      }
      const clear = ways.every(({ line, half }) => beside(line, u, v).off > half + OFF_WAY);
      if (clear && inside < 3.4 && grows < 0.3 + 0.5 * thick) {
        const long = Math.min(roof - floor - 1.5, (0.5 + 3.6 * height ** 1.6) * (0.45 + 0.85 * deep));
        if (long > 0.3) grown.push({ u, v, y: floor - FOOT, long: long + FOOT, radius: 0.2 + 0.17 * long, upper });
      }
    }
  return grown;
}
export const MINES_SPIKES: Spike[] = [
  ...spikes(
    UPPER,
    [
      { line: throat, half: THROAT.half - 2.5 },
      { line: westWay, half: WEST.half },
      { line: eastWay, half: EAST.half },
      { line: wayDown, half: 2 },
    ],
    true,
  ),
  ...spikes(LOWER, [{ line: wayDown, half: 2.4 }], false),
];

// What of one is bumped into: a post up its middle, as wide as it is a third of the way up.
const posts: Structure[] = MINES_SPIKES.filter(({ long }) => long - FOOT >= SOLID).map(({ u, v, y, long, radius }) => ({
  kind: 'box',
  ...atMines(u, v),
  y,
  w: 1.2 * radius,
  d: 1.2 * radius,
  h: 0.8 * long,
  yaw: MINES_YAW + u,
  hidden: true,
}));

export const YAML_MINES: Structure[] = [
  ...posts,
  layer((r) => r.lower.floor),
  layer(
    (r) => r.upper.floor,
    (r) => r.lower.roof,
  ),
  layer(
    (r) => r.hill,
    (r) => r.upper.roof,
  ),
];

// Where a teleport here lands: the middle of the main hall.
export const MINES_HALL: Region = { kind: 'disc', ...atMines(66, 28), r: 7, y: HALL.floor };

// --- Its ways in -----------------------------------------------------------------------------

// Where each way in goes out of the daylight: a plane across it, everything past which is the inside
// (client render/mines/), drawn only from in there or through it. `at` is a spot in the plane on
// the way's middle, `out` the way out of the hill there, and `lit` the metres daylight has come by
// then.
interface WayIn {
  at: Spot;
  out: Spot;
  lit: number;
  way: Way;
  inward: 1 | -1; // whether the way runs in or out
  along: number; // metres along the way to the plane
  room: { half: number; high: number; lights: number };
}
function wayIn(line: Way, inward: 1 | -1, past: number, lit: number, room: WayIn['room']): WayIn {
  let along = 0;
  for (let k = 1; k < line.length; k++) {
    const [[au, av], [bu, bv]] = [line[k - 1], line[k]];
    const length = Math.hypot(bu - au, bv - av);
    if (along + length < past) {
      along += length;
      continue;
    }
    const t = (past - along) / length;
    const [du, dv] = [(-inward * (bu - au)) / length, (-inward * (bv - av)) / length];
    return { at: [mix(au, bu, t), mix(av, bv, t)], out: [du, dv], lit, way: line, inward, along: past, room };
  }
  throw new Error('a way in past its end');
}
const lengthOf = (line: Way): number => beside(line, line[line.length - 1][0], line[line.length - 1][1]).along;
const THROAT_IN = wayIn(throat, 1, 10.5, 10, THROAT);
const WEST_IN = wayIn(westWay, -1, lengthOf(westWay) - 14, 4, WEST);
const EAST_IN = wayIn(eastWay, -1, lengthOf(eastWay) - 18.5, 4, EAST);
const WAYS_IN = [THROAT_IN, WEST_IN, EAST_IN];

// Metres in from a way in's plane, along its way, at a spot of the plan.
const past = (w: WayIn, u: number, v: number): number => w.inward * (beside(w.way, u, v).along - w.along);

// Which side of the ways in a spot of the upper level is on: the plane it's cut by, where it's near
// one, or null well inside.
const MOUTH_BACK = 15.6; // v past every bit of the mouth, and short of the hall
export function minesPlane(u: number, v: number): { at: Spot; out: Spot } | null {
  if (v < MOUTH_BACK) return THROAT_IN;
  if (u < 13 && v > 20) return WEST_IN;
  if (u > 98 && v > 29) return EAST_IN;
  return null;
}

// How much daylight reaches a spot of the upper level, 1 under the open sky.
export function daylightIn(u: number, v: number): number {
  const plane = minesPlane(u, v);
  const outside = plane !== null && (u - plane.at[0]) * plane.out[0] + (v - plane.at[1]) * plane.out[1] > 0;
  if (outside && plane === THROAT_IN) return Math.exp(-Math.max(0, v) / THROAT_IN.room.lights);
  return Math.max(...WAYS_IN.map((w) => Math.exp(-Math.max(0, w.lit + past(w, u, v)) / w.room.lights)));
}

// Metres in past the nearest way in a spot of the world is: 0 or less anywhere outside, the mouth
// and the tops of the ways out among it.
export function minesDepth({ x, y, z }: Vec3): number {
  const [u, v] = onMinesPlan(x, z);
  const [i, j] = [(u - MINES_GRID.u0) / MINES_CELL, (v - MINES_GRID.v0) / MINES_CELL];
  if (i < 0 || j < 0 || i >= cols - 1 || j >= rows - 1) return 0;
  const near = [0, 1].flatMap((dj) => [0, 1].map((di) => MINES_ROCK[Math.floor(j) + dj][Math.floor(i) + di]));
  const roof = Math.max(...near.map((r) => r.upper.roof));
  if (y > roof || y > Math.max(...near.map((r) => r.hill))) return 0;
  if (y < UNDER_MOUTH) return DEEP_IN;
  const plane = minesPlane(u, v);
  if (plane && (u - plane.at[0]) * plane.out[0] + (v - plane.at[1]) * plane.out[1] >= 0) return 0;
  return Math.min(DEEP_IN, ...WAYS_IN.map((w) => Math.max(1e-3, past(w, u, v))));
}
const UNDER_MOUTH = -8; // metres: under the mouth's floor and over the Deep's roof
const DEEP_IN = 40; // what's further in than any way in is told apart by

function openingOf({ at: [u, v], out: [du, dv], way: line, room }: WayIn): Opening {
  const { height } = beside(line, u, v);
  const half = room.half + 1.5;
  const [low, high] = [height - 1, height + room.high + 1.5];
  const corner = (side: number, y: number): Vec3 => ({ ...atMines(u - dv * half * side, v + du * half * side), y });
  const [a, b] = [atMines(u, v), atMines(u + du, v + dv)];
  return {
    corners: [corner(-1, low), corner(1, low), corner(1, high), corner(-1, high)],
    out: { x: b.x - a.x, y: 0, z: b.z - a.z },
  };
}

// The inside as an interior (sim/interiors.ts): dark enough that nothing of it shows from more than
// `sight` metres off.
export const MINES_INSIDE = 'yaml-mines';
export const YAML_MINES_INTERIORS: InteriorBuilding = {
  ...middle,
  r: Math.hypot(MINES_GRID.u1 - MINES_GRID.u0, MINES_GRID.v1 - MINES_GRID.v0) / 2,
  bottom: DEEP.floor,
  top: HILL_HEIGHT,
  holds: (at) => minesDepth(at) > 0,
  sight: 60,
  interiors: [{ id: MINES_INSIDE, openings: WAYS_IN.map(openingOf), shows: [] }],
};

// Metres from a point to the cave, 0 in it, for the music (the client's PLACE_THEMES): the mouth is
// in it, and from anywhere else outside it's as far off as the nearest way in.
export function toMines(p: Vec3): number {
  if (minesDepth(p) > 0) return 0;
  const [u, v] = onMinesPlan(p.x, p.z);
  const mouth = segment([u, v], [MOUTH.u - MOUTH.ru, 0], [MOUTH.u + MOUTH.ru, 0]).off;
  const tunnels = [westWay, eastWay].map((line) => line[line.length - 1]).map(([wu, wv]) => Math.hypot(u - wu, v - wv));
  const inMouth = v >= 0 && Math.hypot((u - MOUTH.u) / MOUTH.ru, v / MOUTH.rv) < 1 && p.y < MOUTH.high + EYE_HEIGHT;
  return inMouth ? 0 : Math.hypot(Math.min(mouth, ...tunnels), Math.max(0, p.y - MOUTH.high));
}

// The mines from above, for the maps (content/landmarks.ts): the hill's foot, and the rooms in it,
// each a line with `half` metres either side of it, those on the lower level apart.
export interface MinesMark {
  kind: 'mines';
  x: number;
  z: number;
  r: number; // a circle round all of it
  foot: Corner[];
  rooms: { line: Corner[]; half: number; deep: boolean }[];
}
type Corner = readonly [x: number, z: number];
const cornerOf = ([u, v]: readonly [number, number, ...unknown[]]): Corner => {
  const { x, z } = atMines(u, v);
  return [x, z];
};
const room = (line: readonly (readonly [number, number, ...unknown[]])[], half: number, deep = false) => ({
  line: line.map(cornerOf),
  half,
  deep,
});
const across = ({ u, v, ru, rv }: { u: number; v: number; ru: number; rv: number }): Spot[] => [
  [u - ru + rv, v],
  [u + ru - rv, v],
];
export const MINES_MARK: MinesMark = {
  kind: 'mines',
  ...middle,
  r: YAML_MINES_INTERIORS.r,
  foot: HILL_FOOT.map(cornerOf),
  rooms: [
    room(wayDown, 3, true),
    room(across(DEEP), DEEP.rv, true),
    room(across(MOUTH), MOUTH.rv),
    room(throat, THROAT.half),
    room(across(HALL), HALL.rv),
    room(westWay, WEST.half),
    room(eastWay, EAST.half),
  ],
};
