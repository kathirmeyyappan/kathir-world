// Where a rider sits on a body with a saddle (the shared package's sim/mounts.ts), as that body is
// drawn this frame: what the rider's body sits astride (Walker.ts `astride`). Its frame is that
// body's, upright, from the middle of the saddle's top: x to its right, y up, z ahead.
import { Vector3 } from '@babylonjs/core';
import type { Motion } from './clips';

// Metres to one of the hips' movement in `Saddle.riding`: the leg of the body a rider's clips were
// drawn on (Mario's), so the body under them moves every rider as far, whatever their own legs.
export const RIDER_LEG = 0.5;

export class Saddle {
  readonly at = new Vector3(); // the middle of the saddle's top, in the world
  readonly crown = new Vector3(); // the top of the saddle as it's drawn, in the world: where a body too small to sit astride it stands
  yaw = 0; // radians the body under it faces
  rear = 0; // radians the body under it is reared back from how it stands under a rider, which whoever sits it leans back with
  drop = 0; // metres under its top a rider's feet hang at the lowest: well clear of the ground under that body
  // How a jointed body sits it this frame (Jointed.ts), its hips from sat at rest: set by a body
  // whose look has clips for its rider, as it's drawn carrying one.
  riding: Motion | null = null;

  // `width`: metres across the back it's on, which a rider's legs go down either side of. `neck`:
  // metres ahead of its middle that the body rises over it, which what a rider wears lies short of.
  constructor(
    readonly width: number,
    readonly neck: number,
  ) {}
}
