// Every character in a kart, parked in staggered rows on the west island, facing the camera.
import { WEST_ISLAND, type AvatarId, type Vec3 } from '@world/shared';
import { ahead, on, yawTo, type Actor, type Take } from '../take';

// Each show's cast, so the line-up can keep them mixed.
const SHOWS: AvatarId[][] = [
  ['mario', 'luigi', 'wario', 'waluigi', 'peach', 'daisy', 'yoshi'],
  ['spongebob', 'patrick', 'krabs', 'squidward', 'gary', 'plankton', 'sandy', 'puff', 'larry'],
  ['sahur', 'mike', 'sulley', 'elizabeth'],
];
const ROWS = [7, 6, 7]; // front to back
const ACROSS = 4; // metres between karts in a row
const BACK = 7; // metres between rows
const HEADING = 0; // the way they face
const DEAL = 1; // which lot of shuffles the line-up is picked from: another number, another line-up

function shuffled<T>(list: T[], seed: number): T[] {
  const random = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

// Of many shuffles, the one where castmates stand furthest apart as the camera sees them: across
// counts for more than back, since a row behind is next to the one in front on screen.
function mixed(spots: Vec3[]): AvatarId[] {
  const show = (a: AvatarId) => SHOWS.findIndex((s) => s.includes(a));
  const crowding = (order: AvatarId[]) =>
    order.reduce(
      (sum, a, i) =>
        sum +
        order.slice(i + 1).reduce((near, b, j) => {
          if (show(a) !== show(b)) return near;
          const [p, q] = [spots[i], spots[i + 1 + j]];
          return near + 1 / ((p.x - q.x) ** 2 + (0.3 * (p.z - q.z)) ** 2);
        }, 0),
      0,
    );
  const tries = Array.from({ length: 3000 }, (_, i) => shuffled(SHOWS.flat(), DEAL * 3000 + i));
  return tries.reduce((best, order) => (crowding(order) < crowding(best) ? order : best));
}

export default async function gang(take: Take): Promise<void> {
  const front = on(WEST_ISLAND.x, WEST_ISLAND.z + 12);
  const facing = ahead(front, HEADING, 30);
  const spots: Vec3[] = ROWS.flatMap((n, row) =>
    Array.from({ length: n }, (_, i) => {
      const wobble = Math.sin(row * 7 + i * 3.1);
      return ahead(front, HEADING, -row * BACK + wobble * 0.8, (i - (n - 1) / 2) * ACROSS + wobble * 0.4);
    }),
  );
  const order = mixed(spots);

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
