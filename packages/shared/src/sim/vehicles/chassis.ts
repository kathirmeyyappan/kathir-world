// A kart's body in the world, whatever drives it (kart.ts) and whichever kart it is: a box on tires
// at the corners karts.ts gives it, that meets walls, rides the ground and falls. On the ground it
// rides at the height and the tilt its tires do, and stays down over anything but a ledge or a crest
// taken fast (LIFT). Off it, it's a body in flight: it falls and turns as it was going, its nose
// coming round to the way it's flying, and lands on whichever tires come down first, each pushing
// up where it touches, so one that lands crooked rocks level, one that lands hard bounces (REBOUND),
// and one rolled slowly off a ledge tips over the edge on the tires still on it and slides off.
import type { Footing, Structures } from '../collision';
import { GRAVITY } from '../constants';
import type { Vec3 } from '../types';
import { KARTS, type KartBody, type KartId } from './karts';

export interface Chassis {
  kart: KartId;
  size: number; // how many times its model's size it's built at, to seat its driver (karts.ts `sizeFor`)
  pos: Vec3; // the middle of its underside
  yaw: number; // the way its nose points: 0 along +z, turning right as it grows, as a look does
  // Radians its underside is tilted from level: its nose down, as a look's pitch, and its right side up.
  pitch: number;
  roll: number;
  spin: { pitch: number; roll: number }; // radians a second those are changing at
  vel: Vec3; // m/s
  grounded: boolean; // down on its tires, for them to drive it
  // In flight: the most metres it has been over the ground under it since anything of it last
  // touched. 0 on the ground.
  aloft: number;
}

// What a kart met in a tick: how fast it was going into what it ran into, square to it (0 for
// nothing), and how fast it came down onto the ground, square to that, as it first touched it.
export interface KartStep {
  impact: number;
  landing: number;
}

// Metres: a kerb or a ramp's lip a kart at its model's size rolls up onto rather than running into.
// One built bigger rolls up as much more (`kerbOf`): its circles reach as much further up a slope.
export const STEP = 0.4;
const ROLL = 0.25; // of its width: the most it moves between looks at the ground under it
// m/s: over a crest, how much faster upward it's going than the ground it comes onto would carry
// it, past which it leaves the ground: at its speed, a slope's top a sixth steeper than what follows.
export const LIFT = 3;
const BOUNCE = 0.3; // of the speed it ran into a wall at, back off it
// Coming down on the ground at `from` m/s or more, square to it, it bounces: back up at `share` of
// what's over that, so a hop or a jump lands and stays down, and a fall doesn't.
const REBOUND = { from: 10, share: 0.25 };
const SETTLED = 0.5; // m/s it can be coming up off the ground at and still be down on it
const CLEARANCE = 0.15; // metres under its middle it's still down on its tires with
// How fast its tilt comes round, per second: to the ground's under its tires, and in flight to the
// way it's flying.
const TILT = { ground: 22, flight: 3.5 };
// In flight its nose follows the way it's going, up or down as much as its climb is of its speed
// along it, or of `slow` m/s where it's slower, by `most` radians at the most.
const NOSE = { slow: 12, most: 0.6 };
const TIPPED = 1.2; // radians: the furthest it tilts either way
const PASSES = 4; // times round the tires that touch, so they come to agree

// The kerb kart `k` rolls up onto, at the size it's built at: everything about how it meets the
// ground is to its size, so one built bigger climbs what the model does, a pad's edge up a ramp
// included, where its wider circles would else find a wall.
export function kerbOf(k: Chassis): number {
  return STEP * k.size;
}

// The box kart `k` drives as, at the size it's built at.
export function bodyOf(k: Chassis): KartBody {
  const { width, length, height, tires, seat } = KARTS[k.kart].body;
  const s = k.size;
  return {
    width: width * s,
    length: length * s,
    height: height * s,
    tires: { side: tires.side * s, front: tires.front * s, back: tires.back * s },
    seat: { y: seat.y * s, z: seat.z * s },
  };
}

// The unit way its nose points, and the unit way to its right, across the ground.
export function noseOf(yaw: number): { x: number; z: number } {
  return { x: Math.sin(yaw), z: Math.cos(yaw) };
}

export function rightOf(yaw: number): { x: number; z: number } {
  return { x: Math.cos(yaw), z: -Math.sin(yaw) };
}

// Moves kart `k` through a tick by its velocity, its tires having done what they do to that.
export function moveChassis(k: Chassis, dt: number, structures: Structures): KartStep {
  const { impact, from, footing } = across(k, dt, structures);
  if (k.grounded && follows(k, from, footing, dt)) {
    ride(k, footing, dt, structures);
    return { impact, landing: 0 };
  }
  k.grounded = false;
  return { impact, landing: fly(k, footing, dt, structures) };
}

