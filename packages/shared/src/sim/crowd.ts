// Bodies on foot keep out of one another sideways. A body's step takes it no deeper into anyone
// than it was, held to where they'll be by the tick's end going as they were when it began, which
// is what its player's client can tell from the last it heard of them: so walking into someone stops
// you and doesn't move them. One already in another is eased out of it. Two meet only with each
// one's feet under the other's waist, so nobody stands on a head.
import { AVATARS } from './avatars';
import { classOf } from './classes';
import type { Structures } from './collision';
import { EYE_HEIGHT } from './constants';
import { captive } from './eating';
import { stepPlayer } from './player';
import type { InputFrame, PlayerState, Vec3 } from './types';
import { walkerBody } from './walker';

// m/s a body is eased out of another it didn't walk into.
const EASE = 1.5;

// A body on foot as it was when the tick began, for others to walk into.
export interface Bystander {
  id: string;
  x: number;
  z: number;
  vx: number;
  vz: number;
  feet: number;
  top: number;
  radius: number;
}

function solid(p: PlayerState): boolean {
  return (
    classOf(p.avatar).id === 'walker' &&
    !p.dead &&
    !p.ghost &&
    !p.riding &&
    p.mounted?.as !== 'rider' &&
    !captive(p) &&
    !p.climb &&
    !p.pound &&
    !p.leap &&
    p.thrown === null
  );
}

// The solid ones of `bodies`, `seconds` on along their walks.
export function crowdOf(bodies: readonly PlayerState[], seconds: number): Bystander[] {
  return bodies.filter(solid).map((p) => {
    const { top, radius } = AVATARS[p.avatar].hitbox;
    const feet = p.pos.y - EYE_HEIGHT;
    const { vx, vz } = p;
    return { id: p.id, x: p.pos.x + vx * seconds, z: p.pos.z + vz * seconds, vx, vz, feet, top, radius };
  });
}

// One step of `p` by `frame`, or with none, as stepPlayer takes it, kept out of the `crowd`. Returns
// how fast it landed, if it did.
export function stepInCrowd(
  p: PlayerState,
  frame: InputFrame | null,
  dt: number,
  structures: Structures,
  crowd: readonly Bystander[],
): number {
  const from = { ...p.pos };
  const landing = stepPlayer(p, frame, dt, structures);
  keepApart(p, from, crowd, dt, structures);
  return landing;
}

// Puts `p`, just stepped for `dt` seconds from `from`, back out of whoever of `crowd` the step took
// it deeper into, and eases it out of whoever it was already in, as far as the structures let it;
// whatever of its walk ran the other way is taken out of it, as a wall does.
function keepApart(p: PlayerState, from: Vec3, crowd: readonly Bystander[], dt: number, structures: Structures): void {
  if (!solid(p)) return;
  const { top, radius } = AVATARS[p.avatar].hitbox;
  const feet = p.pos.y - EYE_HEIGHT;
  let bx = 0;
  let bz = 0;
  for (const q of crowd) {
    if (q.id === p.id || feet >= q.feet + q.top / 2 || q.feet >= feet + top / 2) continue;
    const reach = radius + q.radius;
    // Where q will be by the tick's end, going as it was.
    const qx = q.x + q.vx * dt;
    const qz = q.z + q.vz * dt;
    const dx = p.pos.x - qx;
    const dz = p.pos.z - qz;
    const d = Math.hypot(dx, dz);
    if (d >= reach) continue;
    const was = reach - Math.hypot(from.x - qx, from.z - qz);
    const already = Math.hypot(from.x - q.x, from.z - q.z) < reach;
    const by = reach - d - Math.max(0, already ? was - EASE * dt : was);
    if (by <= 0) continue;
    // Away from q; two on one spot part along x, in the order of their ids.
    bx += (d > 1e-6 ? dx / d : p.id < q.id ? -1 : 1) * by;
    bz += (d > 1e-6 ? dz / d : 0) * by;
  }
  const len = Math.hypot(bx, bz);
  if (len === 0) return;
  structures.move(p.pos, bx, bz, walkerBody(p));
  const nx = bx / len;
  const nz = bz / len;
  const into = Math.min(0, p.vx * nx + p.vz * nz);
  p.vx -= nx * into;
  p.vz -= nz * into;
}
