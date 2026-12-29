// Flat facets laid on the YAML Mines' plan (the shared package's content/yamlMines.ts), one after
// another into a mesh in the ground's own shader (shaders.ts, MINES): what each is of and the light
// that gets to each of its corners, and that's all there is to anything drawn of the mines.
import { VertexData } from '@babylonjs/core';
import { MINES_LANTERNS, MINES_YAW, atMines, latticeNoise, type PlanBox } from '@world/shared';

export type Spot = readonly [u: number, y: number, v: number]; // on the plan, y over the island's floor
export type Axis = 0 | 1 | 2; // of a Spot

// What a facet is of (look.ts).
export const OF = { ground: 0, rock: 1, stone: 2, light: 3, lantern: 4 } as const;
export type Of = (typeof OF)[keyof typeof OF];

const LANTERN_REACH = 13; // metres a lantern lights
const FLAME = 0.8; // metres down from where one hangs that its light is
// The seams of mineral through the rock (look.ts draws them by the same rule): where a height that's
// flat from corner to corner of a grid of triangles crosses its middle, so they run straight and turn
// at an angle. The grid's metres to a side, and where in the noise its heights are.
export const SEAM = { side: 6, shift: [12, 88] } as const;
const NEAR_SEAM = 2; // metres from a seam that its light reaches

// Metres a spot is off the nearest seam in its triangle.
function offSeam([u, y, v]: Spot): number {
  const [p, q] = [(u + 0.7 * y) / SEAM.side, (v - 0.4 * y) / SEAM.side];
  const [i, j] = [Math.floor(p), Math.floor(q)];
  const at = (di: number, dj: number) => latticeNoise(i + di, j + dj, SEAM.shift);
  const [b, c] = [at(1, 0), at(0, 1)];
  const [tp, tq] = [p - i, q - j];
  const [corner, sp, sq] = tp + tq < 1 ? [at(0, 0), tp, tq] : [at(1, 1), 1 - tp, 1 - tq];
  const [rp, rq] = tp + tq < 1 ? [b - corner, c - corner] : [c - corner, b - corner];
  return (Math.abs(corner + rp * sp + rq * sq - 0.5) / Math.max(0.05, Math.hypot(rp, rq))) * SEAM.side;
}

// The light of the lanterns and of the minerals round a spot of a facet facing `out`: red, green, blue.
function lampsAt([u, y, v]: Spot, out: Spot): [number, number, number] {
  let warm = 0;
  for (const lamp of MINES_LANTERNS) {
    const [du, dy, dv] = [lamp.u - u, lamp.y - FLAME - y, lamp.v - v];
    const off = Math.hypot(du, dy, dv);
    if (off >= LANTERN_REACH) continue;
    const facing = Math.max(0, du * out[0] + dy * out[1] + dv * out[2]) / Math.max(0.1, off);
    warm += (0.3 + 0.7 * facing) * (1 - off / LANTERN_REACH) ** 2;
  }
  const green = 0.3 * Math.max(0, 1 - offSeam([u, y, v]) / NEAR_SEAM);
  return [0.95 * warm + 0.3 * green, 0.6 * warm + green, 0.24 * warm + 0.6 * green];
}

export function along(axis: Axis, far: number): Spot {
  return [axis === 0 ? far : 0, axis === 1 ? far : 0, axis === 2 ? far : 0];
}

export class Facets {
  private readonly positions: number[] = [];
  private readonly normals: number[] = [];
  private readonly uvs: number[] = [];
  private readonly colors: number[] = [];
  private readonly indices: number[] = [];

  // One through some corners in order round it, facing `out`: how much daylight there is at each,
  // and how much of all light gets into it.
  add(corners: readonly Spot[], out: Spot, of: Of, sky: (at: Spot) => number, open: (at: Spot) => number): void {
    const first = this.positions.length / 3;
    const [cos, sin] = [Math.cos(MINES_YAW), Math.sin(MINES_YAW)];
    for (const corner of corners) {
      const { x, z } = atMines(corner[0], corner[2]);
      this.positions.push(x, corner[1], z);
      this.normals.push(out[0] * cos + out[2] * sin, out[1], out[2] * cos - out[0] * sin);
      this.uvs.push(of, sky(corner));
      this.colors.push(...lampsAt(corner, out), open(corner));
    }
    for (let k = 1; k + 1 < corners.length; k++) this.indices.push(first, first + k, first + k + 1);
  }

  // A box, all but its faces against something, `hid`.
  box({ u, y, v }: PlanBox, of: Of, sky: number, hid: (axis: Axis, way: number) => boolean = () => false): void {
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
        this.add(
          corners,
          along(axis, way),
          of,
          () => sky,
          () => 1,
        );
      }
  }

  data(): VertexData {
    const { positions, normals, uvs, colors, indices } = this;
    return Object.assign(new VertexData(), { positions, normals, uvs, colors, indices });
  }
}
