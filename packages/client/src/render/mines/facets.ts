// Flat facets laid on the YAML Mines' plan (the shared package's content/yamlMines.ts), one after
// another into a mesh in the ground's own shader (shaders.ts, MINES): what each is of and the light
// that gets to each of its corners, and that's all there is to anything drawn of the mines.
import { VertexData } from '@babylonjs/core';
import {
  HALL,
  LAMP,
  MINES_CRYSTALS,
  MINES_FURNITURE,
  MINES_LANTERNS,
  MINES_YAW,
  TELEVISION,
  atMines,
  latticeNoise,
  type PlanBox,
} from '@world/shared';

export type Spot = readonly [u: number, y: number, v: number]; // on the plan, y over the island's floor
export type Axis = 0 | 1 | 2; // of a Spot

// What a facet is of (look.ts): the hill and its rock, what shines by itself, and what's furnished.
// Rock from `scribbled` up has a scribble on it (scatter.ts).
export const OF = {
  ground: 0,
  rock: 1,
  stone: 2,
  light: 3,
  lantern: 4,
  crystal: 5,
  code: 6,
  leds: 7,
  picture: 8,
  carpet: 9,
  cloth: 10,
  slats: 11,
  wood: 12,
  metal: 13,
  shell: 14,
  keys: 15,
  scribbled: 16,
} as const;
export type Triple = [number, number, number];

// Everything in there that lights what's round it: where its light is, its colour, and the metres it reaches.
const FLAME = 0.8; // metres down from where a lantern hangs that its light is
const AMBER: Triple = [0.95, 0.6, 0.24];
const LAMPS: { u: number; y: number; v: number; colour: Triple; reach: number }[] = [
  ...MINES_LANTERNS.map(({ u, v, y }) => ({ u, v, y: y - FLAME, colour: AMBER, reach: 13 })),
  ...MINES_CRYSTALS.map(({ u, v, y, size }) => ({
    ...{ u, v, y: y + 0.6 * size, reach: 3 + 2.2 * Math.abs(size) },
    colour: [0.14, 0.55, 0.36] as Triple,
  })),
  ...MINES_FURNITURE.flatMap(({ what, u, v, faces: [du, dv], size }) => {
    const over = ({ from, to }: { from: number; to: number }) => HALL.floor + (size * (from + to)) / 2;
    if (what === 'lamp') return [{ u, v, y: over(LAMP), colour: [1.15, 0.8, 0.42] as Triple, reach: 14 }];
    if (what !== 'television') return [];
    return [{ u: u + du, v: v + dv, y: over(TELEVISION), colour: [0.2, 0.3, 0.34] as Triple, reach: 11 }];
  }),
];
// The seams of mineral through the rock (look.ts draws them by the same rule): where a height that's
// flat from corner to corner of a grid of triangles crosses its middle, so they run straight and turn
// at an angle. The grid's metres to a side, and where in the noise its heights are.
export const SEAM = { side: 6, shift: [12, 88] } as const;
const NEAR_SEAM = 2; // metres from a seam that its light reaches

// Metres a spot is off the nearest seam in its triangle.
export function offSeam([u, y, v]: Spot): number {
  const [p, q] = [(u + 0.7 * y) / SEAM.side, (v - 0.4 * y) / SEAM.side];
  const [i, j] = [Math.floor(p), Math.floor(q)];
  const at = (di: number, dj: number) => latticeNoise(i + di, j + dj, SEAM.shift);
  const [b, c] = [at(1, 0), at(0, 1)];
  const [tp, tq] = [p - i, q - j];
  const [corner, sp, sq] = tp + tq < 1 ? [at(0, 0), tp, tq] : [at(1, 1), 1 - tp, 1 - tq];
  const [rp, rq] = tp + tq < 1 ? [b - corner, c - corner] : [c - corner, b - corner];
  return (Math.abs(corner + rp * sp + rq * sq - 0.5) / Math.max(0.05, Math.hypot(rp, rq))) * SEAM.side;
}

