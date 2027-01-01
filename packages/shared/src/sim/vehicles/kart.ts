// How a kart drives (its stats are its row in karts.ts): the gas and the brake along it, the
// wheel turning it, the wheels taking back a slide sideways, a drift and the mini-turbo it gives,
// and a trick and its boost. How its body then rides the ground, flies off it and meets walls is
// chassis.ts. The Room steps every kart with its driver's keys, and the driver's client steps its
// own the same way to predict it.
//
// A drift: a press of the drift key hops the kart, and the way the wheel is held over as it hops,
// or first goes over in the hop, is the hop's; landing with the key still held, at speed, it
// drifts that way whatever the wheel has done since, turning tighter or wider as the wheel is held
// into the turn or out of it, hardest as it begins (DRIFT_BITE). A hop the wheel stayed straight
// through lands in no drift, and one begins the way the wheel next goes over. Drifting on the ground
// brings it to a spark, blue, then yellow, then purple (SPARKS), and letting go of the key on one is
// a mini-turbo: its top speed raised by half over TURBO.rise, held as long as the spark gives, and
// let down over TURBO.fall.
// The brake held in a drift sharpens it (BRAKE_DRIFT) and slows it gently, down to a speed it still
// drifts at, so it's never lost to the brake, the gas held or let go.
//
// A pivot: the brake held with the gas or the drift key swings the kart round by the wheel, its
// tires sliding (PIVOT), a U-turn at speed, as it slows to a crawl forward, where it spins in a
// circle about its own width.
//
// A trick: a press of the drift key in a flight (off a ramp, a crest or a ledge; a hop alone is none) tricks
// it left or right, the way the wheel is held, or with it held neither way, neither: a trick
// straight up, which turns nothing. Landing after one is a boost like a mini-turbo's held for
// TRICK.hold. With the wheel held its way through it, a trick edges the kart across that way
// (TRICK.edge): the one way to shift where a flight comes down.
import type { Structures } from '../collision';
import { EYE_HEIGHT } from '../constants';
import type { ActionModes } from '../items';
import { takeLook } from '../player';
import { SURFACES } from '../surfaces';
import type { InputFrame, PlayerState, Vec3 } from '../types';
import { bodyOf, kerbOf, moveChassis, noseOf, rightOf, type Chassis, type KartStep } from './chassis';
import { KARTS, type KartId, type KartSpec } from './karts';
import { carried, countDown, type Rescue } from './rescue';

// What a kart's driver asks of it this tick: the gas (0 to 1, W), the brake (S, which backs it up
// once it's stopped), the wheel (-1 full left, A, to 1 full right, D) and the drift key (Space).
export interface KartControls {
  gas: number;
  brake: boolean;
  steer: number;
  drift: boolean;
}

export const IDLE: KartControls = { gas: 0, brake: false, steer: 0, drift: false };

// A driver's keys besides the movement keys' (the gas and the wheel): the brake and the drift, held,
// and getting out, which is the Room's to do (garage.ts).
export const KART_ACTIONS = { brake: 'hold', drift: 'hold', exit: 'tap' } satisfies ActionModes;

export type Spark = 1 | 2 | 3; // blue, yellow, purple

export interface KartState extends Chassis {
  wheel: number; // how far over the wheel is, -1 full left to 1 full right: it follows the keys
  // The keys as its driver last held them: what a press of the drift key is told from, what its
  // engine is heard by, and what it's taken to go on holding until it's told otherwise.
  keys: KartControls;
  // Seconds since the drift key went down, not counting those up a ramp, for as long as that
  // press can still be a trick (TRICK.early): none once it has been one, or is older.
  press: number | null;
  // Seconds since it came down from a flight it could have tricked in and didn't, for as long as
  // a press can still be that trick (TRICK.late).
  down: number | null;
  // The hop a press gives, from leaving the ground until it lands: its way is the way the wheel was
  // held over as it hopped, or first went over in the air after (1 right), which the drift it lands
  // in keeps; none with the wheel not yet over.
  hop: { way: 1 | -1 | null } | null;
  // Its drift: its way (1 right), the seconds of it on the ground, the share of its full turn it
  // was turning at as the drift began, which it eases from, and how far the brake has sharpened it,
  // 0 to 1 (BRAKE_DRIFT).
  drift: { way: 1 | -1; t: number; from: number; brake: number } | null;
  // In the air: the way of its trick, or of its last where it has done several (1 right, 0
  // neither), and the seconds since that one began.
  trick: { way: 1 | -1 | 0; t: number } | null;
  // A boost: the seconds it holds at full, the seconds into it, and the spark of the drift it came
  // of (none for a trick's).
  turbo: { hold: number; t: number; spark: Spark | null } | null;
  // How many boosts it has begun, a mini-turbo's, a trick's or a boost pad's: what tells one begun
  // while another still holds from the one held.
  boosts: number;
  // Rolling forward over a boost pad as of its last tick: rolling onto one is a boost begun.
  pad: boolean;
  // Seconds left of reeling from what it ran into (REEL), its tires doing nothing: 0 out of one.
  reel: number;
  // Seconds until Lakitu comes for it, there only while its driver has it off the floor it's held
  // to (rescue.ts).
  due: number | null;
  // In Lakitu's hands, fished back from the ground past the world's edge (rescue.ts): there only
  // for as long as it is, and nothing drives it meanwhile.
  rescue?: Rescue;
}

