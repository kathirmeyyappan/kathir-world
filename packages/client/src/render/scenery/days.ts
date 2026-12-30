// What the world is drawn in (the shared package's modes/scenery.ts): Retro at night, and each kind of day.
// A day is a row in DAYS: the colours of its sky, its haze and its light at noon and at twilight,
// and how its ground is painted (shaders.ts, a `<id>Ground` function of GLSL); Retro is RETRO
// (retro.ts), the world's own look. Everything else that's drawn knows nothing of this: whatever fades into
// the distance reads the scene's own fog colour, and what's lit is lit by the scene's lights.
import { Color3, Vector3 } from '@babylonjs/core';
import { DAYBREAK, type DayId, type Footfall, type SceneryKind, type Spells } from '@world/shared';
import { DESERT } from './desert';
import { GRASSLAND } from './grassland';
import { RETRO } from './retro';
import { TUNDRA } from './tundra';

type Rgb = readonly [r: number, g: number, b: number];

// The colours of one hour of one scenery.
export interface Palette {
  zenith: Rgb; // the sky overhead
  horizon: Rgb; // and low down, over the haze
  haze: Rgb; // what the ground past the edge fades to, which the sky is at the horizon
  fog: Rgb; // what everything on the floor fades to: the colour of the skyline
  key: Rgb; // the light that falls on whatever is lit
  fill: Rgb; // the light from the sky all round
  bounce: Rgb; // and what comes back up off the ground
  ground: Rgb; // what a day's ground is lit by
  sun: Rgb; // the sun's disc
  cloud: Rgb; // a cloud's lit side
  cloudShade: Rgb; // and its underside
}

// The colours a map of the world is drawn in (ui/MapCanvas.ts), as CSS colours.
export interface MapLook {
  outside: string | null; // the ground past the world's edge, where the map draws it
  floor: string;
  road: string | null; // a road's own floor, where it isn't the floor's colour, with no grid on it
  roadSide: string | null; // a thin line along a road's sides where it crosses the floor, if it has one
  grid: string | null; // the floor's grid, where it has one
  edge: string; // the world's edge, and a deck's sides
  deck: string; // a deck's top, apart from the floor it crosses over
  climb: string; // the arrowheads up a road's slope
  dull: string; // with a track in play, what's laid over everything off it
  lit: string; // and what the track's own floor is lit with
}

// Something soft enough underfoot for a foot or a tire to leave a mark in it (Marks.ts).
export interface Soft {
  footfall: Footfall; // what a step in it sounds like
  print: Rgb; // the colour of a mark left in it
}

// What a day lays over the grounds (tundra's snow, the desert's sand), heaped here and there with height of its own,
// which is only drawn (Cover.ts): the floor under it is flat to the sim, and whoever stands there
// stands in it.
export interface Cover extends Soft {
  height: number; // metres at its deepest
  lies: (x: number, z: number) => number; // how much of that there is at a spot, 0 to 1
  covers: (x: number, z: number) => boolean; // whether it lies at a spot at all, heaped or flat
  // Whether it has blown over a road at a spot, `across` metres from its middle.
  drifted: (x: number, z: number, across: number) => boolean;
}

// What a day's wind carries (Air.ts: tundra's snow, the desert's sand), which is only drawn, each
// client's own: flecks of it falling all round, in the spells the room's scenery has them in,
// whisks of it blown along the ground now and then, and tumblers, balls of it rolled along the
// ground (Tumblers.ts: the desert's dust bunnies).
export interface Air {
  colour: Rgb; // a fleck's, lit as the ground is
  wind: readonly [x: number, z: number]; // m/s it's carried across the world
  // How many round the camera, m/s down, metres across, and when: always, or in spells, a hard
  // one with its own count and speed and the wind `gale` times as strong.
  falling?: {
    flecks: number;
    speed: number;
    size: number;
    spells?: Spells;
    hard?: { flecks: number; speed: number; gale: number };
  };
  whisks: {
    count: number; // blowing at once, at the most
    every: readonly [least: number, most: number]; // seconds from one of those to its next
    seconds: readonly [least: number, most: number]; // that one blows
    speed: number; // m/s along the ground
    reach: number; // metres from the camera one starts within
    size: readonly [least: number, most: number]; // metres across a fleck of one
    solid: number; // how solid a fleck is, 0 to 1
    pale: Rgb; // the palest a fleck of one is, from the air's own colour
  };
  tumblers?: Tumblers;
}

export interface Tumblers {
  count: number; // round the camera at once
  radius: readonly [least: number, most: number]; // metres
  speed: readonly [least: number, most: number]; // m/s one is rolled at in a gust
  strands: readonly [Rgb, Rgb, Rgb]; // what one is a tangle of, light to dark
}

export interface Day {
  noon: Palette;
  twilight: Palette; // as the sun rises and sets, halfway between night and noon
  ground: string; // GLSL: `vec3 <id>Ground(Surface s)`, the colour of its ground (shaders.ts)
  cover?: Cover; // which its ground paints the slopes of
  caps?: Rgb; // what lies on the tops of whatever is built, open to the sky (Caps.ts)
  air?: Air;
  map: MapLook;
}

