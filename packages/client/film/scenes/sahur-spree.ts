// Tung Tung Tung Sahur's spree: he snipes SpongeBob out of his kart, steals it, drifts and boosts
// it at a crowd of Yoshis, gets out short of them, snipes two and runs in with a flamethrower.
// Silent, one shot running into the next.
import { EYE_HEIGHT, SCOPED_SIGHT, eyeOf, type AvatarId, type PlayerState, type Vec3 } from '@world/shared';
import { ahead, on as onAnything, yawTo, type Actor, type Take } from '../take';

// The floor at (x, z), under the terrace that stands over this side of the middle.
const on = (x: number, z: number) => onAnything(x, z, 0, 10);
const LANE = -32; // SpongeBob's line along the floor, heading -x
const TUNG = on(-24, -35);
const CROWD = on(-75, 40);
const LEAD = Number(process.env.LEAD ?? 1); // frames
const PEOPLE = [
  'yoshi', 'red-yoshi', 'standard:blue', 'blue-yoshi', 'standard:orange', 'yellow-yoshi',
  'standard:purple', 'pink-yoshi', 'standard:white',
]; // prettier-ignore

const lift = (p: Vec3, up: number) => ({ ...p, y: p.y + up });
const ease = (k: number) => (k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k));
const mix = (a: Vec3, b: Vec3, k: number) => ({
  x: a.x + (b.x - a.x) * k,
  y: a.y + (b.y - a.y) * k,
  z: a.z + (b.z - a.z) * k,
});
const turn = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (v: number) => Math.max(-1, Math.min(1, v));
const feet = (p: PlayerState) => ({ x: p.pos.x, y: p.pos.y - EYE_HEIGHT, z: p.pos.z });
const flat = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.z - b.z);
const head = (p: PlayerState) => lift(eyeOf(p), 0.12);

function aim(from: PlayerState, to: Vec3) {
  const eye = eyeOf(from);
  return { yaw: yawTo(eye, to), pitch: Math.atan2(eye.y - to.y, Math.hypot(to.x - eye.x, to.z - eye.z)) };
}

// A camera that eases toward where it's put each frame, so a cut between framings never jumps.
function smooth(take: Take, rate = 0.12) {
  let from: Vec3 | null = null;
  let at: Vec3 | null = null;
  return async (f: { from: Vec3; at: Vec3; fov: number; sight?: number }, snap = false) => {
    from = from && !snap ? mix(from, f.from, rate) : f.from;
    at = at && !snap ? mix(at, f.at, rate * 1.5) : f.at;
    await take.camera({ ...f, from, at });
  };
}

