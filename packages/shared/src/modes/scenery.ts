// The scenery a room is seen in (docs/game-modes.md): night, which is the world's own look,
// or a day of one of several kinds, each its own ground and sky over the same world. What's seen
// of it is the client's alone; the one thing of it the sim reads is the ice an icy day lays
// (sim/ice.ts).
// A room's is set to one of the SCENERY_PICKS, its master's to change: `dynamic`, a clock that
// turns from night to a day of some kind and back, or held at night or at one kind's full day.
import { TICK_RATE } from '../sim/constants';
import { createRng } from '../sim/rng';

export const DAY_IDS = ['grassland', 'tundra', 'desert'] as const;
export type DayId = (typeof DAY_IDS)[number];

// The days that lay ice over the ground while they're light (sim/ice.ts).
export const ICY: Record<DayId, boolean> = { grassland: false, tundra: true, desert: false };

// The clock's day is 24 hours, a turn of ten minutes, and night begins it at seven in the evening.
const HOUR = 25; // seconds
const NIGHTFALL = 19;

// The clock's hours in the order it turns through them, each with its seconds: night to 5am, dawn
// to 7am, day to 5pm and dusk to 7pm.
export const HOURS = { night: 10 * HOUR, dawn: 2 * HOUR, day: 10 * HOUR, dusk: 2 * HOUR } as const;
const CYCLE = HOURS.night + HOURS.dawn + HOURS.day + HOURS.dusk;
const SEEDS = 2 ** 20; // how many seeds a scenery is dealt one of
// Seconds the sun is up, and the moon: its day or its night, and the twilight either side.
const SUN_UP = HOURS.dawn + HOURS.day + HOURS.dusk;
const MOON_UP = HOURS.dusk + HOURS.night + HOURS.dawn;

// What time it is: on a clock whose turn began at tick `from`, or held at night or at full day.
export type Time = { from: number } | 'night' | 'day';

export interface Scenery {
  day: DayId; // the kind of day it's held at, or of a clock's first
  time: Time;
  seed: number; // a whole number its days' own chances fall by: where an icy day's ice lies
}

// What the world is seen as at a moment: night, or a kind of day.
export const SCENERY_KINDS = ['night', ...DAY_IDS] as const;
export type SceneryKind = (typeof SCENERY_KINDS)[number];

export const SCENERY_PICKS = ['dynamic', ...SCENERY_KINDS] as const;
export type SceneryPick = (typeof SCENERY_PICKS)[number];

// A room's scenery as everyone in it is told: what it's set to, and what that has come to.
export interface RoomScenery extends Scenery {
  pick: SceneryPick;
}

// What each is called wherever one is picked, with the line beside it.
export const SCENERIES: Record<SceneryPick, { name: string; blurb: string }> = {
  dynamic: { name: 'Dynamic', blurb: '10 minute day cycles' },
  night: { name: 'Night', blurb: '' },
  grassland: { name: 'Grassland', blurb: '' },
  tundra: { name: 'Tundra', blurb: '' },
  desert: { name: 'Desert', blurb: '' },
};

export function isSceneryPick(v: unknown): v is SceneryPick {
  return SCENERY_PICKS.some((pick) => pick === v);
}

// A change its room master makes: what the room's scenery is set to.
export interface SceneryChange {
  scenery: SceneryPick;
}

export function isSceneryChange(v: unknown): v is SceneryChange {
  return typeof v === 'object' && v !== null && 'scenery' in v && isSceneryPick(v.scenery);
}

// How the world is lit at a moment: `light` from 0, night, to 1, full day; `sun`, how far through
// its time up the sun is, 0 as it rises to 1 as it sets; and `moon`, the same of the moon. Each is
// 0 while it's down. The two are half a turn of the clock apart, and each is up through both
// twilights: the sun from dawn's first second to dusk's last, the moon from dusk's first to dawn's
// last, so as one goes down in the west the other is as far up in the east.
export interface Daylight {
  light: number;
  sun: number;
  moon: number;
}

