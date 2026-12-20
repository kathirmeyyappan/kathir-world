// Shooting, resolved on the server from the shooter's avatar's eyes (eyeOf) along their look. A
// shot has to land in the target's class's hit shape (classes.ts): a walker's upright capsule, sized
// to their avatar, or a dragon's head and body spheres (none while it's still rising) and the
// spheres of its weak points, which only a shot coming up from below reaches. Hitscan takes the
// nearest one the ray passes through within range, and where on it the ray lands says what part
// was hit (a headshot, a weak point); a cone takes everyone with any of it inside, through a weak
// point where the shooter is under one. Structures stop shots: nothing behind a wall is hit.
// Damage numbers live in health.ts.
import { AVATARS, eyeOf, type AvatarId, type Hitbox, type Strike } from './avatars';
import { classOf, type HitPart, type HitShape, type Sphere } from './classes';
import type { Structures } from './collision';
import type { DragonState } from './dragon';
import { capsuleFeetY, isHeadshot } from './health';
import type { ItemSpec } from './items';
import { lookDirection } from './look';
import type { Mounted } from './mounts';
import type { Vec3 } from './types';
import { WORLD_STRUCTURES } from './world';

export { lookDirection };

// Enough of a player to be shot at. PlayerState satisfies it; so does the client's remote view.
export interface Target {
  id: string;
  pos: Vec3;
  dead: boolean;
  ghost: boolean; // in the room and not in the world (types.ts): everything passes through them
  avatar: AvatarId;
  dragon: Pick<DragonState, 'spine' | 'risen' | 'shattered'> | null;
  riding: string | null; // sat in a kart (vehicles/garage.ts): only what stands out of the seat is hit
  mounted: Pick<Mounted, 'as'> | null; // a rider (mounts.ts) is sat too
}

export interface Shooter {
  id: string;
  pos: Vec3;
  yaw: number;
  pitch: number;
  avatar: AvatarId;
  dragon: Pick<DragonState, 'head'> | null;
  ghost: boolean; // their shots reach nobody
}

export interface Hit<T extends Target> {
  target: T;
  headshot: boolean;
  part: HitPart;
}

// Whether nothing lands on `p`: the dead, and a ghost.
function spared(p: Target): boolean {
  return p.dead || p.ghost;
}

// Everyone an item's shot reaches, per its fire shape: one player for hitscan, all of them
// for a cone, and nobody for a ghost's.
export function resolveFire<T extends Target>(
  spec: Pick<ItemSpec, 'fire' | 'range'>,
  shooter: Shooter,
  players: Iterable<T>,
  structures: Structures = WORLD_STRUCTURES,
): Hit<T>[] {
  if (shooter.ghost) return [];
  if (spec.fire.kind === 'cone') return findConeHits(shooter, players, spec.range, spec.fire.halfAngle, structures);
  const hit = findHit(shooter, players, spec.range, structures);
  return hit ? [hit] : [];
}

// Every live player with any part of their shape inside the cone: within `range` of the eye and
// within `halfAngle` of the look direction, widened by the part's radius, with a clear line from
// the eye to it. No headshots.
export function findConeHits<T extends Target>(
  shooter: Shooter,
  players: Iterable<T>,
  range: number,
  halfAngle: number,
  structures: Structures = WORLD_STRUCTURES,
): Hit<T>[] {
  const dir = classOf(shooter.avatar).aim(shooter);
  const o = eyeOf(shooter);
  const hits: Hit<T>[] = [];
  for (const p of players) {
    if (p.id === shooter.id || spared(p)) continue;
    const part = inCone(o, dir, classOf(p.avatar).hitShape(p), range, halfAngle, structures);
    if (part !== null) hits.push({ target: p, headshot: false, part });
  }
  return hits;
}

