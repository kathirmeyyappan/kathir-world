// The rolls of an upright edit of Waluigi and Mr. Krabs as a duo: face to face and back to back at
// night, a fight in the desert, karts on the roads in every kind of day, and Colgera rising over
// the two of them in a tundra dusk. Each shot is staged afresh in a world of its own and rolled
// with a second or so either side of what a cut would use, at the speed it's meant to be seen at
// (slow motion is filmed slow); cutting them to music is done outside the film.
// `npm run film -- duo --size 1080x1920 --scale 1`, and `SHOTS=a,b` for only those.
import {
  EYE_HEIGHT,
  HOURS,
  ROADS,
  eyeOf,
  type AvatarId,
  type DayId,
  type Kart,
  type PlayerState,
  type Vec3,
} from '@world/shared';
import { alongRoad } from '../road';
import { Actor, ahead, on, yawTo, type Take } from '../take';

const SHOTS = process.env.SHOTS?.split(',');
const DUSK = HOURS.night + HOURS.dawn + HOURS.day; // seconds into the clock's turn dusk begins

const lift = (p: Vec3, up: number) => ({ ...p, y: p.y + up });
const ease = (k: number) => (k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k));
const mix = (a: Vec3, b: Vec3, k: number) => ({
  x: a.x + (b.x - a.x) * k,
  y: a.y + (b.y - a.y) * k,
  z: a.z + (b.z - a.z) * k,
});
const mixed = (a: number, b: number, k: number) => a + (b - a) * k;
const turn = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const feet = (p: PlayerState) => ({ x: p.pos.x, y: p.pos.y - EYE_HEIGHT, z: p.pos.z });
// Whether a shot has just come to its second `at`: true once for each `at`, in the first frame at
// or past it.
const fired = new Set<number>();
const hits = (t: number, at: number) => t >= at && !fired.has(at) && !!fired.add(at);
// True once every `period` seconds of a shot, for whatever goes by `key`.
const beats = new Map<string, number>();
function every(key: string, t: number, period: number) {
  const beat = Math.floor(t / period);
  if (beats.get(key) === beat) return false;
  beats.set(key, beat);
  return true;
}

// Every roll is filmed at half speed, a frame to each sixtieth of a second of the edit, which
// plays at 60 frames a second. `speed` is the share of full speed it's meant to be seen at.
const SIXTIETHS = 0.5;
const roll = (
  take: Take,
  name: string,
  seconds: number,
  frame: (t: number) => Promise<void>,
  speed: number | ((t: number) => number) = 1,
) => take.roll(name, seconds, frame, { speed: (t) => SIXTIETHS * (typeof speed === 'number' ? speed : speed(t)) });

// The look and pitch from an actor's eyes to a spot.
function aim(from: PlayerState, to: Vec3) {
  const eye = eyeOf(from);
  return { yaw: yawTo(eye, to), pitch: Math.atan2(eye.y - to.y, Math.hypot(to.x - eye.x, to.z - eye.z)) };
}

// A camera going round `centre`, `radius` out at yaw `yaw` and `up` over it, looking at `rise` over it.
const round = (centre: Vec3, yaw: number, radius: number, up: number, rise: number, fov: number) => ({
  from: lift(ahead(centre, yaw, radius), up),
  at: lift(centre, rise),
  fov,
});

interface Duo {
  waluigi: Actor;
  krabs: Actor;
}

let named = 0;
const cast = (take: Take, avatar: AvatarId, spot: Vec3, facing: number | Vec3) =>
  take.cast(`${avatar}-${named++}`, { avatar }, spot, facing);

// Everyone else: who the two fight and race. A Yoshi in a colour is `<colour>-yoshi`.
const CROWD = [
  'mario', 'luigi', 'peach', 'red-yoshi', 'spongebob', 'daisy', 'sulley', 'blue-yoshi', 'patrick', 'sandy',
  'yoshi', 'squidward', 'mike', 'pink-yoshi', 'larry', 'puff', 'sahur', 'yellow-yoshi', 'elizabeth', 'black-yoshi',
]; // prettier-ignore
function castAs(take: Take, look: string, spot: Vec3, facing: number | Vec3) {
  const [avatar, color] = look.endsWith('-yoshi') ? ['yoshi' as const, look.slice(0, -6)] : [look as AvatarId];
  return take.cast(`${look}-${named++}`, { avatar, color }, spot, facing);
}

