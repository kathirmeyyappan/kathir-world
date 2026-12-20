import { roll } from './shot';
import { spline, smooth } from '../moves';
import { ahead, on, type Take, type Actor } from '../take';
import type { Vec3 } from '@world/shared';
const { PI } = Math;
const lift = (p: Vec3, h: number) => ({ ...p, y: p.y + h });

export async function dragon(take: Take) {
  await take.scenery('grassland', 'night');
  await take.page.evaluate(() => window.__film!.showSkyObjects(false));
  const d = await take.place('wyrm', { color: '#9fd8ff' }, on(-743, -38, 0, 4));
  const id = d.id;
  await take.camera({ follow: id, back: 14, up: 6, fov: 65, sight: 90 });
  await take.step(200);
  await d.hold({ yaw: -0.85, pitch: 0.08, my: 1 });
  await d.say('/light-dragon');
  for (let i = 0; i < 20; i++) {
    if (i === 16) await d.hold({ yaw: 0.37, pitch: -0.19 });
    await take.step(500);
  }
  await d.hold({ yaw: 0.1, pitch: -0.19 });
  for (let i = 0; i < 4; i++) await take.step(180);
  const { PI, sin, cos, exp } = Math;
  await roll(take, 'dragon', 160, async (n) => {
    const u = n / 159;
    const arc = (1 - cos(u * PI * 2)) * 0.5;
    const turn = (u + 0.075 * sin(2 * PI * u) - 0.016 * sin(4 * PI * u)) * 2 * PI;
    const angle = 0.2 * (1 - u) + turn - 0.117 * u + 0.12 * u ** 6 + 0.63 * exp(-(((u - 0.803) / 0.13) ** 2));
    const wide = arc ** 2.3;
    const r = 9.1 + 56 * wide + 22 * exp(-n / 13) - 2.0 * u ** 5;
    const climb = -0.32 - 0.2 * arc + 0.34 * u ** 3;
    const z = r * cos(angle) * cos(climb);
    const x = r * sin(angle) * cos(climb);
    const y = r * sin(climb);
    const fov = 47 + 17 * arc + 12 * sin(2 * PI * u) ** 2;
    await d.hold({ yaw: 0.1 - 0.35 * sin(PI * u) - 0.1 * u, pitch: -0.19 * (1 - u) });
    await take.camera({
      follow: id,
      facing: 0,
      right: x,
      up: y,
      back: -z,
      at: { actor: id, up: 0.35 + 13 * wide },
      fov,
      sight: 89,
    });
  });
}

