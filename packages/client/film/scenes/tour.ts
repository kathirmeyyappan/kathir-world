// A tour of the world's sceneries with nobody in it: stills of each kind of day and of night from
// viewpoints picked for what that scenery lays over the world, and with `TOUR=clips` a few seconds
// of video from a moving camera or of a twilight coming on. `TOUR_ONLY` (names, or the start of
// them, comma separated) films only those.
import {
  ANNEX,
  HOURS,
  KRUSTY_KRAB_PLACEMENT,
  PINEAPPLE_PLACEMENT,
  SCOPED_SIGHT,
  type DayId,
  type Vec3,
} from '@world/shared';
import type { Camera } from '../../src/film/Director';
import { mines, type Take } from '../take';

type Hour = 'night' | 'day' | number;
const DAWN = HOURS.night; // seconds into the clock's turn
const DUSK = HOURS.night + HOURS.dawn + HOURS.day;
const TWILIGHT = DAWN + HOURS.dawn * 0.65;
const GOLDEN = DAWN + HOURS.dawn * 0.8;
const P = PINEAPPLE_PLACEMENT;
const K = KRUSTY_KRAB_PLACEMENT;
const FOG_SECONDS = 3; // the fog comes round to a camera's sight over a second or two

interface Still {
  day: DayId;
  hour: Hour;
  camera: Camera;
}
const still = (day: DayId, hour: Hour, from: Vec3, at: Vec3, fov = 60, sight?: number): Still => ({
  day,
  hour,
  camera: { from, at, fov, sight },
});
const v = (x: number, y: number, z: number): Vec3 => ({ x, y, z });

