// A player's tick: the look and item every class shares, then the movement of its class
// (classes.ts). Runs identically on the server (authoritative) and the client (prediction), so it
// must stay pure: no Babylon, no DOM, no time reads.
import { MAX_PITCH } from './constants';
import { AVATARS, type AvatarId } from './avatars';
import { classOf, heartsOf, lifeOf } from './classes';
import type { Structures } from './collision';
import { stepEaten } from './eating';
import { ITEMS, createItem, nextFuel, type ItemState } from './items';
import type { InputFrame, PlayerState, Vec3 } from './types';
import { isGrounded } from './walker';
import { WORLD_STRUCTURES } from './world';

export function createPlayer(id: string, name: string, color: string, spawn: Vec3, bot = false): PlayerState {
  const p: PlayerState = {
    id,
    name,
    bot,
    color,
    pos: { x: spawn.x, y: spawn.y, z: spawn.z },
    vy: 0,
    vx: 0,
    vz: 0,
    thrown: null,
    leap: false,
    rest: 0,
    hop: 0,
    down: 0,
    pound: null,
    crouch: false,
    backflip: false,
    strike: null,
    tongue: null,
    eaten: null,
    floating: false,
    floated: 0,
    climb: null,
    walk: 0,
    yaw: 0,
    pitch: 0,
    facing: 0,
    lastSeq: 0,
    reading: null,
    boost: 0,
    chilled: 0,
    item: null,
    gear: null,
    scoped: false,
    firing: false,
    thrusting: false,
    avatar: 'standard',
    dragon: null,
    avatarLocked: false,
    riding: null,
    mounted: null,
    hearts: heartsOf('standard'),
    kills: 0,
    deaths: 0,
    body: 1,
    dead: false,
    ghost: false,
  };
  classOf('standard').enter(p);
  return p;
}

export function clonePlayer(p: PlayerState): PlayerState {
  return {
    ...p,
    pos: { ...p.pos },
    climb: p.climb && { ...p.climb },
    pound: p.pound && { ...p.pound },
    eaten: p.eaten && { ...p.eaten },
    mounted: p.mounted && { ...p.mounted },
    item: p.item && { ...p.item },
    gear: p.gear && { ...p.gear },
    dragon: p.dragon && {
      ...p.dragon,
      dir: { ...p.dragon.dir },
      head: { ...p.dragon.head },
      spine: [...p.dragon.spine],
      shattered: [...p.dragon.shattered],
    },
  };
}

// Puts `p` in `avatar`. A new look is a new body, its class's state made over (a dragon of another
// shape); a new class also drops the old class's state and the kit where the class has none, at
// the same eye point. A look with the same life keeps the hearts it had, and one with another life
// of hearts in the same class keeps the share of a full one it had (Gary's five at half are a
// walker's ten at half), so a change of skin is no heal; any other starts its life full (crystals
// are whole, one to a weak point, and a new class is a new body). The look's own item is held for
// good, and put down when the look is left. In `color` where one is given.
export function becomeAvatar(p: PlayerState, avatar: AvatarId, color: string | null = null): void {
  const from = classOf(p.avatar);
  const to = classOf(avatar);
  const hadOwn = AVATARS[p.avatar].item !== null;
  const changed = avatar !== p.avatar;
  const newLife = lifeOf(avatar) !== lifeOf(p.avatar);
  const hearts = (id: AvatarId) => lifeOf(id).sprite === 'heart';
  const share = to === from && hearts(p.avatar) && hearts(avatar) ? p.hearts / heartsOf(p.avatar) : 1;
  p.avatar = avatar;
  if (color) p.color = color;
  if (newLife && !p.dead) p.hearts = heartsOf(avatar) * share;
  if (to !== from) from.exit(p);
  if (changed) to.enter(p);
  if (to !== from) {
    p.vy = 0;
    if (!to.kit) {
      p.gear = null;
      p.boost = 0;
    }
  }
  if (AVATARS[avatar].item || hadOwn) p.item = ownItem(avatar);
}

// The look's own item, locked, else nothing.
function ownItem(avatar: AvatarId): ItemState | null {
  const id = AVATARS[avatar].item;
  return id ? createItem(id, true) : null;
}

// Weapon actions from the frame. Scope is a level the client reports; firing is for hold items
// and needs fuel, which burns while firing and refills otherwise. Pure, so the local fuel gauge
// and scope state predict exactly. Tap shots are events the Room resolves.
function stepItem(p: PlayerState, input: InputFrame | null, dt: number): void {
  const item = p.item;
  if (!item || p.dead) {
    p.scoped = false;
    p.firing = false;
    return;
  }
  const spec = ITEMS[item.id];
  const held = input ? input.actions : [];
  p.scoped = !!spec.actions.scope && held.includes('scope');
  const wantsFire = spec.actions.shoot === 'hold' && held.includes('shoot') && (!spec.fireNeedsScope || p.scoped);
  p.firing = wantsFire && (item.fuel === null || item.fuel > 0);
  if (item.fuel !== null && spec.fuelSeconds !== null) {
    item.fuel = nextFuel(item.fuel, spec.fuelSeconds, p.firing, !p.firing, dt);
    if (item.fuel === 0) p.firing = false; // the tank ran dry this tick
  }
}

// Advances one player by `dt`. A null input means no frame arrived: the class's own physics still
// apply. Returns how fast they were falling if they landed this step (m/s, downward), else 0; the
// Room turns that into fall damage.
// What a frame says that isn't movement: where the player looks (the client's say), the cube it's
// reading, and that it's been taken.
export function takeLook(p: PlayerState, input: InputFrame): void {
  p.lastSeq = input.seq;
  p.yaw = input.yaw;
  p.pitch = Math.max(-MAX_PITCH, Math.min(MAX_PITCH, input.pitch));
  p.reading = input.reading;
}

// Whether `p` is a body on foot that the cubes stop and that stops them (cubes.ts): stepped on its
// own, and no ghost.
export function meetsCubes(p: PlayerState): boolean {
  return (
    classOf(p.avatar).id === 'walker' && !p.ghost && !p.riding && p.mounted?.as !== 'rider' && p.eaten?.in !== 'mouth'
  );
}

// Runs `fn` with the structures as `p` meets them in its own step: cubes for a body on foot, no doors
// for a ghost.
export function asBody<T>(p: PlayerState, structures: Structures, fn: () => T): T {
  return p.ghost ? structures.as('ghost', fn) : meetsCubes(p) ? structures.as('walker', fn) : fn();
}

// Whether `p` stands on something, as its own step would find it.
export function stands(p: PlayerState, structures: Structures = WORLD_STRUCTURES): boolean {
  return asBody(p, structures, () => isGrounded(p, structures));
}

export function stepPlayer(
  p: PlayerState,
  input: InputFrame | null,
  dt: number,
  structures: Structures = WORLD_STRUCTURES,
): number {
  if (input) takeLook(p, input);
  const keys = stepEaten(p, input, dt);
  stepItem(p, keys, dt);
  p.walk = 0; // a class that walks sets it
  if (p.eaten?.in === 'mouth') return 0; // carried there by the Room (eating.ts)
  const step = () => classOf(p.avatar).step(p, keys, dt, structures);
  const landing = asBody(p, structures, step);
  p.boost = Math.max(0, p.boost - dt);
  p.chilled = Math.max(0, p.chilled - dt);
  return landing;
}