// A boost: how many times its speed a kart's top speed is at the full of one, and the seconds it
// takes to rise there and to fall back.
export const TURBO = { boost: 1.5, rise: 0.2, fall: 0.5 };
// A drift's sparks, blue, yellow and purple: how long drifting on the ground to each, in its kart's
// `miniTurboTime`s, and the seconds the mini-turbo it gives holds at full.
export const SPARKS = [
  { after: 1, hold: 1 },
  { after: 2.25, hold: 2 },
  { after: 3.5, hold: 3 },
];
// A trick: the metres over the ground under it a kart has to have been for its flight to be one to
// trick in (`clear`: more than a bump in the road gives; `hopped` for one it hopped into: as high as
// a hop alone gets on any even slope, so it has to carry on over a crest or off a ledge). How long
// before that its press may come (`early`, but never the press that hopped it; on a ramp carrying it
// up it keeps to the lip however long), the seconds it takes, through which another can't begin, and
// the seconds its boost holds at full, rising and falling as a mini-turbo's.
// A press may come late too: up to `late` seconds after landing from a flight it could have
// tricked in, it's the trick that flight didn't have, boosting at once.
// `edge` is the m/s across its way a trick has given the kart by its end, the wheel held full that
// way through it: about the kart's own width by the time a jump comes down.
export const TRICK = { clear: 0.7, hopped: 1.3, early: 0.3, late: 0.25, seconds: 0.7, hold: 0.8, edge: 2 };
// A boost pad's boost (surfaces.ts `boost`): held at full for as long as the kart is on the pad,
// which drives it on as the gas would whatever its pedal, and for `hold` seconds after it leaves,
// unless the boost it came with has longer than that left.
export const PAD = { hold: 1.2 };
// Of its speed: the most it goes on the gas off the course it's held to (`Structures.course`, a
// race's track), unless a boost is carrying it.
export const OFF_COURSE = 0.6;

// What a knock costs, by how fast the two close on each other square to where they touch, m/s:
// nothing under `least`, then `at20` at 20 m/s and on in step, to the nearest quarter (of a heart,
// of a wrench).
interface Knock {
  least: number;
  at20: number;
}

function cost(knock: Knock, closing: number): number {
  return closing < knock.least ? 0 : Math.round((knock.at20 * closing) / 5) / 4;
}

// Hearts off a player on foot a kart runs into.
export const IMPACT: Knock = { least: 10, at20: 5 };
// Wrenches off a kart from what it runs into, a wall or another kart: few enough that it takes
// crash after crash flat out.
export const WEAR: Knock = { least: 10, at20: 2 };
// The share of how fast a kart comes down onto the ground that counts as running into it: landing
// on its tires it's worn only from a 10 m drop (20 m/s), and by a 40 m one (40 m/s) no more than by
// a wall at its speed, so it comes down from a trick off anything there is.
export const LANDING = 0.5;

export function impactDamage(closing: number): number {
  return cost(IMPACT, closing);
}

// Wrenches off a kart that ran into something at `impact` m/s and came down on the ground at `landing`.
export function wearOf({ impact, landing }: KartStep): number {
  return cost(WEAR, impact) + cost(WEAR, LANDING * landing);
}
export const DRIFT_FROM = 0.4; // of its speed: the least a drift begins or carries on at

