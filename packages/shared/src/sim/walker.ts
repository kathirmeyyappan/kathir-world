// A player on foot: everyone but the dragons. Walks, jumps, falls, lands, climbs steps and ramps,
// slides on ice, and flies on a jetpack, all against the structures; a shot has to land in their
// avatar's capsule. The sim half of the walker class (classes.ts); the look and the held item are
// applied before it runs (player.ts).
import {
  AVATARS,
  buildOf,
  chainOf,
  climbSpeedOf,
  crouchOf,
  floatOf,
  jumpVelocityOf,
  leapOf,
  poundOf,
  strikeOf,
  tongueOf,
  saddleOf,
  walkSpeedOf,
  type AvatarId,
  type Pound,
} from './avatars';
import type { ClassSpec } from './classes';
import {
  CHILLED_SPEED_MULTIPLIER,
  EYE_HEIGHT,
  GRAVITY,
  LEAP_REST,
  RUN_MULTIPLIER,
  SCOPED_SPEED_MULTIPLIER,
  SHORT_HOP,
  SHORT_HOP_RISE,
  SLIDE_SPEED,
  SPEEDY_MULTIPLIER,
  STEP_DOWN,
  STEP_UP,
  TICK_DT,
} from './constants';
import type { Body, Structures } from './collision';
import { MAX_HEARTS, dropSpeed } from './health';
import { stepGear, thrust } from './gear';
import { lookDirection } from './look';
import { SURFACES } from './surfaces';
import type { InputFrame, PlayerState, Vec3 } from './types';
import { SEATED } from './vehicles/karts';
import { WORLD_STRUCTURES } from './world';

const MOVED_OVER = 1; // metres a body moves at most for the room a bigger look needs

export const WALKER: ClassSpec = {
  id: 'walker',
  life: { hearts: MAX_HEARTS, row: 5, sprite: 'heart' },
  kit: true,
  bots: true,
  actions: {},
  actionTicks: 0,
  keysApart: false,
  // Off any wall it's too wide to stand that near to, and out from under what it's too tall for,
  // where that's no more than MOVED_OVER and has no wall between: one would stop the body it was
  // further than the new one's radius short.
  room(p, avatar, structures) {
    const at = { ...p.pos };
    const body = bodyAt(at, avatar);
    structures.move(at, 0, 0, body);
    const [dx, dz] = [at.x - p.pos.x, at.z - p.pos.z];
    const walked = { ...p.pos };
    structures.move(walked, dx, dz, walkerBody(p));
    if (Math.hypot(dx, dz) > MOVED_OVER || Math.hypot(at.x - walked.x, at.z - walked.z) > body.radius) return null;
    return isClear(at, avatar, structures) || !isClear(p.pos, p.avatar, structures) ? at : null;
  },
  enter() {},
  exit: (p) => {
    endMoves(p);
    p.eaten = null;
  },
  step(p, input, dt, structures) {
    const from = { x: p.pos.x, z: p.pos.z };
    const landing = stepWalker(p, input, dt, structures);
    turnBody(p, from, dt, structures);
    return landing;
  },
  aim: (p) => lookDirection(p.yaw, p.pitch),
  // Sat in a kart or on a saddle (mounts.ts), from the seat up.
  hitShape: (p) => {
    const box = AVATARS[p.avatar].hitbox;
    const sat = p.riding || p.mounted?.as === 'rider';
    return { kind: 'capsule', eye: p.pos, box: sat ? { ...box, top: box.top * SEATED } : box };
  },
  // Under the feet.
  lies: (p, structures) => [
    { x: p.pos.x, y: structures.groundAt(p.pos.x, p.pos.z, p.pos.y - EYE_HEIGHT + 0.01), z: p.pos.z },
  ],
};

// Puts a walker with its eyes at `eye`, at rest, whatever move it was in (a teleport).
export function placeWalker(p: PlayerState, eye: Vec3): void {
  endMoves(p);
  p.pos = { ...eye };
  p.vx = p.vy = p.vz = 0;
  p.thrown = null;
}

