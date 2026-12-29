// The YAML Mines' rock as meshes: every surface of it there's air against, cut from the same
// triangles the sim collides with (the shared package's content/yamlMines.ts), so what's drawn is
// what's bumped into. It comes in two: the `outside` (the hill, the cave's mouth and the ends of
// the ways out, seen from the island) and the `inside`, everything past the planes across the ways
// in.
import { VertexData } from '@babylonjs/core';
import {
  MINES_CELL,
  MINES_GRID,
  MINES_ROCK,
  MINES_SPIKES,
  MINES_YAW,
  atMines,
  daylightIn,
  insideHill,
  minesPlane,
  type Spike,
} from '@world/shared';

export type MinesPart = 'outside' | 'inside';

// The rock's heights at a spot of the plan, in the order it's laid from the bottom: the lower
// level's floor and roof, the upper level's, and the hill's outside.
const [LOW_FLOOR, LOW_ROOF, FLOOR, ROOF, HILL] = [0, 1, 2, 3, 4];
const HEIGHTS = MINES_ROCK.map((row) =>
  row.map(({ hill, upper, lower }) => [lower.floor, lower.roof, upper.floor, upper.roof, hill]),
);

const UNDER = 0.4; // metres the hill's foot is drawn on down under the ground
const TURF = 5; // metres in from the hill's foot that the ground outside gives way to bare rock over

// A corner of a piece of a surface: where it is on the plan, the rock's heights there and how each
// rises along u and v.
interface Corner {
  u: number;
  v: number;
  heights: number[];
  rises: number[];
  node: number; // the sample it is, or -1 for one cut between samples
}

// Each surface: which height it's at, whether it faces up, what's over 0 everywhere it's
// drawn, and whether the light of day can get to it (the upper level's).
interface Face {
  height: number;
  up: boolean;
  where: ((c: Corner) => number)[];
  upper: boolean;
  part: MinesPart | null; // the mesh all of it is in, or null for what the ways in cut in two
}
const over = (a: number, b: number) => (c: Corner) => c.heights[a] - c.heights[b];
// Where there's rock between the levels, and where there's none: the lower one opens into the upper.
const parted = (c: Corner) => over(FLOOR, LOW_ROOF)(c) + 1e-3;
const joined = (c: Corner) => -parted(c);
const underHill = (c: Corner) => c.heights[HILL] + UNDER;
const FACES: Face[] = [
  { height: HILL, up: true, where: [over(HILL, ROOF), underHill], upper: true, part: 'outside' },
  { height: ROOF, up: false, where: [parted, over(HILL, ROOF), over(ROOF, FLOOR)], upper: true, part: null },
  { height: FLOOR, up: true, where: [parted, over(ROOF, FLOOR), underHill], upper: true, part: null },
  { height: LOW_ROOF, up: false, where: [parted, over(LOW_ROOF, LOW_FLOOR)], upper: false, part: 'inside' },
  { height: LOW_FLOOR, up: true, where: [parted, over(LOW_ROOF, LOW_FLOOR)], upper: false, part: 'inside' },
  { height: ROOF, up: false, where: [joined, over(ROOF, LOW_FLOOR)], upper: false, part: 'inside' },
  { height: LOW_FLOOR, up: true, where: [joined, over(ROOF, LOW_FLOOR)], upper: false, part: 'inside' },
];

// A spike's shape: how wide it is at shares of the way to its tip, and the sides to it.
const RINGS = [
  [0, 1],
  [0.3, 0.52],
  [0.68, 0.24],
  [1, 0],
] as const;
const SIDES = 6;

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
function between(a: Corner, b: Corner, t: number): Corner {
  const mix = (p: number[], q: number[]) => p.map((v, k) => lerp(v, q[k], t));
  return {
    u: lerp(a.u, b.u, t),
    v: lerp(a.v, b.v, t),
    heights: mix(a.heights, b.heights),
    rises: mix(a.rises, b.rises),
    node: -1,
  };
}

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

// A mesh in the making, one vertex to each sample of a surface however many pieces share it.
class Mesh {
  readonly positions: number[] = [];
  readonly normals: number[] = [];
  readonly uvs: number[] = [];
  readonly indices: number[] = [];
  private readonly known = new Map<number, number>();

  add(piece: Corner[], face: Face): void {
    const [first, ...rest] = piece.map((corner) => this.vertex(corner, face));
    for (let k = 0; k + 1 < rest.length; k++) this.indices.push(first, rest[k], rest[k + 1]);
  }

