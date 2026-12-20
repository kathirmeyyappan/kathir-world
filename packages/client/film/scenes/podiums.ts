// Each podium as its ceremony is watched: winners on the blocks, a crowd before them, from the
// ceremony's own camera. `PODIUM` (its place among PODIUMS) films one.
import { NAMED_COLORS, PODIUMS, podiumCamera, podiumSpot } from '@world/shared';
import type { Take } from '../take';

const COLOURS = Object.values(NAMED_COLORS);
const CROWD = 9;

export default async function podiums(take: Take): Promise<void> {
  const only = process.env.PODIUM;
  for (const [i, podium] of PODIUMS.entries()) {
    if (only !== undefined && Number(only) !== i) continue;
    const places = podium.kind === 'steps' ? [1, 2, 3] : [1, 1, 1, 1, 1];
    const counts = new Map<number, number>();
    const cast = [];
    for (const [n, place] of places.entries()) {
      const k = counts.get(place) ?? 0;
      counts.set(place, k + 1);
      const spot = podiumSpot(podium, place, k, places.filter((p) => p === place).length);
      cast.push(await take.cast(`w${i}-${n}`, { color: COLOURS[n % COLOURS.length] }, spot, spot.yaw));
    }
    for (let n = 0; n < CROWD; n++) {
      const spot = podiumSpot(podium, null, n, CROWD);
      cast.push(await take.cast(`c${i}-${n}`, { color: COLOURS[(n + 5) % COLOURS.length] }, spot, spot.yaw));
    }
    const { from, at, fov } = podiumCamera(podium);
    await take.camera({ from, at, fov });
    await take.shoot(`podium-${i}`);
    for (const actor of cast) await actor.leave();
  }
}