// Everyone a strike lands on (avatars.ts `Strike`): every live player with any of their shape
// within its reach of the middle of the striker's body and within its arc of the way the body
// faces, level across the floor wherever the look is tipped, with a clear line from there to them.
// No headshots.
export function findStrikeHits<T extends Target>(
  striker: Pick<Shooter, 'id' | 'pos' | 'yaw' | 'avatar'>,
  players: Iterable<T>,
  strike: Pick<Strike, 'reach' | 'arc'>,
  structures: Structures = WORLD_STRUCTURES,
): Hit<T>[] {
  const { o, dir } = strikeCone(striker);
  const hits: Hit<T>[] = [];
  for (const p of players) {
    if (p.id === striker.id || spared(p)) continue;
    const part = inCone(o, dir, classOf(p.avatar).hitShape(p), strike.reach, strike.arc, structures);
    if (part !== null) hits.push({ target: p, headshot: false, part });
  }
  return hits;
}

// Where a strike's cone starts, the middle of the striker's body, and the way it points: the way the
// body faces, level whatever its pitch.
export function strikeCone(striker: Pick<Shooter, 'pos' | 'yaw' | 'avatar'>): { o: Vec3; dir: Vec3 } {
  const o = {
    x: striker.pos.x,
    y: capsuleFeetY(striker.pos.y) + AVATARS[striker.avatar].hitbox.top / 2,
    z: striker.pos.z,
  };
  return { o, dir: lookDirection(striker.yaw, 0) };
}

// The part of `shape` the cone takes in, or null: a weak point where the shooter is under it,
// else the body.
function inCone(
  o: Vec3,
  d: Vec3,
  shape: HitShape,
  range: number,
  halfAngle: number,
  structures: Structures,
): HitPart | null {
  if (shape.kind === 'spheres') {
    let part: HitPart | null = null;
    for (const s of shape.spheres) {
      if (s.weak !== undefined && o.y >= s.y) continue;
      if (!sphereInCone(o, d, s, s.r, range, halfAngle) || !structures.clear(o, s)) continue;
      if (s.weak !== undefined) return s.weak;
      part = 'body';
    }
    return part;
  }
  const { eye, box } = shape;
  const a = capsuleFeetY(eye.y);
  const b = a + box.top;
  const steps = 8;
  for (let i = 0; i <= steps; i++) {
    const c = { x: eye.x, y: a + ((b - a) * i) / steps, z: eye.z };
    if (sphereInCone(o, d, c, box.radius, range, halfAngle)) return structures.clear(o, eye) ? 'body' : null;
  }
  return null;
}

// Whether the sphere at `c` of radius `r` is within `range` of `o` and any of it within `halfAngle`
// of the ray from there along `d`.
function sphereInCone(o: Vec3, d: Vec3, c: Vec3, r: number, range: number, halfAngle: number): boolean {
  const lx = c.x - o.x;
  const ly = c.y - o.y;
  const lz = c.z - o.z;
  const dist = Math.hypot(lx, ly, lz);
  if (dist > range + r) return false;
  if (dist <= r) return true;
  const cos = (lx * d.x + ly * d.y + lz * d.z) / dist;
  const angle = Math.acos(Math.max(-1, Math.min(1, cos)));
  return angle <= halfAngle + Math.asin(Math.min(1, r / dist));
}

// Whether any of `shape` is within `r` of `c`.
export function touches(shape: HitShape, c: Vec3, r: number): boolean {
  if (shape.kind === 'spheres')
    return shape.spheres.some((s) => Math.hypot(s.x - c.x, s.y - c.y, s.z - c.z) <= s.r + r);
  const feet = capsuleFeetY(shape.eye.y);
  const y = Math.max(feet, Math.min(feet + shape.box.top, c.y));
  return Math.hypot(shape.eye.x - c.x, y - c.y, shape.eye.z - c.z) <= shape.box.radius + r;
}