// Someone driving their kart down a road's middle, `across` metres right of it.
function driver(road: ReturnType<typeof alongRoad>, actor: Actor, across: number | (() => number), reverse = false) {
  const { middle, nearest } = road;
  const way = reverse ? -1 : 1;
  const spot = (i: number) => middle[Math.max(0, Math.min(middle.length - 1, i))];
  let drifting = false;
  return {
    kart: null as Kart | null,
    async drive({ gas = 1, drift = true, tap = [] as string[] } = {}) {
      const kart = (this.kart = (await actor.kart())!);
      const here = nearest(kart.pos);
      const to = spot(here + way * 14);
      const yaw = to.yaw + (reverse ? Math.PI : 0);
      const target = ahead(to, yaw, 0, typeof across === 'number' ? across : across());
      const steer = turn(Math.atan2(target.x - kart.pos.x, target.z - kart.pos.z) - kart.yaw);
      const bend = Math.abs(turn(spot(here + way * 20).yaw - spot(here).yaw));
      drifting = drift && bend > (drifting ? 0.12 : 0.3);
      await actor.hold({ my: gas, mx: Math.max(-1, Math.min(1, steer * 3)), actions: drifting ? ['drift'] : [] });
      if (tap.length) await actor.tap({ actions: tap as never });
      return kart;
    },
  };
}

// A spot on a road, `metres` along it, facing down it (or back up it), `across` to its right.
function roadSpot(road: ReturnType<typeof alongRoad>, metres: number, across = 0, reverse = false) {
  const m = road.middle[Math.round(metres)];
  const yaw = m.yaw + (reverse ? Math.PI : 0);
  return { at: ahead(m, yaw, 0, across), yaw };
}

type Shot = (take: Take) => Promise<void>;

const floor = (x: number, z: number, up = 0) => on(x, z, up, 10);

// The two of them at night on the main disc's open floor.
const STAGE = floor(-6, -40);
const sky = { sight: 400 };
// Early in a dusk of `day`: the sky lit low, the day's ground still showing. A dusk is under a
// minute long and runs on, so a shot in one is put back there just before it rolls.
const dusk = (take: Take, day: DayId, into = 0.3) => take.scenery(day, DUSK + into * HOURS.dusk);
// Late in a dawn of `day`, the same way.
const dawn = (take: Take, day: DayId, into = 0.7) => take.scenery(day, HOURS.night + into * HOURS.dawn);

async function night(take: Take, apart: number, backs = false): Promise<Duo & { centre: Vec3 }> {
  await take.scenery('grassland', 'night');
  const waluigi = await cast(take, 'waluigi', ahead(STAGE, 0, apart), backs ? 0 : Math.PI);
  const krabs = await cast(take, 'krabs', ahead(STAGE, 0, -apart), backs ? Math.PI : 0);
  return { waluigi, krabs, centre: STAGE };
}

// Both in karts on a road, `metres` along it, Waluigi `gap` metres ahead, each in its lane.
async function karts(
  take: Take,
  roads: [ReturnType<typeof alongRoad>, ReturnType<typeof alongRoad>],
  metres: number,
  { lanes = [-3.5, 3.5], gap = 4, reverse = false } = {},
) {
  const w = roadSpot(roads[0], metres + (reverse ? -gap : gap), lanes[0], reverse);
  const k = roadSpot(roads[1], metres, lanes[1], reverse);
  const waluigi = await cast(take, 'waluigi', ahead(w.at, w.yaw, -7), w.yaw);
  await waluigi.board();
  const krabs = await cast(take, 'krabs', ahead(k.at, k.yaw, -7), k.yaw);
  await krabs.board();
  const drivers = [driver(roads[0], waluigi, lanes[0], reverse), driver(roads[1], krabs, lanes[1], reverse)];
  const drive = async (opts: Parameters<(typeof drivers)[0]['drive']>[0] = {}) => {
    const [a, b] = [await drivers[0].drive(opts), await drivers[1].drive(opts)];
    // Side by side on one road they stay as far apart as they began: whoever gets ahead eases off.
    if (roads[0] === roads[1]) {
      const lead = (roads[0].nearest(a.pos) - roads[0].nearest(b.pos)) * (reverse ? -1 : 1) - gap;
      if (lead > 0.8) await waluigi.hold({ my: 0.35 });
      if (lead < -0.8) await krabs.hold({ my: 0.35 });
    }
    return [a, b];
  };
  // Driven `seconds` before the camera rolls, so they're at speed.
  const runUp = async (seconds: number) => {
    for (let t = 0; t < seconds; t += 1 / 30) {
      await drive();
      await take.step(1000 / 30);
    }
  };
  return { waluigi, krabs, drive, runUp, drivers };
}
const middleOf = (a: Vec3, b: Vec3) => mix(a, b, 0.5);

