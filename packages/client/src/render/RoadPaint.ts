// The roads painted on the floor they lay (a road's `floor`, which is under all of it but its
// decks, and a disc of its width round each of its ends), in the risen roads' look (shaders.ts,
// the risen side), so a road reads the same lying on the floor as up on its bank. One mesh for
// every road, its triangles in the order they're painted: the line along both sides of every part,
// then every part's surface, a line's width narrower, which covers whatever of another part's line
// lies inside it. What's left of the lines is the outline of all the roads together, sharp to the
// point where two of them part. None of it is laid where a building stands (`PLOTS`): five roads
// begin at the middle of a building's grounds, and paint under its floor, a few centimetres down,
// would come through it at a glancing look, drawn toward the eye as it is.
import type { Material } from '@babylonjs/core';
import { PLOTS, pointOn, type Road, type WorldPart } from '@world/shared';
import { KERB_WIDTH } from './Floor';
import { Quads, type Vec } from './Quads';
import { UNLIT, across } from './RaisedGround';

const LINE = across(1, 0); // a uv on the edge the bold line runs along
const SLICE = 3; // metres of a bend's outer side, or of a disc's rim, to one flat length of it

// How far toward the eye the paint is drawn, in a pixel's slope of depth and in the depth's own
// steps: past what the floor's long thin triangles are out by from its own.
const NUDGE = { slope: -1, steps: -8 };

// Draws with `material` toward the eye: the paint, and twice as far whatever lies flat on a road
// within centimetres of it (a boost pad, the finish line), which the paint would cover from afar.
export function nudge(material: Material, over = false): void {
  material.zOffset = NUDGE.slope * (over ? 2 : 1);
  material.zOffsetUnits = NUDGE.steps * (over ? 2 : 1);
}

// Where the paint stops under a building: `inset` metres in from its plot's edge, which is inside a
// keep's wall (a metre thick, its floor reaching halfway through it) and under the rest's solid sides,
// so the cut is never seen; and the metres across the cells a quad crossing it is cut into, each
// laid or not by its middle, fine enough that its steps along the cut are lost in the wall.
const CUT = { inset: 0.25, cell: 0.25 };

// Two rows of spots, as many in each, that a strip of paint lies between.
type Strip = [Vec[], Vec[]];

export function roadPaint(roads: readonly Road[]): Quads {
  const lines: Strip[] = [];
  const surfaces: Strip[] = [];
  for (const road of roads) {
    const parts = road.floor.filter((part) => part.kind === 'bridge' || part.kind === 'bend');
    if (parts.length === 0) continue;
    for (const part of parts) {
      const [edge, inner] = [sides(part, part.halfWidth), sides(part, part.halfWidth - KERB_WIDTH)];
      lines.push([edge.left, inner.left], [inner.right, edge.right]);
      surfaces.push([inner.left, inner.right]);
    }
    const [first, last] = [road.middle[0][0], road.middle.at(-1)!.at(-1)!];
    const half = parts[0].halfWidth;
    const slices = slicesOf(half, 2 * Math.PI);
    for (const { x, z } of [pointOn(first, 0), pointOn(last, 1)]) {
      const ring = (radius: number) => arc(x, z, radius, 0, 2 * Math.PI, slices);
      lines.push([ring(half), ring(half - KERB_WIDTH)]);
      surfaces.push([ring(0), ring(half - KERB_WIDTH)]);
    }
  }
  const quads = new Quads();
  // A quad laid wherever it's clear of the buildings: whole where it's all clear, not at all where
  // none of it is, and halved across its longer sides where it crosses a cut, down to cells.
  const clear = (corners: Vec[], uv: [number, number]) => {
    const [x, z] = [mean(corners, 0), mean(corners, 2)];
    const reach = Math.max(...corners.map((c) => Math.hypot(c[0] - x, c[2] - z)));
    const out = outOfPlots(x, z);
    if (out >= reach || (out > 0 && 2 * reach <= CUT.cell)) {
      quads.add(corners, [0, 1, 0], { uvs: [uv, uv, uv, uv] });
      return;
    }
    if (out <= -reach || 2 * reach <= CUT.cell) return;
    const [a, b, c, d] = corners;
    const [ab, bc, cd, da] = [mid(a, b), mid(b, c), mid(c, d), mid(d, a)];
    const long = (p: Vec, q: Vec) => Math.hypot(q[0] - p[0], q[2] - p[2]);
    const halves =
      long(a, b) + long(c, d) > long(b, c) + long(d, a)
        ? [
            [a, ab, cd, d],
            [ab, b, c, cd],
          ]
        : [
            [a, b, bc, da],
            [da, bc, c, d],
          ];
    for (const half of halves) clear(half, uv);
  };
  const lay = ([a, b]: Strip, uv: [number, number]) => {
    for (let k = 0; k + 1 < a.length; k++) clear([a[k], b[k], b[k + 1], a[k + 1]], uv);
  };
  for (const line of lines) lay(line, LINE);
  for (const surface of surfaces) lay(surface, UNLIT);
  return quads;
}

const mean = (spots: Vec[], i: number) => spots.reduce((sum, s) => sum + s[i], 0) / spots.length;
const mid = (a: Vec, b: Vec): Vec => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];

// Metres from a spot out to the nearest cut, less than 0 inside one: the least of each plot's
// distance field, a disc's or a turned rectangle's.
function outOfPlots(x: number, z: number): number {
  let out = Infinity;
  for (const plot of PLOTS) {
    const [dx, dz] = [x - plot.x, z - plot.z];
    if ('r' in plot) {
      out = Math.min(out, Math.hypot(dx, dz) - (plot.r - CUT.inset));
      continue;
    }
    const [cos, sin] = [Math.cos(plot.yaw), Math.sin(plot.yaw)];
    const qx = Math.abs(dx * cos - dz * sin) - (plot.w / 2 - CUT.inset);
    const qz = Math.abs(dx * sin + dz * cos) - (plot.d / 2 - CUT.inset);
    out = Math.min(out, Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0));
  }
  return out;
}

type RoadPart = Extract<WorldPart, { kind: 'bridge' | 'bend' }>;

// The spots down a part's two sides, `half` from its middle.
function sides(part: RoadPart, half: number): { left: Vec[]; right: Vec[] } {
  if (part.kind === 'bend') {
    const slices = slicesOf(part.r + part.halfWidth, part.to - part.from);
    const at = (radius: number) => arc(part.x, part.z, radius, part.from, part.to, slices);
    return { left: at(part.r - half), right: at(part.r + half) };
  }
  const length = Math.hypot(part.bx - part.ax, part.bz - part.az);
  const [lx, lz] = [(-(part.bz - part.az) / length) * half, ((part.bx - part.ax) / length) * half];
  return {
    left: [
      [part.ax + lx, 0, part.az + lz],
      [part.bx + lx, 0, part.bz + lz],
    ],
    right: [
      [part.ax - lx, 0, part.az - lz],
      [part.bx - lx, 0, part.bz - lz],
    ],
  };
}

const slicesOf = (radius: number, turn: number) => Math.max(1, Math.ceil((radius * turn) / SLICE));

function arc(x: number, z: number, radius: number, from: number, to: number, slices: number): Vec[] {
  return Array.from({ length: slices + 1 }, (_, k): Vec => {
    const angle = from + ((to - from) * k) / slices;
    return [x + radius * Math.cos(angle), 0, z + radius * Math.sin(angle)];
  });
}
