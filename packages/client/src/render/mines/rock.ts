// The YAML Mines' rock as meshes, in flat facets: every surface of it there's air against, from the
// samples the sim collides with (the shared package's content/yamlMines.ts), each moved a little about
// the surface it's on so no facet is quite like the next. It comes in two: the `outside` (the hill,
// the cave's mouth and the ends of the ways out, seen from the island) and the `inside`, everything
// past the planes across the ways in.
import type { VertexData } from '@babylonjs/core';
import {
  ARCHES,
  MINES_CELL,
  MINES_GRID,
  MINES_LANTERNS,
  MINES_ROCK,
  MINES_SPIKES,
  MINES_STONE,
  daylightIn,
  inDaylight,
  insideHill,
  minesPlane,
  ringsOf,
  type Spike,
} from '@world/shared';
import { Facets, OF, type Axis, type Facet, type Spot } from './facets';
import { furnish } from './furniture';
import { signposts } from './signposts';
import { scatter } from './scatter';

export type MinesPart = 'outside' | 'inside';

// The rock's heights at a spot of the plan, in the order it's laid from the bottom: the lower
// level's floor and roof, the upper level's, and the hill's outside.
const [LOW_FLOOR, LOW_ROOF, FLOOR, ROOF, HILL] = [0, 1, 2, 3, 4];
const HEIGHTS = MINES_ROCK.map((row) =>
  row.map(({ hill, upper, lower }) => [lower.floor, lower.roof, upper.floor, upper.roof, hill]),
);

const UNDER = 0.4; // metres the hill's foot is drawn on down under the ground
const MOVED = 0.3; // of a cell that a sample is moved by, at most
const CROWDED = 3.2; // metres between a floor and the roof over it that light gets into it all in
const BAND = 4.4; // metres up it that a facet of the cave goes, at most
const FAR_STEP = 3; // cells to each of the far hill's

// A corner of a piece of a surface: where it is on the plan and the rock's heights there.
interface Corner {
  u: number;
  v: number;
  heights: number[];
}

// Each surface: which height it's at, the one across the air from it, whether it faces up, what's over 0
// everywhere it's drawn, and whether the light of day can get to it (the upper level's).
interface Face {
  height: number;
  across: number;
  up: boolean;
  where: ((c: Corner) => number)[];
  upper: boolean;
  part: MinesPart | null; // the mesh all of it is in, or null for what the ways in cut in two
}
const over = (a: number, b: number) => (c: Corner) => c.heights[a] - c.heights[b];
// Where there's rock between the levels, and where there's none: the lower one opens into the upper.
const parted = (c: Corner) => over(FLOOR, LOW_ROOF)(c) + 1e-3;
const joined = (c: Corner) => -parted(c);
// Where the rock over the upper level comes down through what's between the two, so the lower one's roof is
// that, and where it doesn't.
const dipped = (c: Corner) => over(LOW_ROOF, ROOF)(c) - 1e-3;
const clear = (c: Corner) => -dipped(c);
const indoors = (c: Corner) => insideHill(c.u, c.v);
const outdoors = (c: Corner) => -indoors(c);
const underHill = (c: Corner) => c.heights[HILL] + UNDER;
const low = { upper: false, part: 'inside' } as const;
const FACES: Face[] = [
  { height: HILL, across: HILL, up: true, where: [over(HILL, ROOF), underHill], upper: true, part: 'outside' },
  {
    height: ROOF,
    across: FLOOR,
    up: false,
    where: [parted, over(HILL, ROOF), over(ROOF, FLOOR)],
    upper: true,
    part: null,
  },
  { height: FLOOR, across: ROOF, up: true, where: [parted, over(ROOF, FLOOR), underHill], upper: true, part: null },
  { height: LOW_ROOF, across: LOW_FLOOR, up: false, where: [parted, clear, over(LOW_ROOF, LOW_FLOOR)], ...low },
  { height: ROOF, across: LOW_FLOOR, up: false, where: [parted, dipped, over(ROOF, LOW_FLOOR)], ...low },
  { height: LOW_FLOOR, across: LOW_ROOF, up: true, where: [parted, over(LOW_ROOF, LOW_FLOOR)], ...low },
  { height: ROOF, across: LOW_FLOOR, up: false, where: [joined, over(ROOF, LOW_FLOOR)], ...low },
  { height: LOW_FLOOR, across: ROOF, up: true, where: [joined, over(ROOF, LOW_FLOOR)], ...low },
];

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const between = (a: Corner, b: Corner, t: number): Corner => ({
  u: lerp(a.u, b.u, t),
  v: lerp(a.v, b.v, t),
  heights: a.heights.map((height, k) => lerp(height, b.heights[k], t)),
});