// A race: the two of them `metres` along their roads (a strand each of a split, or one road), each
// in its lane, and a pack of `count` in rows behind, its head `ahead` metres back from them,
// turn about on the two roads, Waluigi `lead` metres ahead of Krabs. The pack lifts off the gas now and then, so the two pull away, and
// each of its karts wanders `weave` metres about its lane.
async function grid(
  take: Take,
  roads: [ReturnType<typeof alongRoad>, ReturnType<typeof alongRoad>],
  metres: number,
  { ahead: clear = 8, count = 16, lanes = [-3, 3], gap = 2.4, weave = 1.2, lead = 0 } = {},
) {
  let now = 0;
  const rows = [-6.5, 2.2, -2.2, 6.5];
  const pack: ReturnType<typeof driver>[] = [];
  for (let k = 0; k < count; k++) {
    const road = roads[k % 2];
    const lane = roads[0] === roads[1] ? rows[k % 4] : (k % 2 ? 1 : -1) * (k % 4 < 2 ? 2.8 : 5.6);
    const spot = roadSpot(road, metres - clear - k * gap, lane);
    const actor = await castAs(take, CROWD[k % CROWD.length], ahead(spot.at, spot.yaw, -7), spot.yaw);
    await actor.board();
    pack.push(driver(road, actor, () => lane + Math.sin(now * 0.9 + k * 2.3) * weave));
  }
  const two = await karts(take, roads, metres, { lanes, gap: lead });
  const drive = async (t: number, opts: Parameters<(typeof pack)[0]['drive']>[0] = {}) => {
    now = t;
    for (const [k, racer] of pack.entries())
      await racer.drive({
        ...opts,
        drift: k % 3 !== 2 && opts.drift !== false,
        gas: (((t * 1.7 + k * 0.37) % 1) + 1) % 1 < 0.64 ? 1 : 0,
      });
    return two.drive(opts);
  };
  const runUp = async (seconds: number) => {
    for (let t = -seconds; t < 0; t += 1 / 30) {
      await drive(t);
      await take.step(1000 / 30);
    }
  };
  return { ...two, drive, runUp };
}

// The seconds of the edit a roll has run: a frame of one is a sixtieth of a second of the edit,
// however slowly the world is going, so a camera moved by this moves at one pace through slow motion.
const reel = () => {
  let n = 0;
  return () => n++ / 60;
};

// The standard body in each colour it comes in: a crowd's rank and file.
const RANK = ['#fff176', '#81c784', '#64b5f6', '#f06292', '#e57373', '#ffb74d', '#a1887f', '#ba68c8', '#f5f5f5'];
// The ones in a crowd with a look of their own, each once.
const FACES = ['spongebob', 'patrick', 'squidward', 'sandy', 'sulley', 'mike', 'larry'];

