// The YAML Mines: a cave in a hill on the north island, its mouth open to the roads. From the mouth
// a throat goes down round a bend into the main hall, a tunnel climbs back out of each side of the
// hill, and a way down out of the hall doubles back under the mouth to the Deep.
//
// It's rock worked out from a plan (atMines: u along the hill's flat front, v back into it): the
// hill's outside, and two levels of rooms in it, each room a floor and a roof that curve together
// into its walls. The sim is given that as three hidden terrains on one grid, the rock under both
// levels, the rock between them and the rock over them, and the client draws the same triangles
// (client render/mines/).
import { latticeNoise, type Shift } from '../sim/lattice';
import { MINES_HOLLOW, MINES_YAW, atMines } from '../sim/outline';
import type { Structure, Terrain } from '../sim/structures';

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
// Metres a spot is off a way, and its height where it's nearest.
function beside(line: Way, u: number, v: number): { off: number; height: number } {
  let best = { off: Infinity, height: 0 };
  for (let k = 1; k < line.length; k++) {
    const [au, av, from] = line[k - 1];
    const [bu, bv, to] = line[k];
    const { off, at } = segment([u, v], [au, av], [bu, bv]);
    if (off < best.off) best = { off, height: mix(from, to, at) };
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
  tunnel(throat, 4.5, 6.5),
  chamber([HALL.u, HALL.v], HALL.ru, HALL.rv, hallFloor, HALL.high),
  tunnel(westWay, 2.6, 4),
  tunnel(eastWay, 2.8, 4.5),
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

export const YAML_MINES: Structure[] = [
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
