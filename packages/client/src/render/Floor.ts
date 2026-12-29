// A slab of the ground as meshes, a CHUNK square at a time (sim/ground.ts): the floor's top, and
// along its edge the kerb, its face dropping to the ground past the edge with a toe at its foot,
// all in metres over the slab's own floor, so a chunk's mesh stands at its slab's height. Each
// chunk's edge is traced from the slab's distance to it, sampled on one grid for the whole world
// (CELL metres), so the chunks' meshes meet along their sides without a seam. The ground past the
// edge is one plane under everything (Environment.ts), hidden by a slab wherever its floor is.
// The floor's top leaves out where a keep stands (`KEEP_PLOTS`), under its own ground floor, and
// where the ground is dug away (`Slab.hollows`), and where the ground is uneven (the islands', content/islands.ts) it rises and falls as the sim's does.
import { VertexData } from '@babylonjs/core';
import {
  CHUNK,
  KEEP_PLOTS,
  OUTSIDE_HEIGHT,
  UNEVEN_CELL,
  fromPlots,
  hollowDistance,
  type Slab,
  type Structures,
} from '@world/shared';

// Metres between samples of the ground's edge: the length of a stretch of kerb, which on the
// tightest curve there is (a plateau of 20 m) leaves the edge a few millimetres off the circle.
const CELL = 1;
const SAMPLES = CHUNK / CELL + 1;

// The kerb along the edge: metres across, inside the edge, and up; the floor stops halfway across
// under it, so its cut edge never shows. It's only drawn: the sim's floor is flat to the edge, and
// a foot sinks its 8 cm into it unseen.
export const KERB_WIDTH = 0.5;
export const KERB_HEIGHT = 0.08;

// Metres in from a keep's outline the floor's top stops: inside a keep's wall (a metre thick)
// and under its ground floor's tiles, which reach halfway through it, so the floor runs on under
// their edge in the wall, never shows through them a few centimetres down, and meets the floor of a
// doorway, which is the floor's own, whole.
const UNDER_KEEP = 0.75;

type Point = { x: number; z: number };

// What each vertex of a chunk's mesh is part of, in its uv.y: the ground's shader draws each its
// own way (shaders.ts, `side`), and one mesh a chunk is one draw.
export const FLOOR_SIDE = 0;
export const KERB_SIDE = 2;

// Metres `slab`'s ground stands over its top at (x, z), where it's uneven.
export function riseAt(slab: Slab, structures: Structures, x: number, z: number): number {
  const { y, piece } = structures.floor(x, z);
  return piece === null ? 0 : y - slab.top;
}

// `slab`'s ground's rise per metre along x and z at (x, z), over a cell of its heights either way.
export function groundSlope(slab: Slab, structures: Structures, x: number, z: number): { x: number; z: number } {
  const y = (dx: number, dz: number) => riseAt(slab, structures, x + dx, z + dz);
  return {
    x: (y(UNEVEN_CELL, 0) - y(-UNEVEN_CELL, 0)) / (2 * UNEVEN_CELL),
    z: (y(0, UNEVEN_CELL) - y(0, -UNEVEN_CELL)) / (2 * UNEVEN_CELL),
  };
}

// Chunk (cx, cz)'s floor and kerb of `slab` as one mesh, or null where it has neither: a loader's job
// (Loader.ts), yielding after each row of samples and each row of the kerb's cells, a few hundred
// microseconds of work apiece.
export function* floorChunk(
  slab: Slab,
  structures: Structures,
  cx: number,
  cz: number,
): Generator<void, VertexData | null> {
  const x0 = cx * CHUNK;
  const z0 = cz * CHUNK;
  const edge = new Float64Array(SAMPLES * SAMPLES);
  for (let j = 0; j < SAMPLES; j++) {
    for (let i = 0; i < SAMPLES; i++) edge[j * SAMPLES + i] = slab.rim(x0 + i * CELL, z0 + j * CELL);
    yield;
  }
  // Where the floor's top is, less than 0 inside it: inside the edge by half the kerb (so it stops
  // under the kerb), and outside every keep and hollow.
  const top = edge.map((e, k) => {
    const [x, z] = [x0 + (k % SAMPLES) * CELL, z0 + Math.floor(k / SAMPLES) * CELL];
    const dug = slab.hollows.map((hollow) => -hollowDistance(x, z, hollow));
    return Math.max(e + KERB_WIDTH / 2, -(fromPlots(KEEP_PLOTS, x, z) + UNDER_KEEP), ...dug);
  });
  const uneven = unevenOf(slab, structures, x0, z0);
  yield;
  const floor = floorOf(top, uneven, x0, z0);
  yield;
  const kerb = yield* kerbOf(slab, edge, x0, z0);
  const parts = [floor, uneven.data, kerb].filter((d): d is VertexData => d !== null);
  return parts.length === 0 ? null : parts[0].merge(parts.slice(1), true);
}

