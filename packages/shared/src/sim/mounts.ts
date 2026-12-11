// Riding (avatars.ts `Saddle`): a person on foot who comes down on the back of a look with a saddle
// rides it. From then the two are a pair (`PlayerState.mounted`): the rider sits on the saddle and
// their frames move the steed's body as their own, with its moves and at its ridden walk, while the
// steed's own frames move nothing (`stepPaired`, which the Room and the client's prediction both
// run); what either held or wore is put away until they part. Either ends it with the exit action
// (`part`): the rider gets off, or the steed, once the ride has settled, throws them off, and that
// back doesn't take them on again at once. The Room's part is one call a tick (`stepMounts`).
import { AVATARS, saddleOf, type Saddle } from './avatars';
import { classOf } from './classes';
import type { Structures } from './collision';
import { EYE_HEIGHT } from './constants';
import { stepInCrowd, type Bystander } from './crowd';
import { captive } from './eating';
import type { GearState } from './gear';
import type { ItemState } from './items';
import { takeLook } from './player';
import type { InputFrame, PlayerState, Vec3 } from './types';
import { placeWalker, throwWalker } from './walker';

export type Mounted =
  // Riding the player `with`, or ridden by them, what it held and wore `kept` until they part;
  // `settling` seconds more the steed can't throw its rider off.
  | {
      as: 'rider' | 'steed';
      with: string;
      kept: { item: ItemState | null; gear: GearState | null };
      settling: number;
    }
  // Off the back of the player `with`, which doesn't take it on again for `left` more seconds.
  | { as: 'off'; with: string; left: number };

export const MOUNT = {
  under: 0.7, // metres under the saddle, and over it, that feet coming down land on it
  over: 0.4,
  settle: 3, // seconds into a ride before its steed can throw the rider off
  off: 1, // seconds a back doesn't take on again a rider who got off it
  shaken: 3, // and one it threw off
  hop: 3, // m/s up a rider gets off at where there's no room round the steed
  // The throw a steed gets its rider off with (walker.ts `throwWalker`): back off its tail, and up.
  shake: { speed: 5, lift: 7, grip: 4 },
};

// Whether a body is riding or ridden.
export function paired(p: Pick<PlayerState, 'mounted'>): boolean {
  return p.mounted !== null && p.mounted.as !== 'off';
}

// The eye point of whoever sits on `steed`'s saddle.
export function saddleSeat(steed: PlayerState, saddle: Saddle): Vec3 {
  return {
    x: steed.pos.x - Math.sin(steed.facing) * saddle.back,
    y: steed.pos.y + saddle.up,
    z: steed.pos.z - Math.cos(steed.facing) * saddle.back,
  };
}

// One step of a paired body by its own player's `frame`, or with none (theirs is late). A rider's
// moves `steed`, the body they ride, by their look and keys, out of the `crowd` (sim/crowd.ts), and
// sits them on it; a steed's own (`steed` null) moves nothing. Returns how fast the steed landed,
// if it did, as stepPlayer does.
export function stepPaired(
  p: PlayerState,
  steed: PlayerState | null,
  frame: InputFrame | null,
  dt: number,
  structures: Structures,
  crowd: readonly Bystander[],
): number {
  if (!steed) {
    if (frame) {
      p.lastSeq = frame.seq;
      p.reading = frame.reading;
    }
    return 0;
  }
  if (frame) takeLook(p, frame);
  p.boost = Math.max(0, p.boost - dt);
  p.chilled = Math.max(0, p.chilled - dt);
  // The frame is its rider's: which of its own player's it has taken, and what they read, stay.
  const { lastSeq, reading } = steed;
  const landing = stepInCrowd(steed, frame, dt, structures, crowd);
  steed.lastSeq = lastSeq;
  steed.reading = reading;
  const saddle = saddleOf(steed.avatar);
  if (saddle) seat(p, steed, saddle);
  return landing;
}

// Whether `p`'s exit action would end the pair it's in: a rider's always, a steed's once the ride
// has settled.
export function canPart(p: Pick<PlayerState, 'mounted'>): boolean {
  const m = p.mounted;
  return !!m && m.as !== 'off' && (m.as === 'rider' || m.settling <= 0);
}

