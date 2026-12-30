// The tracks tires leave in what's soft under them: a strip of tread for as long as a tire rolls
// through it, in marks (Marks.ts) each stretched along with the tire while it goes straight, and
// begun afresh where the last one ends as it bends.
import type { Color3 } from '@babylonjs/core';
import type { Vec3 } from '@world/shared';
import type { Engine } from './Engine';
import { Marks, endAt, type Bed, type End } from './Marks';
import type { Soft } from './scenery/days';

const TRACKS = 2048; // marks: what three karts flat out leave before the first of it has faded
const STEP = 0.12; // metres a tire rolls between one look at what's under it and the next
const LONGEST = 1.5; // metres of one mark
const BEND = 0.06; // radians a mark's way can turn before the next begins
const CORNER = 0.6; // and past which the next begins square rather than where that one ends
const STEEP = 0.7; // metres up or down along a metre rolled, past which it's over an edge
const JUMPED = 3; // metres at once that can only be a correction

// A tire's tread from above, as wide as the tire and repeated along it: chevrons between two rims.
const TREAD = ['oo####oo', '#oo##oo#', '##oooo##', '###oo###'];

type Way = readonly [x: number, up: number, z: number]; // a unit one

export class TireTracks {
  readonly marks: Marks;

  constructor(engine: Engine, lit: (soft: Soft) => Color3 | null) {
    this.marks = new Marks(engine, 'tracks', TRACKS, TREAD, lit, true);
  }
}

// One tire's track.
export class TireTrack {
  private seen: Vec3 | null = null; // where the tire was at the last look
  private bed: Bed | null = null; // and what was soft under it there
  private head: { mark: number; way: Way; far: End; length: number; along: number } | null = null; // the mark it's stretching

  constructor(
    private readonly tracks: () => TireTracks,
    private readonly under: (at: Vec3) => Bed | null,
  ) {}

  // The tire, `width` across, is down on the ground at `at`.
  roll(at: Vec3, width: number): void {
    const moved = this.seen ? Math.hypot(at.x - this.seen.x, at.z - this.seen.z) : Infinity;
    if (moved < STEP) return;
    const from = this.bed;
    const to = this.under(at);
    this.seen = { x: at.x, y: at.y, z: at.z };
    this.bed = to;
    if (!from || !to || to.soft !== from.soft || moved > JUMPED || Math.abs(to.at.y - from.at.y) > STEEP * moved) {
      this.head = null;
      return;
    }
    const [dx, dy, dz] = [to.at.x - from.at.x, to.at.y - from.at.y, to.at.z - from.at.z];
    const run = Math.hypot(dx, dy, dz);
    const way: Way = [dx / run, dy / run, dz / run];
    const flat = { x: dx / moved, z: dz / moved };
    const far = endAt(to, flat, width);
    const { marks } = this.tracks();
    const along = run / (width * (TREAD.length / TREAD[0].length)); // treads rolled
    const { head } = this;
    const turned = head ? Math.acos(Math.min(1, dot(head.way, way))) : Infinity;
    if (head && turned < BEND && head.length + run < LONGEST && marks.stretch(head.mark, far, head.along + along)) {
      Object.assign(head, { far, length: head.length + run, along: head.along + along });
      return;
    }
    const near = head && turned < CORNER ? head.far : endAt(from, flat, width);
    const begun = head ? head.along % 1 : 0;
    const mark = marks.leave(to.soft, near, far, begun, begun + along);
    this.head = { mark, way, far, length: run, along: begun + along };
  }

  // The tire is off the ground.
  lift(): void {
    this.seen = this.bed = this.head = null;
  }
}

const dot = (a: Way, b: Way): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
