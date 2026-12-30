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
  type PlanBox,
} from '@world/shared';
import { filed } from './nearby';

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
  grey: 16,
  pillow: 17,
  scribbled: 18,
} as const;
export type Triple = [number, number, number];

// A light in there: where it is and the metres it reaches.
interface Light {
  u: number;
  y: number;
  v: number;
  reach: number;
}
const FLAME = 0.8; // metres down from where a lantern hangs that its light is
const AMBER: Triple = [0.95, 0.6, 0.24];
const LAMPS: (Light & { colour: Triple })[] = [
  ...MINES_LANTERNS.map(({ u, v, y }) => ({ u, v, y: y - FLAME, colour: AMBER, reach: 13 })),
  ...MINES_FURNITURE.flatMap(({ what, u, v, faces: [du, dv], size }) => {
    const over = ({ from, to }: { from: number; to: number }) => HALL.floor + (size * (from + to)) / 2;
    if (what === 'lamp') return [{ u, v, y: over(LAMP), colour: [1.15, 0.8, 0.42] as Triple, reach: 14 }];
    if (what !== 'television') return [];
    return [{ u: u + du, v: v + dv, y: over(TELEVISION), colour: [0.2, 0.3, 0.34] as Triple, reach: 11 }];
  }),
];
// The crystals' is in whatever colour they are as it's drawn (look.ts).
const CRYSTALS: Light[] = MINES_CRYSTALS.map(({ u, v, y, size, out }) => ({
  ...{ u: u + 0.6 * size * out[0], y: y + 0.6 * size * out[1], v: v + 0.6 * size * out[2] },
  reach: 4.5 + 2.4 * size,
}));

const lampsNear = filed(LAMPS, (lamp) => lamp);
const crystalsNear = filed(CRYSTALS, (crystal) => crystal);

// How much of a light reaches a spot of a facet facing `out`.
function reaching(light: Light, [u, y, v]: Spot, out: Spot): number {
  const [du, dy, dv] = [light.u - u, light.y - y, light.v - v];
  const squared = du * du + dy * dy + dv * dv;
  if (squared >= light.reach * light.reach) return 0;
  const off = Math.sqrt(squared);
  const facing = Math.max(0, du * out[0] + dy * out[1] + dv * out[2]) / Math.max(0.1, off);
  return (0.3 + 0.7 * facing) * (1 - off / light.reach) ** 2;
}

// The light of the lamps at one: red, green, blue.
function lampsAt(spot: Spot, out: Spot): Triple {
  const light: Triple = [0, 0, 0];
  for (const lamp of lampsNear(spot[0], spot[2])) {
    const lit = reaching(lamp, spot, out);
    for (const k of [0, 1, 2]) light[k] += lit * lamp.colour[k];
  }
  return light;
}

const crystalsAt = (spot: Spot, out: Spot): number =>
  crystalsNear(spot[0], spot[2]).reduce((light, crystal) => light + reaching(crystal, spot, out), 0);

export function along(axis: Axis, far: number): Spot {
  return [axis === 0 ? far : 0, axis === 1 ? far : 0, axis === 2 ? far : 0];
}

// A flat piece of something, through its corners in order round it, facing `out`.
export interface Facet {
  corners: readonly Spot[];
  out: Spot;
  of: number;
  facing?: (at: Spot) => Spot; // the way it faces at a corner, for a piece of something round, `out` unless given
  sky?: (at: Spot) => number; // how much daylight there is at a corner, none unless given
  open?: (at: Spot) => number; // how much of all light gets into it, all unless given
  lamps?: (at: Spot, out: Spot) => Triple; // the lamps' light on it, or for what shines by itself its own look
  drawn?: (at: Spot) => readonly [x: number, y: number]; // where it is on what's drawn on it: a scribble, in pixels, or a pillow's logo, in metres from its middle
}

export class Facets {
  private readonly positions: number[] = [];
  private readonly normals: number[] = [];
  private readonly uvs: number[] = [];
  private readonly uvs2: number[] = [];
  private readonly uvs3: number[] = [];
  private readonly colors: number[] = [];
  private readonly indices: number[] = [];

  add(facet: Facet): void {
    const { corners, of, facing = () => facet.out } = facet;
    const { sky = () => 0, open = () => 1, lamps = lampsAt, drawn = () => [0, 0] } = facet;
    const first = this.positions.length / 3;
    const [cos, sin] = [Math.cos(MINES_YAW), Math.sin(MINES_YAW)];
    for (const corner of corners) {
      const { x, z } = atMines(corner[0], corner[2]);
      const out = facing(corner);
      this.positions.push(x, corner[1], z);
      this.normals.push(out[0] * cos + out[2] * sin, out[1], out[2] * cos - out[0] * sin);
      this.uvs.push(of, sky(corner));
      this.uvs2.push(...drawn(corner));
      this.uvs3.push(crystalsAt(corner, out), 0);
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
    const { positions, normals, uvs, uvs2, uvs3, colors, indices } = this;
    return Object.assign(new VertexData(), { positions, normals, uvs, uvs2, uvs3, colors, indices });
  }
}
