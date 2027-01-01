import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  DRIFT_BITE,
  Ground,
  KARTS,
  PAD,
  SPARKS,
  SURFACES,
  Structures,
  TICK_DT,
  TRICK,
  TURBO,
  createKart,
  forwardSpeed,
  ramp,
  stepKart,
  wall,
  type KartControls,
  type KartState,
  type Structure,
} from '../src/index';

// Open floor a kilometre round, with whatever stands on it.
function world(...pieces: Structure[]): Structures {
  return new Structures(pieces, new Ground([{ kind: 'disc', x: 0, z: 0, r: 1000 }]));
}

function drive(k: KartState, c: KartControls, seconds: number, structures: Structures): number {
  let impact = 0;
  for (let t = 0; t < seconds - 1e-9; t += TICK_DT)
    impact = Math.max(impact, stepKart(k, c, TICK_DT, structures).impact);
  return impact;
}

const speed = (k: KartState) => Math.hypot(k.vel.x, k.vel.z);

// A block 6 m high, 20 m square (its near edge at z 10, its far one at z 30), off to one side of the open floor.
const platform: Structure & { h: number } = { kind: 'box', x: 100, z: 20, w: 20, d: 20, h: 6 };

test('a kart drifts, sparks blue, yellow and purple by its mini-turbo time, and boosts by the spark let go on', () => {
  const structures = world();
  const spec = KARTS.standard;
  const k = createKart('standard', 1, { x: 0, y: 0, z: 0 }, 0);
  const gas = { gas: 1, brake: false, steer: 0, drift: false };
  drive(k, gas, spec.acceleration, structures);
  assert.ok(Math.abs(speed(k) - spec.speed) < 0.5, `flat out after its acceleration: ${speed(k)}`);
  // A press hops it, and with the key held on the ground the wheel going over begins a drift that way.
  drive(k, { gas: 1, brake: false, steer: 0, drift: true }, 0.6, structures);
  assert.deepEqual([k.grounded, k.drift], [true, null], 'landed, the wheel straight');
  const hard = { gas: 1, brake: false, steer: 1, drift: true };
  drive(k, hard, TICK_DT, structures);
  assert.equal(k.drift?.way, 1);
  // The drift's turn comes on over a moment: held into it, to a steady one tighter than the wheel
  // alone, and let be, to one that bites and then settles.
  const turn = (k: KartState, c: typeof hard) => {
    const from = k.yaw;
    drive(k, c, TICK_DT, structures);
    return (k.yaw - from) / TICK_DT;
  };
  const wheel = spec.speed / (spec.handling / 2); // radians a second, the wheel full over with no drift
  const eased = structuredClone(k);
  assert.ok(turn(k, hard) < 0.6 * wheel, 'eased in');
  const turns = (k: KartState, c: typeof hard) => {
    drive(k, c, DRIFT_BITE.rise, structures);
    const first = turn(k, c);
    drive(k, c, DRIFT_BITE.settle, structures);
    return [first, turn(k, c)] as const;
  };
  const [first, held] = turns(k, hard);
  assert.ok(Math.abs(first - held) < 0.01 && held > wheel, `held in, turns at ${first}, then ${held}`);
  const [bite, settled] = turns(eased, { ...hard, steer: 0 });
  assert.ok(bite > 1.15 * settled, `let be, bites at ${bite}, settles at ${settled}`);
  // Held on through a yellow spark and let go short of purple.
  const [, yellow] = SPARKS;
  while (k.drift && k.drift.t < yellow.after * spec.miniTurboTime + 0.1)
    drive(k, { gas: 1, brake: false, steer: 0.5, drift: true }, TICK_DT, structures);
  drive(k, gas, TICK_DT, structures);
  assert.equal(k.drift, null);
  assert.equal(k.turbo?.hold, yellow.hold);
  drive(k, gas, TURBO.rise, structures);
  assert.ok(speed(k) > TURBO.boost * spec.speed - 0.5, `boosted after its rise: ${speed(k)}`);
  // Boosted, its nose comes round no faster than at its own speed, so it turns wider.
  drive(k, { ...gas, steer: 1 }, 0.3, structures);
  const from = k.yaw;
  drive(k, { ...gas, steer: 1 }, TICK_DT, structures);
  assert.ok(Math.abs((k.yaw - from) / TICK_DT - wheel) < 0.01, 'turned as fast as unboosted');
  drive(k, gas, yellow.hold - 0.4 - TICK_DT, structures);
  assert.ok(speed(k) > TURBO.boost * spec.speed - 0.5, `held through a yellow spark's: ${speed(k)}`);
  drive(k, gas, TURBO.fall + 0.2, structures);
  assert.equal(k.turbo, null);
  assert.ok(speed(k) < spec.speed + 0.5, `back at its own speed once it's let down: ${speed(k)}`);
});

