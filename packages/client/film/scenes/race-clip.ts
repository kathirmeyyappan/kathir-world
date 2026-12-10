// Ten seconds of the whole cast racing down the circuit's west side, through the bend with the boost
// pad and into the chicanes, cut between four cameras.
import { ROADS, type AvatarId, type Kart, type Vec3 } from '@world/shared';
import { alongRoad } from '../road';
import { ahead, type Actor, type Take } from '../take';

const { middle, nearest } = alongRoad(ROADS[2]); // circuit west, north: six chicanes, 6 m up
// Every look on foot, Yoshi in each of his colours (`<colour>-yoshi`).
const PACK: string[] = [
  'wario', 'red-yoshi', 'spongebob', 'sulley', 'peach', 'blue-yoshi', 'krabs', 'yoshi', 'elizabeth',
  'sandy', 'yellow-yoshi', 'luigi', 'mike', 'patrick', 'pink-yoshi', 'daisy', 'sahur', 'squidward',
  'black-yoshi', 'mario', 'puff', 'light-blue-yoshi', 'waluigi', 'larry', 'white-yoshi', 'plankton',
  'gary', 'orange-yoshi',
]; // prettier-ignore
const LANES = [-4.5, 1.5, -1.5, 4.5]; // metres right of the middle
const HEAD = 152; // metres down the road the leader starts
const GAP = 2.1; // metres down the road between one and the next
const RUN_UP = 1.5; // seconds driven before the camera rolls
const SHOT = 2.5; // seconds a camera holds
const RIDE = 9; // the drifter a camera rides with

const lift = (p: Vec3, up: number) => ({ ...p, y: p.y + up });
const turn = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export default async function raceClip(take: Take): Promise<void> {
  const racers: Actor[] = [];
  const across = PACK.map((_, k) => LANES[k % 4] + Math.sin(k * 2.3) * 0.8);
  for (const [k, look] of PACK.entries()) {
    const spot = middle[Math.round(HEAD - k * GAP)];
    const [avatar, color] = look.endsWith('-yoshi') ? ['yoshi' as const, look.slice(0, -6)] : [look as AvatarId];
    const racer = await take.cast(look, { avatar, color }, ahead(spot, spot.yaw, -7, across[k]), spot.yaw);
    await racer.board();
    racers.push(racer);
  }

  // Each racer steers for a spot down the road in its lane, two in three drifting the bends.
  const drifting = PACK.map(() => false);
  let karts: Kart[] = [];
  const drive = async (t: number) => {
    karts = await Promise.all(racers.map(async (r) => (await r.kart())!));
    for (const [k, kart] of karts.entries()) {
      const here = nearest(kart.pos);
      const to = middle[Math.min(middle.length - 1, here + 14)];
      const aim = ahead(to, to.yaw, 0, across[k]);
      const way = turn(Math.atan2(aim.x - kart.pos.x, aim.z - kart.pos.z) - kart.yaw);
      const bend = Math.abs(turn(middle[Math.min(middle.length - 1, here + 20)].yaw - middle[here].yaw));
      drifting[k] = k % 3 !== 2 && bend > (drifting[k] ? 0.12 : 0.3);
      await racers[k].hold({
        my: t < (k % 5) * 0.08 ? 0 : 1,
        mx: Math.max(-1, Math.min(1, way * 3)),
        actions: drifting[k] ? ['drift'] : [],
      });
    }
  };

  // Where the pack is, eased so the cameras that follow it glide.
  const middleOf = () =>
    karts.reduce((s, k) => ({ x: s.x + k.pos.x, y: s.y + k.pos.y, z: s.z + k.pos.z }), { x: 0, y: 0, z: 0 });
  let pack: Vec3 = { ...middle[HEAD - 25] };
  let heading = middle[HEAD].yaw;
  const follow = () => {
    const sum = middleOf();
    const c = { x: sum.x / karts.length, y: sum.y / karts.length, z: sum.z / karts.length };
    pack = { x: pack.x + (c.x - pack.x) * 0.2, y: pack.y + (c.y - pack.y) * 0.2, z: pack.z + (c.z - pack.z) * 0.2 };
    heading += turn(middle[nearest(pack)].yaw - heading) * 0.08;
  };
  const lead = () => Math.max(...karts.map((k) => nearest(k.pos)));

  await take.camera({
    from: lift(ahead(middle[HEAD + 20], middle[HEAD + 20].yaw, 0, 13), 1),
    at: lift(pack, 1),
    fov: 28,
  });
  await take.settle();
  for (let t = 0; t < RUN_UP; t += 1 / 30) {
    await drive(t);
    follow();
    await take.step(1000 / 30);
  }

  // A camera standing still is placed as its shot begins, and turns to follow the pack.
  let shot = -1;
  let from: Vec3 = pack;
  await take.roll('race', 4 * SHOT, async (t) => {
    await drive(RUN_UP + t);
    follow();
    if (Math.floor(t / SHOT) !== shot) {
      shot = Math.floor(t / SHOT);
      const down = (metres: number) => middle[Math.min(middle.length - 1, metres)];
      if (shot === 0) from = lift(ahead(down(nearest(pack) + 40), down(nearest(pack) + 40).yaw, 0, 13), 1);
      if (shot === 3) from = lift(down(lead() + 32), 2);
    }
    const cameras = [
      { from, at: lift(pack, 1), fov: 28 }, // trackside, as they come by
      { from: lift(ahead(pack, heading, -20), 4.5), at: lift(ahead(pack, heading, 15), 0.5), fov: 38 }, // after them
      { follow: racers[RIDE].id, back: 5, up: 1.6, right: -2.6, at: { actor: racers[RIDE].id, up: -0.6 }, fov: 55 }, // riding with a drifter
      { from, at: lift(pack, 1.2), fov: 16 }, // head on
    ];
    await take.camera(cameras[shot]);
  });
}
