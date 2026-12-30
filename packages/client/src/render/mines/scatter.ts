// Where the scribbles are (scribbles.ts): dealt over the YAML Mines' walls, each on whatever rock is
// flat enough to have all of it, clear of what grows there and of each other, the same for everyone.
import {
  MINES_CELL,
  MINES_CRYSTALS,
  MINES_GRID,
  MINES_ROCK,
  MINES_SPIKES,
  createRng,
  shuffled,
  type Rng,
} from '@world/shared';
import { OF, type Facet, type Spot } from './facets';
import { filed } from './nearby';
import { PIGMENTS, SCRIBBLES, type Scribble } from './scribbles';

const MANY = 180;
const SPOTS = 6000; // tried for them, at most
const DEALT = 5; // of them tried at each spot, those seen least so far
const PIXEL = [0.01, 0.0155]; // metres to each of a scribble's, from one to another
const ASKEW = 0.12; // radians it's turned by, at most
const LOW = 0.5; // metres over the floor that its middle is at least
const HIGH = [2.5, 9]; // where there begin to be fewer of them, and where there are none
const UPRIGHT = 0.6; // how much its wall may face up or down
const FLAT = 0.74; // how much of the way it faces, everything it's on does
const DEEP = 0.6; // metres out from its own plane that rock may be
const CLEAR = 1; // metres from whatever grows there that its middle is
const APART = 24; // metres between two alike
const NEAR = 8; // metres from its middle that all it could be on has a corner within

const dot = (a: Spot, b: Spot): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const less = (a: Spot, b: Spot): Spot => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const long = (a: Spot): number => Math.hypot(...a);
// A spot some way along each of two ways from another.
const from = (at: Spot, a: number, one: Spot, b: number, other: Spot): Spot => [
  at[0] + a * one[0] + b * other[0],
  at[1] + a * one[1] + b * other[1],
  at[2] + a * one[2] + b * other[2],
];

// From 0 to 1 in so many steps.
const steps = (many: number): number[] => Array.from({ length: many + 1 }, (_, k) => k / many);

type Pixel = readonly [x: number, y: number];
// Whether a flat shape, its corners in order either way round, takes in a pixel.
function takesIn(shape: readonly Pixel[], [x, y]: Pixel): boolean {
  const ways = shape.map(([ax, ay], k) => {
    const [bx, by] = shape[(k + 1) % shape.length];
    return (bx - ax) * (y - ay) - (by - ay) * (x - ax);
  });
  return ways.every((way) => way >= -1e-6) || ways.every((way) => way <= 1e-6);
}

// A scribble with its middle at a spot of a wall that faces `out`: where any spot is on it, in its
// pixels.
function hung({ w, h }: Scribble, middle: Spot, out: Spot, dice: Rng): (spot: Spot) => Pixel {
  const pixel = PIXEL[0] + (PIXEL[1] - PIXEL[0]) * dice();
  const turn = ASKEW * (2 * dice() - 1);
  const level = Math.hypot(out[0], out[2]);
  const right: Spot = [-out[2] / level, 0, out[0] / level];
  const up: Spot = [(-out[1] * out[0]) / level, level, (-out[1] * out[2]) / level];
  const across = from([0, 0, 0], Math.cos(turn), right, Math.sin(turn), up);
  const down = from([0, 0, 0], Math.sin(turn), right, -Math.cos(turn), up);
  return (spot) => {
    const off = less(spot, middle);
    return [dot(off, across) / pixel + w / 2, dot(off, down) / pixel + h / 2];
  };
}

// The height of the floor of the room a spot of a wall is in.
function floorBy([u, y, v]: Spot): number {
  const { upper, lower } = MINES_ROCK[Math.round((v - MINES_GRID.v) / MINES_CELL)][Math.round((u - MINES_GRID.u) / MINES_CELL)]; // prettier-ignore
  return upper.floor <= y ? upper.floor : lower.floor;
}

const spikesNear = filed(MINES_SPIKES, ({ u, v, radius }) => ({ u, v, reach: CLEAR + radius }));
const crystalsNear = filed(MINES_CRYSTALS, ({ u, v, size }) => ({ u, v, reach: CLEAR + 0.5 * size }));