// Turns its tilt toward `pitch` and `roll` as a spring just damped enough not to swing past them
// would, coming round in about 2 / `rate` seconds, the same however the time is cut into ticks.
export function tiltToward(k: Chassis, pitch: number, roll: number, rate: number, dt: number): void {
  const left = Math.exp(-rate * dt);
  const turn = (axis: 'pitch' | 'roll', to: number) => {
    const off = k[axis] - to;
    const toward = (k.spin[axis] + rate * off) * dt;
    k[axis] = to + (off + toward) * left;
    k.spin[axis] = (k.spin[axis] - rate * toward) * left;
  };
  turn('pitch', pitch);
  turn('roll', roll);
}

// How high the underside of `k` is over its middle, `along` ahead of it and `side` to its right.
function rise(k: Chassis, along: number, side: number): number {
  return side * Math.sin(k.roll) - along * Math.sin(k.pitch);
}

// How fast the ground at `footing` rises under `k` as it goes over it, m/s.
function climb(k: Chassis, { slope }: Footing): number {
  return slope.x * k.vel.x + slope.z * k.vel.z;
}

// Across the ground by its velocity as two circles, at its nose and its tail, each as wide as it,
// pushed out of what's in the way: a corner hit turns it, and what it ran into takes the speed it
// had into it, square to it, all but a bounce. Each circle, and its middle, rolls along the ground
// under it, a ROLL at a time, up onto whatever is within a kerb's height of where it was, so a
// slope is climbed end by end however fast it's taken and only a face taller than a kerb is a
// wall: taller than a kerb over its higher end, so the ledge it's tipping off isn't one. Returns
// the speed it ran into something at, and the ground its middle was over and has rolled onto.
function across(k: Chassis, dt: number, structures: Structures): { impact: number; from: Footing; footing: Footing } {
  const { width, length, height } = bodyOf(k);
  const f = noseOf(k.yaw);
  const half = (length - width) / 2;
  const dx = k.vel.x * dt;
  const dz = k.vel.z * dt;
  const kerb = kerbOf(k);
  const floor = k.pos.y + Math.abs(rise(k, half, 0));
  // The highest ground at a spot within a kerb's height of the ground it came from, or of `over`.
  const rolled = (x: number, z: number, from: number, over: number) =>
    structures.footing(x, z, Math.max(from, over) + kerb);
  const end = (side: 1 | -1) => {
    const [x, z] = [k.pos.x + side * f.x * half, k.pos.z + side * f.z * half];
    const y = k.pos.y + rise(k, side * half, 0);
    return { x, y, z, ground: rolled(x, z, y, y).y };
  };
  const nose = end(1);
  const tail = end(-1);
  const from = rolled(k.pos.x, k.pos.z, k.pos.y, k.pos.y);
  let footing = from;
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / (width * ROLL)));
  for (let i = 0; i < steps; i++) {
    for (const e of [nose, tail]) {
      e.ground = rolled(e.x + dx / steps, e.z + dz / steps, e.ground, e.y).y;
      const under = Math.max(floor, e.ground);
      structures.move(e, dx / steps, dz / steps, { head: under + height, reach: under + kerb, radius: width / 2 });
    }
    footing = rolled((nose.x + tail.x) / 2, (nose.z + tail.z) / 2, footing.y, k.pos.y);
  }
  const push = { x: (nose.x + tail.x) / 2 - (k.pos.x + dx), z: (nose.z + tail.z) / 2 - (k.pos.z + dz) };
  k.pos.x += dx + push.x;
  k.pos.z += dz + push.z;
  if (Math.hypot(nose.x - tail.x, nose.z - tail.z) > 1e-6) k.yaw = Math.atan2(nose.x - tail.x, nose.z - tail.z);
  const pushed = Math.hypot(push.x, push.z);
  if (pushed < 1e-6) return { impact: 0, from, footing };
  const n = { x: push.x / pushed, z: push.z / pushed };
  const into = -(k.vel.x * n.x + k.vel.z * n.z);
  if (into <= 0) return { impact: 0, from, footing };
  k.vel.x += n.x * into * (1 + BOUNCE);
  k.vel.z += n.z * into * (1 + BOUNCE);
  return { impact: into, from, footing };
}

// Whether a kart down on the ground at `from` stays down at `footing`: as long as that falls away
// no faster than a slope it's on would carry it and doesn't turn down from under it over a crest.
function follows(k: Chassis, from: Footing, footing: Footing, dt: number): boolean {
  const kerb = kerbOf(k);
  const most = Math.max(kerb / 4, kerb / 8 - k.vel.y * dt);
  return footing.y >= from.y - most && k.vel.y - climb(k, footing) <= LIFT;
}