// m/s²: how fast the wheels take back a slide sideways, every kart alike: past what turning full
// over asks of them, boosted or not, so only a tight drift, boosted or braked, or ice, slides. A
// footing that grips less than this (ice) grips as little along the kart as across it.
export const TRACTION = 40;
const REVERSE = 0.35; // of its speed: flat out backing up
const BRAKING = 2.5; // times its acceleration: braking while still rolling forward
const COAST = 1.5; // times its acceleration: slowing with no key held, so it stops soon after the gas is let go
export const WHEEL_RATE = 8; // per second: how fast the wheel follows the keys, full over in an eighth of a second
// A press of the drift key, m/s: `up` off the ground, 0.44 m up and down again in 0.42 s on the
// flat, and down a slope as much again as the kart is falling, up to `fall`, so it springs clear of
// the road dropping away under it: 1.3 m and 0.72 s on a steep one.
export const HOP = { up: 4.2, fall: 3 };
const DRIFT_HOLD = 0.3; // of the wheel: held this far over or more, it's held a way, a hop's, a drift's or a trick's
// In a drift, how tight it turns, as a share of its turn with the wheel full over: with the wheel
// held out of the drift's way (all but straight, so a drift can be carried round a long bend),
// let be, and held into it (tighter than any turn without one).
export const DRIFT_TURN = { wide: 0.2, neutral: 0.55, tight: 1.08 };
// A drift bites as it begins and settles into that turn: from the turn it began with it comes round
// over `rise` seconds on the ground, eased, so a hop's slight turn doesn't snap into the drift's as
// it lands, and it turns up to `more` of its turn harder, all of that gone by `settle` seconds. The
// further the wheel is held into it the less it bites, and held full over, the sharpest, not at all.
export const DRIFT_BITE = { rise: 0.2, more: 0.4, settle: 1.5 };
// The brake held in a drift: how many times the drift's settled turn it turns at, in the place of
// its bite, how much of that comes on or goes a second, the m/s² it slows at, and the share of its
// speed it slows to, over DRIFT_FROM so the drift carries on.
export const BRAKE_DRIFT = { turn: 1.6, rate: 4, slowing: 4, speed: 0.5 };
// A pivot, the wheel full over: the radians a second it turns at stopped, over what the wheel turns
// it rolling, a share of that e times less for each `ease` m/s it's still going, so the two come to
// much the same turn at any speed; the m/s² its tires turn its way toward its nose by, little
// enough that it slides through the turn; the m/s² it slows at; and the share of its speed it slows
// to, crawling forward.
export const PIVOT = { turn: 2.6, ease: 16, grip: 18, slowing: 6, crawl: 0.12 };
export const AIR_STEER = 0.3; // of its turn, in the air
// Run into at `from` m/s or more, square to what it hit, a kart reels for `seconds`: its tires do
// nothing, neither driving it nor slowing it, so it rolls back off the wall as it bounced and the
// gas, held, doesn't take the bounce back at once. A slower touch, or a scrape along a wall, is none.
const REEL = { from: 4, seconds: 0.25 };

export function createKart(kart: KartId, size: number, pos: Vec3, yaw: number): KartState {
  return {
    kart,
    size,
    pos: { ...pos },
    yaw,
    pitch: 0,
    roll: 0,
    spin: { pitch: 0, roll: 0 },
    vel: { x: 0, y: 0, z: 0 },
    grounded: false,
    aloft: 0,
    wheel: 0,
    keys: IDLE,
    press: null,
    down: null,
    hop: null,
    drift: null,
    trick: null,
    turbo: null,
    boosts: 0,
    pad: false,
    reel: 0,
    due: null,
  };
}

// The keys a driver's frame holds (none: let go): the gas on W, the brake on S, the wheel on A and D
// and the drift on Space.
export function controlsOf(frame: InputFrame | null): KartControls {
  if (!frame) return IDLE;
  const held = (action: keyof typeof KART_ACTIONS) => frame.actions.includes(action);
  return {
    gas: Math.max(0, Math.min(1, frame.my)),
    brake: held('brake'),
    steer: Math.max(-1, Math.min(1, frame.mx)),
    drift: held('drift'),
  };
}

// One step of the kart `p` drives, by their frame, and them sat in it after: what the Room runs and
// the driver's own client predicts with. `held`, its keys do nothing: it stands where it is, or
// rolls to a stop (a race's grid, a racer over the line).
export function ride(
  p: PlayerState,
  k: KartState,
  frame: InputFrame | null,
  dt: number,
  structures: Structures,
  held = false,
): KartStep {
  if (frame) takeLook(p, frame);
  const step = stepKart(k, controlsOf(held ? null : frame), dt, structures);
  countDown(k, dt, structures);
  seat(p, k);
  return step;
}