// M/s across the floor that is going somewhere: under it the body keeps the way it faced.
export const GOING = 0.4;

// Turns the body for this tick (PlayerState.facing), having moved from `from`: to its look with
// something to aim, to the ladder on one, the way it went when it went somewhere, and as it was
// when dead or standing.
function turnBody(p: PlayerState, from: { x: number; z: number }, dt: number, structures: Structures): void {
  if (p.dead) return;
  if (p.climb) p.facing = structures.ladderFacing(p.climb.piece, p.climb.side);
  else if (p.item) p.facing = p.yaw;
  else {
    const dx = p.pos.x - from.x;
    const dz = p.pos.z - from.z;
    if (Math.hypot(dx, dz) > GOING * dt) p.facing = Math.atan2(dx, dz);
  }
}

// Out of whatever move the body was in: off a ladder, out of a jump's chain, a pound, a crouch, a
// float and a strike, its tongue back in.
function endMoves(p: PlayerState): void {
  p.climb = null;
  p.leap = false;
  p.rest = 0;
  p.hop = 0;
  p.pound = null;
  p.crouch = p.backflip = p.floating = false;
  p.floated = 0;
  p.strike = null;
  p.tongue = null;
}

// Standing on the floor or on a structure's top: eyes no higher than EYE_HEIGHT above it.
export function isGrounded(p: PlayerState, structures: Structures = WORLD_STRUCTURES): boolean {
  return p.pos.y <= structures.groundAt(p.pos.x, p.pos.z, p.pos.y - EYE_HEIGHT + STEP_UP) + EYE_HEIGHT;
}

