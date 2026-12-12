// Every road's middle (outline.ts ROADS) as short straight stretches, and how far off the middle
// of the road it's on a spot is, which is what tells its side from its middle.
import { ROADS, ROAD_WIDTH } from './outline';
import type { Road } from './roads';
import { lengthOf, pointOn, runsOf, shareNearest } from './tracks';
import type { Vec3 } from './types';

const STEP = 2; // metres of a middle to one straight stretch of it, at the most

// A straight stretch of a road's middle, with the metres along its road at each end.
export interface Stretch {
  a: Vec3;
  b: Vec3;
  along: [number, number];
}

// A road's middle in stretches, with none where it's a gap: run by run and, in each, strand by
// strand, each strand of a split measured from the fork.
export function strandsOf(road: Road): Stretch[][][] {
  let from = 0;
  return runsOf(road.middle).map((run) => {
    const strands = run.strands.map((strand) => {
      const stretches: Stretch[] = [];
      let at = from;
      for (const trace of strand) {
        const length = lengthOf(trace);
        const steps = Math.max(1, Math.ceil(length / STEP));
        for (let k = 0; k < steps && !(trace.kind === 'straight' && trace.gap); k++)
          stretches.push({
            a: pointOn(trace, k / steps),
            b: pointOn(trace, (k + 1) / steps),
            along: [at + (length * k) / steps, at + (length * (k + 1)) / steps],
          });
        at += length;
      }
      return stretches;
    });
    from += run.length;
    return strands;
  });
}

const HALF = ROAD_WIDTH / 2;
const CELL = 16; // metres to a square of the index
const ON = 0.75; // metres over or under a road's middle that ground is still that road's top
const SPAN = 4096; // squares the index is across, more than the world is

// Each square's stretches: every one with any of its road's width in the square.
let index: Map<number, Stretch[]> | null = null;

function squares(): Map<number, Stretch[]> {
  if (index) return index;
  index = new Map();
  for (const stretch of ROADS.flatMap((road) => strandsOf(road).flat(2))) {
    const { a, b } = stretch;
    const [i0, i1] = [Math.min(a.x, b.x) - HALF, Math.max(a.x, b.x) + HALF].map((v) => Math.floor(v / CELL));
    const [j0, j1] = [Math.min(a.z, b.z) - HALF, Math.max(a.z, b.z) + HALF].map((v) => Math.floor(v / CELL));
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const key = (j + SPAN / 2) * SPAN + i + SPAN / 2;
        const held = index.get(key);
        if (held) held.push(stretch);
        else index.set(key, [stretch]);
      }
  }
  return index;
}

// Metres from the middle of the road whose top the ground at (x, z), `y` high, is: Infinity on no
// road, which is anywhere further from a middle than half a road's width.
export function offRoad(x: number, y: number, z: number): number {
  const near = squares().get((Math.floor(z / CELL) + SPAN / 2) * SPAN + Math.floor(x / CELL) + SPAN / 2);
  let off = Infinity;
  if (!near) return off;
  for (const { a, b } of near) {
    const k = shareNearest(a, b, x, z);
    if (Math.abs(a.y + (b.y - a.y) * k - y) > ON) continue;
    off = Math.min(off, Math.hypot(x - (a.x + (b.x - a.x) * k), z - (a.z + (b.z - a.z) * k)));
  }
  return off <= HALF ? off : Infinity;
}