// The part of a piece where `f`, which runs evenly across it, is over 0.
function cut(piece: Corner[], f: (c: Corner) => number): Corner[] {
  const at = piece.map(f);
  const [low, high] = [Math.min(...at), Math.max(...at)];
  if (high <= 1e-6) return [];
  if (low >= 0) return piece;
  const kept: Corner[] = [];
  piece.forEach((a, k) => {
    const n = (k + 1) % piece.length;
    if (at[k] >= 0) kept.push(a);
    if (at[k] >= 0 !== at[n] >= 0) kept.push(between(a, piece[n], at[k] / (at[k] - at[n])));
  });
  return kept.length >= 3 ? kept : [];
}

// A piece in bands from height to height, the same all through the cave, so a wall isn't one facet
// from its foot to its top and has room for more than one scribble up it (scatter.ts).
function banded(piece: Corner[], height: number): Corner[][] {
  const at = piece.map(({ heights }) => heights[height]);
  const [low, high] = [Math.floor(Math.min(...at) / BAND), Math.ceil(Math.max(...at) / BAND)];
  return Array.from({ length: Math.max(1, high - low) }, (_, k) => {
    const above = cut(piece, (c) => c.heights[height] - (low + k) * BAND);
    return cut(above, (c) => (low + k + 1) * BAND - c.heights[height]);
  }).filter((band) => band.length > 0);
}

