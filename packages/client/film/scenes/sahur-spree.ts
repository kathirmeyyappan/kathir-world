// Tung Tung Tung Sahur's spree: he snipes SpongeBob out of his kart, steals it, drifts and boosts
// it at a crowd, gets out short of them, snipes the two in front and runs into the rest with a
// flamethrower. Silent.
import { EYE_HEIGHT, SCOPED_SIGHT, eyeOf, type AvatarId, type Kart, type PlayerState, type Vec3 } from '@world/shared';
import { ahead, on as onAnything, yawTo, type Actor, type Take } from '../take';

// The floor at (x, z), under the terrace that stands over this side of the middle.
const on = (x: number, z: number) => onAnything(x, z, 0, 10);
const LANE = -32; // SpongeBob's line along the floor, heading -x, straight at Tung by the shot
const TUNG = on(-24, -35);
const CROWD = on(-75, 40);
const APPROACH = yawTo(on(-15, -32), CROWD); // the way Tung drives at them
const PEOPLE = [
  'yoshi', 'standard:blue', 'red-yoshi', 'standard:orange', 'blue-yoshi', 'standard:purple',
  'yellow-yoshi', 'standard:white', 'pink-yoshi', 'standard:green', 'black-yoshi', 'standard:red',
]; // prettier-ignore
const SENTRIES = ['white-yoshi', 'standard:yellow']; // the two stood out in front, sniped
const BURNING = 4; // hearts the crowd has: a second or so of the flame

const lift = (p: Vec3, up: number) => ({ ...p, y: p.y + up });
const ease = (k: number) => (k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k));
const mix = (a: Vec3, b: Vec3, k: number) => ({
  x: a.x + (b.x - a.x) * k,
  y: a.y + (b.y - a.y) * k,
  z: a.z + (b.z - a.z) * k,
});
const turn = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (v: number, lo = -1, hi = 1) => Math.max(lo, Math.min(hi, v));
const feet = (p: PlayerState) => ({ x: p.pos.x, y: p.pos.y - EYE_HEIGHT, z: p.pos.z });
const flat = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.z - b.z);
const head = (p: PlayerState) => lift(eyeOf(p), 0.12);

function aim(from: PlayerState, to: Vec3) {
  const eye = eyeOf(from);
  return { yaw: yawTo(eye, to), pitch: Math.atan2(eye.y - to.y, Math.hypot(to.x - eye.x, to.z - eye.z)) };
}