// A chunk's uneven ground: its cells with a corner up off the slab's floor, and them as a mesh, each
// the two triangles the sim's terrain is there (sim/structures.ts), lit as one smooth surface. It's
// level a cell short of the floor's edge, so a cell of it is all floor.
interface Uneven {
  has(x: number, z: number): boolean; // whether (x, z) is in one of its cells
  data: VertexData | null;
}

function unevenOf(slab: Slab, structures: Structures, x0: number, z0: number): Uneven {
  const cells = CHUNK / UNEVEN_CELL;
  const at = (i: number, j: number): [number, number] => [x0 + i * UNEVEN_CELL, z0 + j * UNEVEN_CELL];
  const rises = Array.from({ length: (cells + 1) ** 2 }, (_, k) => {
    const [x, z] = at(k % (cells + 1), Math.floor(k / (cells + 1)));
    return riseAt(slab, structures, x, z);
  });
  const cornersOf = (i: number, j: number) => {
    const k = j * (cells + 1) + i;
    return [k, k + 1, k + cells + 2, k + cells + 1];
  };
  const has = new Set<number>();
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  const vertices = new Map<number, number>();
  const vertex = (k: number): number => {
    const known = vertices.get(k);
    if (known !== undefined) return known;
    const [x, z] = at(k % (cells + 1), Math.floor(k / (cells + 1)));
    const slope = groundSlope(slab, structures, x, z);
    const length = Math.hypot(slope.x, 1, slope.z);
    positions.push(x, rises[k], z);
    normals.push(-slope.x / length, 1 / length, -slope.z / length);
    vertices.set(k, vertices.size);
    return vertices.size - 1;
  };
  for (let j = 0; j < cells; j++)
    for (let i = 0; i < cells; i++) {
      const corners = cornersOf(i, j);
      if (!corners.some((k) => rises[k] > 0)) continue;
      has.add(j * cells + i);
      const [a, b, c, d] = corners.map(vertex);
      indices.push(a, b, d, b, c, d);
    }
  const cellAt = (v: number, from: number) => Math.floor((v - from) / UNEVEN_CELL);
  return {
    has: (x, z) => has.has(cellAt(z, z0) * cells + cellAt(x, x0)),
    data:
      indices.length === 0
        ? null
        : Object.assign(new VertexData(), {
            positions,
            normals,
            indices,
            uvs: Array.from({ length: vertices.size * 2 }, (_, k) => (k % 2 === 1 ? FLOOR_SIDE : 0)),
          }),
  };
}

// The floor's level top, wherever `field` is less than 0 and the ground isn't `uneven`: a quad for
// each run of cells wholly inside it along a row and the inside of each cell it crosses, as a fan.
function floorOf(field: Float64Array, uneven: Uneven, x0: number, z0: number): VertexData | null {
  const positions: number[] = [];
  const indices: number[] = [];
  const polygon = (points: Point[]) => {
    const base = positions.length / 3;
    for (const p of points) positions.push(p.x, 0, p.z);
    for (let k = 1; k + 1 < points.length; k++) indices.push(base, base + k, base + k + 1);
  };
  const at = (i: number, j: number) => field[j * SAMPLES + i];
  for (let j = 0; j < SAMPLES - 1; j++) {
    let run = -1; // the first cell of the run of whole cells along this row, if one is open
    const close = (end: number) => {
      if (run < 0) return;
      const [xa, xb] = [x0 + run * CELL, x0 + end * CELL];
      const [za, zb] = [z0 + j * CELL, z0 + (j + 1) * CELL];
      polygon([
        { x: xa, z: za },
        { x: xb, z: za },
        { x: xb, z: zb },
        { x: xa, z: zb },
      ]);
      run = -1;
    };
    for (let i = 0; i < SAMPLES - 1; i++) {
      if (uneven.has(x0 + (i + 0.5) * CELL, z0 + (j + 0.5) * CELL)) {
        close(i);
        continue;
      }
      const corners = cellCorners(i, j, x0, z0, at);
      if (corners.every((c) => c.v < 0)) {
        if (run < 0) run = i;
        continue;
      }
      close(i);
      const inside = insideOf(corners);
      if (inside.length >= 3) polygon(inside);
    }
    close(SAMPLES - 1);
  }
  if (indices.length === 0) return null;
  const normals = positions.map((_, k) => (k % 3 === 1 ? 1 : 0));
  return Object.assign(new VertexData(), {
    positions,
    indices,
    normals,
    uvs: Array.from({ length: (positions.length / 3) * 2 }, (_, k) => (k % 2 === 1 ? FLOOR_SIDE : 0)),
  });
}

