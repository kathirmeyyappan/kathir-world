// A pack of racers down a straight of the circuit's west side, toward the bend with a boost pad on
// it, framed so nothing but the road, the karts and the sky shows.
import { ROADS, pointOn, lengthOf, type AvatarId, type Vec3 } from '@world/shared';
import { ahead, type Actor, type Take } from '../take';

const ROAD = ROADS[2]; // circuit west, north: six chicanes, 6 m up
// Each racer's look, how far down the road it starts, across it (right of the middle) and how late
// it puts its foot down, in seconds: a loose pack, not a grid.
const GRID: [AvatarId, number, number, number][] = [
  ['mario', 150, -3, 0],
  ['luigi', 147, 5, 0.1],
  ['peach', 143, -7, 0.25],
  ['yoshi', 140, 1, 0.05],
  ['sulley', 136, 6.5, 0.15],
  ['wario', 133, -2, 0.3],
  ['daisy', 129, 3.5, 0.15],
  ['patrick', 126, -5.5, 0.2],
  ['waluigi', 122, 0, 0.4],
  ['mike', 119, 7, 0.1],
  ['sandy', 115, -3.5, 0.2],
  ['spongebob', 112, 3, 0.35],
  ['squidward', 108, -7, 0.3],
  ['plankton', 105, 0.5, 0.25],
  ['krabs', 101, 5.5, 0.5],
  ['puff', 98, -3, 0.45],
  ['larry', 94, 2, 0.4],
  ['sahur', 90, -5, 0.55],
];

// The road's middle a metre at a time, each spot with the way it runs.
const middle = ROAD.middle[0].flatMap((t) => {
  const n = Math.max(1, Math.round(lengthOf(t)));
  return Array.from({ length: n }, (_, i) => pointOn(t, i / n));
});

const nearest = (p: Vec3) =>
  middle.reduce(
    (best, m, i) =>
      Math.hypot(m.x - p.x, m.z - p.z) < Math.hypot(middle[best].x - p.x, middle[best].z - p.z) ? i : best,
    0,
  );

export default async function race(take: Take): Promise<void> {
  const racers: Actor[] = [];
  for (const [avatar, along, across] of GRID) {
    const spot = middle[along];
    const racer = await take.cast(avatar, { avatar }, ahead(spot, spot.yaw, -7, across), spot.yaw);
    await racer.board();
    racers.push(racer);
  }

  const turn = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
  for (let t = 0; t < 30 * 1.6; t++) {
    for (const [i, racer] of racers.entries()) {
      const kart = (await racer.kart())!;
      const to = middle[Math.min(middle.length - 1, nearest(kart.pos) + 14)];
      const [, , across, late] = GRID[i];
      const aim = ahead(to, to.yaw, 0, across);
      const way = turn(Math.atan2(aim.x - kart.pos.x, aim.z - kart.pos.z) - kart.yaw);
      await racer.hold({
        my: t / 30 < late ? 0 : 1,
        mx: Math.max(-1, Math.min(1, way * 3)),
        actions: i % 2 === 0 && Math.abs(way) > 0.12 ? ['drift'] : [],
      });
    }
    await take.step(1000 / 30);
  }

  const karts = await Promise.all(racers.map(async (r) => (await r.kart())!));
  const c = karts.reduce(
    (s, k) => ({ x: s.x + k.pos.x / karts.length, y: s.y + k.pos.y / karts.length, z: s.z + k.pos.z / karts.length }),
    { x: 0, y: 0, z: 0 },
  );
  // The straight they're on, from the bend behind them to the bend ahead, which has the pad on it.
  const [from, to] = [middle[103], middle[147]];
  const lift = (p: Vec3, up: number) => ({ ...p, y: p.y + up });
  // Long lenses down the road and straight down onto it, so nothing but the road, the karts and the
  // sky is in the picture.
  const angles = {
    'down-the-road': { from: lift(ahead(to, from.yaw, 10), 3.4), at: lift(c, 0.8), fov: 12 },
    'after-them': { from: lift(ahead(from, from.yaw, -24), 4), at: lift(ahead(c, from.yaw, 10), 0.8), fov: 12 },
    'straight-down': { from: lift(ahead(c, from.yaw, 0, 1), 45), at: c, fov: 16 },
    'in-the-pack': { from: lift(ahead(c, from.yaw, -14, 2), 1.1), at: lift(ahead(c, from.yaw, 20, -1), 2.8), fov: 50 },
  };
  for (const [name, camera] of Object.entries(angles)) {
    await take.camera(camera);
    await take.settle({ still: true });
    await take.shoot(name, { now: true });
  }
}
