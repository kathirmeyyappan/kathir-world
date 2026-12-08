// Every character in a kart, parked in staggered rows on the west island, facing the camera.
import { WEST_ISLAND, type AvatarId, type Vec3 } from '@world/shared';
import { ahead, on, yawTo, type Take } from '../take';

const CAST: AvatarId[] = [
  'mario', 'luigi', 'wario', 'waluigi', 'peach', 'daisy', 'yoshi', 'spongebob', 'patrick', 'krabs',
  'squidward', 'gary', 'plankton', 'sandy', 'puff', 'larry', 'sahur', 'mike', 'sulley', 'elizabeth',
]; // prettier-ignore
const ROWS = [7, 6, 7]; // front to back
const ACROSS = 4; // metres between karts in a row
const BACK = 7; // metres between rows
const HEADING = 0; // the way they face

// A shuffle that comes out the same every take.
function shuffled<T>(list: T[], seed: number): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    const j = seed % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export default async function gang(take: Take): Promise<void> {
  const front = on(WEST_ISLAND.x, WEST_ISLAND.z + 12);
  const facing = ahead(front, HEADING, 30);
  const order = shuffled(CAST, 816);
  const spots: Vec3[] = ROWS.flatMap((n, row) =>
    Array.from({ length: n }, (_, i) => {
      const wobble = Math.sin(row * 7 + i * 3.1);
      return ahead(front, HEADING, -row * BACK + wobble * 0.8, (i - (n - 1) / 2) * ACROSS + wobble * 0.4);
    }),
  );

  // Back row first, so nobody walks through a kart that's yet to come down.
  for (let k = spots.length - 1; k >= 0; k--) {
    const kart = spots[k];
    const away = yawTo(facing, kart);
    const stand = ahead(kart, away, 7);
    const actor = await take.cast(order[k], { avatar: order[k] }, on(stand.x, stand.z), yawTo(stand, facing));
    await actor.board();
  }
  await take.wait(1.5);

  const lift = (p: Vec3, up: number) => ({ ...p, y: p.y + up });
  const middle = ahead(front, HEADING, -BACK);
  const angles = {
    front: { from: lift(ahead(front, HEADING, 23), 4.5), at: lift(middle, 0.9), fov: 24 },
    low: { from: lift(ahead(front, HEADING, 16), 0.7), at: lift(middle, 1.6), fov: 32 },
    long: { from: lift(ahead(front, HEADING, 46), 4), at: lift(middle, 1), fov: 12 },
  };
  for (const [name, camera] of Object.entries(angles)) {
    await take.camera(camera);
    await take.settle({ still: true });
    await take.shoot(name, { now: true });
  }
}