// The light of the lamps and of the minerals round a spot of a facet facing `out`: red, green, blue.
function lampsAt([u, y, v]: Spot, out: Spot): Triple {
  const seam = 0.3 * Math.max(0, 1 - offSeam([u, y, v]) / NEAR_SEAM);
  const light: Triple = [0.3 * seam, seam, 0.6 * seam];
  for (const { u: lu, y: ly, v: lv, colour, reach } of LAMPS) {
    const [du, dy, dv] = [lu - u, ly - y, lv - v];
    const squared = du * du + dy * dy + dv * dv;
    if (squared >= reach * reach) continue;
    const off = Math.sqrt(squared);
    const facing = Math.max(0, du * out[0] + dy * out[1] + dv * out[2]) / Math.max(0.1, off);
    const lit = (0.3 + 0.7 * facing) * (1 - off / reach) ** 2;
    for (const k of [0, 1, 2]) light[k] += lit * colour[k];
  }
  return light;
}

export function along(axis: Axis, far: number): Spot {
  return [axis === 0 ? far : 0, axis === 1 ? far : 0, axis === 2 ? far : 0];
}

// A flat piece of something, through its corners in order round it, facing `out`.
export interface Facet {
  corners: readonly Spot[];
  out: Spot;
  of: number;
  sky?: (at: Spot) => number; // how much daylight there is at a corner, none unless given
  open?: (at: Spot) => number; // how much of all light gets into it, all unless given
  lamps?: (at: Spot, out: Spot) => Triple; // the lamps' light on it, or for what shines by itself its own look
  scribble?: (at: Spot) => readonly [x: number, y: number]; // where it is on the scribble it's got, in pixels
}

export class Facets {
  private readonly positions: number[] = [];
  private readonly normals: number[] = [];
  private readonly uvs: number[] = [];
  private readonly uvs2: number[] = [];
  private readonly colors: number[] = [];
  private readonly indices: number[] = [];

  add({ corners, out, of, sky = () => 0, open = () => 1, lamps = lampsAt, scribble }: Facet): void {
    const first = this.positions.length / 3;
    const [cos, sin] = [Math.cos(MINES_YAW), Math.sin(MINES_YAW)];
    for (const corner of corners) {
      const { x, z } = atMines(corner[0], corner[2]);
      this.positions.push(x, corner[1], z);
      this.normals.push(out[0] * cos + out[2] * sin, out[1], out[2] * cos - out[0] * sin);
      this.uvs.push(of, sky(corner));
      this.uvs2.push(...(scribble?.(corner) ?? [0, 0]));
      this.colors.push(...lamps(corner, out), open(corner));
    }
    for (let k = 1; k + 1 < corners.length; k++) this.indices.push(first, first + k, first + k + 1);
  }

  // A box, all but its faces against something, `hid`.
  box({ u, y, v }: PlanBox, of: number, sky: number, hid: (axis: Axis, way: number) => boolean = () => false): void {
    const spans = [u, y, v];
    for (const axis of [0, 1, 2] as const)
      for (const side of [0, 1]) {
        const way = 2 * side - 1;
        if (hid(axis, way)) continue;
        const [b, c] = [(axis + 1) % 3, (axis + 2) % 3];
        const corners = [
          [0, 0],
          [1, 0],
          [1, 1],
          [0, 1],
        ].map(([p, q]): Spot => {
          const at = [0, 0, 0];
          [at[axis], at[b], at[c]] = [spans[axis][side], spans[b][p], spans[c][q]];
          return [at[0], at[1], at[2]];
        });
        this.add({ corners, out: along(axis, way), of, sky: () => sky });
      }
  }

  data(): VertexData {
    const { positions, normals, uvs, uvs2, colors, indices } = this;
    return Object.assign(new VertexData(), { positions, normals, uvs, uvs2, colors, indices });
  }
}