// The kerb along every stretch of edge crossing the chunk's cells, each stretch on its own: at
// each end the way out square to the edge there (the ground's distance's slope), so neighbouring
// stretches, in this chunk or the next, share their ends exactly. Across it, at each end: its
// inner face (uv.x 1, drawn as the grid's rim), its top, its face down the drop, and the toe at
// its foot, KERB_WIDTH out over the ground past the edge and KERB_HEIGHT up from it.
function* kerbOf(slab: Slab, edge: Float64Array, x0: number, z0: number): Generator<void, VertexData | null> {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const ground = OUTSIDE_HEIGHT - slab.top;
  const foot = ground + KERB_HEIGHT;
  const ring = (p: Point): void => {
    const n = outward(slab, p);
    const at = (d: number): [number, number] => [p.x + n.x * d, p.z + n.z * d];
    const [ix, iz] = at(-KERB_WIDTH);
    const [tx, tz] = at(KERB_WIDTH);
    const across: [number, number, number, number][] = [
      [ix, 0, iz, 1],
      [ix, KERB_HEIGHT, iz, 1],
      [ix, KERB_HEIGHT, iz, 0],
      [p.x, KERB_HEIGHT, p.z, 0],
      [p.x, foot, p.z, 0],
      [tx, foot, tz, 0],
      [tx, ground, tz, 0],
    ];
    for (const [x, y, z, rim] of across) {
      positions.push(x, y, z);
      // The way out, level, at every vertex: what the grid down the drop is laid by (shaders.ts).
      normals.push(n.x, 0, n.z);
      uvs.push(rim, KERB_SIDE);
    }
  };
  const stretch = (a: Point, b: Point) => {
    const base = positions.length / 3;
    ring(a);
    ring(b);
    for (let k = 0; k < KERB_RING - 1; k++) {
      if (k === 1) continue; // between the rim's top and the top's own first vertex: the same point
      const [p, q] = [base + k, base + KERB_RING + k];
      indices.push(p, p + 1, q, p + 1, q + 1, q);
    }
  };
  const at = (i: number, j: number) => edge[j * SAMPLES + i];
  for (let j = 0; j < SAMPLES - 1; j++) {
    for (let i = 0; i < SAMPLES - 1; i++) {
      const crossings = crossingsOf(cellCorners(i, j, x0, z0, at));
      for (let k = 0; k + 1 < crossings.length; k += 2) stretch(crossings[k], crossings[k + 1]);
    }
    yield;
  }
  if (indices.length === 0) return null;
  return Object.assign(new VertexData(), { positions, normals, uvs, indices });
}

const KERB_RING = 7; // vertices across the kerb at each end of a stretch

interface Corner extends Point {
  v: number; // the sampled value there, negative inside
}

// A cell's corners, round it: (i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1).
function cellCorners(i: number, j: number, x0: number, z0: number, at: (i: number, j: number) => number): Corner[] {
  return [
    [i, j],
    [i + 1, j],
    [i + 1, j + 1],
    [i, j + 1],
  ].map(([ci, cj]) => ({ x: x0 + ci * CELL, z: z0 + cj * CELL, v: at(ci, cj) }));
}

// Where the value crosses zero along the side from `a` to `b`.
function crossing(a: Corner, b: Corner): Point {
  const t = a.v / (a.v - b.v);
  return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t };
}

// The part of a cell inside (value below zero): its corners inside and the crossings between them,
// in order round it.
function insideOf(corners: Corner[]): Point[] {
  const points: Point[] = [];
  for (let k = 0; k < 4; k++) {
    const a = corners[k];
    const b = corners[(k + 1) % 4];
    if (a.v < 0) points.push(a);
    if (a.v < 0 !== b.v < 0) points.push(crossing(a, b));
  }
  return points;
}

// The points where the edge crosses a cell's sides, in pairs, each pair a stretch of it.
function crossingsOf(corners: Corner[]): Point[] {
  const points: Point[] = [];
  for (let k = 0; k < 4; k++) {
    const a = corners[k];
    const b = corners[(k + 1) % 4];
    if (a.v < 0 !== b.v < 0) points.push(crossing(a, b));
  }
  return points;
}

// The way out of the floor square to its edge at `p`, a unit vector: the slope of the distance.
function outward(slab: Slab, p: Point): Point {
  const e = 0.01;
  const dx = slab.rim(p.x + e, p.z) - slab.rim(p.x - e, p.z);
  const dz = slab.rim(p.x, p.z + e) - slab.rim(p.x, p.z - e);
  const len = Math.hypot(dx, dz) || 1;
  return { x: dx / len, z: dz / len };
}