const STILLS: Record<string, Still> = {
  'mines-dawn': still('grassland', DAWN + HOURS.dawn * 0.7, mines(57, -31, 1.2), mines(54, 0, 8.2), 52, SCOPED_SIGHT),
  'mines-hall': still('grassland', 'day', mines(49, 26, -12), mines(71, 31, -9), 68, SCOPED_SIGHT),
  'mines-deep': still('grassland', 'day', mines(70, 7, -22.8), mines(45, 9, -19), 72, SCOPED_SIGHT),
  'mines-retro': still('grassland', 'night', mines(27, -24, 2), mines(53, 0, 7.2), 54, SCOPED_SIGHT),

  // Tundra: the keeps and the tower under snow, the mounds on the grounds, icicles under the decks.
  'tundra-keep': still('tundra', 'day', v(-22, 2, 44), v(-57, 17, 82), 60, 380),
  'tundra-tower': still('tundra', 'day', v(18, 2.2, -38), v(ANNEX.x, 42, 0), 74, 450),
  'tundra-krab': still('tundra', 'day', v(-52, 3, 22), v(K.x, 8, K.z), 55, 380),
  'tundra-mounds': still('tundra', GOLDEN, v(8, 1.2, -6), v(-57, 14, -82), 62, 300),
  'tundra-decks': still('tundra', 'day', v(-380, 3, 70), v(-470, 14, -10), 62, 380),
  'tundra-island': still('tundra', 'day', v(-78, 12, 300), v(-130, 0, 350), 60, 380),
  'tundra-air': still('tundra', GOLDEN, v(150, 120, 190), v(0, 0, 0), 55, SCOPED_SIGHT),
  'tundra-dusk': still('tundra', TWILIGHT, v(-210, 30, 0), v(-520, 60, 40), 75, SCOPED_SIGHT),
  // Desert: the dunes, the cracked pans, sand over the roads.
  'desert-pineapple': still('desert', 'day', v(14, 2.2, 46), v(P.x, 20, P.z), 58, 380),
  'desert-pineapple-dusk': still('desert', TWILIGHT, v(-6, 3, 70), v(P.x, 20, P.z), 58, 380),
  'desert-krab': still('desert', 'day', v(-58, 2.4, -24), v(K.x, 8, K.z), 55, 380),
  'desert-dunes': still('desert', GOLDEN, v(-6, 1.3, 8), v(34, 14, -94), 62, 300),
  'desert-pans': still('desert', 'day', v(-112, 2.6, 372), v(-136, 0, 352), 55),
  'desert-road': still('desert', 'day', v(-150, 2.4, 3), v(-330, 2, 0), 62, 380),
  'desert-decks': still('desert', GOLDEN, v(-300, 34, 90), v(-440, 8, -20), 55, SCOPED_SIGHT),
  'desert-air': still('desert', 'day', v(190, 130, -170), v(0, 0, 0), 55, SCOPED_SIGHT),
  'desert-edge': still('desert', 'day', v(8, 7, -38), v(40, -10, -80), 62),
  // Grassland: turf, the roads' asphalt, a low sun.
  'grassland-keep': still('grassland', 'day', v(-22, 2, -44), v(-57, 17, -82), 60, 380),
  'grassland-golden': still('grassland', GOLDEN, v(-28, 2.2, -12), v(ANNEX.x, 22, 6), 62, 380),
  'grassland-sunrise': still('grassland', TWILIGHT, v(-210, 30, 0), v(100, 60, -40), 75, SCOPED_SIGHT),
  'grassland-island': still('grassland', 'day', v(-190, 30, -290), v(-150, 0, -340), 60, 380),
  'grassland-west': still('grassland', 'day', v(-610, 46, -90), v(-700, 0, 0), 60, SCOPED_SIGHT),
  // Night: the neon grid, the lit roads, the moon and the stars.
  'night-grid': still('grassland', 'night', v(6, 1.8, 4), v(K.x, 14, K.z), 66, 300),
  'night-tower': still('grassland', 'night', v(18, 2.2, -38), v(ANNEX.x, 42, 0), 74, 450),
  'night-pineapple': still('grassland', 'night', v(14, 2.2, 46), v(P.x, 20, P.z), 58, 380),
  'night-road': still('grassland', 'night', v(-150, 2.4, 3), v(-330, 2, 0), 62, 380),
  'night-decks': still('grassland', 'night', v(-380, 3, 70), v(-470, 14, -10), 62, 380),
  'night-island': still('grassland', 'night', v(-78, 12, 300), v(-130, 0, 350), 60, 380),
  'night-air': still('grassland', 'night', v(150, 120, 190), v(0, 0, 0), 55, SCOPED_SIGHT),
  'night-west': still('grassland', 'night', v(-610, 46, -90), v(-700, 0, 0), 60, SCOPED_SIGHT),
  'night-moon': still('grassland', 'night', v(-150, 3, 3), v(-136, 53, 65), 70, 300),
};

// A few seconds of video: the scenery it begins in, and the camera at each moment, with the hour
// (seconds into the clock's turn) where the light changes through it.
interface Clip {
  day: DayId;
  hour: Hour;
  seconds: number;
  camera: (t: number) => Camera;
  clock?: (t: number) => number;
}
const mix = (a: Vec3, b: Vec3, k: number): Vec3 =>
  v(a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k, a.z + (b.z - a.z) * k);
// A camera carried from one spot to another over `seconds`, looking at one place.
const glide =
  (from: Vec3, to: Vec3, at: Vec3, seconds: number, fov = 60, sight = 380) =>
  (t: number): Camera => ({
    from: mix(from, to, t / seconds),
    at,
    fov,
    sight,
  });
// A camera taken round a spot, `out` metres from it and `up` over it, from one bearing to another.
const orbit =
  (middle: Vec3, out: number, up: number, [a, b]: [number, number], seconds: number, sight = 450) =>
  (t: number): Camera => {
    const bearing = ((a + ((b - a) * t) / seconds) * Math.PI) / 180;
    return {
      from: v(middle.x + out * Math.cos(bearing), middle.y + up, middle.z + out * Math.sin(bearing)),
      at: middle,
      fov: 58,
      sight,
    };
  };
const held = (camera: Camera) => () => camera;