// The air of somewhere the sky's light doesn't reach (a cave), by night and by day: what everything
// in there fades to, and what lights it.
type Dim = Pick<Palette, 'fog' | 'key' | 'fill' | 'bounce'>;
export interface Underground {
  night: Dim;
  day: Dim;
  deep: number; // metres in from where the daylight gives out that it's all there is
}

export const DAYS: Record<DayId, Day> = {
  grassland: GRASSLAND,
  tundra: TUNDRA,
  desert: DESERT,
};

export function mapLook(kind: SceneryKind): MapLook {
  return kind === 'retro' ? RETRO.map : DAYS[kind].map;
}

export const DISC_ACROSS = (6.4 * Math.PI) / 180;

// The way the sun and the moon each cross the sky, `through` its time up (0 rising, 1 setting): up
// out of the east, over toward its own side, the sun's the south and the moon's the north, and
// down in the west, each a few degrees over the horizon at the middle of twilight, when the other
// is too. A unit vector toward it.
const ARC = { height: 0.8, side: 0.6, sunk: 0.06 };
function arcAt(through: number, north: 1 | -1, into: Vector3): Vector3 {
  const a = Math.PI * through;
  return into.set(Math.cos(a), Math.sin(a) * ARC.height - ARC.sunk, north * ARC.side).normalize();
}

// The moon's way across the sky, as directions along it: what else is set in the sky keeps off it.
export function moonRoad(): Vector3[] {
  return Array.from({ length: 25 }, (_, i) => arcAt(i / 24, 1, new Vector3()));
}

const smooth = (t: number): number => t * t * (3 - 2 * t);

// The world's lighting this frame: its kind of day, how light it is, and every colour that follows
// from the two, kept in place so nothing is made each frame.
export class Lighting {
  day: DayId = 'grassland';
  light = 0; // 0 night to 1 full day
  readonly sunDir = new Vector3(1, 0, 0);
  readonly moonDir = new Vector3(1, 0, 0);
  readonly zenith = new Color3();
  readonly horizon = new Color3();
  readonly haze = new Color3();
  readonly fog = new Color3();
  readonly key = new Color3();
  readonly fill = new Color3();
  readonly bounce = new Color3();
  readonly ground = new Color3();
  readonly sun = new Color3();
  readonly cloud = new Color3();
  readonly cloudShade = new Color3();

  constructor() {
    this.set('grassland', 0, 0, 0);
  }

  set(day: DayId, light: number, sun: number, moon: number): this {
    this.day = day;
    this.light = light;
    arcAt(sun, -1, this.sunDir);
    arcAt(moon, 1, this.moonDir);
    const { noon, twilight } = DAYS[day];
    const [a, b, t] =
      light < 0.5 ? [RETRO.palette, twilight, smooth(light * 2)] : [twilight, noon, smooth(light * 2 - 1)];
    for (const name of COLOURS) {
      const [from, to] = [a[name], b[name]];
      this[name].set(from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t, from[2] + (to[2] - from[2]) * t);
    }
    return this;
  }

  // The same as it is `share` of the way (0 to 1) into the dark under the ground.
  under({ night, day }: Underground, share: number): this {
    if (share <= 0) return this;
    const [s, t] = [smooth(Math.min(1, share)), smooth(this.light)];
    for (const name of ['fog', 'key', 'fill', 'bounce'] as const) {
      const [from, to, colour] = [night[name], day[name], this[name]];
      const at = (k: 0 | 1 | 2, now: number) => now + (from[k] + (to[k] - from[k]) * t - now) * s;
      colour.set(at(0, colour.r), at(1, colour.g), at(2, colour.b));
    }
    return this;
  }

  // What the world reads as: its day once the day's ground shows (shaders.ts), and Retro until then.
  get kind(): SceneryKind {
    return this.light > DAYBREAK ? this.day : 'retro';
  }

  // How much of the day's ground shows, as the ground's shader has it (`dark`, shaders.ts): what
  // lies on a day's world comes and goes with it.
  get shown(): number {
    return smooth(Math.max(0, Math.min(1, (this.light - 0.48) / 0.1)));
  }

  // How much of the moon is there, of the stars and of the clouds: the moon whole through
  // twilight and washed out of the sky as day comes.
  get moon(): number {
    return 1 - smooth(Math.max(0, Math.min(1, (this.light - 0.7) / 0.25)));
  }
  get stars(): number {
    return 1 - smooth(Math.min(1, this.light / 0.45));
  }
  get clouds(): number {
    return smooth(Math.min(1, this.light / 0.4));
  }
}

const COLOURS = [
  'zenith',
  'horizon',
  'haze',
  'fog',
  'key',
  'fill',
  'bounce',
  'ground',
  'sun',
  'cloud',
  'cloudShade',
] as const satisfies readonly (keyof Palette)[];
