// Each scenery belongs to one half of the clock. A room can run the clock or hold a scenery
// at an hour of its own cycle. Only the ice an icy day lays affects the sim.
import { TICK_RATE } from '../sim/constants';
import { createRng } from '../sim/rng';

export const NIGHT_IDS = ['retro'] as const;
export type NightId = (typeof NIGHT_IDS)[number];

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

// What time it is: on a clock whose turn began at tick `from`, or held `at` seconds into a turn.
export type Time = { from: number } | { at: number };

export interface Scenery {
  day: DayId; // the kind of day it's held at, or of a clock's first
  time: Time;
  seed: number; // a whole number its days' own chances fall by: where an icy day's ice lies
}

// What the world is seen as at a moment: a night or day scenery.
export const SCENERY_KINDS = [...NIGHT_IDS, ...DAY_IDS] as const;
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
  retro: { name: 'Retro', blurb: 'Night' },
  grassland: { name: 'Grassland', blurb: 'Day' },
  tundra: { name: 'Tundra', blurb: 'Day' },
  desert: { name: 'Desert', blurb: 'Day' },
};

export function isNightScenery(pick: SceneryPick): pick is NightId {
  return NIGHT_IDS.some((id) => id === pick);
}

export function isSceneryPick(v: unknown): v is SceneryPick {
  return SCENERY_PICKS.some((pick) => pick === v);
}

// What a room's scenery is set to, as its master changes it: a pick, and the hour a held one is held
// at, a whole number of TIME_STEPs (unread for `dynamic`), within the scenery's cycle.
export interface SceneryChange {
  scenery: SceneryPick;
  hour: number;
}

export function isSceneryChange(v: unknown): v is SceneryChange {
  if (typeof v !== 'object' || v === null || !('scenery' in v) || !('hour' in v)) return false;
  const { scenery, hour } = v;
  if (
    !isSceneryPick(scenery) ||
    typeof hour !== 'number' ||
    !Number.isInteger(hour / TIME_STEP) ||
    hour < 0 ||
    hour >= 24
  )
    return false;
  return scenery === 'dynamic' || nightAt(hour) === isNightScenery(scenery);
}

// What a link's `?scenery=` and `?hour=` set a room's scenery to, or null for none.
export function sceneryIn(get: (key: string) => string | null): SceneryChange | null {
  const [scenery, hour] = [get('scenery'), get('hour')];
  if (!isSceneryPick(scenery)) return null;
  const change = hour === null ? picked(scenery) : { scenery, hour: Number(hour) };
  return isSceneryChange(change) ? change : null;
}

// What a room's scenery is set to.
export function settingOf({ pick, time }: RoomScenery): SceneryChange {
  return 'at' in time
    ? { scenery: pick, hour: (Math.round((NIGHTFALL + time.at / HOUR) / TIME_STEP) * TIME_STEP) % 24 }
    : picked(pick);
}

// A pick as it's first picked: night sceneries at midnight, day sceneries at noon.
export function picked(scenery: SceneryPick): SceneryChange {
  return { scenery, hour: isNightScenery(scenery) ? 0 : 12 };
}

// Hours a held scenery's time is stepped by.
export const TIME_STEP = 0.5;

// A held scenery `steps` TIME_STEPs on, switching to the first scenery of a new cycle.
export function stepTime({ scenery, hour }: SceneryChange, steps: number): SceneryChange {
  const next = (((hour + steps * TIME_STEP) % 24) + 24) % 24;
  if (scenery === 'dynamic' || nightAt(next) === isNightScenery(scenery)) return { scenery, hour: next };
  return { scenery: isNightScenery(scenery) ? DAY_IDS[0] : NIGHT_IDS[0], hour: next };
}

// The light a day is drawn past: at or under it the world is night.
export const DAYBREAK = 0.5;

// Whether a clock held at `hour` is night.
function nightAt(hour: number): boolean {
  return daylightAt({ day: DAY_IDS[0], time: heldAt(hour), seed: 0 }, 0).light <= DAYBREAK;
}

// A clock held at `hour`.
export function heldAt(hour: number): Time {
  return { at: ((((hour - NIGHTFALL) % 24) + 24) % 24) * HOUR };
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

export function daylightAt({ time }: Scenery, tick: number): Daylight {
  const into = intoAt(time, tick);
  const sun = risen(into - HOURS.night);
  const light = sun < SUN_UP ? Math.min(1, sun / HOURS.dawn, (SUN_UP - sun) / HOURS.dusk) : 0;
  return { light, sun: through(sun, SUN_UP), moon: through(risen(into + HOURS.dusk), MOON_UP) };
}

// The kind of day a scenery's day is at `tick`, or is next to be: on a clock the one it was dealt
// through its first turn, and a kind of the clock's own choosing each turn after. A turn begins at
// nightfall, so the kind changes while no day shows.
export function dayAt({ day, time }: Scenery, tick: number): DayId {
  const turn = turnAt(time, tick);
  if ('at' in time || turn <= 0) return day;
  return DAY_IDS[Math.floor(createRng(time.from + turn)() * DAY_IDS.length)];
}

// Which turn of its clock a time is in at `tick`, its first 0: always 0 for one that's held.
export function turnAt(time: Time, tick: number): number {
  return 'at' in time ? 0 : Math.floor((tick - time.from) / (CYCLE * TICK_RATE));
}

// Seconds since one of them last rose, `since` seconds after a rising of its own.
function risen(since: number): number {
  return ((since % CYCLE) + CYCLE) % CYCLE;
}

// How far through its `up` seconds in the sky it is, `risen` seconds after rising: 0 once it's down.
function through(risen: number, up: number): number {
  return risen < up ? risen / up : 0;
}

// The hour on the clock, from 0, midnight, up to 24.
export function hourAt({ time }: Scenery, tick: number): number {
  return (NIGHTFALL + intoAt(time, tick) / HOUR) % 24;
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

// Like snowfall, a block runs on room time even when the sky's clock is held.
export function retroLightsAt({ seed }: Scenery, tick: number) {
  const seconds = tick / TICK_RATE;
  const block = 4 * HOUR;
  const index = Math.floor(seconds / block);
  const roll = createRng(seed + index)();
  const run = seconds - index * block;
  const amount = Math.min(1, index === 0 ? 1 : run / 4, (block - run) / 4);
  return { aurora: roll < 0.5 ? amount : 0, disco: roll >= 0.5 && roll < 0.75 ? amount : 0 };
}

// Seconds into its turn a time is at `tick`.
function intoAt(time: Time, tick: number): number {
  return 'at' in time ? time.at : ((tick - time.from) / TICK_RATE) % CYCLE;
}

// The time on a clock that is `seconds` into its turn at `tick`, night's first second being 0:
// how a clock is set.
export function clockAt(seconds: number, tick: number): Time {
  return { from: tick - Math.round(seconds * TICK_RATE) };
}

// What a scenery set as `change` comes to at `tick`, by `random` (0 up to 1): held as it says, or
// for `dynamic` a clock that's anywhere in its turn, its first day of any kind.
export function dealScenery({ scenery: pick, hour }: SceneryChange, tick: number, random: () => number): Scenery {
  const seed = Math.floor(random() * SEEDS);
  if (pick !== 'dynamic') return { day: isNightScenery(pick) ? DAY_IDS[0] : pick, time: heldAt(hour), seed };
  const day = DAY_IDS[Math.floor(random() * DAY_IDS.length)];
  return { day, time: clockAt(random() * CYCLE, tick), seed };
}