// One tick of walking. A null input means no frame arrived: gravity still applies. Returns how fast
// they were falling if they landed this step (m/s, downward), else 0.
export function stepWalker(p: PlayerState, input: InputFrame | null, dt: number, structures: Structures): number {
  const grounded = isGrounded(p, structures);
  const { height, radius } = buildOf(p.avatar);
  // A strike runs from its press through its windup and its recovery whatever else the body does,
  // on the ground, in the air or on a ladder; dying or a change of look ends it.
  const strike = strikeOf(p.avatar);
  if (p.strike !== null) {
    p.strike += dt;
    if (!strike || p.dead || p.strike >= strike.windup + strike.recover) p.strike = null;
  }
  if (strike && p.strike === null && !p.dead && input?.actions.includes('strike')) p.strike = 0;
  // A tongue is out from its press until it's back in, whatever else the body does, as a strike is.
  const tongue = tongueOf(p.avatar);
  if (p.tongue !== null) {
    p.tongue += dt;
    if (!tongue || p.dead || p.tongue >= tongue.out + tongue.back) p.tongue = null;
  }
  if (tongue && p.tongue === null && !p.dead && input?.actions.includes('tongue')) p.tongue = 0;
  // A look with a crouch is in it for as long as the action is held with its feet down (a tick
  // with no frame keeps what the last one held).
  const crouch = crouchOf(p.avatar);
  const held = input ? input.actions.includes('crouch') : p.crouch;
  p.crouch = crouch !== null && held && grounded && !p.dead && !p.climb && !p.pound;
  // Scoped (decided by the item step from this frame) slows the walk and pins them to the ground; an
  // ice hit's chill slows it too, and a crouch to a crawl. Holding the run speeds it up, whichever
  // way it goes, except scoped or crouched, and so does a boost: the faster of the two, never both.
  const fast = Math.max(
    p.boost > 0 ? SPEEDY_MULTIPLIER : 1,
    !p.scoped && !p.crouch && input?.actions.includes('run') ? RUN_MULTIPLIER : 1,
  );
  const ridden = p.mounted?.as === 'steed' ? saddleOf(p.avatar) : null; // mounts.ts
  const speed =
    (ridden?.walk ?? walkSpeedOf(p.avatar)) *
    fast *
    (p.scoped ? SCOPED_SPEED_MULTIPLIER : 1) *
    (p.chilled > 0 ? CHILLED_SPEED_MULTIPLIER : 1) *
    (p.crouch && crouch ? crouch.crawl : 1);
  if (p.climb) return climb(p, input, dt, structures);
  // A ground pound, from the press in the air until it's back on its feet, is all the body does;
  // dying, a throw or a change of look ends it.
  const pound = poundOf(p.avatar);
  if (p.pound && (!pound || p.dead || p.thrown !== null)) p.pound = null;
  if (pound && !p.pound && !grounded && !p.dead && input?.actions.includes('pound')) {
    p.pound = { stage: 'twirl', t: 0, from: p.pos.y };
    p.hop = 0;
    p.vx = p.vz = p.vy = 0;
    p.thrown = null;
    p.leap = p.backflip = p.floating = false;
    stepGear(p, [], grounded, dt);
    return 0;
  }
  if (pound && p.pound) return stepPound(p, p.pound, pound, grounded, dt, structures);
  // Holding forward at a ladder's face, on the ground or coming down past it, takes hold of it; and
  // backing onto one from beside its top, holding back, takes hold of its far face, to climb down.
  if (input && input.my !== 0 && !p.dead && p.vy <= 0 && !ridden) {
    const backing = input.my < 0;
    const hold = structures.ladderAt(p.pos.x, p.pos.z, p.pos.y - EYE_HEIGHT, p.yaw, backing);
    if (hold && takeHold(p, backing ? { ...hold, side: flipped(hold.side) } : hold, structures, backing))
      return climb(p, input, dt, structures);
  }
  if (grounded) p.rest = Math.max(0, p.rest - dt);
  // A chain of jumps runs on only while each is taken soon after the last one lands.
  const chain = chainOf(p.avatar);
  if (grounded) p.down = Math.min(1, p.down + dt);
  if (!chain || (grounded && p.down > chain.gap)) p.hop = 0;
  if (input?.jump && grounded && !p.dead && !p.scoped && p.rest === 0) {
    const takeoff = structures.footing(p.pos.x, p.pos.z, p.pos.y - EYE_HEIGHT + STEP_UP, radius);
    const grip = SURFACES[takeoff.surface].grip;
    const jump = jumpVelocityOf(p.avatar);
    // A jump at a run, or out of a crawl, for a look with a long jump, is one whatever is underfoot:
    // it rises a share of its jump under a share of gravity.
    const moving = input.mx !== 0 || input.my !== 0;
    const leap = moving && (p.crouch || input.actions.includes('run')) ? leapOf(p.avatar) : null;
    // A jump out of a crouch held still is a backflip, higher than the jump; any other plain jump
    // is the next of its look's chain, each rising that much higher than the last.
    const flip = p.crouch && crouch && !leap ? crouch.flip : null;
    p.hop = chain && !leap && flip === null ? (p.hop % chain.jumps) + 1 : 0;
    const up = leap
      ? jump * Math.sqrt(leap.rise * leap.float)
      : jump * Math.sqrt(flip ?? (chain ? chain.rise ** (p.hop - 1) : 1));
    if (grip === Infinity && leap) {
      // Off a sure footing it goes the way the keys go at a multiple of its run, the keys left
      // little grip on it.
      const fly = (walkSpeedOf(p.avatar) * RUN_MULTIPLIER * leap.speed) / Math.hypot(input.mx, input.my);
      const sinY = Math.sin(p.yaw);
      const cosY = Math.cos(p.yaw);
      p.vx = (sinY * input.my + cosY * input.mx) * fly;
      p.vz = (cosY * input.my - sinY * input.mx) * fly;
      p.vy = up;
      p.thrown = leap.grip;
    } else if (grip === Infinity) p.vy = up;
    else {
      // Ice pushes back only square to itself, so the feet push off it along its normal: straight
      // up on the flat, and on a slope partly downhill, shedding whatever climb the walk had. That
      // is a throw, with the keys left the grip the ice gave them; a long jump off it has no
      // launch across the ice either, and flies with whatever the walk had.
      const { x: sx, z: sz } = takeoff.slope;
      const len = Math.hypot(sx, 1, sz);
      throwWalker(p, { x: (-up * sx) / len, y: up / len, z: (-up * sz) / len }, grip);
    }
    p.leap = leap !== null;
    p.backflip = flip !== null;
    p.crouch = false;
  }
  if (input?.shortHop) shortHop(p);
  const push = stepGear(p, input ? input.actions : [], grounded, dt);

  // Vertical: fall (or brake and rise on the gear's push), stop the head at any underside above it,
  // land on the highest top within a step of where the feet were.
  const feet = p.pos.y - EYE_HEIGHT;
  const ceiling = structures.ceilingAt(p.pos.x, p.pos.z, feet + height);
  if (push) p.leap = p.backflip = false;
  if (push) p.hop = 0;
  // A float holds a fall: taken up with its action held coming down, and float left, it's turned
  // toward the float's own speed, and kept there for as long as the action is held. A fall still
  // coming round to that speed spends none of the float.
  const float = floatOf(p.avatar);
  const floats = input ? input.actions.includes('float') : p.floating;
  const afloat = float !== null && floats && !grounded && !push && !p.dead && !p.leap && p.floated < float.seconds;
  p.floating = afloat && (p.floating || p.vy <= 0);
  const turned =
    !p.floating || !float
      ? -Infinity
      : float.pull
        ? Math.min(float.speed, p.vy + Math.max(float.pull, (float.brake ?? 0) * (float.speed - p.vy)) * dt)
        : float.speed;
  if (p.floating && float) {
    if (turned >= float.speed) p.floated += dt;
    p.backflip = false;
  }
  p.vy = Math.max(turned, p.vy - GRAVITY * (p.leap ? (leapOf(p.avatar)?.float ?? 1) : 1) * dt);
  if (push) p.vy = thrust(p.vy, push, dt);
  p.pos.y += p.vy * dt;
  if (p.pos.y - EYE_HEIGHT + height > ceiling) {
    p.pos.y = ceiling - height + EYE_HEIGHT;
    p.vy = Math.min(p.vy, 0);
  }
  const floor = structures.groundAt(p.pos.x, p.pos.z, feet + STEP_UP) + EYE_HEIGHT;
  let landing = 0;
  if (p.pos.y < floor) {
    landing = Math.max(0, -p.vy);
    p.pos.y = floor;
    p.vy = 0;
  }
  const standing = p.pos.y <= floor;
  if (standing) {
    if (!grounded) p.down = 0;
    if (p.leap) p.rest = LEAP_REST;
    p.thrown = null;
    p.leap = p.backflip = p.floating = false;
    p.floated = 0;
  }

  // Across the floor: where the keys send the walk, at its speed. On a sure footing, and in the
  // air on its own feet, that's the walk itself; on a slippery one the feet only bend the momentum
  // the walk has, and thrown they bend the flight at the throw's grip, unless a jet's push is
  // something to push against.
  let wantX = 0;
  let wantZ = 0;
  if (input && !p.dead && (input.mx !== 0 || input.my !== 0)) {
    const sinY = Math.sin(p.yaw);
    const cosY = Math.cos(p.yaw);
    wantX = sinY * input.my + cosY * input.mx;
    wantZ = cosY * input.my - sinY * input.mx;
    const len = Math.hypot(wantX, wantZ);
    if (len > 1) {
      wantX /= len;
      wantZ /= len;
    }
    wantX *= speed;
    wantZ *= speed;
  }
  const feetNow = p.pos.y - EYE_HEIGHT;
  const footing = standing ? structures.footing(p.pos.x, p.pos.z, feetNow + STEP_UP, radius) : null;
  const grip = footing ? SURFACES[footing.surface].grip : Infinity;
  if (footing && grip < Infinity) slide(p, wantX, wantZ, grip, footing.slope, dt);
  else if (p.thrown !== null && !push) {
    if (wantX !== 0 || wantZ !== 0) [p.vx, p.vz] = bend(p.vx, p.vz, wantX, wantZ, p.thrown, dt);
  } else {
    p.vx = wantX;
    p.vz = wantZ;
  }

  if (p.vx !== 0 || p.vz !== 0) {
    const fromX = p.pos.x;
    const fromZ = p.pos.z;
    structures.move(p.pos, p.vx * dt, p.vz * dt, walkerBody(p));
    // Walking keeps a standing player on the ground: up a step or ramp, down a gentle drop. A rise
    // with no room over it for the body's height is a wall.
    const ground = structures.groundAt(p.pos.x, p.pos.z, feetNow + STEP_UP);
    const over = Math.max(ground, feetNow + height);
    if (ground > feetNow && structures.ceilingAt(p.pos.x, p.pos.z, over) < ground + height) {
      p.pos.x = fromX;
      p.pos.z = fromZ;
    } else if (standing && ground >= feetNow - STEP_DOWN) p.pos.y = ground + EYE_HEIGHT;
    // What the walk managed is what it keeps: a wall takes the momentum into it.
    p.vx = (p.pos.x - fromX) / dt;
    p.vz = (p.pos.z - fromZ) / dt;
  }
  // Stepping off ice is a throw as much as a jump off it: the keys get no grip back in the air.
  if (footing && grip < Infinity && !isGrounded(p, structures)) p.thrown = grip;
  // The feet's own walk, to a tenth: a slippery footing takes the keys' walk out of their step.
  const pace = grip < Infinity ? Math.hypot(wantX, wantZ) : Math.hypot(p.vx, p.vz);
  p.walk = Math.round(pace * 10) / 10;
  return landing;
}

