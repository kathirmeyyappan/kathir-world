// The eaves of what's built: every edge of an underside that hangs out over open air under the
// open sky (a deck's rim, a balcony's, a stair's side in the air), which is where a day hangs what
// it hangs (props.ts: an icy day's icicles). They're worked out from the structures as they stand
// with no door's pieces among them, so the Room and every client find the same ones in the same
// order.
import type { Structures } from './collision';
import type { InteriorBuilding } from './interiors';
import type { Structure } from './structures';

// A stretch of an edge, from a to b at the underside's height, `out` the way it faces.
export interface Eave {
  a: { x: number; z: number };
  b: { x: number; z: number };
  y: number;
  out: { x: number; z: number };
}

const UNDER = 4; // metres up an underside is, at the least: what hangs from it is jumped into, never walked into
const DROP = 2.5; // metres of air under an eave, at the least
const SKY = 80; // metres up beside it the sky is looked for
const BESIDE = 0.3; // metres out from the edge the sky is looked for
const INSET = 0.25; // metres in from the edge the air under it is looked for
const STRETCH = 4; // metres of an edge to each stretch tried, at the most
const SIDES = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;

// Where to look for them: on every piece drawn as it stands, on the hidden ones `shaped` as what's
// drawn in their place, with `more` that only a model has, and never out over the air `indoors`,
// inside a building, where the sky shows only through a hole in its roof.
export interface Eaved {
  shaped: ReadonlySet<Structure>;
  more: readonly Eave[];
  indoors: readonly InteriorBuilding[];
}

// Finds a world's own a piece at a time, yielding between, so nothing has to wait on them all.
export function* findEaves(structures: Structures, { shaped, indoors }: Eaved): Generator<void, Eave[]> {
  const inside = (x: number, z: number, y: number) =>
    indoors.some(
      (b) => y >= b.bottom && y <= b.top && Math.hypot(x - b.x, z - b.z) < b.r && (b.holds?.({ x, y, z }) ?? true),
    );
  const eaves: Eave[] = [];
  for (const s of structures.list) {
    yield;
    const base = s.y ?? 0;
    if (s.kind !== 'box' || base < UNDER || (s.hidden && !shaped.has(s))) continue;
    const yaw = s.yaw ?? 0;
    const [cos, sin] = [Math.cos(yaw), Math.sin(yaw)];
    const world = (lx: number, lz: number) => ({ x: s.x + lx * cos + lz * sin, z: s.z - lx * sin + lz * cos });
    structures.as('ghost', () => {
      for (const [u, v] of SIDES) {
        // Half the piece out to this side, and half along it.
        const [reach, half] = u ? [s.w / 2, s.d / 2] : [s.d / 2, s.w / 2];
        const at = (out: number, along: number) => world(u * out + v * along, v * out + u * along);
        const stretches = Math.ceil((2 * half) / STRETCH);
        for (let i = 0; i < stretches; i++) {
          const [from, to] = [-half + (2 * half * i) / stretches, -half + (2 * half * (i + 1)) / stretches];
          const beside = at(reach + BESIDE, (from + to) / 2);
          const under = at(reach - Math.min(INSET, reach), (from + to) / 2);
          const y = base - 0.05;
          if (inside(beside.x, beside.z, y)) continue;
          if (!structures.clear({ ...under, y }, { ...under, y: y - DROP })) continue;
          if (!structures.clear({ ...beside, y }, { ...beside, y: base + s.h + SKY })) continue;
          const out = world(u, v);
          eaves.push({ a: at(reach, from), b: at(reach, to), y: base, out: { x: out.x - s.x, z: out.z - s.z } });
        }
      }
    });
  }
  return eaves;
}