const CLIPS: Record<string, Clip> = {
  'night-tower-orbit': {
    day: 'grassland',
    hour: 'night',
    seconds: 5,
    camera: orbit(v(ANNEX.x, 40, 0), 120, 30, [200, 250], 5),
  },
  'night-road-glide': {
    day: 'grassland',
    hour: 'night',
    seconds: 4,
    camera: glide(v(-150, 2.4, 3), v(-210, 2.4, 3), v(-400, 2, 0), 4, 62),
  },
  'night-decks-rise': {
    day: 'grassland',
    hour: 'night',
    seconds: 4,
    camera: glide(v(-300, 14, 90), v(-290, 44, 100), v(-440, 8, -20), 4, 55, SCOPED_SIGHT),
  },
  'tundra-island-glide': {
    day: 'tundra',
    hour: 'day',
    seconds: 4,
    camera: glide(v(-60, 26, 290), v(-92, 16, 316), v(-130, 0, 350), 4),
  },
  'tundra-krab-orbit': {
    day: 'tundra',
    hour: 'day',
    seconds: 5,
    camera: orbit(v(K.x, 8, K.z), 62, 10, [-40, 20], 5, 380),
  },
  'desert-pineapple-orbit': {
    day: 'desert',
    hour: 'day',
    seconds: 5,
    camera: orbit(v(P.x, 18, P.z), 70, 8, [215, 275], 5, 380),
  },
  'desert-road-glide': {
    day: 'desert',
    hour: 'day',
    seconds: 4,
    camera: glide(v(-150, 2.4, 3), v(-210, 2.4, 3), v(-400, 2, 0), 4, 62),
  },
  'grassland-dawn': {
    day: 'grassland',
    hour: DAWN + HOURS.dawn * 0.2,
    seconds: 6,
    camera: held({ from: v(-28, 2.2, -12), at: v(ANNEX.x, 22, 6), fov: 62, sight: 380 }),
    clock: (t) => DAWN + HOURS.dawn * (0.2 + (0.8 * t) / 6),
  },
  'desert-dusk': {
    day: 'desert',
    hour: DUSK,
    seconds: 6,
    camera: held({ from: v(-210, 30, 0), at: v(-520, 60, 40), fov: 75, sight: SCOPED_SIGHT }),
    clock: (t) => DUSK + HOURS.dusk * ((0.85 * t) / 6),
  },
  'tundra-dawn': {
    day: 'tundra',
    hour: DAWN + HOURS.dawn * 0.2,
    seconds: 6,
    camera: held({ from: v(150, 120, 190), at: v(0, 0, 0), fov: 55, sight: SCOPED_SIGHT }),
    clock: (t) => DAWN + HOURS.dawn * (0.2 + (0.8 * t) / 6),
  },
};

export default async function tour(take: Take): Promise<void> {
  const only = process.env.TOUR_ONLY?.split(',');
  const wanted = (name: string) => !only || only.some((o) => name.startsWith(o));

  if (process.env.TOUR === 'clips') {
    for (const [name, clip] of Object.entries(CLIPS)) {
      if (!wanted(name)) continue;
      await take.scenery(clip.day, clip.hour);
      await take.camera(clip.camera(0));
      await take.wait(FOG_SECONDS);
      await take.settle({ still: true });
      await take.roll(name, clip.seconds, async (t) => {
        if (clip.clock) await take.scenery(clip.day, clip.clock(t));
        await take.camera(clip.camera(t));
      });
    }
    return;
  }

  const stills = Object.entries(STILLS).filter(([name]) => wanted(name));
  const sceneries = new Map(stills.map(([, s]) => [`${s.day} ${s.hour}`, s]));
  for (const [scenery, { day, hour }] of sceneries) {
    await take.scenery(day, hour);
    for (const [name, s] of stills) {
      if (`${s.day} ${s.hour}` !== scenery) continue;
      await take.camera(s.camera);
      await take.wait(FOG_SECONDS);
      await take.settle({ still: true });
      await take.shoot(name, { now: true });
    }
  }
}