// The eye point of a driver sat in kart `k`, their feet on its seat.
export function seatedAt(k: KartState): Vec3 {
  const { seat: at } = bodyOf(k);
  const f = noseOf(k.yaw);
  return { x: k.pos.x + f.x * at.z, y: k.pos.y + at.y + EYE_HEIGHT, z: k.pos.z + f.z * at.z };
}

// Sits `p` in kart `k`'s seat, moving with it.
export function seat(p: PlayerState, k: KartState): void {
  p.pos = seatedAt(k);
  p.vx = k.vel.x;
  p.vy = k.vel.y;
  p.vz = k.vel.z;
  p.walk = 0;
}

export function stepKart(k: KartState, c: KartControls, dt: number, structures: Structures): KartStep {
  if (k.rescue) return carried(k, k.rescue, dt);
  const spec = KARTS[k.kart];
  const steer = Math.max(-1, Math.min(1, c.steer));
  k.wheel += Math.max(-WHEEL_RATE * dt, Math.min(WHEEL_RATE * dt, steer - k.wheel));
  const pressed = c.drift && !k.keys.drift;
  k.keys = { ...c, steer };
  // A trick on the ground is a late one, begun last tick and boosted already.
  if (k.trick && k.grounded) k.trick = null;
  if (k.down !== null && (k.down += dt) > TRICK.late) k.down = null;
  // Up a ramp as fast as a hop would lift it: there's no hop to make, and a press waits for the lip.
  const climbing = k.grounded && k.vel.y >= HOP.up;
  if (pressed) k.press = 0;
  else if (k.press !== null && !climbing && (k.press += dt) > TRICK.early) k.press = null;
  if (k.press !== null && canTrick(k)) {
    // In a flight with no trick still running, at once or as soon as one that came early can be;
    // or just down from one with no trick in it, late, and boosting as it would have landing, or
    // in a bounce, as it comes down from that.
    k.trick = { way: wayOf(steer) ?? 0, t: 0 };
    if (k.grounded) boost(k, TRICK.hold);
    k.press = k.down = null;
  } else if (pressed && k.grounded && !k.drift && !climbing) {
    k.vel.y += HOP.up + Math.min(HOP.fall, Math.max(0, -k.vel.y));
    k.grounded = false;
    k.hop = { way: null };
    k.press = null;
  }
  if (k.hop) k.hop.way ??= wayOf(steer);
  if (k.trick) k.trick.t += dt;
  // In the air, the wheel held a trick's way edges the kart across that way for as long as the
  // trick runs.
  if (k.trick && !k.grounded && k.trick.t <= TRICK.seconds && steer * k.trick.way > 0) {
    const r = rightOf(k.yaw);
    const push = steer * (TRICK.edge / TRICK.seconds) * dt;
    k.vel.x += r.x * push;
    k.vel.z += r.z * push;
  }
  const speed = forwardSpeed(k);
  if (k.drift && (!c.drift || speed < DRIFT_FROM * spec.speed)) {
    const spark = c.drift ? null : sparkOf(k.drift.t, spec);
    if (spark) boost(k, SPARKS[spark - 1].hold, spark);
    k.drift = null;
  }
  if (k.drift) {
    const most = BRAKE_DRIFT.rate * dt;
    k.drift.brake += Math.max(-most, Math.min(most, Number(c.brake) - k.drift.brake));
  }
  const lock = lockOf(k);
  // Its nose comes round no faster at a boost's speed than at its own, so a boost widens a turn.
  k.yaw += ((lock * Math.min(speed, spec.speed)) / (spec.handling / 2) + PIVOT.turn * pivotOf(k)) * dt;
  if (k.grounded && k.reel === 0) drive(k, spec, dt, structures);
  else k.pad = false;
  const tricky = flying(k); // whether the flight it may be about to land from is one to trick in
  const { impact, landing } = moveChassis(k, dt, structures);
  k.reel = impact >= REEL.from ? REEL.seconds : Math.max(0, k.reel - dt);
  if (landing > 0 && k.trick) {
    boost(k, TRICK.hold);
    k.trick = null;
  } else if (landing > 0 && tricky) k.down = 0;
  const landed = k.grounded ? k.hop : null;
  if (k.grounded) k.hop = null;
  // The drift key held on the ground at speed begins a drift: the way of the hop it lands from,
  // or with no hop's way to go, the way the wheel is over, whenever it goes over.
  if (k.grounded && !k.drift && c.drift && forwardSpeed(k) >= DRIFT_FROM * spec.speed) {
    const way = landed?.way ?? wayOf(steer);
    if (way) {
      k.drift = { way, t: 0, from: lock, brake: 0 };
      // The press a drift began with is spent: up a ramp, where there's no hop, it would else wait
      // for the lip and be a trick off it.
      k.press = null;
    }
  }
  if (k.drift && k.grounded) k.drift.t += dt;
  if (k.turbo) {
    k.turbo.t += dt;
    if (turboShare(k.turbo) === 1 && k.turbo.t > TURBO.rise) k.turbo = null;
  }
  return { impact, landing };
}