export default async function sahurSpree(take: Take): Promise<void> {
  const cast = (name: string, look: string, spot: Vec3, facing: number | Vec3) => {
    const [avatar, color] = look.startsWith('standard:')
      ? ['standard' as const, look.slice(9)]
      : look.endsWith('-yoshi')
        ? ['yoshi' as const, look.slice(0, -6)]
        : [look as AvatarId];
    return take.cast(name, { avatar, color }, spot, facing);
  };

  // The crowd, milling about in a loose ring with the Krusty Krab beyond.
  const crowd: Actor[] = [];
  for (const [k, look] of PEOPLE.entries()) {
    const a = (k / PEOPLE.length) * 2 * Math.PI;
    const spot = on(CROWD.x + Math.sin(a) * (3 + (k % 3)), CROWD.z + Math.cos(a) * (3 + (k % 3)));
    const person = await cast(`crowd-${k}`, look, spot, a + Math.PI / 2);
    await person.hearts(1);
    crowd.push(person);
  }

  const tung = await cast('sahur', 'sahur', TUNG, Math.PI / 2);
  await tung.say('/sniper');
  const sponge = await cast('spongebob', 'spongebob', on(36, LANE), -Math.PI / 2);
  await sponge.board();
  await sponge.hearts(1);

  // SpongeBob keeps to his line at three quarters' gas; Tung keeps his scope on his head.
  const cruise = async () => {
    const kart = (await sponge.kart())!;
    const to = { x: kart.pos.x - 15, y: 0, z: LANE };
    await sponge.hold({ my: 0.8, mx: clamp(turn(yawTo(kart.pos, to) - kart.yaw) * 3), actions: [] });
    return kart;
  };
  // Led by the ticks the room takes to act on a frame.
  let was: Vec3 | null = null;
  const sight = async () => {
    const [me, him] = [await tung.where(), await sponge.where()];
    const now = head(him);
    const lead = was ? mix(now, { x: 2 * now.x - was.x, y: now.y, z: 2 * now.z - was.z }, LEAD) : now;
    was = now;
    await tung.hold({ ...aim(me, lead), my: 0, mx: 0, actions: ['scope'] });
    return { me, him };
  };
  const camera = smooth(take);
  const front = async () => {
    const kart = (await sponge.kart())!;
    const him = await sponge.where();
    return {
      from: lift(ahead(kart.pos, kart.yaw, 5.5, -2.2), 1.3),
      at: lift(eyeOf(him), -0.35),
      fov: 38,
    };
  };
  await tung.hold({ actions: ['scope'] });
  await cruise();
  await camera(await front(), true);
  await take.settle();
  await sponge.hold({ my: 0.8 });
  for (let t = 0; t < 1.2; t += 1 / 30) {
    await cruise();
    await sight();
    await take.step(1000 / 30);
  }

  // Head on at SpongeBob, until the crack; then over to Tung, twenty metres off.
  let shot: number | null = null;
  let leaving: { from: Vec3; at: Vec3 } | null = null;
  await take.roll('drive', 5.2, async (t) => {
    if (shot === null) {
      await cruise();
      const { me, him } = await sight();
      await camera(await front(), true);
      if (flat(feet(me), feet(him)) < 22) {
        await tung.tap({ actions: ['shoot'] });
        shot = t;
      }
      return;
    }
    if (t < shot + 0.3) {
      const f = await front();
      leaving = { from: f.from, at: f.at };
      return camera(f, true);
    }
    const me = await tung.where();
    const k = ease((t - shot - 0.3) / 1.9);
    const eye = eyeOf(me);
    const toward = yawTo(eye, leaving!.from);
    const near = lift(ahead(eye, toward, 4.5, -1.8), -0.2);
    await take.camera({
      from: mix(leaving!.from, near, k),
      at: mix(leaving!.at, lift(eye, -0.2), k),
      fov: 38 - 4 * k,
    });
    if (t > shot + 1.2) await tung.hold({ actions: [], pitch: 0 });
  });

  // He runs for the empty kart, jumps and gets in.
  const kart = (await tung.kart())!;
  let jumped = false;
  const chase = smooth(take, 0.1);
  await take.roll('steal', 2.6, async (t) => {
    const me = await tung.where();
    const k = (await tung.kart()) ?? kart;
    if (me.riding) {
      await tung.hold({ my: 1, mx: 0, actions: [] });
    } else {
      const d = flat(feet(me), k.pos);
      await tung.hold({ yaw: yawTo(feet(me), k.pos), pitch: 0, my: 1, mx: 0, actions: ['run'] });
      if (d < 4.5 && !jumped) {
        await tung.jump();
        jumped = true;
      }
      if (d < 2.2) await tung.tap({ use: kart.id });
    }
    const middle = mix(feet(me), k.pos, 0.5);
    const side = yawTo(feet(me), k.pos) - Math.PI / 2;
    await chase({ from: lift(ahead(middle, side, 7.5, -1.5), 2.2), at: lift(middle, 1.1), fov: 46 }, t === 0);
  });

  const ride = smooth(take, 0.4);
  // The getaway: flat out, a drift round toward the crowd let go on its spark, and the boost.
  let drift: number | null = null;
  let braking = false;
  await take.roll('getaway', 5, async (t) => {
    const k = (await tung.kart())!;
    const err = turn(yawTo(k.pos, CROWD) - k.yaw);
    const d = flat(k.pos, CROWD);
    if (drift === null && t > 0.6) drift = t;
    const drifting = drift !== null && t - drift < 1.35;
    if (d < 34) braking = true;
    if (braking) await tung.hold({ my: -1, mx: 0, actions: [] });
    else if (drifting) await tung.hold({ my: 1, mx: clamp(err * 3 + 0.35), actions: ['drift'] });
    else await tung.hold({ my: 1, mx: clamp(err * 3), actions: [] });
    const behind = ahead(k.pos, k.yaw, -5, -1.6 + Math.sin(t * 0.8) * 1.2);
    await ride({ from: lift(behind, 1.8), at: lift(ahead(k.pos, k.yaw, 5), 0.8), fov: 54 });
  });

  // He brakes, gets out short of them and turns to them; the camera comes round over his shoulder.
  const over = async (me: PlayerState, target: Vec3, fov = 46) => {
    const eye = eyeOf(me);
    const yaw = yawTo(eye, target);
    return { from: lift(ahead(eye, yaw, -3.4, 1.7), 0.5), at: lift(ahead(eye, yaw, 10, 0.4), -0.7), fov };
  };
  await take.roll('out', 2.2, async (t) => {
    const me = await tung.where();
    if (me.riding && t > 0.9) await tung.tap({ actions: ['exit'] });
    else if (me.riding) await tung.hold({ my: -1, mx: 0, actions: [] });
    else await tung.hold({ ...aim(me, lift(CROWD, 1.4)), my: 0, mx: 0, actions: t > 1.7 ? ['scope'] : [] });
    if (me.riding) {
      const k = (await tung.kart())!;
      await ride({ from: lift(ahead(k.pos, k.yaw, -5, -1.6), 1.8), at: lift(ahead(k.pos, k.yaw, 5), 0.8), fov: 54 });
    } else await ride(await over(me, CROWD));
  });

  // Down the scope: two headshots, the crowd breaking as the first goes down.
  const marks = [crowd[0], crowd[4]];
  let fled: number | null = null;
  await take.scope(true);
  let fired = 0;
  await take.roll('scope', 2.8, async (t) => {
    const me = await tung.where();
    const mark = marks[t < 1.4 ? 0 : 1];
    const target = head(await mark.where());
    await tung.hold({ ...aim(me, target), actions: ['scope'] });
    const eye = eyeOf(me);
    const prev = head(await marks[0].where());
    const k = t < 1.4 ? 0 : ease((t - 1.4) / 0.45);
    const at = mix(prev, target, k);
    await take.camera({ from: ahead(eye, yawTo(eye, at), 1), at, fov: 6, sight: SCOPED_SIGHT });
    if ((fired === 0 && t > 0.7) || (fired === 1 && t > 2.15)) {
      await tung.tap({ actions: ['shoot'] });
      fired++;
      if (fired === 1) fled = t;
    }
    if (fled !== null) await scatter(t - fled);
  });
  await take.scope(false);

  // Everyone still up runs from him, some flat out and some stumbling about.
  async function scatter(t: number) {
    const me = feet(await tung.where());
    for (const [k, person] of crowd.entries()) {
      const p = await person.where();
      if (p.dead) continue;
      if (t < 0.15 + (k % 4) * 0.12) continue;
      const away = yawTo(me, feet(p)) + Math.sin(k * 2.1) * 0.7;
      await person.hold({ yaw: away, pitch: 0, my: k % 3 === 0 ? 0 : 0.35, mx: 0, actions: [] });
    }
  }

  // Back over his shoulder, the flamethrower out, and in among them.
  await tung.say('/flamethrower');
  // He got out behind the kart, so he goes round it first.
  const parked = (await tung.kart())!;
  const round = ahead(parked.pos, parked.yaw, 1, 2.8);
  let rounded = false;
  await take.roll('flame', 5, async (t) => {
    const me = await tung.where();
    await scatter(3 + t);
    const living = (await Promise.all(crowd.map((c) => c.where()))).filter((p) => !p.dead);
    const near = living.sort((a, b) => flat(feet(me), feet(a)) - flat(feet(me), feet(b)))[0];
    const target = near ? lift(feet(near), 1) : lift(CROWD, 1);
    if (flat(feet(me), round) < 1) rounded = true;
    const close = near && flat(feet(me), feet(near)) < 13;
    const way = rounded ? aim(me, target) : { yaw: yawTo(feet(me), round), pitch: aim(me, target).pitch };
    await tung.hold({ ...way, my: 1, mx: 0, actions: close ? ['run', 'shoot'] : ['run'] });
    await ride(await over(me, target, 52));
  });

  take.edit('sahur-spree', {
    clips: ['drive', 'steal', 'getaway', 'out', 'scope', 'flame'].map((roll) => ({ roll, quiet: true })),
  });
}
