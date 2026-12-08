// A road's middle a metre at a time, each spot with the way it runs, and which spot of it is
// nearest a place.
import { ROADS, lengthOf, pointOn, type Vec3 } from '@world/shared';

export function alongRoad(road: (typeof ROADS)[number]) {
  const middle = road.middle[0].flatMap((t) => {
    const n = Math.max(1, Math.round(lengthOf(t)));
    return Array.from({ length: n }, (_, i) => pointOn(t, i / n));
  });
  const away = (i: number, p: Vec3) => Math.hypot(middle[i].x - p.x, middle[i].z - p.z);
  const nearest = (p: Vec3) => middle.reduce((best, _, i) => (away(i, p) < away(best, p) ? i : best), 0);
  return { middle, nearest };
}