test('a drift goes the way the wheel was held as the kart hopped, whatever way it is held after', () => {
  const structures = world();
  const k = createKart('standard', 1, { x: 0, y: 0, z: 0 }, 0);
  drive(k, { gas: 1, brake: false, steer: 0, drift: false }, KARTS.standard.acceleration, structures);
  // Hopped with the wheel left, and the wheel thrown right before it's down.
  drive(k, { gas: 1, brake: false, steer: -1, drift: true }, TICK_DT, structures);
  assert.equal(k.hop?.way, -1);
  drive(k, { gas: 1, brake: false, steer: 1, drift: true }, 0.6, structures);
  assert.deepEqual([k.grounded, k.drift?.way], [true, -1], 'a left drift, the wheel held right');
  // Hopped with the wheel straight, the way it first goes over in the air is the hop's.
  drive(k, { gas: 1, brake: false, steer: 0, drift: false }, 0.5, structures);
  drive(k, { gas: 1, brake: false, steer: 0, drift: true }, TICK_DT, structures);
  assert.deepEqual([k.drift, k.hop?.way], [null, null], 'in a hop with no way yet');
  drive(k, { gas: 1, brake: false, steer: 1, drift: true }, TICK_DT, structures);
  drive(k, { gas: 1, brake: false, steer: -1, drift: true }, 0.6, structures);
  assert.deepEqual([k.grounded, k.drift?.way], [true, 1], 'a right drift, the wheel held left');
});

test('the brake sharpens a drift and carries it on for as long as it is held, and held with the gas or the drift key it slides a kart round in a U-turn, down to a crawl forward that it spins at', () => {
  const structures = world();
  const spec = KARTS.standard;
  const drifting = () => {
    const k = createKart('standard', 1, { x: 0, y: 0, z: 0 }, 0);
    drive(k, { gas: 1, brake: false, steer: 0, drift: false }, spec.acceleration, structures);
    drive(k, { gas: 1, brake: false, steer: 1, drift: true }, 1.5, structures);
    return k;
  };
  const turned = (k: KartState, c: KartControls) => {
    drive(k, c, 0.5, structures);
    const from = k.yaw;
    drive(k, c, 0.5, structures);
    return Math.abs(Math.atan2(Math.sin(k.yaw - from), Math.cos(k.yaw - from)));
  };
  const tight = turned(drifting(), { gas: 1, brake: false, steer: 1, drift: true });
  for (const gas of [1, 0]) {
    const k = drifting();
    assert.ok(turned(k, { gas, brake: true, steer: 1, drift: true }) > 1.15 * tight, `sharper, the gas at ${gas}`);
    drive(k, { gas, brake: true, steer: 1, drift: true }, 10, structures);
    assert.ok(k.drift && k.drift.t > 11, 'still the same drift');
    assert.ok(speed(k) > 0.8 * spec.speed, `and still at speed, the gas at ${gas}: ${speed(k)}`);
  }
  for (const keys of [
    { gas: 1, drift: false },
    { gas: 0, drift: true },
  ]) {
    const k = createKart('standard', 1, { x: 0, y: 0, z: 0 }, 0);
    for (const steer of [1, 0]) {
      const turn = turned(k, { ...keys, brake: true, steer });
      assert.ok(steer ? turn > 1 : turn < 0.01, `spinning by the wheel: ${turn}`);
      assert.ok(forwardSpeed(k) > 1 && speed(k) < 4, `crawling forward: ${forwardSpeed(k)}`);
    }
  }
  const k = createKart('standard', 1, { x: 0, y: 0, z: 0 }, 0);
  drive(k, { gas: 1, brake: false, steer: 0, drift: false }, spec.acceleration, structures);
  let [turn, slide] = [0, 0];
  while (turn < Math.PI) {
    const from = k.yaw;
    drive(k, { gas: 1, brake: true, steer: 1, drift: false }, TICK_DT, structures);
    turn += Math.atan2(Math.sin(k.yaw - from), Math.cos(k.yaw - from));
    slide = Math.max(slide, Math.acos(Math.min(1, forwardSpeed(k) / speed(k))));
    assert.ok(speed(k) > 0.3 * spec.speed, `still moving ${turn} round: ${speed(k)}`);
  }
  assert.ok(slide > 0.5, `its nose round ahead of the way it slides: ${slide}`);
});

