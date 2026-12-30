// Footprints left in what's soft underfoot (Environment.tread).
import type { Color3 } from '@babylonjs/core';
import { AVATARS, EYE_HEIGHT, type AvatarId, type Vec3 } from '@world/shared';
import type { Engine } from './Engine';
import { Marks, endAt, type Bed } from './Marks';
import type { Soft } from './scenery/days';

const PRINTS = 384;
const SLIM = 0.42; // a print's width, as a share of its length
// A body's print, in its hitbox's radii: how long it is, and how far out from its middle a foot comes down.
const LONG = 0.75;
const APART = 0.4;
const STEEP = 0.7; // metres up or down along a metre of a print, past which it's over an edge

// A boot's print from above, toe at the top.
const SOLE = [
  '.####.',
  '#oooo#',
  '#oooo#',
  '#oooo#',
  '#oooo#',
  '#oooo#',
  '.####.',
  '......',
  '.####.',
  '#oooo#',
  '.####.',
];

// The print a body leaves as a foot comes down, its eyes at `at` and going the way `heading` goes:
// where the foot is and how long its print.
export function footprintOf(avatar: AvatarId, at: Vec3, heading: number, foot: 0 | 1): { feet: Vec3; length: number } {
  const radius = AVATARS[avatar].hitbox.radius;
  const out = (foot ? 1 : -1) * radius * APART;
  const feet = { x: at.x + Math.cos(heading) * out, y: at.y - EYE_HEIGHT, z: at.z - Math.sin(heading) * out };
  return { feet, length: radius * LONG };
}

export class Prints {
  readonly marks: Marks;

  constructor(engine: Engine, lit: (soft: Soft) => Color3 | null) {
    this.marks = new Marks(engine, 'prints', PRINTS, SOLE, lit);
  }

  // Leaves a print `length` long, its middle at `feet` and its toe the way `heading` goes, where
  // all of it lies in what `under` finds soft: none half off a step.
  stamp(feet: Vec3, heading: number, length: number, under: (at: Vec3) => Bed | null): void {
    const way = { x: Math.sin(heading), z: Math.cos(heading) };
    const end = (along: number) => under({ x: feet.x + way.x * along, y: feet.y, z: feet.z + way.z * along });
    const [heel, toe] = [end(-length / 2), end(length / 2)];
    if (!heel || !toe || Math.abs(toe.at.y - heel.at.y) > STEEP * length) return;
    this.marks.leave(heel.soft, endAt(heel, way, length * SLIM), endAt(toe, way, length * SLIM));
  }
}
