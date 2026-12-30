// The YAML Mines: a cave in a hill on the north island, its mouth open to the roads. From the mouth
// a throat goes down round a bend into the main hall, a tunnel goes back out of each side of the
// hill, and a way down out of the hall doubles back under the mouth to the Deep.
//
// It's rock worked out from a plan (atMines: u along the hill's flat front, v back into it): the
// hill's outside, risen in ledges, and two levels of rooms in it, each a floor and a roof that meet
// at its walls. The sim is given that as three hidden terrains on one grid, the rock under both
// levels, the rock between them and the rock over them, and the client draws those surfaces in flat
// facets (client render/mines/). What's built in it (the front's stone and timber, the props along
// its ways, the walk up the hall's back wall) is structures like any other, and what stands on the
// hall's floor is in yamlMinesFurniture.ts.
import { EYE_HEIGHT } from '../sim/constants';
import type { InteriorBuilding, Opening } from '../sim/interiors';
import { latticeCell, latticeNoise, type Shift } from '../sim/lattice';
import { MINES_HOLLOW, MINES_YAW, atMines, onMinesPlan } from '../sim/outline';
import type { Bridge } from '../sim/ground';
import type { Region } from '../sim/regions';
import { hashSeed, createRng } from '../sim/rng';
import {
  entersTerrain,
  stairs,
  surfaceOf,
  type Box,
  type Structure,
  type StructureMaterial,
  type Terrain,
} from '../sim/structures';
import type { Vec3 } from '../sim/types';

// The plan's grid: metres between its samples, where it starts, and how many cells there are.
export const MINES_CELL = 1.6;
export const MINES_GRID = { u: -8 * MINES_CELL, v: -6 * MINES_CELL, cols: 85, rows: 41 } as const;

type Spot = readonly [u: number, v: number];

const clamp = (v: number, min: number, max: number): number => Math.max(min, Math.min(max, v));
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const within = ([from, to]: Span, at: number): boolean => at >= from && at <= to;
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
  [14, 41.5],
  [28, 44.5],
  [38, 46.5],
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
// Its ledges, from its foot up: the height of each, and how far in from the foot it's set back.
const LEDGES = [
  [3.4, 0],
  [7.4, 4.5],
  [11, 9.5],
  [14.4, 15],
  [17.4, 22],
] as const;
const HILL_HEIGHT = LEDGES[LEDGES.length - 1][0];
const FACE = 1.3; // metres in from a ledge's edge that the face up to it leans
const SUNK = 0.5; // metres down for each out past the hill's foot that a floor goes on under the ground

// Signed metres in from the hill's foot, negative outside it: from its sides and back alone, or,
// with `all`, its front too.
export function insideHill(u: number, v: number, all = true): number {
  let near = Infinity;
  let inside = false;
  for (let k = 0; k < HILL_FOOT.length; k++) {
    const a = HILL_FOOT[k];
    const b = HILL_FOOT[(k + 1) % HILL_FOOT.length];
    if (a[1] > v !== b[1] > v && u < mix(a[0], b[0], (v - a[1]) / (b[1] - a[1]))) inside = !inside;
    if (all || k < HILL_FOOT.length - 1) near = Math.min(near, offSquared(u, v, a, b, nearestAlong(u, v, a, b)));
  }
  return Math.sqrt(near) * (inside ? 1 : -1);
}

// Rock's facets at a spot of the plan, -1 to 1: flat from corner to corner of a grid of right
// triangles `size` metres a side, which lies across the plan's own.
const ASKEW = 0.6; // radians
const [COS, SIN] = [Math.cos(ASKEW), Math.sin(ASKEW)];
function facets(u: number, v: number, size: number, second = false): number {
  const x = (u * COS - v * SIN) / size;
  const y = (u * SIN + v * COS) / size;
  const i = Math.floor(x);
  const j = Math.floor(y);
  const at = (di: number, dj: number) => 2 * latticeCell(i + di, j + dj, LUMPS, second) - 1;
  const tx = x - i;
  const ty = y - j;
  if (tx + ty <= 1) return at(0, 0) * (1 - tx - ty) + at(1, 0) * tx + at(0, 1) * ty;
  return at(1, 1) * (tx + ty - 1) + at(0, 1) * (1 - tx) + at(1, 0) * (1 - ty);
}

// How high the hill stands at a spot, over the island's floor.
function hillTop(u: number, v: number): number {
  if (v <= 0) return -SUNK;
  // Its front is a line for the measure of its sides: behind it they're all there is.
  const side = insideHill(u, v, false);
  if (side <= -MINES_CELL) return -SUNK;
  // Up its front it's nearly a cliff, sheer over the ways in.
  const set =
    clamp(0.45 + 0.5 * facets(u, 0, 9), 0, 1) *
    smooth(0, 6, Math.min(...ARCHES.map(({ from, to }) => Math.max(from - u, u - to))));
  let height = 0;
  let below = 0;
  for (const [level, back] of LEDGES) {
    const edge = back + 2.6 * facets(u + 9 * level, v, 9) - 0.8;
    const rise = clamp((side - edge) / FACE, 0, 1) * clamp((v - set * back) / FACE, 0, 1);
    height += (level - below) * rise;
    below = level;
  }
  return Math.max(-SUNK, height + (0.9 * facets(u, v, 6, true) + 0.3) * clamp(height / 3, 0, 1));
}

// --- The rooms -------------------------------------------------------------------------------

// A spot's place in a room: metres in from its wall, negative in the rock, with the height of its
// floor and how high over that its roof is in the middle.
interface Place {
  in: number;
  lean: number; // metres in from its wall that its roof has climbed to its height by
  floor: number;
  high: number; // uneven only inside it, which is all that has a use for it
}
type Room = (u: number, v: number) => Place;

const WALL = 0.6; // metres in that a wall leans over its own height
const SPRING = 3.2; // metres its walls are high, where there's room
const STRATUM = 2.6; // metres to each ledge of a roof
const BEHIND = 6; // metres down past where they meet that the roof carries on into the rock, at most

// A room's roof goes straight up from its floor as a wall, and on up to its height in ledges.
function roofOf(p: Place): number {
  if (p.in <= 0) return p.floor + Math.max(5 * p.in, -BEHIND);
  const spring = Math.min(SPRING, 0.7 * p.high);
  const climb = (p.high - spring) * clamp((p.in - WALL) / p.lean, 0, 1);
  const ledges = climb / STRATUM;
  const stepped = STRATUM * (Math.floor(ledges) + clamp((ledges - Math.floor(ledges)) * 2.2, 0, 1));
  return p.floor + spring * Math.min(1, p.in / WALL) + Math.min(stepped, p.high - spring);
}

