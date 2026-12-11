// The scenery a room is seen in (docs/game-modes.md): night, which is the world's own look,
// or a day of one of several kinds, each its own ground and sky over the same world. It's only
// ever seen: nothing in the sim reads it, so whatever is true of the game by night is true by day.
// A room's is set to one of the SCENERY_PICKS, its master's to change: `dynamic`, a clock that
// turns from night to a day and back, or held at night or at one kind's full day.
import { TICK_RATE } from '../sim/constants';

export const DAY_IDS = ['grassland'] as const;
export type DayId = (typeof DAY_IDS)[number];

// The clock's day is 24 hours, a turn of ten minutes, and night begins it at seven in the evening.
const HOUR = 25; // seconds
const NIGHTFALL = 19;

// The clock's hours in the order it turns through them, each with its seconds: night to 5am, dawn
// to 7am, day to 5pm and dusk to 7pm.
export const HOURS = { night: 10 * HOUR, dawn: 2 * HOUR, day: 10 * HOUR, dusk: 2 * HOUR } as const;
const CYCLE = HOURS.night + HOURS.dawn + HOURS.day + HOURS.dusk;
const LIT = HOURS.dawn + HOURS.day + HOURS.dusk; // seconds the sun is up

// What time it is: on a clock whose turn began at tick `from`, or held at night or at full day.
export type Time = { from: number } | 'night' | 'day';

export interface Scenery {
  day: DayId; // the kind of day its days are
  time: Time;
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
  dynamic: { name: 'Dynamic', blurb: 'night and day by turns' },
  night: { name: 'Night', blurb: '' },
  grassland: { name: 'Grassland', blurb: '' },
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
// its time up the sun is, 0 as it rises to 1 as it sets (0 all night); and `moon`, the same of the
// moon through the night (0 all day).
export interface Daylight {
  light: number;
  sun: number;
  moon: number;
}

const NIGHT: Daylight = { light: 0, sun: 0, moon: 0.3 };
const NOON: Daylight = { light: 1, sun: 0.5, moon: 0 };

export function daylightAt({ time }: Scenery, tick: number): Daylight {
  if (time === 'night') return NIGHT;
  if (time === 'day') return NOON;
  const into = turned(time.from, tick);
  const up = into - HOURS.night; // seconds since sunrise
  if (up < 0) return { light: 0, sun: 0, moon: into / HOURS.night };
  const light = Math.min(1, up / HOURS.dawn, (LIT - up) / HOURS.dusk);
  return { light, sun: up / LIT, moon: 0 };
}

// The hour on the clock, from 0, midnight, up to 24: midnight where it's held at night, and noon
// at day.
export function hourAt({ time }: Scenery, tick: number): number {
  if (time === 'night') return 0;
  if (time === 'day') return 12;
  return (NIGHTFALL + turned(time.from, tick) / HOUR) % 24;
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

// What `pick` comes to at `tick`, by `random` (0 up to 1): held as it says, or for `dynamic` a day
// of any kind on a clock that's anywhere in its turn.
export function dealScenery(pick: SceneryPick, tick: number, random: () => number): Scenery {
  if (pick === 'night') return { day: DAY_IDS[0], time: 'night' };
  if (pick !== 'dynamic') return { day: pick, time: 'day' };
  const day = DAY_IDS[Math.floor(random() * DAY_IDS.length)];
  return { day, time: clockAt(random() * CYCLE, tick) };
}