test('a press in the air tricks a kart the way its wheel is held, or neither way with it straight, edging it across that way, again once that trick is through, and boosts it once as it lands, a moment early or late too, but not in its own hop', () => {
  // The platform, and a jump along +z: up 5 m over 14 m, 8 m of nothing, and back down.
  const structures = world(
    platform,
    ramp({ x: 0, z: 40 }, { x: 0, z: 54 }, 5, 9),
    ramp({ x: 0, z: 76 }, { x: 0, z: 62 }, 5, 9),
  );
  const k = createKart('standard', 1, { x: 0, y: 16, z: 0 }, 0);
  const gas = { gas: 1, brake: false, steer: 0, drift: false };
  const press = (steer: number) => drive(k, { gas: 1, brake: false, steer, drift: true }, TICK_DT, structures);
  drive(k, gas, TICK_DT, structures);
  press(-1);
  assert.equal(k.trick?.way, -1);
  // Another press early in it is nothing; one after it's through is the next trick.
  drive(k, gas, TRICK.seconds / 4, structures);
  press(1);
  assert.equal(k.trick?.way, -1);
  drive(k, gas, TRICK.seconds, structures);
  press(1);
  assert.equal(k.trick?.way, 1);
  assert.ok(k.trick.t < 2 * TICK_DT, `begun afresh: ${k.trick.t}`);
  drive(k, gas, 1, structures);
  assert.equal(k.trick, null);
  assert.equal(k.turbo?.hold, TRICK.hold);
  drive(k, gas, TURBO.rise + TRICK.hold + TURBO.fall + 0.2, structures);
  // The wheel held a trick's way through it edges the kart across that way, by TRICK.edge at its end.
  const edged = createKart('standard', 1, { x: 0, y: 16, z: 0 }, 0);
  drive(edged, { gas: 1, brake: false, steer: 1, drift: true }, TRICK.seconds, structures);
  assert.ok(Math.abs(edged.vel.x - TRICK.edge) < 0.2, `edged to its right: ${edged.vel.x}`);
  // A press hops it, and another in the hop is no trick.
  press(0);
  drive(k, gas, TICK_DT, structures);
  press(0);
  assert.equal(k.trick, null);
  drive(k, gas, 1, structures);
  assert.equal(k.turbo, null);
  // Nor is one in a hop down an even slope, whenever it comes, though it springs higher off that
  // than off the flat.
  const slope = world(ramp({ x: 0, z: 300 }, { x: 0, z: 0 }, 60, 9));
  for (let wait = 1; wait < 20; wait++) {
    const down = createKart('standard', 1, { x: 0, y: 59, z: 5 }, 0);
    drive(down, gas, 2, slope);
    drive(down, { ...gas, drift: true }, TICK_DT, slope);
    drive(down, gas, wait * TICK_DT, slope);
    if (wait === 9) assert.ok(down.aloft > TRICK.clear, `${down.aloft} m off the slope`);
    drive(down, { ...gas, drift: true }, TICK_DT, slope);
    drive(down, gas, 1, slope);
    assert.equal(down.boosts, 0, `pressed ${wait} ticks into it`);
  }
  // Up a jump's ramp flat out, a press well short of the lip waits for it, and is the trick off it.
  const early = createKart('standard', 1, { x: 0, y: 0, z: 0 }, 0);
  while (early.pos.z < 46) drive(early, gas, TICK_DT, structures);
  drive(early, { gas: 1, brake: false, steer: 0, drift: true }, TICK_DT, structures);
  assert.ok(early.grounded && !early.hop, 'no hop up the ramp');
  while (early.grounded) drive(early, gas, TICK_DT, structures);
  drive(early, gas, 0.1, structures);
  assert.equal(early.trick?.way, 0, 'a trick off the lip, neither way with the wheel straight');
  // And one a moment after landing from a flight with no trick in it is that trick, late.
  const late = createKart('standard', 1, { x: 0, y: 0, z: 0 }, 0);
  while (late.down === null) drive(late, gas, TICK_DT, structures);
  drive(late, gas, 0.1, structures);
  drive(late, { gas: 1, brake: false, steer: 0, drift: true }, TICK_DT, structures);
  assert.equal(late.hop, null);
  drive(late, gas, 0.2, structures);
  assert.deepEqual([late.boosts, late.turbo?.hold], [1, TRICK.hold], 'a late trick');
  // Hopped off the platform's edge, it's in a flight to trick in.
  const off = createKart('standard', 1, { x: 100, y: platform.h, z: 12 }, 0);
  while (off.pos.z < 28) drive(off, gas, TICK_DT, structures);
  drive(off, { gas: 1, brake: false, steer: 0, drift: true }, TICK_DT, structures);
  assert.ok(off.hop && off.pos.y > platform.h, 'hopped, short of the edge');
  drive(off, gas, 0.6, structures);
  assert.ok(!off.grounded && off.pos.y < platform.h, `past the edge and falling: ${off.pos.y}`);
  drive(off, { gas: 1, brake: false, steer: 0, drift: true }, TICK_DT, structures);
  assert.ok(off.trick, 'a trick, past its hop');
});