// Whether a spike or a cluster of crystals is in the way of a scribble with its middle at a spot of a wall.
function grownBy([u, y, v]: Spot): boolean {
  const spiked = spikesNear(u, v).some((spike) => {
    const [low, high] = [Math.min(spike.y, spike.y + spike.long), Math.max(spike.y, spike.y + spike.long)];
    return Math.hypot(spike.u - u, Math.max(low - y, 0, y - high), spike.v - v) < CLEAR + spike.radius;
  });
  return spiked || crystalsNear(u, v).some((c) => Math.hypot(c.u - u, c.y - y, c.v - v) < CLEAR + 0.5 * c.size);
}

// The first of some numbers, each no less than the last, that's as much as another.
function firstUpTo(numbers: readonly number[], other: number): number {
  let [low, high] = [0, numbers.length - 1];
  while (low < high) {
    const middle = (low + high) >> 1;
    if (numbers[middle] >= other) high = middle;
    else low = middle + 1;
  }
  return low;
}

// Somewhere on the rock, anywhere on it as likely as anywhere else.
function anywhere(facets: readonly Facet[], dice: Rng): () => [Facet, Spot] {
  let all = 0;
  const upTo = facets.map(({ corners }) => {
    const [a, ...rest] = corners;
    for (let k = 1; k < rest.length; k++) {
      const [p, q] = [less(rest[k - 1], a), less(rest[k], a)];
      all += Math.sqrt(Math.max(0, dot(p, p) * dot(q, q) - dot(p, q) ** 2)) / 2;
    }
    return all;
  });
  return () => {
    const at = dice() * all;
    const facet = facets[firstUpTo(upTo, at)];
    const shares = facet.corners.map(() => -Math.log(1 - dice()));
    const sum = shares.reduce((a, b) => a + b);
    const mean = (axis: 0 | 1 | 2) => facet.corners.reduce((total, c, k) => total + (c[axis] * shares[k]) / sum, 0);
    return [facet, [mean(0), mean(1), mean(2)]];
  };
}

// The scribbles laid on the rock they're on, as a loader's job (Loader.ts) that yields as it goes.
export function* scatter(rock: readonly Facet[]): Generator<void, void> {
  const dice = createRng(11);
  const walls = rock.filter(({ of, out }) => of === OF.rock && Math.abs(out[1]) < UPRIGHT);
  const next = anywhere(walls, dice);
  const wallsNear = filed(walls, ({ corners: [[u, , v]] }) => ({ u, v, reach: NEAR }));
  let queue = shuffled([...SCRIBBLES.keys()], dice);
  const seen = SCRIBBLES.map((): Spot[] => []);
  for (let spot = 0, many = 0; spot < SPOTS && many < MANY; spot++) {
    if (spot % 3 === 0) yield;
    const [wall, middle] = next();
    const over = middle[1] - floorBy(middle);
    if (over < LOW || dice() < (over - HIGH[0]) / (HIGH[1] - HIGH[0])) continue;
    if (grownBy(middle)) continue;
    const near = wallsNear(middle[0], middle[2]).filter(
      ({ corners, out }) => dot(out, wall.out) > 0.2 && long(less(corners[0], middle)) < NEAR,
    );
    for (const which of queue.slice(0, DEALT)) {
      const scribble = SCRIBBLES[which];
      if (seen[which].some((other) => long(less(other, middle)) < APART)) continue;
      const on = hung(scribble, middle, wall.out, dice);
      const under = near.filter(({ corners }) => {
        const pixels = corners.map(on);
        const beside = (axis: 0 | 1, size: number) =>
          pixels.every((pixel) => pixel[axis] <= 0) || pixels.every((pixel) => pixel[axis] >= size);
        if (beside(0, scribble.w) || beside(1, scribble.h)) return false;
        return corners.some((corner) => Math.abs(dot(less(corner, middle), wall.out)) < DEEP);
      });
      if (under.some(({ of }) => of !== OF.rock)) continue;
      const flat = under.filter(({ out }) => dot(out, wall.out) > FLAT).map(({ corners }) => corners.map(on));
      const lies = (x: number, y: number) => flat.some((shape) => takesIn(shape, [x * scribble.w, y * scribble.h]));
      if (!steps(4).every((x) => steps(2).every((y) => lies(x, y)))) continue;
      for (const facet of under) {
        facet.of = OF.scribbled + which + SCRIBBLES.length * PIGMENTS.indexOf(scribble.pigment);
        facet.drawn = on;
      }
      seen[which].push(middle);
      queue = [...queue.filter((other) => other !== which), which];
      many++;
      break;
    }
  }
}
