import type { Vec3 } from '@world/shared';
import type { RemotePlayer } from '../net/Interpolation';

// Where a film's camera is this frame (film/Director.ts) and what it looks at, `fov` its vertical
// field of view in radians.
export interface Shot {
  from: Vec3;
  to: Vec3;
  fov: number;
}

// A film's camera, worked out each frame from everyone else as they're drawn: null while it's on
// someone not drawn yet, when the player's own view stands in.
export type Direction = (players: readonly RemotePlayer[]) => Shot | null;
