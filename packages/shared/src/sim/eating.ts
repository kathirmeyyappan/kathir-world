// Being eaten (avatars.ts `Tongue`): caught on a tongue's tip, carried on it into the mouth of
// whoever stuck it out, and laid behind them in an egg, which its player breaks out of by holding
// their movement keys. Whoever is on a tongue or in a mouth is put there by the Room each tick
// (`stepEating`); what an eaten body does itself is `stepEaten`, which the Room and the client's
// prediction both run (player.ts).
import { AVATARS, eyeOf, tongueOf, type Tongue } from './avatars';
import { classOf } from './classes';
import type { Structures } from './collision';
import { touches } from './combat';
import { EYE_HEIGHT, PLAYER_RADIUS } from './constants';
import type { InputFrame, PlayerState, Vec3 } from './types';
import { placeWalker, throwWalker } from './walker';

export type Eaten =
  // On the tongue of the player `by` and then in their mouth, `t` seconds since it caught them.
  | { in: 'mouth'; by: string; t: number }
  // In an egg spotted in `colour`, laid `t` seconds ago, its player's keys held `mash` seconds of that.
  | { in: 'egg'; colour: string; t: number; mash: number }
  // Out of one `t` seconds ago: free, and not to be caught again yet.
  | { in: 'out'; t: number };

export const EGG = {
  least: 2, // seconds it holds whatever its player does
  mash: 1, // seconds of movement keys held in it that break it, once it has held that long
  most: 6, // seconds until it breaks by itself
  spared: 3, // seconds out of one before its player can be caught again
  // The throw it's laid with (walker.ts `throwWalker`): out behind whoever lays it, and up.
  pop: { speed: 3, lift: 4 },
};
const LAID = 0.9; // metres behind whoever lays it that an egg comes out, where a body fits there

// Whether a body is in a mouth or an egg: its keys move nothing, and it does nothing.
export function captive(p: Pick<PlayerState, 'eaten'>): boolean {
  return p.eaten !== null && p.eaten.in !== 'out';
}

// The share of its reach a tongue's tip is out, `t` seconds after its press.
export function tongueOut(tongue: Tongue, t: number | null): number {
  if (t === null) return 0;
  return t < tongue.out ? t / tongue.out : Math.max(0, 1 - (t - tongue.out) / tongue.back);
}

// Where the tip of `p`'s tongue is: out of its mouth the way it looks.
export function tongueTip(p: PlayerState, tongue: Tongue): Vec3 {
  const eye = eyeOf(p);
  const far = tongue.lips + tongue.reach * tongueOut(tongue, p.tongue);
  const flat = Math.cos(p.pitch) * far;
  return {
    x: eye.x + Math.sin(p.yaw) * flat,
    y: eye.y - tongue.mouth - Math.sin(p.pitch) * far,
    z: eye.z + Math.cos(p.yaw) * flat,
  };
}

// One tick of being eaten, for a body that is: its clocks run on, an egg held long enough breaks
// as its player's keys are held, or by itself. Returns the frame the rest of its step is taken on:
// `input` with the keys let go while it's held, so an egg falls, slides and is thrown as a body is.
export function stepEaten(p: PlayerState, input: InputFrame | null, dt: number): InputFrame | null {
  const eaten = p.eaten;
  if (!eaten) return input;
  if (p.dead) {
    p.eaten = null;
    return input;
  }
  eaten.t += dt;
  if (eaten.in === 'out') {
    if (eaten.t >= EGG.spared) p.eaten = null;
    return input;
  }
  if (eaten.in === 'egg') {
    if (input && (input.mx !== 0 || input.my !== 0)) eaten.mash += dt;
    if (eaten.t >= EGG.most || (eaten.t >= EGG.least && eaten.mash >= EGG.mash)) p.eaten = { in: 'out', t: 0 };
  }
  return input && { ...input, mx: 0, my: 0, jump: false, shortHop: false, actions: [] };
}

// One tick of the eating among `bodies`, everyone the world can touch, each having taken its own
// step: whoever is in a mouth is carried on its tongue's tip, laid as an egg `swallow` seconds
// after being caught, or let go where the mouth is no longer there to hold them; then every tongue
// that's out with nothing in its mouth catches the nearest body on foot its tip touches, in its
// sight.
export function stepEating(bodies: PlayerState[], structures: Structures): void {
  const full = new Set<string>();
  for (const victim of bodies) {
    if (victim.eaten?.in !== 'mouth') continue;
    const { by, t } = victim.eaten;
    const eater = bodies.find((p) => p.id === by);
    const tongue = eater && !eater.dead && !eater.riding && !captive(eater) ? tongueOf(eater.avatar) : null;
    if (!eater || !tongue) {
      placeWalker(victim, victim.pos);
      victim.eaten = { in: 'out', t: 0 };
    } else if (t >= tongue.swallow) lay(eater, victim, structures);
    else {
      const tip = tongueTip(eater, tongue);
      victim.pos = { x: tip.x, y: tip.y - AVATARS[victim.avatar].hitbox.top / 2 + EYE_HEIGHT, z: tip.z };
      full.add(by);
    }
  }
  for (const eater of bodies) {
    const tongue = tongueOf(eater.avatar);
    if (!tongue || eater.tongue === null || eater.dead || captive(eater) || full.has(eater.id)) continue;
    const tip = tongueTip(eater, tongue);
    const eye = eyeOf(eater);
    const far = (p: PlayerState) => Math.hypot(p.pos.x - eye.x, p.pos.y - eye.y, p.pos.z - eye.z);
    const [victim] = bodies
      .filter(
        (p) =>
          p !== eater &&
          !p.dead &&
          !p.riding &&
          (p.mounted?.as === 'off' || p.mounted?.with !== eater.id) && // not its own rider or steed
          p.eaten === null &&
          classOf(p.avatar).id === 'walker' &&
          touches(classOf(p.avatar).hitShape(p), tip, tongue.radius) &&
          structures.clear(eye, p.pos),
      )
      .sort((a, b) => far(a) - far(b));
    if (!victim) continue;
    placeWalker(victim, victim.pos);
    victim.eaten = { in: 'mouth', by: eater.id, t: 0 };
  }
}

// Lays `victim` in an egg behind `eater`, where a body fits there, else where the eater stands,
// popped out and up.
function lay(eater: PlayerState, victim: PlayerState, structures: Structures): void {
  const back = { x: -Math.sin(eater.facing), z: -Math.cos(eater.facing) };
  const feet = eater.pos.y - EYE_HEIGHT;
  const fits = structures.as('walker', () =>
    structures.fits(
      eater.pos.x + back.x * LAID,
      eater.pos.z + back.z * LAID,
      feet,
      AVATARS[victim.avatar].hitbox.top,
      PLAYER_RADIUS,
    ),
  );
  const out = fits ? LAID : 0;
  placeWalker(victim, { x: eater.pos.x + back.x * out, y: eater.pos.y, z: eater.pos.z + back.z * out });
  throwWalker(victim, { x: back.x * EGG.pop.speed, y: EGG.pop.lift, z: back.z * EGG.pop.speed }, 0);
  victim.eaten = { in: 'egg', colour: eater.color, t: 0, mash: 0 };
}