test('a trick needs a flight: a press over a low step, as it lands from one, or that a drift began with is none', () => {
  // A step lower than a trick needs under it, along +z to its edge at z 50, and the jump's ramp.
  const step: Structure & { h: number } = { kind: 'box', x: -100, z: 20, w: 20, d: 60, h: TRICK.clear - 0.1 };
  const structures = world(step, ramp({ x: 0, z: 40 }, { x: 0, z: 54 }, 5, 9));
  const gas = { gas: 1, brake: false, steer: 0, drift: false };
  const low = createKart('standard', 1, { x: -100, y: step.h, z: 0 }, 0);
  while (low.pos.z < 50 || low.grounded) drive(low, gas, TICK_DT, structures);
  drive(low, { gas: 1, brake: false, steer: 0, drift: true }, TICK_DT, structures);
  assert.deepEqual([low.grounded, low.trick], [false, null], 'in the air off the step: no trick');
  while (!low.grounded) drive(low, gas, TICK_DT, structures);
  drive(low, { gas: 1, brake: false, steer: 0, drift: true }, TICK_DT, structures);
  assert.ok(!low.trick && low.hop, 'down from it, a press is a hop, no late trick');
  // Up the ramp, where a press makes no hop, one with the wheel over begins a drift, and that
  // drift is carried off the lip with no trick.
  const drifted = createKart('standard', 1, { x: 0, y: 0, z: 0 }, 0);
  while (drifted.pos.z < 46) drive(drifted, gas, TICK_DT, structures);
  const hard = { gas: 1, brake: false, steer: 1, drift: true };
  drive(drifted, hard, TICK_DT, structures);
  assert.ok(drifted.grounded && drifted.drift, 'drifting up the ramp');
  while (drifted.grounded) drive(drifted, hard, TICK_DT, structures);
  drive(drifted, hard, 0.2, structures);
  assert.deepEqual([drifted.grounded, drifted.trick], [false, null], 'off the lip with no trick');
});

