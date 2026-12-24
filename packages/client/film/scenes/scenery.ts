// The world's scenery from a set of fixed viewpoints, each at night, at twilight and by day, with
// nobody in it: what to look at whenever a sky, a ground or the fog changes. `SCENERY_ONLY` (names
// of hours or viewpoints, comma separated) films only those, and `SCENERY_DAY` another day than
// grassland.
import { DAY_IDS, HOURS, SCOPED_SIGHT, type DayId } from '@world/shared';
import type { Camera } from '../../src/film/Director';
import type { Take } from '../take';

const DAY: DayId = DAY_IDS.find((id) => id === process.env.SCENERY_DAY) ?? 'grassland';

// Seconds into the clock's turn.
const HOUR: Record<string, 'night' | 'day' | number> = {
  retro: 'night',
  aurora: 'night',
  disco: 'night',
  dusk: HOURS.night + HOURS.dawn * 0.3,
  half: HOURS.night + HOURS.dawn * 0.45,
  twilight: HOURS.night + HOURS.dawn * 0.65,
  morning: HOURS.night + HOURS.dawn * 0.8,
  day: 'day',
};

export const VIEWS: Record<string, Camera> = {
  // From the main disc toward Tung Tung Tower.
  home: { from: { x: -28, y: 2.2, z: -12 }, at: { x: 112, y: 22, z: 6 }, fov: 62 },
  // Down the Krusty Krab's road, a kart's height off it.
  road: { from: { x: -150, y: 2.4, z: 3 }, at: { x: -330, y: 2, z: 0 }, fov: 62 },
  // The floor's edge, the drop and the ground past it.
  edge: { from: { x: 8, y: 7, z: -38 }, at: { x: 40, y: -10, z: -80 }, fov: 62 },
  // The north island, where roads meet on open ground.
  island: { from: { x: -60, y: 26, z: 290 }, at: { x: -130, y: 0, z: 350 }, fov: 55 },
  // The decks west of the crossroads.
  decks: { from: { x: -300, y: 34, z: 90 }, at: { x: -440, y: 8, z: -20 }, fov: 55 },
  // The whole of home from the air, as far as a scope sees.
  air: { from: { x: -260, y: 170, z: -260 }, at: { x: 0, y: 0, z: 0 }, fov: 55, sight: SCOPED_SIGHT },
  // The north island from straight above: roads meeting over turf.
  plan: { from: { x: -130, y: 80, z: 349 }, at: { x: -130, y: 0, z: 350 }, fov: 70 },
  // A road's side on the north island, from a walker's height.
  verge: { from: { x: -112, y: 1.8, z: 372 }, at: { x: -150, y: 0, z: 340 }, fov: 62 },
  // The sky alone.
  sky: { from: { x: 0, y: 2, z: 0 }, at: { x: 60, y: 60, z: -40 }, fov: 70 },
  // The moon at its height, in the north.
  moon: { from: { x: 0, y: 2, z: 0 }, at: { x: 14, y: 52, z: 62 }, fov: 70 },
  // The horizon east and west from over the Krusty Krab's road: where the sun and the moon come up
  // and go down, one each way at twilight.
  east: { from: { x: -210, y: 30, z: 0 }, at: { x: 100, y: 75, z: -40 }, fov: 80 },
  west: { from: { x: -210, y: 30, z: 0 }, at: { x: -520, y: 75, z: 40 }, fov: 80 },
};

export default async function scenery(take: Take): Promise<void> {
  const only = process.env.SCENERY_ONLY?.split(',');
  const wanted = (name: string, of: Record<string, unknown>) =>
    !only || !only.some((o) => o in of) || only.includes(name);
  for (const [hour, at] of Object.entries(HOUR)) {
    if (!wanted(hour, HOUR)) continue;
    await take.scenery(DAY, at, hour === 'retro' ? 4 : hour === 'disco' ? 1 : 0);
    for (const [view, camera] of Object.entries(VIEWS)) {
      if (!wanted(view, VIEWS)) continue;
      await take.camera(camera);
      await take.settle({ still: true });
      await take.shoot(`${view}-${hour}`, { now: true });
    }
  }
}