const NIGHT: Daylight = { light: 0, sun: 0, moon: 0.5 };
const NOON: Daylight = { light: 1, sun: 0.5, moon: 0 };

export function daylightAt({ time }: Scenery, tick: number): Daylight {
  if (time === 'night') return NIGHT;
  if (time === 'day') return NOON;
  const into = turned(time.from, tick);
  const sun = risen(into - HOURS.night);
  const light = sun < SUN_UP ? Math.min(1, sun / HOURS.dawn, (SUN_UP - sun) / HOURS.dusk) : 0;
  return { light, sun: through(sun, SUN_UP), moon: through(risen(into + HOURS.dusk), MOON_UP) };
}

// The kind of day a scenery's day is at `tick`, or is next to be: on a clock the one it was dealt
// through its first turn, and a kind of the clock's own choosing each turn after. A turn begins at
// nightfall, so the kind changes while no day shows.
export function dayAt({ day, time }: Scenery, tick: number): DayId {
  const turn = turnAt(time, tick);
  if (typeof time === 'string' || turn <= 0) return day;
  return DAY_IDS[Math.floor(createRng(time.from + turn)() * DAY_IDS.length)];
}

// Which turn of its clock a time is in at `tick`, its first 0: always 0 for one that's held.
export function turnAt(time: Time, tick: number): number {
  return typeof time === 'string' ? 0 : Math.floor((tick - time.from) / (CYCLE * TICK_RATE));
}

// Seconds since one of them last rose, `since` seconds after a rising of its own.
function risen(since: number): number {
  return ((since % CYCLE) + CYCLE) % CYCLE;
}

// How far through its `up` seconds in the sky it is, `risen` seconds after rising: 0 once it's down.
function through(risen: number, up: number): number {
  return risen < up ? risen / up : 0;
}

// The hour on the clock, from 0, midnight, up to 24: midnight where it's held at night, and noon
// at day.
export function hourAt({ time }: Scenery, tick: number): number {
  if (time === 'night') return 0;
  if (time === 'day') return 12;
  return (NIGHTFALL + turned(time.from, tick) / HOUR) % 24;
}

// Weather that comes and goes by the clock's hours, the same for everyone in a room and never
// kept: of every `every` hours since the room began, one spell of `lasts`, begun wherever in them
// the scenery's seed has it, so one can run on into the next, and the share `hard` of them
// coming down hard.
export interface Spells {
  every: number;
  lasts: number;
  hard: number;
}

// The spell `tick` is in, as the seconds it has run and has left and whether it's a hard one, or
// null between two.
export function spellAt(
  { every, lasts, hard }: Spells,
  { seed }: Scenery,
  tick: number,
): { run: number; left: number; hard: boolean } | null {
  const hours = tick / TICK_RATE / HOUR;
  const span = Math.floor(hours / every);
  const dice = createRng(seed + span);
  const into = hours - (span + dice() * (1 - lasts / every)) * every;
  if (into < 0 || into >= lasts) return null;
  return { run: into * HOUR, left: (lasts - into) * HOUR, hard: dice() < hard };
}

// Seconds into its turn a clock begun at tick `from` is.
function turned(from: number, tick: number): number {
  return ((tick - from) / TICK_RATE) % CYCLE;
}

// The time on a clock that is `seconds` into its turn at `tick`, night's first second being 0:
// how a clock is set.
export function clockAt(seconds: number, tick: number): Time {
  return { from: tick - Math.round(seconds * TICK_RATE) };
}

// What `pick` comes to at `tick`, by `random` (0 up to 1): held as it says, or for `dynamic` a
// clock that's anywhere in its turn, its first day of any kind.
export function dealScenery(pick: SceneryPick, tick: number, random: () => number): Scenery {
  const seed = Math.floor(random() * SEEDS);
  if (pick === 'night') return { day: DAY_IDS[0], time: 'night', seed };
  if (pick !== 'dynamic') return { day: pick, time: 'day', seed };
  const day = DAY_IDS[Math.floor(random() * DAY_IDS.length)];
  return { day, time: clockAt(random() * CYCLE, tick), seed };
}