test('on ice a kart gains and loses speed no faster than the ice grips its tires', () => {
  // A sheet of ice 400 m along +z, the kart on its near end.
  const ice: Structure & { h: number } = { kind: 'box', x: 0, z: 190, w: 40, d: 400, h: 0.1, surface: 'ice' };
  const structures = world(ice);
  const { grip } = SURFACES.ice;
  const k = createKart('standard', 1, { x: 0, y: ice.h, z: 0 }, 0);
  const about = (was: number, change: number) => Math.abs(speed(k) - (was + change)) < 0.4;
  drive(k, { gas: 1, brake: false, steer: 0, drift: false }, 2, structures);
  assert.ok(about(0, 2 * grip), `two seconds on the gas: ${speed(k)}`);
  k.vel.z = KARTS.standard.speed;
  drive(k, { gas: 0, brake: true, steer: 0, drift: false }, 1, structures);
  assert.ok(about(KARTS.standard.speed, -grip), `a second on the brake from flat out: ${speed(k)}`);
  const braked = speed(k);
  drive(k, { gas: 0, brake: false, steer: 0, drift: false }, 1, structures);
  assert.ok(about(braked, -grip), `and a second rolling with no key held: ${speed(k)}`);
});

test('a boost pad drives a kart rolling over it up to its boosted speed with no gas, is a boost begun each time it rolls on, holds the boost on past it, and leaves one parked on it alone', () => {
  // A pad 40 m long across the kart's way, from 10 m ahead of it.
  const structures = world({ kind: 'box', x: 0, z: 30, w: 10, d: 40, h: 0.04, surface: 'boost' });
  const boosted = TURBO.boost * KARTS.standard.speed;
  const gas = { gas: 1, brake: false, steer: 0, drift: false };
  const none = { gas: 0, brake: false, steer: 0, drift: false };
  const k = createKart('standard', 1, { x: 0, y: 0, z: 0 }, 0);
  while (k.pos.z < 11) drive(k, gas, TICK_DT, structures);
  while (k.pos.z < 25) drive(k, none, TICK_DT, structures);
  assert.equal(k.boosts, 1, 'one boost begun, however long it rolls on the pad');
  // Hopped along the pad and down onto it, its boost still held, it has begun another.
  drive(k, { ...none, drift: true }, TICK_DT, structures);
  while (!k.grounded) drive(k, none, TICK_DT, structures);
  drive(k, none, TICK_DT, structures);
  assert.deepEqual([k.boosts, k.turbo !== null], [2, true]);
  while (k.pos.z < 49) drive(k, none, TICK_DT, structures);
  assert.ok(speed(k) > boosted - 0.5, `boosted along the pad with the gas let go: ${speed(k)}`);
  drive(k, gas, PAD.hold - 0.1, structures);
  assert.ok(speed(k) > boosted - 0.5, `held for the pad's hold past it: ${speed(k)}`);
  drive(k, gas, TURBO.fall + 0.3, structures);
  assert.equal(k.turbo, null);
  const parked = createKart('standard', 2, { x: 0, y: 0.04, z: 30 }, 0);
  drive(parked, none, 1, structures);
  assert.equal(speed(parked), 0);
});

test('a kart driven into a wall stops at it, says how hard it hit, and reels back off it before its gas takes hold', () => {
  const structures = world(wall({ x: -10, z: 30 }, { x: 10, z: 30 }, 3));
  const gas = { gas: 1, brake: false, steer: 0, drift: false };
  const k = createKart('standard', 1, { x: 0, y: 0, z: 0 }, 0);
  let hit = 0;
  while (hit === 0) hit = drive(k, gas, TICK_DT, structures);
  assert.ok(hit > 15, `head on at about its speed: ${hit}`);
  const at = k.pos.z;
  assert.ok(at < 30 - KARTS.standard.body.length / 2 + 0.1, `short of the wall: ${at}`);
  // The gas still held: it rolls back as it bounced for a moment, then drives up to the wall again,
  // each bump smaller than the last, and comes to rest against it.
  drive(k, gas, 0.2, structures);
  assert.ok(k.pos.z < at - 0.5 && k.vel.z < 0, `back off the wall: ${at - k.pos.z} m, ${k.vel.z} m/s`);
  drive(k, gas, 4, structures);
  assert.ok(k.pos.z > at - 0.3 && k.reel === 0, `and up against it again: ${k.pos.z}`);
});