// Begins a boost that holds at full for `hold` seconds, a mini-turbo's of its drift's `spark` or a
// trick's of none.
function boost(k: KartState, hold: number, spark: Spark | null = null): void {
  k.turbo = { hold, t: 0, spark };
  k.boosts++;
}

// Whether a press of the drift key now is a trick: in a flight to trick in with no trick still
// running, or just down from one that had none (a late one), bouncing or not.
export function canTrick(k: KartState): boolean {
  if (k.rescue) return false;
  if (k.down !== null) return true;
  return !k.grounded && flying(k) && !(k.trick && k.trick.t < TRICK.seconds);
}

// Whether it has been high enough over the ground, since it last touched it, to trick.
function flying(k: KartState): boolean {
  return k.aloft >= (k.hop ? TRICK.hopped : TRICK.clear);
}

// The way the wheel is held over (1 right), or null with it held neither way.
function wayOf(steer: number): 1 | -1 | null {
  return Math.abs(steer) < DRIFT_HOLD ? null : steer > 0 ? 1 : -1;
}

// The spark a drift has got to after `t` seconds on the ground, or null short of the first.
export function sparkOf(t: number, spec: KartSpec): Spark | null {
  const sparks = SPARKS.filter((spark) => t >= spark.after * spec.miniTurboTime).length;
  return sparks === 0 ? null : (sparks as Spark);
}

// How many times its speed a kart's top speed is through a boost: 1 out of one.
export function turboShare(turbo: KartState['turbo']): number {
  if (!turbo) return 1;
  const { boost, rise, fall } = TURBO;
  const { hold, t } = turbo;
  if (t < rise) return 1 + ((boost - 1) * t) / rise;
  if (t < rise + hold) return boost;
  return 1 + (boost - 1) * Math.max(0, 1 - (t - rise - hold) / fall);
}

// How fast it's going along its nose, m/s: less than nothing backing up.
export function forwardSpeed(k: KartState): number {
  const f = noseOf(k.yaw);
  return k.vel.x * f.x + k.vel.z * f.z;
}

// The brake held with the gas or the drift key, out of a drift: it pivots.
function pivoting({ drift, keys }: KartState): boolean {
  return !drift && keys.brake && (keys.gas > 0 || keys.drift);
}

// How hard it's pivoting (PIVOT), -1 full left to 1 full right: 0 out of a pivot.
export function pivotOf(k: KartState): number {
  if (!pivoting(k) || !k.grounded || k.reel > 0) return 0;
  return k.wheel * Math.exp(-Math.hypot(k.vel.x, k.vel.z) / PIVOT.ease);
}

// The share of its full turn it's turning at, a circle `handling` across at any speed up to its own,
// so slower is no tighter, and backing up turns it the other way, as a car does: the wheel's, or in
// a drift the drift's; less in the air.
function lockOf(k: KartState): number {
  const { drift, wheel } = k;
  const lock = drift ? drifting(drift, drift.way * wheel) : wheel;
  return lock * (k.grounded ? 1 : AIR_STEER);
}

// A drift's turn with the wheel held `into` it (-1 full out of its way to 1 full into it): come
// round to from the turn it began with, and harder than its settled turn by its bite, or by the
// brake where that's more.
function drifting({ way, t, from, brake }: NonNullable<KartState['drift']>, into: number): number {
  const { rise, more, settle } = DRIFT_BITE;
  const left = Math.max(0, 1 - t / settle);
  const biting = driftTurn(into, 1 + more * left * left);
  const braked = driftTurn(into, 1) * (1 + (BRAKE_DRIFT.turn - 1) * brake);
  const turn = way * Math.max(biting, braked);
  const through = Math.min(1, t / rise);
  return from + (turn - from) * through * through * (3 - 2 * through);
}