// The share of the way along the line from a to b that's nearest a spot, and how far off it the
// spot is, squared. Both are asked for a spot of every line of the plan, tens of thousands of times
// as the world is made, so they take and give plain numbers.
function nearestAlong(u: number, v: number, a: Bend | Spot, b: Bend | Spot): number {
  const du = b[0] - a[0];
  const dv = b[1] - a[1];
  return clamp(((u - a[0]) * du + (v - a[1]) * dv) / (du * du + dv * dv), 0, 1);
}
function offSquared(u: number, v: number, a: Bend | Spot, b: Bend | Spot, at: number): number {
  const du = u - mix(a[0], b[0], at);
  const dv = v - mix(a[1], b[1], at);
  return du * du + dv * dv;
}

// A way through the rock: a line through its spots and the heights its floor is at there, rounded
// off, with the metres along it each comes at.
type Turn = readonly [u: number, v: number, height: number];
type Bend = readonly [...Turn, along: number];
type Way = readonly Bend[];
const between = (a: Bend, b: Bend, t: number): Bend => [
  mix(a[0], b[0], t),
  mix(a[1], b[1], t),
  mix(a[2], b[2], t),
  mix(a[3], b[3], t),
];
function way(...turns: Turn[]): Way {
  let line: readonly Turn[] = turns;
  // Each corner cut, twice over (Chaikin's): a curve near enough at a grid's cell.
  for (let pass = 0; pass < 2; pass++) {
    const at = (k: number, t: number): Turn => {
      const [a, b] = [line[k], line[k + 1]];
      return [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
    };
    line = [line[0], ...line.slice(1).flatMap((_, k) => [at(k, 0.25), at(k, 0.75)]), line[line.length - 1]];
  }
  let along = 0;
  return line.map(([u, v, height], k) => {
    if (k > 0) along += Math.hypot(u - line[k - 1][0], v - line[k - 1][1]);
    return [u, v, height, along];
  });
}
// Metres a spot is off a way, and where it's nearest the way's height and the metres along it.
function beside(line: Way, u: number, v: number): { off: number; height: number; along: number } {
  let off = Infinity;
  let nearest = 1;
  let share = 0;
  for (let k = 1; k < line.length; k++) {
    const at = nearestAlong(u, v, line[k - 1], line[k]);
    const squared = offSquared(u, v, line[k - 1], line[k], at);
    if (squared >= off) continue;
    off = squared;
    nearest = k;
    share = at;
  }
  const [, , height, along] = between(line[nearest - 1], line[nearest], share);
  return { off: Math.sqrt(off), height, along };
}
const tunnel =
  (line: Way, half: number, high: number): Room =>
  (u, v) => {
    const { off, height } = beside(line, u, v);
    const inside = half - off + 0.12 * half * facets(u, v, 4);
    return {
      in: inside,
      lean: 0.5 * half,
      floor: height,
      high: inside <= 0 ? high : high + 0.6 * facets(u, v, 5, true),
    };
  };
// A room round a middle, `ru` by `rv` metres, with corners squarer than an ellipse's.
const SQUARE = 2.8;
const chamber =
  ([mu, mv]: Spot, ru: number, rv: number, floor: (u: number, v: number) => number, high: number): Room =>
  (u, v) => {
    const out = (Math.abs((u - mu) / ru) ** SQUARE + Math.abs((v - mv) / rv) ** SQUARE) ** (1 / SQUARE);
    const reach = Math.hypot(u - mu, v - mv);
    const half = Math.min(ru, rv);
    const wall = out < 1e-6 ? half : Math.min(half, (reach / out) * (1 - out));
    const inside = wall + facets(u, v, 7);
    return {
      in: inside,
      lean: 0.6 * half,
      floor: floor(u, v),
      high: inside <= 0 ? high : high + 1.2 * facets(u, v, 6),
    };
  };

export const HALL = { u: 69, v: 30, ru: 27, rv: 12.6, floor: -9 * MINES_CELL, high: 18 } as const;
export const DEEP = { u: 58, v: 8.5, ru: 17, rv: 7, floor: -15 * MINES_CELL, high: 13 } as const;
export const MOUTH = { u: 55.2, v: 8.8, ru: 28, rv: 5.8, high: 11.2 } as const;
// The arches of the mouth, from left to right, with a pillar of rock between each and the next: the
// cells each is across, from the first to the one past its last, and how high it is.
export const ARCHES = [
  { from: 26, to: 33, high: 4 * MINES_CELL },
  { from: 36, to: 49, high: 6 * MINES_CELL },
  { from: 52, to: 59, high: 4 * MINES_CELL },
].map(({ from, to, high }) => ({ from: MINES_GRID.u + from * MINES_CELL, to: MINES_GRID.u + to * MINES_CELL, high }));
const STONE = 1.5; // metres across the stone round each
const ARCH_DEEP = 2 * MINES_CELL; // metres of rock they go through
const BROW = [5.4, 8.4, 5.4]; // metres of cliff over each

const THROAT_TOP = -1.4;
const SILL = 0.2; // metres over the island's floor that a way out comes up to
const LEDGE = -3 * MINES_CELL; // the height of the way out off the hall's back wall
const SHY = 0.06; // metres the rock is under the boards of the landing laid over it
// The walk up the hall's back wall to it, between these two lines, and where it meets the way out.
const WALK = { from: 38.8, to: 42, end: 94.6 } as const;
const throat = way(
  [37, 10, THROAT_TOP],
  [22, 12, -2.2],
  [15, 21, -3.4],
  [19, 30, -7],
  [30, 33, -11.4],
  [38, 32.5, HALL.floor],
  [48, 31, HALL.floor],
);
// Up out of the throat, and out of the hill's back left.
const westWay = way([19, 14.5, -2.6], [10, 19, -2.2], [6.5, 27, -0.3], [4, 29, SILL], [0, 32, SILL], [-8, 35, SILL]);
// From the top of the walk up the hall's back wall, and out of the hill's back right.
const eastWay = way(
  [90, 40.6, LEDGE - SHY],
  [95, 39.4, LEDGE - SHY],
  [100, 34.5, -2.9],
  [104, 33, -1.5],
  [105.5, 38, SILL],
  [103, 45, SILL],
  [101, 51, SILL],
);
const wayDown = way(
  [86, 27, HALL.floor],
  [96, 22, HALL.floor],
  [102, 17, -16.8],
  [97, 9, -19.4],
  [85, 6, -22],
  [71, 8, DEEP.floor],
);

// Each way's size, and the metres daylight gets into it before it's down to a third.
const THROAT = { half: 5.2, high: 8, lights: 9 };
const WEST = { half: 2.8, high: 4.8, lights: 4 };
const EAST = { half: 2.8, high: 4.8, lights: 4 };
const DOWN = { half: 3.8, high: 6.4 };

const mouthFloor = (u: number, v: number): number =>
  THROAT_TOP * smooth(0, 9, v) + 0.2 * lumps(u, v, 6) * smooth(0, 4, v) - SUNK * Math.max(0, -v);

// Through the rock of the cliff: square, and just wider and higher than the stone it's lined with.
const arch =
  ({ from, to, high }: (typeof ARCHES)[number]): Room =>
  (u, v) => {
    const floor = mouthFloor(u, v);
    const wall = Math.min(u - from, to - u, ARCH_DEEP + MINES_CELL - v) + WALL;
    return { in: wall, lean: 1e-3, floor, high: high + 0.4 - floor };
  };

const UPPER: Room[] = [
  chamber([MOUTH.u, MOUTH.v], MOUTH.ru, MOUTH.rv, mouthFloor, MOUTH.high),
  ...ARCHES.map(arch),
  tunnel(throat, THROAT.half, THROAT.high),
  chamber([HALL.u, HALL.v], HALL.ru, HALL.rv, () => HALL.floor, HALL.high),
  // Along its back wall, room for the walk up it.
  (u, v) => ({ in: Math.min(u - 46, 93 - u, v - 36, 42.8 - v), lean: 1e-3, floor: HALL.floor, high: 16 }),
  tunnel(westWay, WEST.half, WEST.high),
  tunnel(eastWay, EAST.half, EAST.high),
];
const LOWER: Room[] = [
  tunnel(wayDown, DOWN.half, DOWN.high),
  chamber([DEEP.u, DEEP.v], DEEP.ru, DEEP.rv, () => DEEP.floor, DEEP.high),
];

// --- The rock ----------------------------------------------------------------------------------

// A level's floor and roof at a spot: of all its rooms there, the lowest floor and the highest roof,
// and in the rock (its roof no higher than its floor) those of the nearest carried on past its wall,
// so the wall between two samples is where they'd have met.
interface Gap {
  floor: number;
  roof: number;
  in: number; // metres in from the wall of the room it's furthest into
}
const open = (g: Gap): boolean => g.roof > g.floor;
// The grid's corners round a spot, those round one past its edge being the edge's.
function cornersRound(u: number, v: number): Rock[] {
  const i = clamp(Math.floor((u - MINES_GRID.u) / MINES_CELL), 0, cols - 1);
  const j = clamp(Math.floor((v - MINES_GRID.v) / MINES_CELL), 0, rows - 1);
  return [MINES_ROCK[j][i], MINES_ROCK[j][i + 1], MINES_ROCK[j + 1][i], MINES_ROCK[j + 1][i + 1]];
}
function levelAt(rooms: Room[], u: number, v: number): Gap {
  const gap = { floor: Infinity, roof: -Infinity, in: -Infinity };
  let nearest = gap;
  for (const room of rooms) {
    const place = room(u, v);
    const [floor, roof] = [place.floor, roofOf(place)];
    if (roof > floor) {
      gap.floor = Math.min(gap.floor, floor);
      gap.roof = Math.max(gap.roof, roof);
    }
    if (place.in > nearest.in) nearest = { in: place.in, floor, roof };
  }
  return open(gap) ? { ...gap, in: nearest.in } : nearest;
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
  let hill = hillTop(u, v);
  // The cliff over each arch, craggy from its lintel up.
  ARCHES.forEach(({ from, to, high }, k) => {
    if (v <= 0 || v > ARCH_DEEP || u < from - 3 || u > to + 3) return;
    const [least, most] = [high + STONE + 1, high + BROW[k] + 0.8 * facets(u, v, 5)];
    hill = Math.max(hill, v > MINES_CELL ? most : mix(least, most, clamp(0.6 + 0.8 * facets(u, k, 4), 0, 1)));
  });
  // None of the rock under a level's roof comes out of the hill, and out past its foot a way out's
  // floor goes under the ground with the rest of it.
  if (hill < 0 || !open(upper)) upper.floor = Math.min(upper.floor, hill + (open(upper) ? SILL : 0));
  return { hill, upper, lower };
}

const { cols, rows } = MINES_GRID;
// What `of` gives at every corner of the grid, a row to each v.
const overGrid = <T>(of: (u: number, v: number) => T): T[][] =>
  Array.from({ length: rows + 1 }, (_, j) =>
    Array.from({ length: cols + 1 }, (_, i) => of(MINES_GRID.u + i * MINES_CELL, MINES_GRID.v + j * MINES_CELL)),
  );
export const MINES_ROCK: Rock[][] = overGrid(rockAt);
// Whether each has any of the sim's rock: none more than a couple of cells out from the hill's foot,
// under the island's floor, since past the island's edge it would be ground nobody could see.
const ROOTED = overGrid((u, v) => insideHill(u, v) > -2 * MINES_CELL);

// A layer of the rock: everything from one surface of it up to another, to the centimetre.
const [ACROSS, BACK] = [cols * MINES_CELL, rows * MINES_CELL];
const centre = atMines(MINES_GRID.u + ACROSS / 2, MINES_GRID.v + BACK / 2);
function layer(top: (r: Rock) => number, under?: (r: Rock) => number): Terrain {
  const heights = (of: (r: Rock) => number) =>
    MINES_ROCK.map((row, j) =>
      row.map((r, i) => (ROOTED[j][i] ? Math.round(100 * Math.max(0, of(r) - MINES_HOLLOW.floor)) / 100 : 0)),
    );
  return {
    kind: 'terrain',
    ...centre,
    yaw: MINES_YAW,
    w: ACROSS,
    d: BACK,
    y: MINES_HOLLOW.floor,
    heights: heights(top),
    ...(under && { undersides: heights(under) }),
    hidden: true,
  };
}
const ROCK: Terrain[] = [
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

// A box between two of the plan's lines each way, and two heights.
export type Span = readonly [from: number, to: number];
export interface PlanBox {
  u: Span;
  y: Span;
  v: Span;
}
export function planBlock(
  { u: [u0, u1], v: [v0, v1], y: [y0, y1] }: PlanBox,
  material?: StructureMaterial,
): Box & { y: number; yaw: number } {
  const at = atMines((u0 + u1) / 2, (v0 + v1) / 2);
  return { kind: 'box', ...at, y: y0, yaw: MINES_YAW, w: u1 - u0, d: v1 - v0, h: y1 - y0, material };
}

// --- Its ways in -----------------------------------------------------------------------------

// Where each way in goes out of the daylight: a plane across it on one of the plan's lines, everything
// past which is the inside (client render/mines/), drawn only from in there or through it. `at` is
// where the way crosses it, `out` the way out of the hill there, and `lit` the metres daylight has
// come by then.
interface WayIn {
  at: Bend;
  out: Spot;
  lit: number;
  way: Way;
  inward: 1 | -1; // whether the way runs in or out
  room: { half: number; high: number; lights: number };
  has: (u: number, v: number) => boolean; // whether a spot of the upper level is near enough to be cut by it
}
function wayIn(way: Way, inward: 1 | -1, out: Spot, line: number, rest: Pick<WayIn, 'lit' | 'room' | 'has'>): WayIn {
  const axis = out[0] ? 0 : 1;
  const k = way.findIndex((bend, i) => i > 0 && way[i - 1][axis] <= line !== bend[axis] <= line);
  if (k < 0) throw new Error('a way in that never crosses its plane');
  const [a, b] = [way[k - 1], way[k]];
  return { at: between(a, b, (line - a[axis]) / (b[axis] - a[axis])), out, way, inward, ...rest };
}
const MOUTH_BACK = MINES_GRID.v + 16 * MINES_CELL; // v past every bit of the mouth, and short of the hall
const THROAT_IN = wayIn(throat, 1, [1, 0], MINES_GRID.u + 24 * MINES_CELL, {
  lit: 10,
  room: THROAT,
  has: (_u, v) => v < MOUTH_BACK,
});
const WEST_IN = wayIn(westWay, -1, [-1, 0], MINES_GRID.u + 11 * MINES_CELL, {
  lit: 4,
  room: WEST,
  has: (u, v) => u < 13 && v > 20,
});
const EAST_IN = wayIn(eastWay, -1, [0, 1], MINES_GRID.v + 28 * MINES_CELL, {
  lit: 4,
  room: EAST,
  has: (u, v) => u > 98 && v > 29,
});
const WAYS_IN = [THROAT_IN, WEST_IN, EAST_IN];

// Metres in from a way in's plane, along its way, at a spot of the plan.
const past = (w: WayIn, u: number, v: number): number => w.inward * (beside(w.way, u, v).along - w.at[3]);

// The way in a spot of the upper level is near enough to be cut by the plane of, or null well inside.
export const minesPlane = (u: number, v: number): Pick<WayIn, 'at' | 'out'> | null =>
  WAYS_IN.find((w) => w.has(u, v)) ?? null;

// Whether a spot of the upper level is out past the ways in: in the mouth, or the end of a way out.
export function inDaylight(u: number, v: number): boolean {
  const plane = minesPlane(u, v);
  return !!plane && (u - plane.at[0]) * plane.out[0] + (v - plane.at[1]) * plane.out[1] > 0;
}

// How much daylight reaches a spot of the upper level, 1 under the open sky.
export function daylightIn(u: number, v: number): number {
  if (v < MOUTH_BACK && inDaylight(u, v)) return Math.exp(-Math.max(0, v) / THROAT_IN.room.lights);
  return Math.max(...WAYS_IN.map((w) => Math.exp(-Math.max(0, w.lit + past(w, u, v)) / w.room.lights)));
}

// Metres in past the nearest way in a spot of the world is: 0 or less anywhere outside, the mouth
// and the tops of the ways out among it.
export function minesDepth({ x, y, z }: Vec3): number {
  const [u, v] = onMinesPlan(x, z);
  const [i, j] = [Math.floor((u - MINES_GRID.u) / MINES_CELL), Math.floor((v - MINES_GRID.v) / MINES_CELL)];
  if (i < 0 || j < 0 || i >= cols || j >= rows) return 0;
  const near = cornersRound(u, v);
  if (y > Math.max(...near.map((r) => r.upper.roof)) || y > Math.max(...near.map((r) => r.hill))) return 0;
  if (y < UNDER_MOUTH) return DEEP_IN;
  if (inDaylight(u, v)) return 0;
  return Math.min(DEEP_IN, ...WAYS_IN.map((w) => Math.max(1e-3, past(w, u, v))));
}
const UNDER_MOUTH = -8; // metres: under the mouth's floor and over the Deep's roof
const DEEP_IN = 40; // what's further in than any way in is told apart by

// Each way in's opening on the plan: its corners in order round it, and the way out of it.
type PlanSpot = readonly [u: number, y: number, v: number];
export const MINES_WAYS_IN = WAYS_IN.map(({ at: [u, v, height], out: [du, dv], room }) => {
  const half = room.half + 2 * MINES_CELL;
  const [low, high] = [height - 1, height + room.high + MINES_CELL];
  const corner = (side: number, y: number): PlanSpot => [u - dv * half * side, y, v + du * half * side];
  const corners = [corner(-1, low), corner(1, low), corner(1, high), corner(-1, high)] as const;
  return { corners, out: [du, 0, dv] as const };
});
function openingOf({ corners, out: [du, , dv] }: (typeof MINES_WAYS_IN)[number]): Opening {
  const [a, b] = [atMines(0, 0), atMines(du, dv)];
  const set = ([u, y, v]: PlanSpot): Vec3 => ({ ...atMines(u, v), y });
  return {
    corners: [set(corners[0]), set(corners[1]), set(corners[2]), set(corners[3])],
    out: { x: b.x - a.x, y: 0, z: b.z - a.z },
  };
}

// The inside as an interior (sim/interiors.ts): dark enough that nothing of it shows from more than
// `sight` metres off, and wanted from far enough that it's there before a kart is.
export const MINES_INSIDE = 'yaml-mines';
export const YAML_MINES_INTERIORS: InteriorBuilding = {
  ...centre,
  r: Math.hypot(ACROSS, BACK) / 2,
  bottom: DEEP.floor,
  top: HILL_HEIGHT,
  holds: (at) => minesDepth(at) > 0,
  sight: 60,
  near: 160,
  interiors: [{ id: MINES_INSIDE, openings: MINES_WAYS_IN.map(openingOf), shows: [] }],
};

// --- What grows in it --------------------------------------------------------------------------

// Rock grown down from the roofs and up from the floors by the walls, longer the deeper in it is:
// `long` metres from its foot, sunk in the rock, down where that's negative. The client draws each
// as a cone of flat facets in the rock's own mesh; those off a floor are solid (below), and nothing that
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
// The floor of the main hall that nothing grows up from: what's furnished (yamlMinesFurniture.ts).
const FURNISHED = { u: [51.5, 84], v: [19.4, 37] } as const;

const ROCKS = ROCK.map((rock) => surfaceOf(rock));
// Whether a spot is in the rock rather than in the air of a room.
function inRock(u: number, y: number, v: number): boolean {
  const [across, up, back] = [u - MINES_GRID.u - ACROSS / 2, y - MINES_HOLLOW.floor, v - MINES_GRID.v - BACK / 2];
  return ROCKS.some(({ top, under }) => up <= top(across, back) && up >= (under?.(across, back) ?? 0));
}
// The height a spike hung from a roof has its foot at, for the rock to be all round it: none where
// that's more of it in the rock than out, or there's no rock there, one level being open to the other.
function hungFrom(u: number, roof: number, v: number, long: number, radius: number): number | null {
  const r = radius + 0.2; // the rock's drawn a little off where it is
  const round = Array.from({ length: 8 }, (_, k) => (Math.PI * k) / 4);
  for (let y = roof + FOOT; y <= roof + FOOT + long; y += 0.1)
    if (round.every((a) => inRock(u + r * Math.cos(a), y, v + r * Math.sin(a)))) return y;
  return null;
}

function spikes(rooms: Room[], ways: readonly { line: Way; half: number }[], upper: boolean): Spike[] {
  const grown: Spike[] = [];
  const dice = createRng(hashSeed(upper ? 'yaml-mines' : 'yaml-mines-deep'));
  for (let gu = MINES_GRID.u; gu < MINES_GRID.u + ACROSS; gu += APART)
    for (let gv = MINES_GRID.v; gv < MINES_GRID.v + BACK; gv += APART) {
      const [du, dv, hangs, length, grows, height] = Array.from({ length: 6 }, () => dice());
      const [u, v] = [gu + APART * du, gv + APART * dv];
      if (v < ARCH_DEEP || !cornersRound(u, v).some((rock) => open(upper ? rock.upper : rock.lower))) continue;
      const { floor, roof, in: inside } = levelAt(rooms, u, v);
      if (roof - floor < 2 || inside < 0.4 || hillTop(u, v) < roof + 2 * FOOT) continue;
      const deep = clamp(-floor / -DEEP.floor, 0.12, 1);
      const thick = 0.5 + 0.5 * lumps(u, v, 9, true); // they grow in clumps
      if (hangs < 0.25 + 0.6 * thick) {
        const long = Math.min(roof - floor - HEADROOM, (0.5 + 4.2 * length ** 2.2) * (0.6 + 0.7 * thick));
        const radius = 0.14 + 0.13 * long;
        const y = long > 0.4 ? hungFrom(u, roof, v, long, radius) : null;
        if (y !== null) grown.push({ u, v, y, long: roof - long - y, radius, upper });
      }
      const onWalk = v > WALK.from - 1.5 && u > 44 && u < 94;
      const furnished = upper && within(FURNISHED.u, u) && within(FURNISHED.v, v);
      const clear = !onWalk && !furnished && ways.every(({ line, half }) => beside(line, u, v).off > half + OFF_WAY);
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

// A spike's shape, as rings round it from its foot to its tip, each `up` of the way there with its
// middle a little askew of the last's.
interface Ring {
  up: number;
  u: number;
  v: number;
  radius: number;
}
export function ringsOf({ u, v, radius }: Spike): Ring[] {
  const askew = (k: number) => 0.3 * radius * Math.sin(9.1 * u + 5.3 * v + 2.4 * k);
  return [
    { up: 0, u, v, radius },
    { up: 0.34, u: u + askew(1), v: v + askew(8), radius: 0.5 * radius },
    { up: 1, u: u + askew(2), v: v + askew(9), radius: 0 },
  ];
}

// Crystals of the minerals, which light the cave, in clusters off its floors, its walls and its roofs:
// `size` metres to the longest, growing `out` of the rock. Each is a prism to a point, `long` metres
// from its foot along `way` (crystalsOf).
type Along = readonly [du: number, dy: number, dv: number];
export interface Crystal {
  u: number;
  v: number;
  y: number;
  long: number;
  radius: number;
  way: Along;
}
export interface Cluster {
  u: number;
  v: number;
  y: number;
  size: number;
  out: Along;
  many: number;
}
const SPLAY = 0.62; // how far the outermost of a cluster lean, of how far they rise
const [BELOW, ABOVE]: Along[] = [
  [0, -1, 0],
  [0, 1, 0],
];
const WITHIN = 20; // metres from where it's looked at from that the rock is
// Each on whatever rock is `toward` from a spot so far over the floor.
type Grown = [u: number, over: number, v: number, toward: Along, size: number, many: number];
const CLUSTERS: Grown[] = [
  // The hall: its corners, its roof, and high up its walls all round.
  [47.5, 1, 24.5, BELOW, 3.4, 7],
  [91.2, 1, 36.4, BELOW, 3.4, 8],
  [47.4, 1, 41.4, BELOW, 1.8, 5],
  [88.6, 1, 21, BELOW, 2.2, 6],
  [68, 9, 29, ABOVE, 6, 11],
  [55.5, 9, 25.5, ABOVE, 3, 7],
  [82, 9, 33, ABOVE, 3.6, 8],
  [84, 7, 29, [1, 0.12, 0], 4, 9],
  [54, 8, 31, [-1, 0.15, 0.1], 3.4, 8],
  [61, 6, 30, [-0.15, 0.22, -1], 3.2, 8],
  [79, 5, 29, [0.2, 0.12, -1], 2.6, 7],
  [66, 9, 33, [0.1, 0.15, 1], 2.8, 7],
  // The throat, round its bend.
  [11.8, 1, 20.5, BELOW, 2.6, 6],
  [26, 1, 36.6, BELOW, 2.2, 6],
  [41, 1, 27.5, BELOW, 1.6, 5],
  [17.5, 3, 27, ABOVE, 2.4, 7],
  [33, 3, 31.5, ABOVE, 2.2, 6],
];
const DEEP_CLUSTERS: Grown[] = [
  [44.8, 1, 10.5, BELOW, 4.4, 9],
  [66.5, 1, 13.6, BELOW, 2.2, 6],
  [49.6, 1, 3.8, BELOW, 2.6, 6],
  [58, 6, 8, ABOVE, 4.6, 9],
  [101.6, 1, 12.4, BELOW, 1.8, 5],
  [63, 4.5, 8, [0.1, 0.15, -1], 2.8, 7],
  [54, 5, 9, [-0.1, 0.2, 1], 2.4, 7],
];
// Where the rock is `way` from a spot.
function rockFrom([u, y, v]: Along, way: Along): Along {
  const local = [u - MINES_GRID.u - ACROSS / 2, y - MINES_HOLLOW.floor, v - MINES_GRID.v - BACK / 2] as const;
  const off = Math.min(...ROCK.map((rock) => entersTerrain(rock, local, way, 0, WITHIN)?.t ?? WITHIN));
  return [u + off * way[0], y + off * way[1], v + off * way[2]];
}
function cluster(rooms: Room[], [fromU, over, fromV, toward, size, many]: Grown): Cluster {
  const far = Math.hypot(...toward);
  const way: Along = [toward[0] / far, toward[1] / far, toward[2] / far];
  const [u, y, v] = rockFrom([fromU, levelAt(rooms, fromU, fromV).floor + over, fromV], way);
  return { u, y, v, size, out: [-way[0], -way[1], -way[2]], many };
}
export const MINES_CRYSTALS: Cluster[] = [
  ...CLUSTERS.map((spec) => cluster(UPPER, spec)),
  ...DEEP_CLUSTERS.map((spec) => cluster(LOWER, spec)),
];
export function crystalsOf({ u, y, v, size, out, many }: Cluster): Crystal[] {
  const dice = createRng(hashSeed(`yaml-mines-crystals-${u.toFixed(1)}`));
  // Two ways across the rock there, square to each other.
  const level = Math.hypot(out[0], out[2]);
  const p: Along = level === 0 ? [1, 0, 0] : [-out[2] / level, 0, out[0] / level];
  const q: Along = level === 0 ? [0, 0, 1] : [(-out[1] * out[0]) / level, level, (-out[1] * out[2]) / level];
  return Array.from({ length: many }, (_, k): Crystal => {
    const aside = Math.sqrt(k / many); // the longest in the middle
    const turn = 2.4 * k + dice();
    const long = size * (1 - 0.62 * aside) * (0.85 + 0.3 * dice());
    const [a, b] = [Math.cos(turn) * aside, Math.sin(turn) * aside];
    // Each a little way into the rock, wherever that is from out over its foot.
    const over = ([u, y, v] as const).map((at, n) => at + size * (0.22 * (a * p[n] + b * q[n]) + 0.3 * out[n]));
    const foot = rockFrom([over[0], over[1], over[2]], [-out[0], -out[1], -out[2]]);
    const lean = Math.hypot(1, SPLAY * aside);
    const [du, dy, dv] = out.map((o, n) => (o + SPLAY * (a * p[n] + b * q[n])) / lean);
    return {
      ...{ u: foot[0] - 0.12 * long * out[0], y: foot[1] - 0.12 * long * out[1], v: foot[2] - 0.12 * long * out[2] },
      ...{ long, radius: 0.07 * long + 0.06, way: [du, dy, dv] },
    };
  });
}

// What of a spike or a crystal off a floor is bumped into: blocks one on another up the middle of it,
// each as wide as it is at the block's foot, so the smallest look's eyes stay out of it, and too tall
// to be a stair up it.
const BLOCK = 0.8; // metres
const BLUNT = 0.9; // of the way up it that they go
const SQUARED = 0.85; // of its radius that a block reaches to each side
// Those of one from `from` to `to`, metres over the island's floor, that at any height between is so
// wide about a spot.
function blocksUp(from: number, to: number, at: (y: number) => Omit<Ring, 'up'>): Box[] {
  const many = Math.max(1, Math.round((to - from) / BLOCK));
  const h = (to - from) / many;
  return Array.from({ length: many }, (_, k) => {
    const y = from + k * h;
    const { u, v, radius } = at(y);
    const w = 2 * SQUARED * radius;
    return { kind: 'box', ...atMines(u, v), y, w, d: w, h, yaw: MINES_YAW + u, hidden: true };
  });
}
const growths: Structure[] = [
  ...MINES_SPIKES.filter(({ long }) => long > 0).flatMap((spike) => {
    const [foot, waist, tip] = ringsOf(spike);
    return blocksUp(spike.y + FOOT, spike.y + BLUNT * spike.long, (y) => {
      const up = (y - spike.y) / spike.long;
      const [a, b] = up < waist.up ? [foot, waist] : [waist, tip];
      const t = (up - a.up) / (b.up - a.up);
      return { u: mix(a.u, b.u, t), v: mix(a.v, b.v, t), radius: mix(a.radius, b.radius, t) };
    });
  }),
  ...MINES_CRYSTALS.filter(({ out }) => out[1] === 1).flatMap((cluster) =>
    crystalsOf(cluster).flatMap(({ u, v, y, long, radius, way: [du, dy, dv] }) =>
      blocksUp(y, y + BLUNT * long * dy, (at) => {
        const along = (at - y) / dy;
        return { u: u + along * du, v: v + along * dv, radius };
      }),
    ),
  ),
];

// Signposts to the way down: one across from the mouth's middle arch, one where the west way out turns
// off. `turn` is the way it's turned from facing out of the mouth, in radians as a yaw is, and `points`
// which way its board does to someone reading it, right or left.
interface Signpost {
  u: number;
  v: number;
  y: number;
  turn: number;
  points: 1 | -1;
}
export const MINES_SIGNPOSTS: Signpost[] = [
  { u: 52, v: 12.2, y: -1.5, turn: -0.12, points: -1 },
  { u: 14.4, v: 18, y: -3.2, turn: -1.15, points: 1 },
];
// Its post, and its board, whose middle is `y` up it.
export const SIGNPOST = { post: { w: 0.18, h: 2.25 }, board: { w: 1.9, h: 0.6, d: 0.1, y: 1.8 } } as const;
export const postOf = ({ u, v, y }: Signpost): PlanBox => {
  const { w, h } = SIGNPOST.post;
  return { u: [u - w / 2, u + w / 2], v: [v - w / 2, v + w / 2], y: [y - 0.3, y + h] };
};
const signposts = MINES_SIGNPOSTS.flatMap((sign): Box[] => {
  const { y, ...board } = SIGNPOST.board;
  const there = { ...atMines(sign.u, sign.v), y: sign.y + y - board.h / 2, yaw: MINES_YAW + sign.turn };
  return [
    { ...planBlock(postOf(sign)), hidden: true },
    { kind: 'box', ...there, ...board, hidden: true },
  ];
});

// --- What's built in it ------------------------------------------------------------------------

const POST = 0.7; // metres through each timber of the mouth's
const timber = (u: Span, v: Span, y: Span): Box => planBlock({ u, v, y }, 'wood');

const PROPS = [
  { line: throat, half: 4.2, high: 5.4, spots: [9, 18, 27, 36, 45] },
  { line: westWay, half: 2.1, high: 3.6, spots: [8, 14.5, 21] },
  { line: eastWay, half: 2.1, high: 3.6, spots: [3, 11, 18.5] },
  { line: wayDown, half: 2.8, high: 4.4, spots: [14, 23, 34] },
];

// The dressed stone round each arch of the mouth: a jamb down each side and a lintel over them,
// standing out before the cliff. The client draws it (client render/mines/), and the lights along it.
const STONE_V: Span = [-0.5, 2.4];
export const MINES_STONE: PlanBox[] = ARCHES.flatMap(({ from, to, high }) => [
  { u: [from - STONE, from], y: [-1, high], v: STONE_V },
  { u: [to, to + STONE], y: [-1, high], v: STONE_V },
  { u: [from - STONE - 0.3, to + STONE + 0.3], y: [high, high + STONE], v: [STONE_V[0] - 0.2, STONE_V[1]] },
]);
export const MINES_ARCHES: Structure[] = MINES_STONE.map((stone) => ({ ...planBlock(stone), hidden: true }));
// In under it, two posts with the beam across them and a block under each end of that.
const portals = ARCHES.flatMap(({ from, to, high }) => [
  timber([from, from + POST], [0.3, 0.3 + POST], [-1, high - POST]),
  timber([to - POST, to], [0.3, 0.3 + POST], [-1, high - POST]),
  timber([from, to], [0.2, 0.4 + POST], [high - POST, high]),
  timber([from + POST, from + 3 * POST], [0.35, 0.25 + POST], [high - 2 * POST, high - POST]),
  timber([to - 3 * POST, to - POST], [0.35, 0.25 + POST], [high - 2 * POST, high - POST]),
]);
// A lantern under the middle of each beam, and two under the widest: where its top hangs from, on the plan.
export const MINES_LANTERNS: { u: number; v: number; y: number; inside: boolean }[] = [
  ...ARCHES.flatMap(({ from, to, high }, k) =>
    (k === 1 ? [0.3, 0.7] : [0.5]).map((t) => ({ u: mix(from, to, t), v: 0.65, y: high - POST, inside: false })),
  ),
  ...PROPS.flatMap(({ line, high, spots }) =>
    spots.map((spot) => {
      const { at } = alongWay(line, spot);
      return { u: at[0], v: at[1], y: at[2] + high, inside: isInside(at) };
    }),
  ),
];
// The board over the middle one, for its name in lights (client render/mines/lights.ts), stood on its
// lintel.
export const MINES_BOARD = {
  u: (ARCHES[1].from + ARCHES[1].to) / 2,
  y: ARCHES[1].high + STONE + 2.1,
  w: 18.4,
  h: 3.4,
  v: -0.2,
};
const [boardLeft, boardRight] = [MINES_BOARD.u - MINES_BOARD.w / 2, MINES_BOARD.u + MINES_BOARD.w / 2];
// In two planks, each too low for snow to drift down its front and bury the name.
const board = [
  ...[-MINES_BOARD.h / 2, 0].map((from) =>
    timber(
      [boardLeft, boardRight],
      [MINES_BOARD.v, 0.3],
      [MINES_BOARD.y + from, MINES_BOARD.y + from + MINES_BOARD.h / 2],
    ),
  ),
  ...[boardLeft + 1, boardRight - 1.6].map((u) =>
    timber([u, u + 0.6], [0.3, 1.8], [ARCHES[1].high + STONE - 0.1, MINES_BOARD.y + 1]),
  ),
];

// How low a post at a spot of a way goes to stand on the rock all across it, whose floor falls away
// to its sides and off its edge.
const POST_ACROSS = 0.5;
const POST_SUNK = 0.4;
function footOf(u: number, v: number, y: number): number {
  const sides = [-POST_ACROSS / 2, POST_ACROSS / 2];
  const under = sides.flatMap((du) => sides.map((dv) => rockFrom([u + du, y + 1, v + dv], BELOW)[1]));
  return Math.min(y, ...under) - POST_SUNK;
}
// Props across the ways, so many metres along each: two posts and a beam, square to it.
function props({ line, half, high, spots }: (typeof PROPS)[number]): Box[] {
  return spots.flatMap((spot) => {
    const { at, heading } = alongWay(line, spot);
    const [[u, v, y], [du, dv]] = [at, heading];
    const { yaw } = facing([u, v], [u + du, v + dv]);
    const timbered = { kind: 'box', yaw, material: 'wood', interior: isInside(at) ? MINES_INSIDE : undefined } as const;
    const posts = [half, -half].map((off): Box => {
      const [pu, pv] = [u + dv * off, v - du * off];
      const foot = footOf(pu, pv, y);
      return { ...timbered, ...atMines(pu, pv), y: foot, w: POST_ACROSS, d: POST_ACROSS, h: y + high - foot };
    });
    return [...posts, { ...timbered, ...atMines(u, v), y: y + high, w: 2 * half + 1.4, d: 0.6, h: 0.6 }];
  });
}
// Whether a spot of a way is past the way in it goes by.
function isInside([u, v, y]: Bend): boolean {
  return minesDepth({ ...atMines(u, v), y: y + 1 }) > 0;
}
// Where a way is so many metres along it, and the way it's heading there.
function alongWay(line: Way, metres: number): { at: Bend; heading: Spot } {
  const k = line.findIndex(([, , , along]) => along >= metres);
  if (k < 1) throw new Error('a way shorter than that');
  const [a, b] = [line[k - 1], line[k]];
  const length = b[3] - a[3];
  return {
    at: between(a, b, (metres - a[3]) / length),
    heading: [(b[0] - a[0]) / length, (b[1] - a[1]) / length],
  };
}
function facing(a: Spot, b: Spot): { yaw: number } {
  const [from, to] = [atMines(...a), atMines(...b)];
  return { yaw: Math.atan2(to.x - from.x, to.z - from.z) };
}

// The walk up the hall's back wall to the way out at its end: two railed flights and their landings.
const HALF_WAY = (HALL.floor + LEDGE) / 2;
const WALK_BENDS = [50, 64, 69, 83] as const; // where each flight starts and ends
const flight = (u0: number, u1: number, y: number): Box[] =>
  stairs(
    atMines(u0, (WALK.from + WALK.to) / 2),
    atMines(u1, (WALK.from + WALK.to) / 2),
    LEDGE - HALF_WAY,
    WALK.to - WALK.from,
    {
      y,
      thickness: 0.4,
      rail: 1,
      material: 'wood',
    },
  );
const landing = (u0: number, u1: number, y: number): Box[] => [
  timber([u0, u1], [WALK.from, WALK.to + 0.8], [y - 0.4, y]),
  timber([u0, u1], [WALK.from, WALK.from + 0.2], [y, y + 1]),
  ...[u0 + 0.2, u1 - 0.6].map((u) =>
    timber([u, u + 0.4], [WALK.from + 0.1, WALK.from + 0.5], [HALL.floor - 0.4, y - 0.4]),
  ),
];
const [foot, halfWay, onward, head] = WALK_BENDS;
const walk = [
  ...flight(foot, halfWay, HALL.floor),
  ...landing(halfWay, onward, HALF_WAY),
  ...flight(onward, head, HALF_WAY),
  ...landing(head, WALK.end, LEDGE),
  // Down the side of the way out, over the drop into the hall.
  timber([WALK.end - 0.2, WALK.end], [36.2, WALK.from], [LEDGE - 0.4, LEDGE + 1]),
].map((piece) => ({ ...piece, interior: MINES_INSIDE }));

export const YAML_MINES: Structure[] = [
  ...ROCK,
  ...growths,
  ...signposts,
  ...MINES_ARCHES,
  ...portals,
  ...board,
  ...PROPS.flatMap(props),
  ...walk,
];

// Where its name goes on a map: before the mouth.
export const MINES_SIGN = atMines(MOUTH.u, -10);
// Where a teleport here lands: in the mouth, just in from under its name, on the side the throat goes down from.
export const MINES_ENTRANCE: Region = { kind: 'disc', ...atMines(47, 8), r: 2.5, y: THROAT_TOP };

// Metres from a point to the cave, 0 in it, for the music (the client's PLACE_THEMES): the mouth is
// in it, and from anywhere else outside it's as far off as the nearest way in.
export function toMines(p: Vec3): number {
  if (minesDepth(p) > 0) return 0;
  const [u, v] = onMinesPlan(p.x, p.z);
  const inMouth = v >= 0 && v < MOUTH_BACK && Math.abs(u - MOUTH.u) < MOUTH.ru && p.y < MOUTH.high + EYE_HEIGHT;
  if (inMouth) return 0;
  const mouth = Math.hypot(Math.max(0, Math.abs(u - MOUTH.u) - MOUTH.ru), v);
  const tunnels = [westWay, eastWay].map((line) => line[line.length - 1]).map(([wu, wv]) => Math.hypot(u - wu, v - wv));
  return Math.hypot(Math.min(mouth, ...tunnels), Math.max(0, p.y - MOUTH.high));
}

// The mines' rooms, simply: a line on the plan with the height of its floor at each spot of it, `half`
// metres of room either side and `high` over it, those on the lower level `deep`. The maps and the
// guide's floor plans draw them from these.
export interface MinesRoom {
  line: readonly Turn[];
  half: number;
  high: number;
  deep: boolean;
}
const tunnelled = (line: Way, { half, high }: { half: number; high: number }, deep = false): MinesRoom => ({
  line: line.map(([u, v, height]) => [u, v, height]),
  half,
  high,
  deep,
});
type Chamber = { u: number; v: number; ru: number; rv: number; high: number };
const chambered = ({ u, v, ru, rv, high }: Chamber, floor: number, deep = false): MinesRoom => ({
  line: [
    [u - ru + rv, v, floor],
    [u + ru - rv, v, floor],
  ],
  half: rv,
  high,
  deep,
});
export const MINES_ROOMS = {
  down: tunnelled(wayDown, DOWN, true),
  deep: chambered(DEEP, DEEP.floor, true),
  mouth: chambered(MOUTH, THROAT_TOP),
  throat: tunnelled(throat, THROAT),
  hall: chambered(HALL, HALL.floor),
  west: tunnelled(westWay, WEST),
  east: tunnelled(eastWay, EAST),
};

// The walk up the hall's back wall the same way, its flights and their landings.
export const MINES_WALK: Pick<MinesRoom, 'line' | 'half'> = {
  line: [...WALK_BENDS, WALK.end].map((u, k) => [
    u,
    (WALK.from + WALK.to) / 2,
    [HALL.floor, HALF_WAY, LEDGE][Math.ceil(k / 2)],
  ]),
  half: (WALK.to - WALK.from) / 2,
};

// The mines from above, for the maps (content/landmarks.ts): the hill, in a circle round all of it,
// and the ground the rooms of each level in it cover.
export interface MinesMark {
  kind: 'mines';
  x: number;
  z: number;
  r: number;
  upper: Bridge[];
  deep: Bridge[];
}
const strip = ([au, av]: Spot | Turn, [bu, bv]: Spot | Turn, halfWidth: number): Bridge => {
  const [a, b] = [atMines(au, av), atMines(bu, bv)];
  return { kind: 'bridge', ax: a.x, az: a.z, bx: b.x, bz: b.z, halfWidth };
};
const strips = (deep: boolean): Bridge[] =>
  Object.values(MINES_ROOMS)
    .filter((room) => room.deep === deep)
    .flatMap(({ line, half }) => line.slice(1).map((to, k) => strip(line[k], to, half)));
export const MINES_MARK: MinesMark = {
  kind: 'mines',
  ...centre,
  r: YAML_MINES_INTERIORS.r,
  upper: [
    ...strips(false),
    ...ARCHES.map(({ from, to }) => {
      const u = (from + to) / 2;
      return { ...strip([u, -1], [u, MOUTH.v], (to - from) / 2), square: true };
    }),
  ],
  deep: strips(true),
};