// A plain jump (any of a chain's but its last) whose key is let go within SHORT_HOP of its takeoff
// is a short hop: its rise is cut to what tops it out at SHORT_HOP_RISE of the jump's height. The
// height it has risen is read off how much of its takeoff speed it has lost, so the cut needs no
// record of the takeoff: what's left to rise, (vy² − (1 − SHORT_HOP_RISE)·v0²) / 2g, is the short
// hop's height less the height already risen. A long jump, a backflip and a chain's last jump
// (Mario's triple, a somersault timed to its whole flight) are moves of their own, and keep their
// flight.
function shortHop(p: PlayerState): void {
  if (p.leap || p.backflip || p.floating || p.dead || p.vy <= 0) return;
  const chain = chainOf(p.avatar);
  if (chain && (p.hop === 0 || p.hop === chain.jumps)) return;
  const takeoff = jumpVelocityOf(p.avatar) * Math.sqrt(chain ? chain.rise ** (p.hop - 1) : 1);
  if (takeoff - p.vy > GRAVITY * (SHORT_HOP + TICK_DT / 2)) return;
  p.vy = Math.sqrt(Math.max(0, p.vy ** 2 - (1 - SHORT_HOP_RISE) * takeoff ** 2));
}

// What of a walker the structures stop as it moves across the floor.
export function walkerBody(p: PlayerState): Body {
  return bodyAt(p.pos, p.avatar);
}