// A camera that eases toward where it's put each frame.
function smooth(take: Take, rate: number) {
  let from: Vec3 | null = null;
  let at: Vec3 | null = null;
  return async (f: { from: Vec3; at: Vec3; fov: number }, snap = false) => {
    from = from && !snap ? mix(from, f.from, rate) : f.from;
    at = at && !snap ? mix(at, f.at, Math.min(1, rate * 1.5)) : f.at;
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

  // The crowd packed together, facing every way, with the two sentries out in front of it.
  const crowd: Actor[] = [];
  for (const [k, look] of PEOPLE.entries()) {
    const a = k * 2.4;
    const r = 0.9 + (k % 4) * 0.7;
    const person = await cast(`crowd-${k}`, look, on(CROWD.x + Math.sin(a) * r, CROWD.z + Math.cos(a) * r), a + 2);
    await person.hearts(BURNING);
    crowd.push(person);
  }
  const sentries: Actor[] = [];
  for (const [k, look] of SENTRIES.entries()) {
    const spot = ahead(CROWD, APPROACH, -9, k ? 2.6 : -2.6);
    const sentry = await cast(`sentry-${k}`, look, on(spot.x, spot.z), APPROACH + Math.PI + (k ? -0.5 : 0.5));
    await sentry.hearts(1);
    sentries.push(sentry);
  }

  const tung = await cast('sahur', 'sahur', TUNG, Math.PI / 2);
  await tung.say('/sniper');
  const sponge = await cast('spongebob', 'spongebob', on(36, LANE), -Math.PI / 2);
  await sponge.board();
  await sponge.hearts(1);

  // SpongeBob weaves down his line, straightening out as he nears Tung.
  const cruise = async () => {
    const kart = (await sponge.kart())!;
    const weave = 2.6 * Math.sin((36 - kart.pos.x) / 6) * clamp((kart.pos.x - 4) / 14, 0, 1);
    const to = { x: kart.pos.x - 12, y: 0, z: LANE + weave };
    await sponge.hold({ my: 0.85, mx: clamp(turn(yawTo(kart.pos, to) - kart.yaw) * 3), actions: [] });
    return kart;
  };
  // Tung keeps his scope on SpongeBob's head, led by the tick the room takes to act on a frame.
  let was: Vec3 | null = null;
  const sight = async () => {
    const [me, him] = [await tung.where(), await sponge.where()];
    const now = head(him);
    const lead = was ? { x: 2 * now.x - was.x, y: now.y, z: 2 * now.z - was.z } : now;
    was = now;
    await tung.hold({ ...aim(me, lead), my: 0, mx: 0, actions: ['scope'] });
    return { me, him };
  };

  // The camera swings round SpongeBob as he drives, from low behind him on his left to in front.
  const orbit = smooth(take, 0.3);
  let swing = 0; // seconds of the swing
  let held: Vec3 | null = null; // where the camera was at the crack, which it rises from
  const around = async (kart: Kart, him: PlayerState, after = 0) => {
    const k = ease(swing / 3);
    const angle = kart.yaw + Math.PI * (-0.85 + 1.0 * k);
    let from = lift(ahead(kart.pos, angle, 6 - 1.6 * k), 0.55 + 0.6 * k);
    if (after > 0) {
      held ??= from;
      from = lift(ahead(held, yawTo(eyeOf(him), held), 3 * ease(after / 0.8)), 1.6 * ease(after / 0.8));
    }
    await orbit(
      { from, at: lift(eyeOf(him), -0.45 + 0.15 * k), fov: 46 - 12 * k + 8 * ease(after / 0.8) },
      swing === 0,
    );
  };
  await tung.hold({ actions: ['scope'] });
  await around(await cruise(), await sponge.where());
  await take.settle();
  for (let t = 0; t < 1; t += 1 / 30) {
    await cruise();
    await sight();
    await take.step(1000 / 30);
  }

  // Round him until the crack, and a moment of him going over.
  let shot: number | null = null;
  let last: Kart | null = null;
  await take.roll('drive', 3.6, async (t) => {
    swing = t;
    const him = await sponge.where();
    if (shot === null) {
      last = await cruise();
      const { me } = await sight();
      if ((flat(feet(me), feet(him)) < 21 && t > 2.4) || t > 3) {
        await tung.tap({ actions: ['shoot'] });
        shot = t;
      }
    }
    await around((await sponge.kart()) ?? (await tung.kart()) ?? last!, him, shot === null ? 0 : t - shot);
  });

  // Tung lowers the rifle, runs for the kart as it rolls to a stop, jumps and is in.
  const kart = (await tung.kart())!;
  const run = smooth(take, 0.3);
  let jumped = false;
  await take.roll('steal', 2.8, async (t) => {
    const me = await tung.where();
    const k = (await tung.kart()) ?? kart;
    const d = flat(feet(me), k.pos);
    if (me.riding) await tung.hold({ my: 1, mx: 0, actions: [] });
    else if (t < 0.3) await tung.hold({ ...aim(me, lift(k.pos, 1)), actions: [] });
    else {
      await tung.hold({ yaw: yawTo(feet(me), k.pos), pitch: 0, my: 1, mx: 0, actions: ['run'] });
      if (d < 3.4 && !jumped) {
        await tung.jump();
        jumped = true;
      }
      if (jumped) await tung.tap({ use: kart.id });
    }
    // Low beside him, keeping pace a little ahead, the kart coming up in front of him.
    const body = me.riding ? k.pos : feet(me);
    const way = yawTo(feet(me), k.pos);
    const from = lift(ahead(body, way, 1.5, -6.2), 1);
    const at = lift(ahead(body, way, Math.min(1.6, d * 0.4)), 1.1);
    await run({ from, at, fov: 50 }, t === 0);
  });

  // The getaway: a long drift round toward the crowd, held to a blue spark, let go into the boost.
  // The camera rides low beside his tires through the drift and falls in behind for the boost.
  const ride = smooth(take, 0.45);
  let drift: number | null = null;
  let boosted: number | null = null;
  let braking = false;
  await take.roll('getaway', 5.6, async (t) => {
    const k = (await tung.kart())!;
    const err = turn(yawTo(k.pos, CROWD) - k.yaw);
    if (drift === null && t > 0.5) drift = t;
    const drifting = drift !== null && boosted === null && !(k.drift && k.drift.t > 1.15) && t - drift < 2.6;
    if (boosted === null && drift !== null && !drifting) {
      boosted = t;
      console.log(`let go at ${t.toFixed(2)}s, ${k.drift?.t.toFixed(2)}s of drift`);
    }
    if (k.turbo && t - (boosted ?? t) < 0.1) console.log(`boost: ${k.turbo.spark}`);
    if (flat(k.pos, CROWD) < 31) braking = true;
    if (braking) await tung.hold({ my: -1, mx: 0, actions: [] });
    else if (drifting) await tung.hold({ my: 1, mx: clamp(err * 2.5 + 0.4), actions: ['drift'] });
    else await tung.hold({ my: 1, mx: clamp(err * 3), actions: [] });
    const into = boosted === null ? 0 : ease((t - boosted) / 0.6);
    const from = ahead(k.pos, k.yaw, -2.6 - 3.4 * into, -3.2 + 2.2 * into);
    const at = ahead(k.pos, k.yaw, 2 + 5 * into);
    await ride({ from: lift(from, 0.7 + 1 * into), at: lift(at, 0.5), fov: 50 + 10 * into }, t === 0);
  });

  // He gets out and turns to them; the camera comes round over his shoulder.
  const over = (me: PlayerState, target: Vec3, fov = 44) => {
    const eye = eyeOf(me);
    const yaw = yawTo(eye, target);
    return { from: lift(ahead(eye, yaw, -3.2, 2.2), 0.3), at: lift(ahead(eye, yaw, 12, 0.7), -0.8), fov };
  };
  const shoulder = smooth(take, 0.2);
  const marks = await Promise.all(sentries.map((s) => s.where()));
  await take.roll('out', 2.3, async (t) => {
    const me = await tung.where();
    if (me.riding && t > 0.8) await tung.tap({ actions: ['exit'] });
    else if (me.riding) await tung.hold({ my: -1, mx: 0, actions: [] });
    else await tung.hold({ ...aim(me, head(marks[0])), my: 0, mx: 0, actions: t > 1.9 ? ['scope'] : [] });
    if (me.riding) {
      const k = (await tung.kart())!;
      await shoulder({ from: lift(ahead(k.pos, k.yaw, -6, -1), 1.7), at: lift(ahead(k.pos, k.yaw, 6), 0.6), fov: 52 });
    } else await shoulder(over(me, mix(feet(marks[0]), feet(marks[1]), 0.5)));
  });

  // Down the scope at each sentry in turn: a breath of sway, the shot kicking the scope up and
  // back down, and the body going over.
  await take.scope(true);
  const shots = [0.7, 2.6];
  let fired: number[] = [];
  await take.roll('scope', 4.3, async (t) => {
    const me = await tung.where();
    const which = t < 1.95 ? 0 : 1;
    const settled = head(marks[which]);
    await tung.hold({ ...aim(me, settled), actions: ['scope'] });
    const eye = eyeOf(me);
    // Across from the first to the second, the scope swung over between them.
    const swing = which === 1 ? ease((t - 1.95) / 0.45) : 1;
    const first = mix(head(marks[0]), lift(feet(await sentries[0].where()), 0.4), fired[0] === undefined ? 0 : 1);
    const target = which === 1 ? mix(first, settled, swing) : settled;
    const since = t - (fired[which] ?? Infinity);
    const body = await sentries[which].where();
    const down = since >= 0 ? ease((since - 0.15) / 0.6) : 0;
    const kick = since >= 0 ? Math.exp(-since / 0.16) * Math.cos(since * 9) : 0;
    const sway = Math.max(0, (shots[which] - t) / 0.7) * 0.06;
    const at = {
      x: target.x + Math.sin(t * 3.1) * sway,
      y: target.y + kick * 1.1 + Math.cos(t * 2.3) * sway,
      z: target.z + kick * 0.2,
    };
    const fallen = mix(at, lift(feet(body), 0.4), down);
    await take.camera({
      from: ahead(eye, yawTo(eye, fallen), 1 - kick * 0.4),
      at: fallen,
      fov: 9 + kick * 1.5 + 3 * down,
      sight: SCOPED_SIGHT,
    });
    if (fired[which] === undefined && t >= shots[which]) {
      await tung.tap({ actions: ['shoot'] });
      fired = [...fired, t];
    }
  });
  await take.scope(false);

  // In among them with the flamethrower; whoever's caught runs round in tight little circles.
  await tung.say('/flamethrower');
  const parked = (await tung.kart())!;
  const round = ahead(parked.pos, parked.yaw, 1, 2.8);
  let rounded = false;
  const lit = new Map<Actor, number>();
  const wide = smooth(take, 0.12);
  await take.roll('flame', 6, async (t) => {
    const me = await tung.where();
    const people = await Promise.all(crowd.map(async (c) => [c, await c.where()] as const));
    for (const [person, p] of people) {
      if (p.dead) continue;
      if (p.hearts < BURNING && !lit.has(person)) lit.set(person, t);
      const since = lit.get(person);
      if (since === undefined) continue;
      const spin = crowd.indexOf(person) % 2 ? 1 : -1;
      await person.hold({ yaw: p.yaw + spin * 0.26, pitch: 0, my: 1, mx: 0, actions: ['run'] });
    }
    const living = people.filter(([person, p]) => !p.dead && !lit.has(person)).map(([, p]) => p);
    const burning = people.filter(([, p]) => !p.dead).map(([, p]) => p);
    const pick = (living.length ? living : burning).sort(
      (a, b) => flat(feet(me), feet(a)) - flat(feet(me), feet(b)),
    )[0];
    const target = pick ? lift(feet(pick), 0.9) : lift(CROWD, 1);
    if (flat(feet(me), round) < 1.2) rounded = true;
    const close = pick && flat(feet(me), feet(pick)) < 9;
    const among = flat(feet(me), CROWD) < 5;
    const way = rounded ? aim(me, target) : { yaw: yawTo(feet(me), round), pitch: aim(me, target).pitch };
    await tung.hold({ ...way, my: among ? 0.3 : 1, mx: 0, actions: close ? ['run', 'shoot'] : ['run'] });
    // Over his shoulder on the way in, then out wide round the crowd as it goes up.
    if (flat(feet(me), CROWD) > 11) await wide(over(me, target, 50));
    else {
      const yaw = APPROACH + Math.PI * 0.55 + (t - 3) * 0.12;
      await wide({ from: lift(ahead(CROWD, yaw, 11), 3.2), at: lift(mix(CROWD, feet(me), 0.3), 0.8), fov: 52 });
    }
  });

  take.edit('sahur-spree', {
    clips: ['drive', 'steal', 'getaway', 'out', 'scope', 'flame'].map((roll) => ({ roll, quiet: true })),
  });
}
