// The bots' map of the karts there are: what a bot driving one goes by (modal-bots/common/map/
// karts.py), from the karts' rows (sim/vehicles/karts.ts) and what every kart drives by
// (sim/vehicles/kart.ts). Built at once.
import { GRAVITY, TICK_RATE } from '../constants';
import { LIFT, STEP } from '../vehicles/chassis';
import {
  AIR_STEER,
  DRIFT_BITE,
  DRIFT_FROM,
  DRIFT_TURN,
  HOP,
  SPARKS,
  TRACTION,
  TRICK,
  TURBO,
  WHEEL_RATE,
} from '../vehicles/kart';
import { KART_IDS, KARTS, type KartId } from '../vehicles/karts';
import { stamped } from './stage';

// How a kart drives, as much of it as a driver plans by.
export interface Driven {
  speed: number; // m/s flat out on the gas
  boosted: number; // and at the full of a boost
  // A boost: seconds to come up to its full and to fall from it once it has held there.
  boost: { rise: number; fall: number };
  turn: number; // metres: the radius of its turn with the wheel full over, up to `speed`: past it, as much wider as it's faster
  airTurn: number; // of that turn, what it has in the air
  wheel: number; // per second: how fast the wheel follows the keys, a share of full over
  grip: number; // m/s² its tires hold across it: a turn that asks more slides wide
  // What leaves the ground (chassis.ts `follows`), in m/s: over a crest it comes up to or onto level,
  // going `lift` faster upward than the ground past it carries it; and on its way down, the ground
  // falling away `falls` faster than it was, where that's a fall as fast as `lift` too.
  lift: number;
  falls: number;
  gravity: number; // m/s² it falls at in the air
  // The hop a drift begins with: the seconds it's in the air on the flat, and the most m/s of its
  // fall down a slope it takes out as well.
  hop: { air: number; fall: number };
  // A trick: metres over the ground under it a kart has to have been for a press to trick it
  // in a flight it `hopped` into, and the seconds before it gets there that a press is still that trick.
  trick: { hopped: number; early: number };
  // Metres: its box on the ground, at its model's size.
  width: number;
  length: number;
  // A drift: m/s, the least it begins or carries on at; the share of its full turn it turns at
  // with the wheel held out of its way, let be, and held into it, once settled; its bite, how much
  // harder it turns as it begins (none with the wheel held full into it), with the seconds of it on the ground it takes to come round to
  // that from the turn it began with and to settle; and the seconds of it on the ground to each
  // spark.
  drift: {
    from: number;
    wide: number;
    neutral: number;
    tight: number;
    bite: { rise: number; more: number; settle: number };
    sparks: number[];
  };
}

export interface KartsMap {
  source: number;
  karts: Record<string, Driven>; // by kart id
}

function drivenOf(id: KartId): Driven {
  const { speed, handling, miniTurboTime, body } = KARTS[id];
  return {
    speed,
    boosted: speed * TURBO.boost,
    boost: { rise: TURBO.rise, fall: TURBO.fall },
    turn: handling / 2,
    airTurn: AIR_STEER,
    wheel: WHEEL_RATE,
    grip: TRACTION,
    lift: Math.min(LIFT, (STEP / 4) * TICK_RATE),
    falls: (STEP / 8) * TICK_RATE,
    gravity: GRAVITY,
    hop: { air: (2 * HOP.up) / GRAVITY, fall: HOP.fall },
    trick: { hopped: TRICK.hopped, early: TRICK.early },
    width: body.width,
    length: body.length,
    drift: {
      from: DRIFT_FROM * speed,
      ...DRIFT_TURN,
      bite: DRIFT_BITE,
      sparks: SPARKS.map((spark) => spark.after * miniTurboTime),
    },
  };
}

export function buildKartsMap(): KartsMap {
  return stamped({ karts: Object.fromEntries(KART_IDS.map((id) => [id, drivenOf(id)])) });
}