function bodyAt(pos: Vec3, avatar: AvatarId): Body {
  const feet = pos.y - EYE_HEIGHT;
  const { height, radius } = buildOf(avatar);
  return { head: feet + height, reach: feet + STEP_UP, radius };
}

// Whether a body in `avatar` at `pos` (its eye point) is in nothing.
function isClear(pos: Vec3, avatar: AvatarId, structures: Structures): boolean {
  const feet = pos.y - EYE_HEIGHT;
  return (
    structures.fits(pos.x, pos.z, feet, buildOf(avatar).height) &&
    !structures.touches(pos.x, pos.z, bodyAt(pos, avatar))
  );
}

// One tick of a ground pound: hanging where it began while it turns over, then straight down from
// the pound's speed, then planted where it landed. Returns the landing's speed on the tick it
// lands, as a fall from rest where the pound began would have landed: the pound's own speed doesn't
// hurt its player, and whatever fall the body was in ended where it hung, so a pound begun low
// breaks a long fall and one begun high is the fall its height is.
function stepPound(
  p: PlayerState,
  state: NonNullable<PlayerState['pound']>,
  pound: Pound,
  grounded: boolean,
  dt: number,
  structures: Structures,
): number {
  stepGear(p, [], grounded, dt);
  p.vx = p.vz = 0;
  state.t += dt;
  if (state.stage === 'twirl') {
    p.vy = 0;
    if (state.t >= pound.twirl) {
      p.pound = { ...state, stage: 'drop', t: 0 };
      p.vy = -pound.speed;
    }
    return 0;
  }
  if (state.stage === 'land') {
    p.vy = 0;
    if (state.t >= pound.recover) p.pound = null;
    return 0;
  }
  const feet = p.pos.y - EYE_HEIGHT;
  p.vy -= GRAVITY * dt;
  p.pos.y += p.vy * dt;
  const floor = structures.groundAt(p.pos.x, p.pos.z, feet + STEP_UP) + EYE_HEIGHT;
  if (p.pos.y >= floor) return 0;
  p.pos.y = floor;
  p.vy = 0;
  p.pound = { ...state, stage: 'land', t: 0 };
  return dropSpeed(Math.max(0, state.from - floor));
}

