// Every character in a kart, parked in staggered rows on the west island, facing the camera.
import { WEST_ISLAND, type AvatarId, type Vec3 } from '@world/shared';
import { ahead, on, yawTo, type Actor, type Take } from '../take';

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
  const actors: Actor[] = [];
  for (let k = spots.length - 1; k >= 0; k--) {
    const kart = spots[k];
    const away = yawTo(facing, kart);
    const stand = ahead(kart, away, 7);
    const actor = await take.cast(order[k], { avatar: order[k] }, on(stand.x, stand.z), yawTo(stand, facing));
    await actor.board();
    actors[k] = actor;
  }
  await take.wait(1.5);

  // Off the line together, every third one hopping as the shot is taken.
  const TICKS = 30;
  for (let t = 0; t < TICKS; t++) {
    for (const [k, actor] of actors.entries()) {
      await actor.hold({ my: 1, actions: k % 3 === 0 && t >= TICKS - 6 ? ['drift'] : [] });
    }
    await take.step(1000 / 30);
  }
  const karts = await Promise.all(actors.map(async (a) => (await a.kart())!));
  const gone = karts.reduce((s, k, i) => s + (k.pos.z - spots[i].z) / karts.length, 0);
  const lead = { ...front, z: front.z + gone };

  const lift = (p: Vec3, up: number) => ({ ...p, y: p.y + up });
  const middle = ahead(lead, HEADING, -BACK);
  // Close and long, so only the middle of the pack is in frame and the ends are cut off.
  const angles = {
    action: { from: lift(ahead(lead, HEADING, 9, 1.2), 1.1), at: lift(ahead(middle, HEADING, 0, 0.6), 1.2), fov: 24 },
    'action-wide': { from: lift(ahead(lead, HEADING, 14, -1.5), 1.8), at: lift(middle, 1), fov: 22 },
    'action-long': { from: lift(ahead(lead, HEADING, 30, 0.8), 1.6), at: lift(middle, 1.1), fov: 10 },
  };
  for (const [name, camera] of Object.entries(angles)) {
    await take.camera(camera);
    await take.settle({ still: true });
    await take.shoot(name, { now: true });
  }
}