// The way a flat piece faces, up or down.
function facing([a, b, ...rest]: readonly Spot[], up: boolean): Spot {
  const c = rest[rest.length - 1];
  const [p, q] = [b, c].map((to) => [to[0] - a[0], to[1] - a[1], to[2] - a[2]]);
  const n = [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
  const long = (Math.hypot(...n) || 1) * (n[1] > 0 === up ? 1 : -1);
  return [n[0] / long, n[1] / long, n[2] / long];
}

function flat(piece: Corner[], face: Face, ground: boolean): Facet {
  const corners = piece.map(({ u, v, heights }): Spot => [u, heights[face.height], v]);
  const gap = new Map(piece.map((c, k) => [corners[k], Math.abs(over(face.across, face.height)(c))]));
  return {
    corners,
    out: facing(corners, face.up),
    of: ground ? OF.ground : OF.rock,
    sky: (at) => (face.upper ? daylightIn(at[0], at[2]) : 0),
    open: (at) => (ground ? 1 : 0.4 + 0.6 * Math.min(1, (gap.get(at) ?? CROWDED) / CROWDED)),
  };
}

const hash = (a: number, b: number): number => {
  const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return s - Math.floor(s);
};
const { cols, rows } = MINES_GRID;
const heightsAt = (i: number, j: number) => HEIGHTS[Math.min(rows, j)][Math.min(cols, i)];
// The rock at a corner of the grid, moved off it unless it's of the cliff's front, which is square.
function cornerAt(i: number, j: number): Corner {
  const [u, v] = [MINES_GRID.u + i * MINES_CELL, MINES_GRID.v + j * MINES_CELL];
  if (i === 0 || j === 0 || i >= cols || j >= rows || (v > -MINES_CELL && v < 4 * MINES_CELL))
    return { u, v, heights: heightsAt(i, j) };
  const [du, dv] = [2 * MOVED * (hash(i, j) - 0.5), 2 * MOVED * (hash(j, i + 0.5) - 0.5)];
  // On the triangles the sim has between the samples, each cell's split from its low u's far corner.
  const [i0, j0] = [du < 0 ? i - 1 : i, dv < 0 ? j - 1 : j];
  const [tu, tv] = [i + du - i0, j + dv - j0];
  const [a, b, c, d] = [heightsAt(i0, j0), heightsAt(i0 + 1, j0), heightsAt(i0, j0 + 1), heightsAt(i0 + 1, j0 + 1)];
  const heights = a.map((at, k) =>
    tu + tv <= 1
      ? at + (b[k] - at) * tu + (c[k] - at) * tv
      : d[k] + (c[k] - d[k]) * (1 - tu) + (b[k] - d[k]) * (1 - tv),
  );
  return { u: u + du * MINES_CELL, v: v + dv * MINES_CELL, heights };
}

const AT_ONCE = 150; // facets made part of the mesh before the frame is given back

// One of the rock's meshes, as a loader's job (Loader.ts) that yields after each row of the plan.
export function* minesRock(part: MinesPart): Generator<void, VertexData> {
  const facets = new Facets();
  const rock: Facet[] = [];
  const row = (j: number) => Array.from({ length: cols + 1 }, (_, i) => cornerAt(i, j));
  let near = row(0);
  for (let j = 1; j <= rows; j++) {
    const far = row(j);
    for (let i = 0; i < cols; i++) {
      const [a, b, c, d] = [near[i], near[i + 1], far[i + 1], far[i]];
      // The hill is all outside, and the level under the mouth's all inside; the upper one is cut
      // between them at the planes across the ways in. A way's floor is the hill's ground up to its foot.
      const plane = minesPlane((a.u + c.u) / 2, (a.v + c.v) / 2);
      const out = (p: Corner) => (plane ? (p.u - plane.at[0]) * plane.out[0] + (p.v - plane.at[1]) * plane.out[1] : -1);
      const ours = part === 'outside' ? out : (p: Corner) => -out(p);
      for (const face of FACES) {
        if (face.part && face.part !== part) continue;
        for (const triangle of [
          [a, b, d],
          [c, d, b],
        ]) {
          let piece = triangle;
          for (const f of face.part ? face.where : [...face.where, ours]) if (piece.length > 0) piece = cut(piece, f);
          if (piece.length === 0) continue;
          if (part === 'inside') rock.push(...banded(piece, face.height).map((band) => flat(band, face, false)));
          else if (face.height !== FLOOR) rock.push(flat(piece, face, face.height === HILL));
          else
            for (const ground of [true, false]) {
              const half = cut(piece, ground ? outdoors : indoors);
              if (half.length > 0) rock.push(flat(half, face, ground));
            }
        }
      }
    }
    near = far;
    yield;
  }
  if (part === 'inside') yield* scatter(rock);
  for (const [k, facet] of rock.entries()) {
    if (k % AT_ONCE === 0) yield;
    facets.add(facet);
  }
  for (const [k, spike] of MINES_SPIKES.entries()) {
    if (k % 32 === 0) yield;
    if ((spike.upper && inDaylight(spike.u, spike.v)) === (part === 'outside')) grow(facets, spike);
  }
  signposts(facets, part === 'outside');
  if (part === 'inside') yield* furnish(facets);
  else for (const stone of MINES_STONE) facets.box(stone, OF.stone, 1);
  return facets.data();
}

const SIDES = 5; // to a spike of the rock

function grow(facets: Facets, spike: Spike): void {
  const { u, v, y, long, upper } = spike;
  const rings = ringsOf(spike);
  const at = (ring: number, k: number): Spot => {
    const { up, radius, ...middle } = rings[ring];
    const a = u + (2 * Math.PI * (k + 0.5 * ring)) / SIDES;
    return [middle.u + radius * Math.cos(a), y + long * up, middle.v + radius * Math.sin(a)];
  };
  const sky = upper ? daylightIn(u, v) : 0;
  // Out from its middle, whichever way round its corners go.
  const side = (corners: Spot[]): void => {
    const n = facing(corners, true);
    const outward = (corners[0][0] - u) * n[0] + (corners[0][2] - v) * n[2] >= 0 ? 1 : -1;
    const out: Spot = [n[0] * outward, n[1] * outward, n[2] * outward];
    facets.add({
      corners,
      out,
      facing: (spot) => (spot[1] === y ? [0, Math.sign(long), 0] : out), // at its foot, as the rock it grows from
      of: OF.rock,
      sky: () => sky,
    });
  };
  for (let k = 0; k < SIDES; k++) {
    side([at(0, k), at(0, k + 1), at(1, k)]);
    side([at(1, k), at(0, k + 1), at(1, k + 1)]);
    side([at(1, k), at(1, k + 1), at(2, 0)]);
  }
}

// The lanterns of a part, each on its hook.
export function lanterns(part: MinesPart): VertexData {
  const facets = new Facets();
  for (const { u, v, y, inside } of MINES_LANTERNS) {
    if (inside !== (part === 'inside')) continue;
    const hung = (axis: Axis, way: number) => axis === 1 && way > 0;
    facets.box({ u: [u - 0.04, u + 0.04], y: [y - 0.45, y], v: [v - 0.04, v + 0.04] }, OF.stone, 0, hung);
    facets.box({ u: [u - 0.22, u + 0.22], y: [y - 1.05, y - 0.45], v: [v - 0.22, v + 0.22] }, OF.lantern, 0);
  }
  return facets.data();
}

// The hill's outside alone, at a few cells to each of its own, a row at a time.
export function* hillFacets(): Generator<Facet[]> {
  const [hill] = FACES;
  const at = (i: number, j: number): Corner => ({
    u: MINES_GRID.u + Math.min(cols, i) * MINES_CELL,
    v: MINES_GRID.v + Math.min(rows, j) * MINES_CELL,
    heights: heightsAt(i, j),
  });
  for (let j = 0; j < rows; j += FAR_STEP) {
    const laid: Facet[] = [];
    for (let i = 0; i < cols; i += FAR_STEP) {
      const [a, b, c, d] = [at(i, j), at(i + FAR_STEP, j), at(i + FAR_STEP, j + FAR_STEP), at(i, j + FAR_STEP)];
      for (const triangle of [
        [a, b, d],
        [c, d, b],
      ]) {
        const piece = cut(triangle, underHill);
        if (piece.length > 0) laid.push(flat(piece, hill, true));
      }
    }
    yield laid;
  }
}

// The hill from afar, its arches dark.
export function* farHill(): Generator<void, VertexData> {
  const facets = new Facets();
  for (const laid of hillFacets()) {
    for (const facet of laid) facets.add(facet);
    yield;
  }
  for (const { from, to, high } of ARCHES)
    facets.box({ u: [from, to], y: [0, high], v: [-0.4, 0] }, OF.rock, 0, (axis, way) => axis !== 2 || way > 0);
  for (const stone of MINES_STONE) facets.box(stone, OF.stone, 1);
  return facets.data();
}