const BACKED = 2; // metres under a ladder's top the feet are once they've backed onto it over that

// Takes hold of a ladder by the face a walker faces, or by the other face through it where there's
// no room for a body on that one (a rail at a ladder's top): the body comes to stand off the face,
// between the rails, still. Backing onto it over its top takes that face alone, BACKED down it (no
// lower than its foot), so the first rungs up don't step straight back over the top. False with no
// room.
function takeHold(
  p: PlayerState,
  hold: { piece: number; side: 1 | -1 },
  structures: Structures,
  backing = false,
): boolean {
  const { height, radius } = buildOf(p.avatar);
  const { base, top } = structures.ladderSpan(hold.piece);
  const feet = backing ? Math.max(base, top - BACKED) : p.pos.y - EYE_HEIGHT;
  for (const side of backing ? [hold.side] : [hold.side, flipped(hold.side)]) {
    const spot = structures.ladderSpot(hold.piece, side, feet);
    if (!structures.fits(spot.x, spot.z, feet, height, radius)) continue;
    p.climb = { piece: hold.piece, side, way: 1 };
    p.pos.x = spot.x;
    p.pos.y = feet + EYE_HEIGHT;
    p.pos.z = spot.z;
    p.vx = p.vz = p.vy = 0;
    p.thrown = null;
    p.leap = p.backflip = p.floating = false;
    p.floated = 0;
    p.hop = 0;
    return true;
  }
  return false;
}

function flipped(side: 1 | -1): 1 | -1 {
  return side === 1 ? -1 : 1;
}

// One tick on a ladder: up or down the rungs as the keys say, at the climber's speed along the rails
// (keeping to them where they lean), as far as the body fits (a face under a floor is climbed only
// up to its underside); over the top onto whatever is beyond the ladder there, holding up; off its
// foot, or onto whatever is under the feet, holding down; straight up and off it on a jump; and
// round to its other face, by its left or its right, on a swap (the client's A and D) where a body
// fits there, its width and all (never through a rail against the ladder, nor under a leaning
// ladder). Nothing pulls the body down, and it stays off the face.
function climb(p: PlayerState, input: InputFrame | null, dt: number, structures: Structures): number {
  const hold = p.climb!;
  const { base, top } = structures.ladderSpan(hold.piece);
  const rise = Math.cos(structures.ladderLean(hold.piece)); // metres up per metre along the rails
  const feet = p.pos.y - EYE_HEIGHT;
  const { height, radius } = buildOf(p.avatar);
  p.vx = p.vz = p.vy = 0;
  p.thrown = null;
  p.thrusting = false;
  if (!input || p.dead) return 0;
  if (input.jump) {
    p.climb = null;
    p.vy = jumpVelocityOf(p.avatar);
    return 0;
  }
  const way = input.actions.includes('swap-left') ? -1 : input.actions.includes('swap-right') ? 1 : 0;
  if (way !== 0) {
    const spot = structures.ladderSpot(hold.piece, flipped(hold.side), feet);
    if (structures.fits(spot.x, spot.z, feet, height, radius)) {
      hold.side = flipped(hold.side);
      hold.way = way;
      p.pos.x = spot.x;
      p.pos.z = spot.z;
    }
  }
  const my = Math.max(-1, Math.min(1, input.my));
  let next = feet + my * climbSpeedOf(p.avatar) * rise * dt;
  if (my > 0 && next >= top) {
    const beyond = structures.ladderSpot(hold.piece, flipped(hold.side), top);
    if (structures.fits(beyond.x, beyond.z, top, height, radius)) {
      p.climb = null;
      p.walk = 0;
      p.pos.x = beyond.x;
      p.pos.z = beyond.z;
      p.pos.y = top + EYE_HEIGHT;
      return 0;
    }
    next = top;
  }
  if (my < 0) {
    const under = structures.ladderSpot(hold.piece, hold.side, next);
    const ground = structures.groundAt(under.x, under.z, next + STEP_UP);
    if (next <= Math.max(base, ground)) {
      next = Math.max(base, ground);
      p.climb = null;
    }
  }
  let at = structures.ladderSpot(hold.piece, hold.side, next);
  if (p.climb && !structures.fits(at.x, at.z, next, height, radius)) {
    next = feet;
    at = { x: p.pos.x, z: p.pos.z };
  }
  // How fast the feet climb the rails, to a tenth: none with the head against a floor.
  p.walk = Math.round((Math.abs(next - feet) / rise / dt) * 10) / 10;
  p.pos.x = at.x;
  p.pos.z = at.z;
  p.pos.y = next + EYE_HEIGHT;
  return 0;
}