export async function pound(take: Take) {
  const mid = on(-57, 0, 0, 6);
  await take.scenery('desert', 570);
  const actor = await take.place('wario', { avatar: 'wario' }, mid, PI / 2);
  const opponents: Actor[] = [];
  const pack = [
    'mario',
    'luigi',
    'yoshi',
    'spongebob',
    'peach',
    'krabs',
    'patrick',
    'daisy',
    'waluigi',
    'sandy',
  ] as const;
  for (const [i, avatar] of pack.entries()) {
    const angle = PI / 2 + 1.05 + (i * (2 * PI - 2.1)) / 9;
    const enemy = await take.place(avatar, { avatar }, ahead(mid, angle, 3.25), angle + PI);
    opponents.push(enemy);
  }
  await take.camera({ from: lift(ahead(mid, PI / 2, 7), 1), at: lift(mid, 1.1), fov: 55 });
  await take.step(240);
  await actor.walk();
  for (const [i, o] of opponents.entries()) {
    await o.walk();
    await o.hearts(1);
    if (i % 3 === 1) await o.say('/gun');
  }
  await take.step(34);
  for (const a of [actor, ...opponents]) await a.stop();
  await take.wait(0.45);
  const pin = () =>
    take.page.evaluate(
      ([id, y]) => {
        const p = window.__film!.body(id);
        p.pos.y = y;
        p.vy = 0;
      },
      [actor.id, mid.y + 11.7] as const,
    );
  for (let i = 0; i < 7; i++) {
    await pin();
    await take.step(50);
  }

  const deaths = new Set<number>();
  await roll(take, 'pound', 160, async (n) => {
    if (n < 20) await pin();
    if (n === 20) await actor.tap({ actions: ['pound'] });
    if (n >= 66 && n < 76) {
      const dead = await take.page.evaluate(
        (ids) =>
          ids.map((id, i) => {
            const p = window.__film!.body(id);
            if (!p.dead) return false;
            if (p.vy < 4.5) {
              p.vy = 8.5 + 1.3 * (i % 3);
              p.vx *= 0.77;
              p.vz *= 0.77;
            }
            return true;
          }),
        opponents.map((a) => a.id),
      );
      dead.forEach((v, i) => {
        if (v) deaths.add(i);
      });
    }
    if (n === 76) console.log('pound deaths', deaths.size);
    for (const i of deaths) if (n === 126 + 8 * (i % 3)) await opponents[i].leave();
    const [angle, back, up, look, fov] = spline(
      [
        [0, 0.27, 2.56, -0.25, -0.25, 48],
        [12, 0.43, 3.6, 0.16, -0.34, 54],
        [26, 0.59, 5.25, 1.65, -0.7, 60],
        [42, 1.37, 8.3, 5, -2.66, 69],
        [54, 1.97, 8.5, 6, -2, 68],
        [70, 2.75, 4, 10.5, -0.62, 66],
        [80, 3.1, 2.1, 12, -0.6, 69],
        [96, 4.1, 9.5, 9.6, 0, 65],
        [112, 5.42, 13.8, 4, 0.37, 61],
        [126, 6.15, 11, 1.25, -0.13, 59],
        [141, 6.54, 6.7, -0.52, -0.5, 54],
        [159, 6.72, 3.6, -1.3, -0.43, 53],
      ],
      n,
    );
    await take.camera({
      follow: actor.id,
      facing: PI / 2 + angle,
      back: -back,
      up,
      at: { actor: actor.id, up: look },
      fov,
      sight: 125,
    });
  });
}

export async function bridge(take: Take) {
  const { sin, cos } = Math;
  await take.scenery('grassland', 275);
  const mid = on(75, 0);
  const a = await take.place('mario', { avatar: 'mario' }, on(64, 0), PI / 2);
  const b = await take.place('luigi', { avatar: 'luigi' }, on(86, 0), -PI / 2);
  await take.camera({ from: lift(ahead(mid, 0, 9), 2), at: lift(mid, 1.4), fov: 58 });
  await take.step(175);
  await a.say('/flamethrower');
  await b.say('/ice-blower');
  await a.hold({ yaw: PI / 2, pitch: 0 });
  await b.hold({ yaw: -PI / 2, pitch: 0 });
  await take.wait(0.32);
  await a.hold({ actions: ['shoot'] });
  await b.hold({ actions: ['shoot'] });
  await take.wait(0.31);
  await roll(take, 'bridge', 100, async (n) => {
    const u = smooth(Math.min(1, n / 60));
    const v = smooth(Math.max(0, (n - 60) / 70));
    const point = (x: number, y: number, z: number) => ({ x, y: mid.y + y, z });
    if (n === 60) await take.scenery('tundra', 260);
    const cam =
      n < 60
        ? {
            from: point(59 + 7.3 * u, 1.82 + 1.9 * u, -1.9 - 3.2 * u),
            at: point(67 + 7.5 * u, 1.45, 0),
            fov: 64 + 7 * u,
          }
        : {
            from: point(
              86 + 4.4 * cos(0.47 + 1.98 * v),
              2.25 + 1.22 * sin(PI * v) - 1.56 * v,
              2.17 * sin(0.47 + 1.98 * v),
            ),
            at: point(84.5 + 1.25 * v, 1.45, 0),
            fov: 62 - 11 * v,
          };
    await take.camera({ ...cam, sight: 180 });
  });
}