const SCENES: Record<string, Shot> = {
  // Night, Tung Tung Tower's roof: the two stood on its parapet looking out over the world, the
  // camera straight behind them, coming in over the roof to their shoulders.
  async lookout(take) {
    await take.scenery('grassland', 'night');
    const yaw = -Math.PI / 2; // west, over the main disc and the roads beyond
    const wall = [on(92.75, 0.2), on(92.75, 1.9)];
    const waluigi = await cast(take, 'waluigi', wall[0], yaw);
    const krabs = await cast(take, 'krabs', wall[1], yaw);
    for (const a of [waluigi, krabs]) await a.hold({ yaw, pitch: 0.2 });
    const mid = lift(middleOf(wall[0], wall[1]), 0);
    const cam = (t: number) => {
      const k = ease(t / 3);
      return {
        from: lift(ahead(mid, yaw, -(13 - 9.5 * k)), 6.5 - 3.4 * k),
        at: lift(ahead(mid, yaw, 120), -38 + 10 * k),
        fov: 62,
        sight: 900,
      };
    };
    await take.camera(cam(0));
    await take.settle();
    const at = reel();
    await roll(take, 'lookout', 3.2, async () => take.camera(cam(at())));
  },

  // Face to face, the camera low and coming round them slowly.
  async face(take) {
    const { centre } = await night(take, 1.05);
    const cam = (t: number) => ({
      ...round(centre, -Math.PI / 2 - 0.25 + t * 0.2, 7 - t * 0.3, 0.45, 1.7, 50),
      ...sky,
    });
    await take.camera(cam(0));
    await take.settle();
    await roll(take, 'face', 2.4, async (t) => take.camera(cam(t)), 0.5);
  },

  // The manga panel's strips: each one's eyes.
  async eyes(take) {
    const { waluigi, krabs } = await night(take, 4);
    const { width, height } = take.page.viewportSize()!;
    await take.size(width, Math.round((height * 0.36) / 2) * 2);
    for (const [name, actor, way, drop, fov] of [
      ['eyes-waluigi', waluigi, Math.PI, 0.3, 9],
      ['eyes-krabs', krabs, 0, 0.02, 12],
    ] as const) {
      const eye = lift(eyeOf(await actor.where()), -drop);
      const cam = (t: number) => ({
        from: lift(ahead(eye, way + 0.3 - t * 0.1, 3 - t * 0.3), -0.15),
        at: eye,
        fov,
        ...sky,
      });
      await take.camera(cam(0));
      await take.settle();
      await roll(take, name, 0.9, async (t) => take.camera(cam(t)), 0.4);
    }
    await take.size(width, height);
  },

  // Back to back, armed, the camera coming round and in.
  async back(take) {
    const { waluigi, krabs, centre } = await night(take, 0.75, true);
    await waluigi.say('/sniper');
    await krabs.say('/flamethrower');
    await waluigi.hold({ yaw: 0, pitch: 0.02 });
    await krabs.hold({ yaw: Math.PI, pitch: 0.02 });
    const cam = (t: number) => ({
      ...round(centre, -Math.PI / 2 + 0.2 - t * 0.16, 5.8 - t * 0.5, 0.4, 1.75, 50),
      ...sky,
    });
    await take.camera(cam(0));
    await take.settle();
    await roll(take, 'back', 2.6, async (t) => take.camera(cam(t)), 0.5);
  },

  // Desert, in front of the Krusty Krab: the two in the middle of a crowd, the camera going round
  // them and coming down as it goes. Waluigi backflips out of the ring round him and pounds it
  // flat while Krabs burns the ones beyond.
  async brawl(take) {
    await take.scenery('desert', 'day');
    const out = Math.PI / 2; // away from the Krusty Krab's front
    const mid = floor(-70, -2);
    const waluigi = await cast(take, 'waluigi', mid, out);
    const krabs = await cast(take, 'krabs', ahead(mid, out, 0, 5), out);
    await waluigi.say('/gun');
    await krabs.say('/flamethrower');
    const toKrabs = out + Math.PI / 2;
    // Rings round Waluigi: the nearest within his pound's reach, with a gap where Krabs stands.
    const opps: Actor[] = [];
    const rings = [
      { radius: 3.3, count: 7, hearts: 2, gap: 1.3 },
      { radius: 7.4, count: 9, hearts: 1, gap: 0.9 },
      { radius: 10.6, count: 11, hearts: 1, gap: 0 },
    ];
    for (const [r, ring] of rings.entries()) {
      for (let k = 0; k < ring.count; k++) {
        const angle = toKrabs + ring.gap / 2 + ((k + 0.5) / ring.count) * (2 * Math.PI - ring.gap);
        const spot = ahead(mid, angle, ring.radius);
        const n = opps.length;
        const actor = r
          ? await take.cast(`mob-${n}`, { avatar: 'standard', color: RANK[n % RANK.length] }, spot, mid)
          : await castAs(take, FACES[k], spot, mid);
        await actor.hearts(ring.hearts);
        if (r && k % 2) await actor.say('/gun');
        opps.push(actor);
      }
    }
    let state: 'stand' | 'crouch' | 'up' | 'down' | 'landed' = 'stand';
    let landed = 0;
    let top = 0;
    let up = 0;
    const at = reel();
    const cam = (s: number) => ({
      ...round(mid, out - 1.5 + s * 0.42, 19 - 6 * ease(s / 5), 9.5 - 6 * ease(s / 5), 1.3, 62),
      sight: 600,
    });
    await take.camera(cam(0));
    await take.settle();
    await roll(
      take,
      'brawl',
      4.2,
      async (t) => {
        await take.camera(cam(at()));
        const w = await waluigi.where();
        up = w.pos.y - EYE_HEIGHT - mid.y;
        await krabs.hold({ yaw: toKrabs + Math.sin(t * 2.6) * 1.5, pitch: 0.05, actions: ['shoot'] });
        for (const actor of opps) {
          const o = await actor.where();
          if (o.dead) continue;
          await actor.hold({ ...aim(o, lift(feet(w), 1.5)), my: 0 });
        }
        if (state === 'stand') {
          // Shooting into the crowd until it's time to go up.
          const mark = opps[7 + (Math.floor(t / 0.3) % 9)];
          const m = await mark.where();
          await waluigi.hold({ ...aim(w, lift(feet(m), 1.3)), my: 0 });
          if (every('gun', t, 0.28)) await waluigi.tap({ actions: ['shoot'] });
          if (t > 0.75) state = 'crouch';
        } else if (state === 'crouch') {
          if (t < 1.0) await waluigi.hold({ actions: ['crouch'], my: 0 });
          else {
            await waluigi.tap({ jump: true });
            if (up > 0.3) state = 'up';
          }
        } else if (state === 'up') {
          await waluigi.hold({ actions: [] });
          if (up < top - 0.02) {
            await waluigi.tap({ actions: ['pound'] });
            state = 'down';
          }
          top = Math.max(top, up);
        } else if (state === 'down' && up < 0.05) {
          state = 'landed';
          landed = t;
        }
      },
      (t) => (state === 'landed' ? (t - landed < 0.5 ? 0.3 : 0.6) : 1),
    );
  },

  // Grassland, the plateau's wide bends: the two side by side at the head of a pack, drifting, from
  // three cameras that ride with them: ahead of them and coming round to their side, close on
  // Krabs, and low behind them both.
  async drift(take) {
    await take.scenery('grassland', 'day');
    const road = alongRoad(ROADS[1]);
    // Close abreast, Waluigi a little ahead: an upright frame is narrow.
    const race = await grid(take, [road, road], 118, { ahead: 12, count: 10, lanes: [-1.5, 1.5], lead: 3 });
    const [w, k] = [race.waluigi.id, race.krabs.id];
    const both = { between: [w, k] as [string, string], up: -0.5 };
    const sight = 900;
    await take.camera({ from: lift(road.middle[150], 6), at: lift(road.middle[118], 1), fov: 60, sight });
    await take.settle();
    await race.runUp(2);
    const at = reel();
    let facing = 0;
    await roll(take, 'drift', 5.2, async (t) => {
      const [a, b] = await race.drive(t);
      if (every('gap', t, 1)) console.log('drift', t.toFixed(1), road.nearest(a.pos), road.nearest(b.pos));
      const down = road.middle[road.nearest(a.pos)].yaw;
      facing = t ? facing + turn(down - facing) * 0.08 : down;
      const s = at();
      if (s < 1.9) {
        const u = ease(s / 1.9);
        const round = 0.15 + u * 0.8; // from ahead of them round toward Krabs' side
        const [back, right] = [-8 * Math.cos(round), 1.5 + 8 * Math.sin(round)];
        await take.camera({ follow: w, facing, back, right, up: -0.5 + u * 0.6, at: both, fov: 52, sight });
      } else if (s < 2.65) {
        const u = (s - 1.9) / 0.75;
        const close = { follow: k, back: -4.6 + u * 0.6, right: 2, up: -0.1, at: { actor: k, up: -0.3 } };
        await take.camera({ ...close, fov: 48, sight });
      } else {
        const u = ease((s - 2.65) / 2.4);
        await take.camera({ follow: w, facing, back: 8 + u * 4, right: 1.5, up: 1 + u * 3, at: both, fov: 58, sight });
      }
    });
  },

  // Desert dusk, the Krusty Krab. Waluigi and Luigi fight on its roof, small against the sky; far
  // off on the ground Krabs raises a rifle, and the camera comes in on him, goes down his scope
  // and sees Luigi shot off the roof, Waluigi turning to look back at where it came from.
  async snipe(take) {
    await dusk(take, 'desert', 0.2);
    const ridge = (z: number) => on(-100, z);
    const [near, far] = [-4, -11]; // where along the ridge each stands, clear of the chimney
    const waluigi = await cast(take, 'waluigi', ridge(near), Math.PI);
    const luigi = await cast(take, 'luigi', ridge(far), 0);
    const nest = floor(-44, -30);
    const krabs = await cast(take, 'krabs', nest, ridge(far));
    await waluigi.say('/gun');
    await luigi.say('/gun');
    await krabs.say('/sniper');
    await luigi.hearts(1);
    const sight = 700;
    // The two on the roof shoot wide of each other, Waluigi jumping, until Luigi is shot.
    const fight = async (t: number) => {
      const [a, b] = [await waluigi.where(), await luigi.where()];
      const k = await krabs.where();
      if (b.dead) await waluigi.hold({ ...aim(a, lift(feet(k), 1.5)), mx: 0, my: 0 });
      else {
        await waluigi.hold({ ...aim(a, lift(ahead(feet(b), 0, 0, 2.2), 2.6)), mx: 0, my: 0 });
        if (every('w', t, 0.3)) await waluigi.tap({ actions: ['shoot'] });
        await luigi.hold({ ...aim(b, lift(ahead(feet(a), 0, 0, -2.2), 2.6)), mx: 0, my: 0 });
        if (every('l', t, 0.36)) await luigi.tap({ actions: ['shoot'] });
      }
      await krabs.hold({ ...aim(k, lift(feet(b), 1.75)), actions: scoped ? ['scope'] : [] });
    };
    let scoped = false;
    // Behind Waluigi's shoulder, down the ridge at Luigi.
    const shoulder = (s: number) => ({
      from: lift(on(-102.3 + s * 0.5, near + 5), 2.1),
      at: lift(ridge(far + 2), 1.5),
      fov: 50,
      sight,
    });
    await take.camera(shoulder(0));
    await take.settle();
    await dusk(take, 'desert', 0.2);
    let now = 0;
    const part = async (name: string, seconds: number, frame: (s: number) => Promise<void>, speed = 1) => {
      const at = reel();
      const from = now;
      await roll(
        take,
        name,
        seconds,
        async (t) => {
          await fight(from + t);
          await frame(at());
        },
        speed,
      );
      now += seconds;
    };
    await part('snipe-roof', 1.1, async (s) => take.camera(shoulder(s)));
    // Krabs, far off on the ground with the rifle up: from under his aim, coming in on his eyes.
    const eye = eyeOf(await krabs.where());
    const toRoof = yawTo(nest, ridge(far));
    console.log(
      'snipe: to the roof',
      toRoof,
      'krabs faces',
      (await krabs.where()).facing,
      'looks',
      (await krabs.where()).yaw,
    );
    await part('snipe-krabs', 1.2, async (s) => {
      const u = ease(s / 1.2);
      await take.camera({
        from: lift(ahead(eye, toRoof + 0.35 - u * 0.2, 7.5 - 4.3 * u), -0.3),
        at: lift(eye, -0.5),
        fov: 42 - 8 * u,
        sight,
      });
    });
    // Down the scope, settling on Luigi.
    scoped = true;
    await take.scope(true);
    await part('snipe-scope', 1.15, async (s) => {
      const b = eyeOf(await luigi.where());
      const sway = (1 - ease(s / 0.8)) * 1.6;
      await take.camera({ from: eye, at: lift(ahead(b, 0, 0, sway * 0.7), sway * 0.5 - 0.3), fov: 6, sight });
      if (hits(s, 0.95)) await krabs.tap({ actions: ['shoot'] });
    });
    await take.scope(false);
    // Behind Waluigi again, closer, as Luigi goes down and Waluigi looks round at where it came from.
    await part(
      'snipe-kill',
      1.5,
      async (s) => {
        await take.camera({
          from: lift(on(-102.1 + s * 0.3, near + 4.4 - s * 0.35), 2.1),
          at: lift(ridge(far + 3), 1.3),
          fov: 50,
          sight,
        });
      },
      0.7,
    );
  },

  // Grassland dawn, off the rim of the terrace by jetpack, side by side over the world, the camera
  // going round them from ahead to behind as they climb.
  async jet(take) {
    await dawn(take, 'grassland');
    const yaw = Math.PI; // south, the tower off to their left
    const rim = on(0, -25);
    const waluigi = await cast(take, 'waluigi', ahead(rim, yaw, 0, -1.3), yaw);
    const krabs = await cast(take, 'krabs', ahead(rim, yaw, 0, 1.3), yaw);
    for (const a of [waluigi, krabs]) await a.say('/jetpack');
    const fly = async () => {
      for (const a of [waluigi, krabs]) await a.hold({ yaw, pitch: 0, my: 1, mx: 0, actions: ['run', 'thrust'] });
    };
    const both = { between: [waluigi.id, krabs.id] as [string, string], up: -0.3 };
    const cam = (s: number) => {
      const round = 0.5 + ease(s / 2.6) * 2.0; // from ahead of them and to one side, round behind
      return {
        follow: waluigi.id,
        facing: yaw,
        back: -8.5 * Math.cos(round),
        right: 1.3 + 8.5 * Math.sin(round),
        up: -0.6 + ease(s / 2.6) * 2.6,
        at: both,
        fov: 70,
        sight: 900,
      };
    };
    await take.camera({ from: lift(ahead(rim, yaw, 8, 5), 2), at: lift(rim, 1.5), fov: 70, sight: 900 });
    await take.settle();
    await dawn(take, 'grassland');
    for (let t = 0; t < 0.8; t += 1 / 30) {
      await fly();
      await take.step(1000 / 30);
    }
    const at = reel();
    await roll(
      take,
      'jet',
      1.5,
      async () => {
        await fly();
        await take.camera(cam(at()));
      },
      0.6,
    );
  },

  // Night, the kicker on the inner ring's south road: the two off it side by side with a trick
  // each, the camera with them, from behind them at the lip round their side to ahead of them and
  // under them as they come down.
  async air(take) {
    await take.scenery('grassland', 'night');
    const road = alongRoad(ROADS[13]);
    const race = await grid(take, [road, road], 44, {
      ahead: 11,
      count: 6,
      lanes: [-1.5, 1.5],
      gap: 3,
      weave: 0,
      lead: 2.5,
    });
    const [w, k] = [race.waluigi.id, race.krabs.id];
    const crest = road.middle.reduce((best, m, i) => (m.y > road.middle[best].y ? i : best), 0);
    const facing = road.middle[crest].yaw;
    await take.camera({ from: lift(road.middle[crest + 20], 5), at: lift(road.middle[crest], 3), fov: 60, ...sky });
    await take.settle();
    await race.runUp(2.3);
    const at = reel();
    let flying = false;
    await roll(
      take,
      'air',
      2.6,
      async (t) => {
        const [a, b] = await race.drive(t, { drift: false });
        for (const [n, kart] of [a, b].entries()) {
          if (!kart.grounded && !kart.trick && road.nearest(kart.pos) > crest - 4)
            await (n ? race.krabs : race.waluigi).tap({ actions: ['drift'] });
        }
        flying = !a.grounded && !b.grounded && road.nearest(a.pos) > crest - 2;
        const u = ease(at() / 3.4);
        const round = u * 2.5; // from behind them round Krabs' side to ahead
        await take.camera({
          follow: w,
          facing,
          back: 9.5 * Math.cos(round),
          right: 1.5 + 9.5 * Math.sin(round),
          up: 0.8 - 2.2 * Math.sin(u * Math.PI),
          at: { between: [w, k], up: -0.3 },
          fov: 62,
          ...sky,
        });
      },
      () => (flying ? 0.35 : 1),
    );
  },

  // Tundra dusk, the island at the world's end, nothing on it but the two, looking west off the
  // edge of everything. The camera goes back from them along the road and closes its lens as it
  // goes, so they stay as they are at the foot of the frame while Colgera comes up out of the
  // ground before them and fills it, and then it holds.
  async goliath(take) {
    await dusk(take, 'tundra');
    const yaw = -Math.PI / 2;
    const spot = floor(-872, 0);
    const lair = ahead(spot, yaw, 24);
    const waluigi = await cast(take, 'waluigi', ahead(spot, yaw, -1, -0.8), yaw);
    const krabs = await cast(take, 'krabs', ahead(spot, yaw, 1, 1.1), yaw);
    // Cast in no look of its own: a look an actor is cast in is its for good.
    const wyrm = await take.cast('colgera', { color: '#9fd8ff' }, lair, yaw + Math.PI);
    await wyrm.hold({ yaw: yaw + Math.PI, pitch: -1.5, my: 0 });
    const ACROSS = 24; // metres of the world the frame is tall where the two stand, however far back
    const behind = (s: number) => {
      const back = 9 + ease(s / 3.6) * 66;
      const fov = (2 * Math.atan(ACROSS / 2 / back) * 180) / Math.PI;
      // Looking over their heads, so they stand at the foot of the frame.
      return { from: lift(ahead(spot, yaw, -back, 0), 0.5), at: lift(spot, ACROSS * 0.4), fov, sight: 1200 };
    };
    await take.camera(behind(0));
    await take.settle();
    await dusk(take, 'tundra');
    const at = reel();
    await roll(
      take,
      'goliath',
      4.6,
      async (t) => {
        await take.camera(behind(at()));
        if (hits(t, 0.2)) await wyrm.say('/colgera');
        const dragon = await wyrm.where();
        const head = t < 0.5 ? lift(lair, 2) : dragon.pos;
        for (const a of [waluigi, krabs]) await a.hold(aim(await a.where(), head));
        // Up, it turns on them and roars.
        if (t > 3.6) await wyrm.hold({ ...aim(dragon, lift(spot, 1)), my: 0 });
        if (hits(t, 3.7)) await wyrm.tap({ actions: ['roar-1'] });
      },
      (t) => (t < 3.4 ? 1 : 0.5),
    );
  },

  // The same island and dusk, Colgera come right over the two with its head down at them: from
  // the ground behind them, looking up past them at it, the camera sinking back slowly.
  async standoff(take) {
    await dusk(take, 'tundra');
    const yaw = -Math.PI / 2;
    const spot = floor(-872, 0);
    const lair = ahead(spot, yaw, 21);
    const waluigi = await cast(take, 'waluigi', ahead(spot, yaw, -1, -0.8), yaw);
    const krabs = await cast(take, 'krabs', ahead(spot, yaw, 1, 1.1), yaw);
    const wyrm = await take.cast('colgera', { color: '#9fd8ff' }, lair, yaw + Math.PI);
    await wyrm.hold({ yaw: yaw + Math.PI, pitch: -1.5, my: 0 });
    const low = (back: number) => lift(ahead(spot, yaw, -back, 0.3), 0.25);
    await take.camera({ from: low(4.2), at: lift(ahead(spot, yaw, 8), 7), fov: 72, sight: 1200 });
    await take.settle();
    await wyrm.say('/colgera');
    // Up out of the ground, over and down out of its climb, and in low at them until it's all but
    // on top of them, where it stops with its head turned on them.
    const perch = lift(ahead(spot, yaw, 6), 7);
    let there = false;
    const act = async (t: number) => {
      const dragon = await wyrm.where();
      const off = Math.hypot(dragon.pos.x - spot.x, dragon.pos.z - spot.z);
      there ||= t > 7.5 && off < 11 && dragon.pos.y - spot.y < 14;
      const coming = t > 7.5 && !there;
      await wyrm.hold({ ...aim(dragon, coming ? perch : lift(spot, 1.5)), my: coming ? 0.6 : 0 });
      for (const a of [waluigi, krabs]) await a.hold(aim(await a.where(), dragon.pos));
      return dragon;
    };
    let dragon = await act(0);
    let t = 0;
    for (; t < 30 && !there; t += 1 / 30) {
      dragon = await act(t);
      await take.step(1000 / 30);
    }
    for (let k = 0; k < 30; k++, t += 1 / 30) {
      dragon = await act(t);
      await take.step(1000 / 30);
    }
    console.log('standoff: its head', dragon.pos, 'after', t, 'the two at', spot);
    await dusk(take, 'tundra');
    const at = reel();
    await roll(
      take,
      'standoff',
      1.3,
      async (s) => {
        dragon = await act(t + s);
        if (hits(s, 0.1)) await wyrm.tap({ actions: ['roar-1'] });
        const u = ease(at() / 3.6);
        await take.camera({
          from: low(4.2 + u * 2.2),
          at: { x: mixed(spot.x, dragon.pos.x, 0.6), y: mixed(spot.y, dragon.pos.y, 0.5), z: spot.z },
          fov: 72 + u * 8,
          sight: 1200,
        });
      },
      0.35,
    );
  },
};

export default async function duo(take: Take): Promise<void> {
  for (const [name, scene] of Object.entries(SCENES)) {
    if (SHOTS && !SHOTS.includes(name)) continue;
    fired.clear();
    beats.clear();
    await scene(take);
    await take.open();
  }
}