// Throws the walk: `dv` joins its velocity, and until it lands the keys have only `grip` (m/s², 0
// for none) to bend the flight with, whatever it took off from. Ice throws a jump off it and
// anything that steps off it; a weapon's knockback or a bounce throws the same way. A throw that
// lifts the walk flies; one that doesn't is at the footing's mercy the next tick.
export function throwWalker(p: PlayerState, dv: Vec3, grip: number): void {
  p.vx += dv.x;
  p.vy += dv.y;
  p.vz += dv.z;
  p.thrown = grip;
}

// One tick of a walk on a slippery footing, where the walk keeps its momentum (vx, vz). Gravity
// pulls it down the slope first; then the feet bend it toward where the keys send it, at the
// footing's grip, or with no keys held, slow it at that rate. A slope gravity pulls down harder
// than the feet can push is a slide, up to SLIDE_SPEED.
function slide(
  p: PlayerState,
  wantX: number,
  wantZ: number,
  grip: number,
  slope: { x: number; z: number },
  dt: number,
): void {
  // Gravity along a surface rising `slope` per metre, in the plane of the floor: g sinθ cosθ downhill.
  const steep = 1 + slope.x * slope.x + slope.z * slope.z;
  let vx = p.vx - ((GRAVITY * slope.x) / steep) * dt;
  let vz = p.vz - ((GRAVITY * slope.z) / steep) * dt;
  const had = Math.hypot(vx, vz);
  if (wantX !== 0 || wantZ !== 0) [vx, vz] = bend(vx, vz, wantX, wantZ, grip, dt);
  else if (had > 0) {
    const left = Math.max(0, had - grip * dt) / had;
    vx *= left;
    vz *= left;
  }
  const v = Math.hypot(vx, vz);
  if (v > SLIDE_SPEED) {
    vx *= SLIDE_SPEED / v;
    vz *= SLIDE_SPEED / v;
  }
  p.vx = vx;
  p.vz = vz;
}

// A velocity bent toward where the keys send it (wantX, wantZ, not both 0) by one tick of the feet
// pushing at `grip`, never faster than the keys ask or than it already goes.
function bend(vx: number, vz: number, wantX: number, wantZ: number, grip: number, dt: number): [number, number] {
  const want = Math.hypot(wantX, wantZ);
  const limit = Math.max(want, Math.hypot(vx, vz));
  vx += (wantX / want) * grip * dt;
  vz += (wantZ / want) * grip * dt;
  const now = Math.hypot(vx, vz);
  return now > limit ? [(vx * limit) / now, (vz * limit) / now] : [vx, vz];
}