  private vertex(c: Corner, face: Face): number {
    const key = 2 * (5 * c.node + face.height) + (face.upper ? 1 : 0);
    const known = c.node < 0 ? undefined : this.known.get(key);
    if (known !== undefined) return known;
    const n = this.positions.length / 3;
    if (c.node >= 0) this.known.set(key, n);
    const { x, z } = atMines(c.u, c.v);
    this.positions.push(x, c.heights[face.height], z);
    const [du, dv] = [c.rises[2 * face.height], c.rises[2 * face.height + 1]];
    const [cos, sin] = [Math.cos(MINES_YAW), Math.sin(MINES_YAW)];
    const way = (face.up ? 1 : -1) / Math.hypot(du, 1, dv);
    this.normals.push(-(du * cos + dv * sin) * way, way, (du * sin - dv * cos) * way);
    // How much of it is the cave's bare rock rather than the ground's, and how much daylight gets
    // to it (shaders.ts, HILL_SIDE).
    const rock = face.height === HILL ? 0 : face.height === FLOOR ? insideHill(c.u, c.v) / TURF : 1;
    this.uvs.push(Math.max(0, Math.min(1, rock)), face.upper ? daylightIn(c.u, c.v) : 0);
    return n;
  }

  // A spike of the rock: rings round it, each narrower than a cone's would be and a little askew.
  grow({ u, v, y, long, radius, upper }: Spike): void {
    const foot = this.positions.length / 3;
    const { x, z } = atMines(u, v);
    const sky = upper ? daylightIn(u, v) : 0;
    const askew = (k: number) => 0.25 * radius * Math.sin(9.1 * u + 5.3 * v + 2.4 * k);
    RINGS.forEach(([up, wide], ring) => {
      for (let k = 0; k < (wide > 0 ? SIDES : 1); k++) {
        const a = MINES_YAW + u + (2 * Math.PI * (k + 0.5 * ring)) / SIDES;
        const w = radius * wide * (1 + 0.18 * Math.sin(3 * a + u));
        const lean = Math.min(1, 3 * up);
        this.positions.push(
          x + w * Math.cos(a) + lean * askew(ring),
          y + long * up,
          z + w * Math.sin(a) + lean * askew(ring + 7),
        );
        const rise = Math.sign(long) * Math.min(1, radius / Math.abs(long));
        const n = Math.hypot(1, rise);
        this.normals.push(Math.cos(a) / n, rise / n, Math.sin(a) / n);
        this.uvs.push(1, sky);
      }
      if (ring === 0) return;
      const [below, here] = [foot + (ring - 1) * SIDES, foot + ring * SIDES];
      for (let k = 0; k < SIDES; k++) {
        const next = (k + 1) % SIDES;
        if (wide === 0) this.indices.push(below + k, here, below + next);
        else this.indices.push(below + k, here + k, below + next, below + next, here + k, here + next);
      }
    });
  }

  data(): VertexData {
    const { positions, normals, uvs, indices } = this;
    return Object.assign(new VertexData(), { positions, normals, uvs, indices });
  }
}

// One of the rock's meshes, as a loader's job (Loader.ts) that yields after each row of the plan:
// with a sample to every `step` of the plan's own, the sim's own triangles at 1.
export function* minesRock(part: MinesPart, step: number): Generator<void, VertexData> {
  const mesh = new Mesh();
  const [rows, cols] = [HEIGHTS.length, HEIGHTS[0].length];
  const at = (i: number, j: number) => HEIGHTS[Math.max(0, Math.min(rows - 1, j))][Math.max(0, Math.min(cols - 1, i))];
  const corner = (i: number, j: number): Corner => ({
    u: MINES_GRID.u0 + i * MINES_CELL,
    v: MINES_GRID.v0 + j * MINES_CELL,
    heights: at(i, j),
    rises: at(i, j).flatMap((_, k) => [
      (at(i + step, j)[k] - at(i - step, j)[k]) / (2 * step * MINES_CELL),
      (at(i, j + step)[k] - at(i, j - step)[k]) / (2 * step * MINES_CELL),
    ]),
    node: j * cols + i,
  });
  const row = (j: number) => Array.from({ length: Math.ceil(cols / step) }, (_, k) => corner(k * step, j));
  let near = row(0);
  for (let j = step; j < rows; j += step) {
    const far = row(j);
    for (let k = 0; k + 1 < near.length; k++) {
      const [a, b, c, d] = [near[k], near[k + 1], far[k + 1], far[k]];
      // The hill is all outside, and the level under the mouth's all inside; the upper one is cut
      // between them at the planes across the ways in.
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
          if (piece.length > 0) mesh.add(piece, face);
        }
      }
    }
    near = far;
    yield;
  }
  if (step > 1) return mesh.data();
  for (const [k, spike] of MINES_SPIKES.entries()) {
    if (k % 32 === 0) yield;
    const plane = spike.upper ? minesPlane(spike.u, spike.v) : null;
    const out = !!plane && (spike.u - plane.at[0]) * plane.out[0] + (spike.v - plane.at[1]) * plane.out[1] > 0;
    if (out === (part === 'outside')) mesh.grow(spike);
  }
  return mesh.data();
}