// The exit action of `p`, paired with `other`: a rider gets off behind the steed (or as near behind
// as a body fits, on through it to its front, else with a hop where they sit), and a steed throws
// its rider off its tail, where it can. Each has back what was put away.
export function part(p: PlayerState, other: PlayerState, structures: Structures): void {
  if (!canPart(p)) return;
  const [rider, steed] = p.mounted?.as === 'rider' ? [p, other] : [other, p];
  free(rider);
  free(steed);
  const thrown = p === steed;
  rider.mounted = { as: 'off', with: steed.id, left: thrown ? MOUNT.shaken : MOUNT.off };
  const { speed, lift, grip } = MOUNT.shake;
  if (thrown)
    throwWalker(rider, { x: -Math.sin(steed.facing) * speed, y: lift, z: -Math.cos(steed.facing) * speed }, grip);
  else {
    const { radius, top } = AVATARS[rider.avatar].hitbox;
    const end = AVATARS[steed.avatar].hitbox.radius + radius + 0.2;
    const at = { x: steed.pos.x, y: steed.pos.y - EYE_HEIGHT, z: steed.pos.z };
    const feet = structures.as('walker', () => structures.stepOff(at, steed.facing, -end, end, top, radius));
    if (feet) {
      rider.pos = { x: feet.x, y: feet.y + EYE_HEIGHT, z: feet.z };
      rider.vx = rider.vy = rider.vz = 0;
      rider.facing = steed.facing;
    } else rider.vy = MOUNT.hop;
  }
}

// One tick of the riding among `players`, each having taken its own step: a pair either of whom
// can no longer ride or be ridden (dead, gone, a ghost, in another look, in a kart, eaten) is
// parted where they are, and a rider is kept on the saddle whatever moved either of them; then
// every person on foot coming down on the back of a body with a saddle, neither of them paired,
// is sat on it.
export function stepMounts(players: PlayerState[], dt: number): void {
  for (const p of players) {
    const m = p.mounted;
    if (!m) continue;
    if (m.as === 'off') {
      m.left -= dt;
      if (m.left <= 0) p.mounted = null;
      continue;
    }
    const other = players.find((q) => q.id === m.with);
    const [rider, steed] = m.as === 'rider' ? [p, other] : [other, p];
    const saddle = steed && saddleOf(steed.avatar);
    const holds = rider && steed && saddle && paired(other!) && other!.mounted!.with === p.id;
    if (!holds || !able(rider) || !able(steed)) {
      free(p);
      continue;
    }
    m.settling = Math.max(0, m.settling - dt);
    if (p === rider) seat(rider, steed, saddle);
  }
  for (const rider of players) {
    if (rider.bot || rider.vy >= 0 || rider.pound || rider.climb || paired(rider) || !able(rider)) continue;
    for (const steed of players) {
      const saddle = saddleOf(steed.avatar);
      if (!saddle || steed === rider || steed.climb || paired(steed) || !able(steed)) continue;
      if (rider.mounted?.with === steed.id) continue;
      const at = saddleSeat(steed, saddle);
      const over = rider.pos.y - at.y;
      if (over < -MOUNT.under || over > MOUNT.over) continue;
      if (Math.hypot(rider.pos.x - at.x, rider.pos.z - at.z) > saddle.reach) continue;
      for (const [q, as, other] of [
        [rider, 'rider', steed],
        [steed, 'steed', rider],
      ] as const) {
        q.mounted = { as, with: other.id, kept: { item: q.item, gear: q.gear }, settling: MOUNT.settle };
        q.item = q.gear = null;
        q.scoped = q.firing = q.thrusting = false;
      }
      seat(rider, steed, saddle);
      break;
    }
  }
}

// Whether a body can ride or be ridden at all.
function able(p: PlayerState): boolean {
  return !p.dead && !p.ghost && !p.riding && !captive(p) && classOf(p.avatar).id === 'walker';
}

// Sits `rider` on `steed`'s saddle, at rest, facing its way.
function seat(rider: PlayerState, steed: PlayerState, saddle: Saddle): void {
  placeWalker(rider, saddleSeat(steed, saddle));
  rider.walk = 0;
  rider.facing = steed.facing;
}

// Ends `p`'s part in a pair, with back what was put away.
function free(p: PlayerState): void {
  const m = p.mounted;
  if (m && m.as !== 'off') {
    p.item = m.kept.item;
    p.gear = m.kept.gear;
  }
  p.mounted = null;
}
