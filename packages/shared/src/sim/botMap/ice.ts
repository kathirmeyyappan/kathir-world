// The bots' map of the ice an icy day lays (sim/ice.ts): the numbers its rule is worked out from,
// the clock that says when there's any and where it lies (modes/scenery.ts), what a kart's tires
// hold on it, and a few of the sim's own answers, which the Python reading of the rule
// (modal-bots/common/map/ice.py) is held to by a test. Built at once.
import { DAY_IDS, HOURS, ICY, heldAt, type Scenery, type Time } from '../../modes/scenery';
import { TICK_RATE } from '../constants';
import { ICE, iceAt, iced, type Ice } from '../ice';
import { LATTICE } from '../lattice';
import { ROAD_WIDTH } from '../outline';
import { createRng } from '../rng';
import { SURFACES } from '../surfaces';
import { stamped } from './stage';

const CHECKS = 200; // of each kind
const WIDE = 600; // metres either way of the world's middle that a spot checked is

export interface IceMap {
  source: number;
  days: { id: string; icy: boolean }[]; // every kind of day, in the order a clock picks them by
  hours: typeof HOURS; // seconds of each of the clock's hours, in the order it turns through them
  rate: number; // ticks a second
  ice: typeof ICE;
  lattice: typeof LATTICE;
  road: number; // metres from a road's middle to its side
  grip: number; // m/s² a kart's tires hold on ice, along it and across it
  // The day's ice for a scenery at a tick; and whether a spot, `off` a road's middle, is iced.
  times: { scenery: Scenery; tick: number; ice: Ice | null }[];
  spots: { ice: Ice; x: number; z: number; off: number; iced: boolean }[];
}

export function buildIceMap(): IceMap {
  const rng = createRng(1);
  const turn = (HOURS.night + HOURS.dawn + HOURS.day + HOURS.dusk) * TICK_RATE;
  const pick = <T>(of: readonly T[]): T => of[Math.floor(rng() * of.length)];
  const times: IceMap['times'] = [];
  const iceTimes: Ice[] = [];
  while (times.length < CHECKS) {
    const time: Time = rng() < 0.2 ? heldAt(Math.floor(rng() * 24)) : { from: -Math.floor(rng() * turn) };
    const scenery: Scenery = { day: rng() < 0.5 ? 'tundra' : pick(DAY_IDS), time, seed: Math.floor(rng() * 2 ** 20) };
    const tick = Math.floor(rng() * 4 * turn);
    const ice = iceAt(scenery, tick);
    if (ice) iceTimes.push(ice);
    times.push({ scenery, tick, ice });
  }
  const spots: IceMap['spots'] = [];
  const kinds = [0, 0]; // how many so far are bare, and iced
  while (spots.length < CHECKS) {
    const ice = pick(iceTimes);
    const [x, z] = [(2 * rng() - 1) * WIDE, (2 * rng() - 1) * WIDE];
    const off = rng() * (ROAD_WIDTH / 2) * 1.4;
    const on = iced(ice, x, z, off);
    if (kinds[on ? 1 : 0]++ < CHECKS / 2) spots.push({ ice, x, z, off, iced: on });
  }
  return stamped({
    days: DAY_IDS.map((id) => ({ id, icy: ICY[id] })),
    hours: HOURS,
    rate: TICK_RATE,
    ice: ICE,
    lattice: LATTICE,
    road: ROAD_WIDTH / 2,
    grip: SURFACES.ice.grip,
    times,
    spots,
  });
}