test('a kart flat out climbs a ramp rather than running into it, at any size it is built at, flies off its lip, and comes down on the ramp past the gap', () => {
  // Up 5 m over 14 m, 8 m of nothing, and back down, along +z.
  const structures = world(ramp({ x: 0, z: 40 }, { x: 0, z: 54 }, 5, 9), ramp({ x: 0, z: 76 }, { x: 0, z: 62 }, 5, 9));
  const k = createKart('standard', 1, { x: 0, y: 0, z: 0 }, 0);
  let impact = 0;
  let overGap = Infinity; // the lowest it was over the middle of the gap
  let landed = 0;
  for (let t = 0; k.pos.z < 80; t += TICK_DT) {
    const step = stepKart(k, { gas: 1, brake: false, steer: 0, drift: false }, TICK_DT, structures);
    impact = Math.max(impact, step.impact);
    if (k.pos.z > 56 && k.pos.z < 60) overGap = Math.min(overGap, k.pos.y);
    if (step.landing > 0 && landed === 0) landed = k.pos.z;
  }
  assert.equal(impact, 0, 'nothing in its way');
  assert.ok(overGap > 5, `over the gap above the lips: ${overGap}`);
  assert.ok(landed > 62, `down past the gap: ${landed}`);
  // One built for a bigger driver is wider, and climbs a ramp's boost pad (as roads.ts lays one: a
  // metre in from the foot of a climb of 5 m over 13 m, a hair proud of it) as the model does,
  // wherever its steps fall on the way in.
  const padded = world(ramp({ x: 0, z: 40 }, { x: 0, z: 53 }, 5, 9), {
    ...ramp({ x: 0, z: 41 }, { x: 0, z: 52 }, (5 * 11) / 13, 7.2, 5 / 13 + 0.04),
    hidden: true,
    surface: 'boost',
  });
  for (let from = 30; from < 30.6; from += 0.02) {
    const big = createKart('standard', 1.2, { x: 0, y: 0, z: from }, 0);
    big.grounded = true;
    big.vel.z = KARTS.standard.speed;
    assert.equal(
      drive(big, { gas: 1, brake: false, steer: 0, drift: false }, 0.7, padded),
      0,
      `built bigger, from ${from}`,
    );
  }
});

test('a kart rolled slowly off a ledge tips over it nose first and slides off, its back tires on it till they leave, and comes down to stand level again', () => {
  const structures = world(platform);
  const k = createKart('standard', 1, { x: 100, y: platform.h, z: 27 }, 0);
  k.vel.z = 3;
  const roll = { gas: 0.01, brake: false, steer: 0, drift: false };
  const back = KARTS.standard.body.tires.back;
  let tipped = 0; // the furthest its nose was down with its back tires still on the platform
  while (k.pos.y > 1) {
    drive(k, roll, TICK_DT, structures);
    if (k.pos.z - back * Math.cos(k.pitch) < 30) {
      tipped = Math.max(tipped, k.pitch);
      const tires = k.pos.y + back * Math.sin(k.pitch);
      assert.ok(tires > platform.h - 0.1, `held up by them: ${tires}`);
    }
  }
  assert.ok(tipped > 0.25, `tipped over the edge: ${tipped}`);
  drive(k, { gas: 0, brake: false, steer: 0, drift: false }, 3, structures);
  assert.deepEqual([k.grounded, k.pos.y], [true, 0]);
  assert.ok(Math.abs(k.pitch) + Math.abs(k.roll) < 0.01, `level: ${k.pitch}, ${k.roll}`);
});
