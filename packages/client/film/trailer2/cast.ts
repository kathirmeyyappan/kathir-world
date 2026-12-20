import { roll } from './shot';
import { spline } from '../moves';
import { AVATARS, type DayId, type Vec3, type AvatarId } from '@world/shared';
import { type Actor, ahead, on, type Take } from '../take';

const drop = 308;
const cast: AvatarId[] = [
  'sahur',
  'peach',
  'krabs',
  'luigi',
  'sulley',
  'spongebob',
  'waluigi',
  'sandy',
  'mike',
  'daisy',
  'squidward',
  'yoshi',
  'larry',
  'wario',
  'patrick',
  'elizabeth',
  'mario',
  'puff',
];
const lift = (p: ReturnType<typeof on>, y: number) => ({ ...p, y: p.y + y });
export async function opening(take: Take) {
  const center = on(-737, -39, 0, 4);
  await take.scenery('grassland', 'night');
  const crowd = [];
  for (const [i, avatar] of cast.entries()) {
    const yaw = (i * Math.PI) / 9;
    const p = ahead(center, yaw, 11);
    const spawn = on(p.x, p.z, 0, 4);
    crowd.push(await take.place(avatar, { avatar }, spawn, yaw));
  }
  await take.wait(0.35);
  for (const actor of crowd) await actor.walk();
  await take.step(34);
  for (const [i, actor] of crowd.entries()) {
    await actor.stop();
    if ([0, 2, 3, 5, 8, 10, 13, 15, 16].includes(i)) await actor.say(['/gun', '/sniper', '/flamethrower'][i % 3]);
  }
  const orbit = async (t: number) => {
    const u = t / (drop - 1);
    const arc = Math.sin(Math.PI * u) ** 2;
    const angle = ((11 * u - 0.22 * Math.sin(4 * Math.PI * u) - 0.43 * Math.sin(2 * Math.PI * u)) * Math.PI) / 9;
    const gap = 5.0 + 1.45 * arc - 0.75 * u;
    const lead = 4.1 * Math.sin(Math.PI * u) + 1.1 * Math.cos(Math.PI * u);
    await take.camera({
      from: lift(ahead(center, angle, 11 + gap, -lead), 0.19 + 0.11 * arc),
      at: lift(ahead(center, angle, 11.25), 1.72 + 0.2 * arc - 0.72 * u),
      sight: 41,
      fov: 48 + 8 * arc,
    });
  };
  await orbit(0);
  await take.wait(0.85);
  await roll(take, 'opening', drop, orbit);
}
const { sin, cos, PI } = Math;
const half = PI / 2;
type Shot = [AvatarId, DayId, number, number, number, number, string?];
const shots: Shot[] = [
  ['yoshi', 'grassland', 355, 0, -10, 0, 'chase'],
  ['squidward', 'grassland', 150, 0, 0, 0],
  ['daisy', 'tundra', 310, -310, 0, -half],
  ['sahur', 'desert', 568, -710, -23, 0, 'battle'],
  ['luigi', 'tundra', 360, 60, 0, half, 'bridge'],
  ['wario', 'grassland', 120, -688, -22, 0],
  ['mike', 'desert', 566, -45, 0, -half],
  ['spongebob', 'grassland', 410, 0, 50, 0.22, 'jump'],
];
const path = [
  [0, -0.22, 2.9, -0.17],
  [15, 0.08, 3.9, -0.115],
  [35, 1.01, 4.42, 0.025],
  [55, 1.47, 4.05, 0.16],
  [80, 2.17, 5.1, 0.27],
  [103, 2.71, 6.6, 0.61],
  [124, 3.1, 4.3, 0.22],
  [143, 3.34, 3.3, -0.09],
  [164, 4.01, 4.55, 0.05],
  [188, 4.57, 3.7, -0.14],
];
export async function run(take: Take) {
  for (const [k, [avatar, day, hour, x, z, yaw, action]] of shots.entries()) {
    const start = k * 20;
    await take.scenery(day, hour);
    const actors: Actor[] = [];
    const spawn = on(x, z, 0, action === 'bridge' ? 67 : 8);
    async function seat(look: AvatarId, pos: Vec3, facing: number) {
      const a = await take.place(
        'cast' + k + 'x' + actors.length,
        look === 'standard' ? { color: '#9fd8ff' } : { avatar: look },
        pos,
        facing,
      );
      actors.push(a);
      return a;
    }
    const star = await seat(avatar, spawn, yaw);
    const eye = AVATARS[avatar].eye;
    const camera = async (frame: number) => {
      const [a, distance, tilt] = spline(path, frame);
      const radius = eye * distance;
      const up =
        eye * (-0.33 + 0.57 * Math.exp(-((frame - 17) ** 2) / 305) + 0.52 * Math.exp(-((frame - 224) ** 2) / 720));
      await take.camera({
        follow: star.id,
        facing: yaw,
        back: -cos(a) * radius * cos(tilt),
        right: sin(a) * radius * cos(tilt),
        up: up + radius * sin(tilt),
        at: { actor: star.id, up },
        fov: 55 + 4 * sin(frame * 0.046),
        sight: 155,
      });
    };
    const point = (forward: number, right: number) => {
      const p = ahead(spawn, yaw, forward, right);
      return on(p.x, p.z, 0, 8);
    };
    if (action === 'battle') {
      for (let i = 0; i < 10; i++) {
        const side = i % 2 ? 1 : -1;
        const soldier = await seat(
          (
            [
              'luigi',
              'krabs',
              'wario',
              'sandy',
              'patrick',
              'peach',
              'sahur',
              'spongebob',
              'waluigi',
              'squidward',
            ] as const
          )[i],
          point(6 + Math.floor(i / 2) * 5 + side * 2, -8 + side * 3.6),
          yaw - (side * PI) / 2 - 0.5,
        );
        await soldier.say(i % 4 === 0 ? '/flamethrower' : i % 5 === 1 ? '/ice-blower' : '/gun');
        await soldier.hearts(100);
      }
      await star.hearts(100);
    }
    if (action === 'chase') {
      for (let i = 0; i < 3; i++) {
        const dragon = await seat('standard', point(-19, -16 + i * 11), yaw);
        await dragon.hold({ pitch: i === 1 ? -1.15 : -0.68 });
      }
    }
    await take.step(120);
    await camera(start);
    await take.step(200);
    await take.step(130);
    await take.step(100);
    await take.step(80);
    if (action === 'chase') {
      for (const [i, d] of actors.slice(1).entries()) await d.say(i === 1 ? '/colgera' : '/light-dragon');
      await take.step(450);
      await take.step(430);
      await take.step(320);
    }
    if (action === 'battle') for (const a of actors.slice(1)) await a.hold({ actions: ['shoot'] });
    await star.hold({ my: 1, actions: ['run'] });
    await take.step(180);
    await take.step(80);
    await take.step(50);

    await roll(take, 'run-' + avatar, 40, async (n) => {
      if (action === 'jump' && n === 4) await star.jump();
      await camera(start + n / 2);
    });
    for (const actor of actors) await actor.leave();
  }
}
