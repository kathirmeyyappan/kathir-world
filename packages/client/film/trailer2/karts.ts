import { ROADS, type AvatarId } from '@world/shared';
import { ahead, type Take, type Actor } from '../take';
import { alongRoad } from '../road';
import { spline, smooth } from '../moves';
import { driver, roll, fps } from './shot';
export async function race(take: Take) {
  const { middle, nearest } = alongRoad(ROADS[2]);
  const cast: AvatarId[] = [
    'yoshi',
    'mario',
    'luigi',
    'spongebob',
    'krabs',
    'peach',
    'sulley',
    'waluigi',
    'sandy',
    'patrick',
    'squidward',
    'daisy',
    'wario',
    'mike',
    'larry',
    'sahur',
  ];
  const racers: Actor[] = [];

  const lane = [-1.55, 1.65, -4.65, 4.8, -1.8, 1.55, -4.9, 4.6, -1.6, 1.6, -4.65, 4.75, 1.9, -1.9, -4.8, 4.75];
  const offset = [0, 1, 3, 4, 6, 7, 9, 10, 13, 13, 16, 17, 20, 21, 23, 24];
  await take.scenery('grassland', 'night');
  const turn = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
  const drift = cast.map(() => false);
  for (const [i, look] of cast.entries()) {
    const place = middle[149 - offset[i]];
    const yaw = place.yaw;
    const at = ahead(place, yaw, 0, lane[i]);
    racers.push(await driver(take, look, at, yaw));
  }
  await take.step(66);
  let facing = middle[149].yaw;
  let chase = middle[144].yaw;
  let ride = middle[143].yaw;
  const frame = async (n: number) => {
    const ks = await Promise.all(racers.map((a) => a.kart()));
    if (n % 2 === 0) {
      await Promise.all(
        ks.map(async (k, i) => {
          if (!k) return;
          const here = nearest(k.pos),
            to = middle[here + 13];
          const aim = ahead(to, to.yaw, 0, lane[i]);
          const steer = turn(Math.atan2(aim.x - k.pos.x, aim.z - k.pos.z) - k.yaw);
          const bend = Math.abs(turn(middle[here + 18].yaw - middle[here].yaw));
          drift[i] = i % 4 !== 2 && bend > (drift[i] ? 0.13 : 0.29);
          await racers[i].hold({
            mx: Math.max(-1, Math.min(1, steer * 3.1)),
            my: 1,
            actions: drift[i] ? ['drift'] : [],
          });
        }),
      );
    }
    facing += 0.15 * turn(middle[nearest(ks[0]!.pos) + 4].yaw - facing);
    chase += 0.17 * turn(middle[nearest(ks[7]!.pos) + 5].yaw - chase);
    ride += 0.12 * turn(ks[4]!.yaw - ride);
    if (n === 40) await take.scenery('desert', 566);
    if (n === 80) await take.scenery('tundra', 343);
    const t = Math.max(0, n % 40) / 39;
    const u = smooth(t);
    const cam =
      n < 40
        ? {
            follow: racers[0].id,
            facing,
            back: -12 + 8.9 * u,
            right: -0.45 - 4 * u,
            up: -0.1 - 0.71 * u,
            at: { actor: racers[0].id, up: -0.49 },
            fov: 44 + 21 * u,
          }
        : n < 80
          ? {
              follow: racers[7].id,
              facing: chase,
              back: 19 - 13 * u,
              right: -10.5 + 13.5 * u,
              up: 15 - 12.6 * u,
              at: { between: [racers[0].id, racers[7].id] as [string, string], up: -0.4 },
              fov: 54 + 13 * u,
            }
          : {
              follow: racers[4].id,
              facing: ride,
              back: 5.8 - 7.5 * u,
              right: -2.4 - 2.8 * u,
              up: 1.65 - 2.2 * u,
              at: { actor: racers[4].id, up: -0.52 },
              fov: 61 - 4 * u,
            };
    await take.camera({ ...cam, sight: 180 });
  };
  for (let n = -38; n < 0; n++) {
    await frame(n);
    await take.step(1000 / fps);
  }
  await roll(take, 'race', 120, frame);
}
export async function ramp(take: Take) {
  const { middle, nearest } = alongRoad(ROADS[13]);
  const crest = 86;
  const top = middle[crest];
  const { yaw } = top;
  const point = (z: number, x: number, y: number) => ({ ...ahead(top, yaw, z, x), y: top.y + y });
  const cast: AvatarId[] = ['krabs', 'yoshi', 'waluigi', 'mario', 'peach', 'luigi', 'sulley', 'spongebob'];
  const racers: Actor[] = [];
  const lane = [-1.75, 1.85, -4.6, 4.7, -1.8, 1.8, -4.65, 4.7];
  const offset = [0, 0, 5, 5, 8, 8, 11, 11];
  await take.scenery('grassland', 565);
  await take.camera({ from: point(24, 6.45, 4.22), at: point(13, 0.36, 3.0), fov: 66, sight: 250 });
  const tricks = new Set<number>();
  for (const [i, look] of cast.entries()) {
    const at = ahead(middle[64 - offset[i]], yaw, 0, lane[i]);
    racers.push(await driver(take, look, at, yaw));
  }
  for (let j = 0; j < 9; j++) await take.step(100);
  await roll(take, 'ramp', 240, async (n) => {
    if (n % 2 === 0) {
      const ks = await Promise.all(racers.map((a) => a.kart()));
      for (const [i, k] of ks.entries()) {
        if (!k || k.driver !== racers[i].id) continue;
        const z = nearest(k.pos);
        const way = lane[i] > 0 ? -1 : 1;
        if (z > 129 && k.grounded) {
          const q = k.pos;
          const pos = middle[Math.min(middle.length - 1, z + 14)];
          const dest = z < 156 ? ahead(pos, yaw, 0, lane[i]) : { x: Math.max(-148, q.x + 15), z: -340 - lane[i] };
          const angle = Math.atan2(dest.x - q.x, dest.z - q.z) - k.yaw;
          const steer = Math.atan2(Math.sin(angle), Math.cos(angle));
          await racers[i].hold({ mx: Math.max(-1, Math.min(1, steer * 3.4)), my: 1 });
          continue;
        }
        if (z >= crest && !k.grounded && !k.trick && !tricks.has(i)) {
          await racers[i].hold({ mx: way });
          await racers[i].tap({ actions: ['drift'] });
        } else if (k.trick && !tricks.has(i)) {
          tricks.add(i);
        } else if (tricks.has(i) && (!k.trick || k.trick.t > 0.29)) await racers[i].hold({ mx: 0 });
      }
    }

    if (n < 56) {
      const u = n / 61;
      const a = Math.PI * (0.08 + 0.98 * (u - (0.39 * Math.sin(2 * Math.PI * u)) / (2 * Math.PI)));
      const r = 12.25 - 1.05 * Math.sin(Math.PI * u) + 1.25 * u;
      await take.camera({
        follow: racers[0].id,
        facing: yaw,
        back: r * Math.cos(a),
        right: 1.8 - r * Math.sin(a),
        up: 3.9 - 6.45 * u,
        at: { between: [racers[0].id, racers[1].id], up: -0.29 },
        fov: 55 + 8 * Math.sin(Math.PI * u),
        sight: 195,
      });
    } else {
      const [back, right, up, look, fov, facing] = spline(
        [
          [52, -12.76434, 0.35277, -1.59836, -0.29, 58.57675, 0],
          [56, -13.12412, 2.19731, -2.02131, -0.29, 57.03737, 0],
          [63, -13.39, 5.19, -2.63, -0.3, 54.55, 0],
          [72, -12.15, 8.3, -2.16, -0.33, 54.2, 0],
          [81, -10.5, 10.6, -0.93, -0.35, 56, 0],
          [93, -6.7, 12.4, 0.45, -0.35, 60, 0],
          [107, 1.8, 13.8, 2.3, -0.22, 65, 0],
          [125, 13.8, 12.6, 4.4, -0.2, 66, 0],
          [143, 21.5, 5, 5.3, -0.3, 61, 0],
          [160, 25.2, 1.4, 6.25, -0.8, 57, -0.035],
          [186, 32.5, 1, 9.6, -1.85, 52, -0.39],
          [217, 41, 1.45, 13.6, -1.6, 48, -0.83],
          [247, 51, 2, 16.3, -0.35, 45, -0.97],
        ],
        n,
      );
      await take.camera({
        follow: racers[0].id,
        facing: yaw + facing,
        back,
        right,
        up,
        at: { between: [racers[0].id, racers[1].id], up: look },
        fov,
        sight: 195,
      });
    }
  });
}