// A drift's share of the full turn with the wheel held `into` it (-1 full out of its way, 0 let be, 1
// full into it), `bite` times as hard as it settles at but for full into it.
function driftTurn(into: number, bite: number): number {
  const { wide, neutral, tight } = DRIFT_TURN;
  const middle = neutral * bite;
  return middle + (into < 0 ? middle - wide * bite : tight - middle) * into;
}

// The gas, the brake, both or neither along it, and the wheels taking back what slides across it.
function drive(k: KartState, spec: KartSpec, dt: number, structures: Structures): void {
  const f = noseOf(k.yaw);
  const r = rightOf(k.yaw);
  let along = k.vel.x * f.x + k.vel.z * f.z;
  let across = k.vel.x * r.x + k.vel.z * r.z;
  const footing = structures.footing(k.pos.x, k.pos.z, k.pos.y + kerbOf(k));
  const surface = SURFACES[footing.surface];
  // On a boost pad, rolling forward: the pad's push for its gas, and its boost, held at full. Rolling
  // onto it is a boost begun, whatever boost it comes with.
  const pad = surface.boosts === true && along > 0;
  const gas = pad ? 1 : k.keys.gas;
  const brake = k.keys.brake && !pad;
  if (pad) {
    const left = k.turbo ? TURBO.rise + k.turbo.hold - k.turbo.t : 0; // seconds its own boost stays at full
    if (left < PAD.hold) k.turbo = { hold: PAD.hold, t: Math.min(k.turbo?.t ?? 0, TURBO.rise), spark: null };
    if (!k.pad) k.boosts++;
  }
  k.pad = pad;
  const accel = spec.speed / spec.acceleration;
  const off = !k.turbo && !!structures.course && structures.course.past(k.pos) > 0;
  const top = spec.speed * (off ? OFF_COURSE : turboShare(k.turbo));
  // A boost pushes it up to its boosted speed over its rise and lets it down from there over its
  // fall, whatever its acceleration, so the boost is over when it says.
  const boosted = (TURBO.boost - 1) * spec.speed;
  const push = k.turbo ? Math.max(accel, boosted / TURBO.rise) : accel;
  // Its speed along it changes by its tires on the ground, so no faster than the footing grips
  // them: on ice the gas, the brake, a boost and its roll to a stop all come on as slowly.
  const held = (rate: number) => Math.min(rate, surface.grip) * dt;
  const toward = (target: number, rate: number) => {
    along = eased(along, target, held(rate));
    across = eased(across, 0, held(TRACTION));
  };
  const swing = (target: number, rate: number, grip: number) => {
    ({ along, across } = swung(along, across, target, held(rate), held(grip)));
  };
  const letDown = boosted / TURBO.fall;
  const slowed = BRAKE_DRIFT.speed * spec.speed;
  if (brake && pivoting(k)) swing(PIVOT.crawl * spec.speed, PIVOT.slowing, PIVOT.grip);
  else if (brake && k.drift)
    swing(slowed, along < slowed ? push : along > top ? letDown : BRAKE_DRIFT.slowing, TRACTION);
  else if (brake && along > 0) toward(0, BRAKING * accel);
  else if (brake) toward(-REVERSE * spec.speed, accel);
  else if (gas > 0) toward(top, along < top ? push * gas : letDown);
  else toward(0, COAST * accel);
  k.vel.x = f.x * along + r.x * across;
  k.vel.z = f.z * along + r.z * across;
  // Along the slope underfoot, so it carries on up off a ramp's end.
  k.vel.y = footing.slope.x * k.vel.x + footing.slope.z * k.vel.z;
}

// The speed along and across it of a kart braked through a turn, a tick on: brought toward `target`
// by `change`, its tires turning the way it's going toward its nose by `grip` (both m/s this tick),
// so its slide carries its speed round with it.
function swung(along: number, across: number, target: number, change: number, grip: number) {
  // Going backward, it's stopped first rather than swept round sideways.
  if (along < 0) return { along: eased(along, target, change), across: eased(across, 0, grip) };
  const speed = Math.hypot(along, across);
  const slip = eased(Math.atan2(across, along), 0, grip / Math.max(speed, grip));
  const left = eased(speed, target, change);
  return { along: left * Math.cos(slip), across: left * Math.sin(slip) };
}

// `from` brought toward `to` by no more than `most`.
function eased(from: number, to: number, most: number): number {
  return from + Math.max(-most, Math.min(most, to - from));
}