// Down on its tires on the ground at `footing`: tilted as the ground under them is, and as high as
// they carry it, over a dip between them or on a crest under its middle. A tire out over a ledge
// carries nothing: it hangs in line with the ground its middle's on, which still holds it up.
function ride(k: Chassis, footing: Footing, dt: number, structures: Structures): void {
  const { side, front, back } = bodyOf(k).tires;
  const f = noseOf(k.yaw);
  const r = rightOf(k.yaw);
  const kerb = kerbOf(k);
  const under = (along: number, across: number) => {
    const [x, z] = [f.x * along + r.x * across, f.z * along + r.z * across];
    const level = footing.y + footing.slope.x * x + footing.slope.z * z;
    const y = structures.groundAt(k.pos.x + x, k.pos.z + z, level + kerb);
    return y < level - kerb ? level : y;
  };
  const [fl, fr, bl, br] = [under(front, -side), under(front, side), under(-back, -side), under(-back, side)];
  const slope = (fl + fr - bl - br) / 2 / (front + back);
  k.pos.y = Math.max(footing.y, (bl + br) / 2 + slope * back);
  k.aloft = 0;
  tiltToward(k, -Math.atan(slope), Math.atan((fr + br - fl - bl) / 2 / (2 * side)), TILT.ground, dt);
}

// Somewhere on its underside that has met the ground: where that is from its middle, how high the
// ground is there, and how fast that spot has to be going up for it to be off it again, m/s.
interface Touch {
  along: number;
  side: number;
  ground: number;
  up: number;
}

// Off the ground, over `footing`: falling, its nose coming round to the way it's flying, and pushed
// up by the ground wherever a tire or its middle has come down on it. Back down on its tires once
// its middle is at the ground and not on its way up off it. Returns how fast it came down, if it
// first touched.
function fly(k: Chassis, footing: Footing, dt: number, structures: Structures): number {
  const f = noseOf(k.yaw);
  const r = rightOf(k.yaw);
  const { width, length, height, tires } = bodyOf(k);
  const was = k.pos.y;
  k.vel.y -= GRAVITY * dt;
  k.pos.y += k.vel.y * dt;
  const along = k.vel.x * f.x + k.vel.z * f.z;
  const nose = (k.vel.y * along) / (along * along + NOSE.slow * NOSE.slow);
  tiltToward(k, Math.max(-NOSE.most, Math.min(NOSE.most, -nose)), 0, TILT.flight, dt);

  // How fast a spot on its underside is going up.
  const lifting = (t: { along: number; side: number }) => k.vel.y + t.side * k.spin.roll - t.along * k.spin.pitch;
  const touches: Touch[] = [];
  const touch = (at: { along: number; side: number }, ground: Footing) => {
    if (k.pos.y + rise(k, at.along, at.side) >= ground.y) return;
    const up = climb(k, ground);
    const into = up - lifting(at);
    touches.push({ ...at, ground: ground.y, up: up + REBOUND.share * Math.max(0, into - REBOUND.from) });
  };
  const came = (climb(k, footing) - k.vel.y) / Math.hypot(1, footing.slope.x, footing.slope.z);
  touch({ along: 0, side: 0 }, footing);
  for (const along of [tires.front, -tires.back])
    for (const side of [-tires.side, tires.side]) {
      const x = k.pos.x + f.x * along + r.x * side;
      const z = k.pos.z + f.z * along + r.z * side;
      touch({ along, side }, structures.footing(x, z, was + rise(k, along, side) + kerbOf(k)));
    }
  if (touches.length === 0) {
    k.aloft = Math.max(k.aloft, k.pos.y - footing.y);
    return 0;
  }

  // Each touch pushes up where it is, which turns the box as well as lifting it, by its inertia.
  const turns = { pitch: (length * length + height * height) / 12, roll: (width * width + height * height) / 12 };
  for (let pass = 0; pass < PASSES; pass++)
    for (const t of touches) {
      const arm = { pitch: -t.along / turns.pitch, roll: t.side / turns.roll };
      const gives = 1 - t.along * arm.pitch + t.side * arm.roll;
      const push = Math.max(0, t.up - lifting(t)) / gives;
      k.vel.y += push;
      k.spin.pitch += push * arm.pitch;
      k.spin.roll += push * arm.roll;
      const out = Math.max(0, t.ground - k.pos.y - rise(k, t.along, t.side)) / gives;
      k.pos.y += out;
      k.pitch += out * arm.pitch;
      k.roll += out * arm.roll;
    }
  for (const axis of ['pitch', 'roll'] as const)
    if (Math.abs(k[axis]) > TIPPED) {
      k[axis] = Math.sign(k[axis]) * TIPPED;
      k.spin[axis] = 0;
    }
  const over = k.pos.y - footing.y;
  if (over > CLEARANCE * k.size) {
    // Tipped over a ledge on the tires still on it, it slides the way it leans.
    const slide = GRAVITY * dt;
    k.vel.x += slide * (f.x * Math.sin(k.pitch) - r.x * Math.sin(k.roll));
    k.vel.z += slide * (f.z * Math.sin(k.pitch) - r.z * Math.sin(k.roll));
  } else k.grounded = k.vel.y - climb(k, footing) <= SETTLED;
  const landing = k.aloft > 0 ? Math.max(came, 1e-6) : 0;
  k.aloft = 0;
  return landing;
}
