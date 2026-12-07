// A pack of racers through the chicanes of the circuit's west side, into the bend with a boost pad
// on it, seen from the air.
import { ROADS, pointOn, lengthOf, type AvatarId, type Vec3 } from '@world/shared';
import { ahead, type Actor, type Take } from '../take';

const ROAD = ROADS[2]; // circuit west, north: six chicanes, 6 m up
// Each racer's look, how far down the road it starts, across it (right of the middle) and how late
// it puts its foot down, in seconds: a loose pack, not a grid.
const GRID: [AvatarId, number, number, number][] = [
  ['mario', 136, -3, 0],
  ['luigi', 131, 4.5, 0.1],
  ['peach', 125, -6, 0.25],
  ['yoshi', 121, 1, 0.05],
  ['wario', 114, 6, 0.3],
  ['daisy', 110, -2.5, 0.15],
  ['waluigi', 103, 3, 0.4],
  ['sandy', 99, -5.5, 0.2],
  ['spongebob', 92, 0.5, 0.35],
  ['krabs', 84, 5, 0.5],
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
  for (let t = 0; t < 30 * 3.4; t++) {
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
  const yaw = middle[nearest(c)].yaw;
  const angles = {
    chase: { from: { ...ahead(c, yaw, -18, 12), y: c.y + 11 }, at: ahead(c, yaw, 4), fov: 50 },
    oncoming: { from: { ...ahead(c, yaw, 24, -10), y: c.y + 13 }, at: c, fov: 50 },
    overhead: { from: { ...ahead(c, yaw, -6, 5), y: c.y + 32 }, at: ahead(c, yaw, 4), fov: 50 },
    outside: { from: { ...ahead(c, yaw, 6, -26), y: c.y + 9 }, at: ahead(c, yaw, 2), fov: 50 },
  };
  for (const [name, camera] of Object.entries(angles)) {
    await take.camera(camera);
    await take.settle({ still: true });
    await take.shoot(name, { now: true });
  }
}