export function findHit<T extends Target>(
  shooter: Shooter,
  players: Iterable<T>,
  range: number,
  structures: Structures = WORLD_STRUCTURES,
): Hit<T> | null {
  const dir = classOf(shooter.avatar).aim(shooter);
  const o = eyeOf(shooter);
  let best: Hit<T> | null = null;
  let bestT = Math.min(range, structures.raycast(o, dir, range)); // the shot stops at the first wall
  for (const p of players) {
    if (p.id === shooter.id || spared(p)) continue;
    const hit = rayShape(o, dir, classOf(p.avatar).hitShape(p), bestT);
    if (hit && hit.t < bestT) {
      bestT = hit.t;
      best = { target: p, headshot: hit.part === 'head', part: hit.part };
    }
  }
  return best;
}

// How far a ray from `o` along `d` gets, up to `range`: to the first wall or live player other than
// `selfId`. What the camera's centre ray lands on, for the third-person view's aim.
export function reach<T extends Target>(
  o: Vec3,
  d: Vec3,
  players: Iterable<T>,
  range: number,
  selfId: string,
  structures: Structures = WORLD_STRUCTURES,
): number {
  let best = Math.min(range, structures.raycast(o, d, range));
  for (const p of players) {
    if (p.id === selfId || spared(p)) continue;
    const hit = rayShape(o, d, classOf(p.avatar).hitShape(p), best);
    if (hit && hit.t < best) best = hit.t;
  }
  return best;
}

// Where the ray first enters the shape within maxT, and what part that is: a capsule's head band
// or body; or of spheres, a weak point's (reached only by a ray coming up from below, and taken
// before the head and body spheres, which reach well under the underside it's set in), else the
// nearest of the head and the body.
function rayShape(o: Vec3, d: Vec3, shape: HitShape, maxT: number): { t: number; part: HitPart } | null {
  if (shape.kind === 'capsule') {
    const t = rayCapsule(o, d, shape.eye, shape.box, maxT);
    return t === null ? null : { t, part: isHeadshot(o.y + d.y * t, shape.eye.y, shape.box) ? 'head' : 'body' };
  }
  const nearest = (spheres: Sphere[]) => {
    let best: { t: number; sphere: Sphere } | null = null;
    for (const s of spheres) {
      const t = raySphere(o, d, s, s.r);
      if (t !== null && t <= maxT && (best === null || t < best.t)) best = { t, sphere: s };
    }
    return best;
  };
  const weak = d.y > 0 ? nearest(shape.spheres.filter((s) => s.weak !== undefined)) : null;
  if (weak?.sphere.weak !== undefined) return { t: weak.t, part: weak.sphere.weak };
  const best = nearest(shape.spheres.filter((s) => s.weak === undefined));
  return best && { t: best.t, part: best.sphere.head ? 'head' : 'body' };
}

// Distance along the ray to the hitbox of a player whose eyes are at `eye`, or null. Checks the ray
// against spheres of the hitbox's radius strung along its axis, one every half radius or closer.
function rayCapsule(o: Vec3, d: Vec3, eye: Vec3, box: Hitbox, maxT: number): number | null {
  const a = { x: eye.x, y: capsuleFeetY(eye.y), z: eye.z };
  const b = { x: eye.x, y: a.y + box.top, z: eye.z };
  let bestT: number | null = null;
  const steps = Math.max(8, Math.ceil(box.top / (box.radius / 2)));
  for (let i = 0; i <= steps; i++) {
    const s = i / steps;
    const c = { x: a.x + (b.x - a.x) * s, y: a.y + (b.y - a.y) * s, z: a.z + (b.z - a.z) * s };
    const t = raySphere(o, d, c, box.radius);
    if (t !== null && t <= maxT && (bestT === null || t < bestT)) bestT = t;
  }
  return bestT;
}

function raySphere(o: Vec3, d: Vec3, c: Vec3, r: number): number | null {
  const lx = c.x - o.x;
  const ly = c.y - o.y;
  const lz = c.z - o.z;
  const tca = lx * d.x + ly * d.y + lz * d.z;
  if (tca < 0) return null;
  const d2 = lx * lx + ly * ly + lz * lz - tca * tca;
  if (d2 > r * r) return null;
  const thc = Math.sqrt(r * r - d2);
  return Math.max(0, tca - thc);
}
