// The rolls of an upright edit of Waluigi and Mr. Krabs as a duo, cut to music outside the film:
// a camera going round the two of them in one place after another, their eyes, a fight in the
// desert, a race at night, a duel Krabs ends from a roof, and Colgera rising over the two of them
// in a tundra dusk. Each shot is staged afresh in a world of its own. An action shot is filmed
// many frames to the second of the world (`DENSE`), so the edit can run it slow with a frame for
// every one of its own, or fast with several of them blurred into each.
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

// Frames filmed to a second of the world in an action shot: `DENSE=60` for a quick look at one.
const DENSE = Number(process.env.DENSE ?? 240);
const roll = (take: Take, name: string, seconds: number, frame: (t: number) => Promise<void>, dense = DENSE) =>
  take.roll(name, seconds, frame, { speed: 30 / dense });
// Whether a shot's frame is the first of a tick of the world: actors are told what to do once a
// tick, however many frames are filmed in it.
const ticks = () => {
  let last = -1;
  return (t: number) => {
    const tick = Math.floor(t * 30 + 1e-6);
    if (tick === last) return false;
    last = tick;
    return true;
  };
};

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

// The standard body in each colour it comes in: a crowd's rank and file.
const RANK = ['#fff176', '#81c784', '#64b5f6', '#f06292', '#e57373', '#ffb74d', '#a1887f', '#ba68c8', '#f5f5f5'];
// Everyone who races behind the two.
const PACK = [
  'red-yoshi', 'spongebob', 'sulley', 'peach', 'blue-yoshi', 'yoshi', 'elizabeth', 'sandy', 'yellow-yoshi',
  'luigi', 'mike', 'patrick', 'pink-yoshi', 'daisy', 'sahur', 'squidward', 'black-yoshi', 'mario', 'puff',
  'light-blue-yoshi', 'larry', 'white-yoshi', 'plankton', 'gary', 'orange-yoshi',
]; // prettier-ignore
// The ones in a crowd with a look of their own, each once.
const FACES = ['spongebob', 'patrick', 'squidward', 'sandy', 'sulley', 'mike', 'larry'];

const SCENES: Record<string, Shot> = {
  // Back to back, unarmed: the quiet camaraderie image between the two eye strips.
  async face(take) {
    const { centre } = await night(take, 0.72, true);
    const cam = (t: number) => ({
      ...round(centre, -Math.PI / 2 - 0.22 + t * 0.16, 7.8 - t * 0.25, 0.35, 1.55, 54),
      ...sky,
    });
    await take.camera(cam(0));
    await take.settle();
    await roll(take, 'face', 2.4, async (t) => take.camera(cam(t)), 120);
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
      await roll(take, name, 0.9, async (t) => take.camera(cam(t)), 150);
    }
    await take.size(width, height);
  },

  // Back to back and armed, held wide and low against a luminous sky.
  async back(take) {
    const { waluigi, krabs, centre } = await night(take, 0.75, true);
    await waluigi.say('/sniper');
    await krabs.say('/flamethrower');
    await waluigi.hold({ yaw: 0, pitch: 0.02 });
    await krabs.hold({ yaw: Math.PI, pitch: 0.02 });
    await dusk(take, 'grassland', 0.12);
    const cam = (t: number) => ({
      ...round(centre, -Math.PI / 2 + 0.18 - t * 0.13, 9.2 - t * 0.35, 0.15, 1.65, 58),
      ...sky,
    });
    await take.camera(cam(0));
    await take.settle();
    await roll(take, 'back', 2.6, async (t) => take.camera(cam(t)), 120);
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
    let top = 0;
    let up = 0;
    const cam = (t: number) => ({
      ...round(mid, out + 1.7 - t * 0.75, 20 - 10.5 * ease(t / 2.6), 10 - 7.6 * ease(t / 2.6), 1.3, 62),
      sight: 600,
    });
    await take.camera(cam(0));
    await take.settle();
    const tick = ticks();
    await roll(take, 'brawl', 3.5, async (t) => {
      await take.camera(cam(t));
      if (!tick(t)) return;
      const w = await waluigi.where();
      up = w.pos.y - EYE_HEIGHT - mid.y;
      await krabs.hold({ yaw: toKrabs + Math.sin(t * 2.6) * 1.5, pitch: 0.05, actions: ['shoot'] });
      for (const actor of opps) {
        const o = await actor.where();
        if (!o.dead) await actor.hold({ ...aim(o, lift(feet(w), 1.5)), my: 0 });
      }
      if (state === 'stand') {
        // Shooting into the crowd until it's time to go up.
        const m = await opps[7 + (Math.floor(t / 0.3) % 9)].where();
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
      } else if (state === 'down' && up < 0.05) state = 'landed';
    });
  },

  // The circuit's chicanes on their causeway: the whole cast racing, the two at its head side by
  // side, through eight different skies. Wide cameras read the track and pack first: trackside as
  // they come by, high after them, with each lead driver, head on, straight down and out in front.
  async race(take) {
    const sceneries: readonly [DayId, 'night' | 'day' | 'dusk' | 'dawn'][] = [
      ['grassland', 'night'],
      ['desert', 'dawn'],
      ['tundra', 'day'],
      ['grassland', 'dusk'],
      ['desert', 'day'],
      ['tundra', 'night'],
      ['grassland', 'day'],
      ['desert', 'dusk'],
    ];
    const scenery = async (n: number) => {
      const [day, at] = sceneries[n];
      if (at === 'dusk') await dusk(take, day);
      else if (at === 'dawn') await dawn(take, day);
      else await take.scenery(day, at);
    };
    await scenery(0);
    const { middle, nearest } = alongRoad(ROADS[2]);
    const HEAD = 152; // metres down the road the two start
    const LEAD = 2.5; // metres Waluigi is ahead of Krabs
    const LANES = [-4.5, 1.5, -1.5, 4.5];
    const down = (metres: number) => middle[Math.max(0, Math.min(middle.length - 1, Math.round(metres)))];
    const racers: { actor: Actor; across: number; drifting: boolean }[] = [];
    for (const [n, look] of ['waluigi', 'krabs', ...PACK].entries()) {
      const at = n < 2 ? HEAD - n * LEAD : HEAD - 4 - (n - 2) * 1.6;
      const across = n < 2 ? (n ? -1.4 : 1.4) : LANES[n % 4] + Math.sin(n * 2.3) * 0.8;
      const spot = down(at);
      const actor = await castAs(take, look, ahead(spot, spot.yaw, -7, across), spot.yaw);
      await actor.board();
      racers.push({ actor, across, drifting: false });
    }
    const [w, k] = [racers[0].actor.id, racers[1].actor.id];
    const both = { between: [w, k] as [string, string], up: -0.4 };
    const sulley = racers[4].actor.id;
    // Each steers for a spot down the road in its lane. The field is staggered into six depths
    // rather than collapsed into one repeated wall, so each cut can pick a different rival cluster.
    let pair = HEAD;
    const drive = async (t: number) => {
      const karts = await Promise.all(racers.map(async (r) => (await r.actor.kart())!));
      const [a, b] = [nearest(karts[0].pos), nearest(karts[1].pos)];
      pair = (a + b) / 2;
      for (const [n, kart] of karts.entries()) {
        const racer = racers[n];
        const here = nearest(kart.pos);
        const to = down(here + 14);
        const spot = ahead(to, to.yaw, 0, racer.across);
        const way = turn(Math.atan2(spot.x - kart.pos.x, spot.z - kart.pos.z) - kart.yaw);
        const bend = Math.abs(turn(down(here + 20).yaw - down(here).yaw));
        racer.drifting = n % 3 !== 2 && bend > (racer.drifting ? 0.12 : 0.3);
        const trail = 3.5 + ((n - 2) % 6) * 2;
        const ahead2 = n < 2 ? (n ? b - a : a - b) - (n ? -LEAD : LEAD) : here - (pair - trail);
        const gas = n < 2 ? (ahead2 > 0.8 ? 0.35 : 1) : ahead2 > 0 ? 0 : (t * 1.7 + n * 0.37) % 1 < 0.85 ? 1 : 0;
        await racer.actor.hold({
          my: gas,
          mx: Math.max(-1, Math.min(1, way * 3)),
          actions: racer.drifting ? ['drift'] : [],
        });
      }
    };
    const sight = 900;
    await take.camera({
      from: lift(ahead(down(HEAD + 30), down(HEAD + 30).yaw, 0, 11), 1.2),
      at: down(HEAD),
      fov: 30,
      sight,
    });
    await take.settle();
    for (let t = -1.5; t < 0; t += 1 / 30) {
      await drive(t);
      await take.step(1000 / 30);
    }
    // The seconds of the world each camera takes over at.
    const CUTS = [0, 1.15, 2.35, 3.55, 4.8, 6, 7.2];
    let shot = -1;
    let post: Vec3 = middle[HEAD];
    let facing = down(HEAD).yaw;
    const tick = ticks();
    await roll(take, 'race', 8.1, async (t) => {
      if (tick(t)) await drive(t);
      facing += turn(down(pair).yaw - facing) * 0.02;
      const now = CUTS.filter((at) => at <= t).length - 1;
      if (now !== shot) {
        shot = now;
        await scenery(shot);
        const there = (metres: number) => down(pair + metres);
        if (shot === 0) post = lift(ahead(there(24), there(24).yaw, 0, 20), 4.5);
        if (shot === 4) post = lift(ahead(there(5), there(5).yaw, 0, -3), 31);
        facing = down(pair).yaw;
      }
      const s = t - CUTS[shot];
      const cameras: Parameters<Take['camera']>[0][] = [
        // Full-field track geometry.
        { from: post, at: both, fov: 58 },
        // A close front-three-quarter lead chase: the duo owns the frame while Sandy's side of the
        // staggered field trails away behind them, never crossing over either hero.
        { follow: w, facing, back: -7 - s * 0.4, up: 3, right: -9 + s, at: both, fov: 62 },
        // A clean hero insert: full karts and track, without cramming in the field.
        { follow: w, facing, back: 10 + s * 0.5, up: 2.5, right: 7 - s * 2, at: both, fov: 56 },
        // Opposite-side action drift, with Sulley occupying a different near plane.
        { follow: sulley, facing, back: 6.5 + s * 0.5, up: 2.1, right: 6 - s * 1.2, at: both, fov: 66 },
        // One overhead diagram makes the road and all six field depths legible.
        { from: post, at: both, fov: 72 },
        // Head-on duo finish, with the separated chase field receding behind them.
        { follow: w, facing, back: -14 - s * 1.2, up: 4.2, right: -2 + s * 1.5, at: both, fov: 60 },
      ];
      await take.camera({ ...cameras[shot]!, sight });
    });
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
      lead: 0,
    });
    const [w, k] = [race.waluigi.id, race.krabs.id];
    const crest = road.middle.reduce((best, m, i) => (m.y > road.middle[best].y ? i : best), 0);
    const facing = road.middle[crest].yaw;
    await take.camera({ from: lift(road.middle[crest + 20], 5), at: lift(road.middle[crest], 3), fov: 60, ...sky });
    await take.settle();
    await race.runUp(2.6);
    const tick = ticks();
    let flown = false;
    await roll(take, 'air', 2.4, async (t) => {
      if (tick(t)) {
        const [a, b] = await race.drive(t, { drift: false });
        for (const [n, kart] of [a, b].entries()) {
          if (!kart.grounded && !kart.trick && road.nearest(kart.pos) > crest - 4)
            await (n ? race.krabs : race.waluigi).tap({ actions: ['drift'] });
        }
        if (!flown && !a.grounded && road.nearest(a.pos) > crest - 2) {
          flown = true;
          console.log('air: off the lip at', t.toFixed(2));
        }
      }
      const u = ease(t / 2.4);
      const round = u * 2.9; // from behind them round Waluigi's side to under their noses
      await take.camera({
        follow: w,
        facing,
        back: 8.5 * Math.cos(round),
        right: 1.5 - 8.5 * Math.sin(round),
        up: 0.6 - 2.4 * ease(u * 1.2),
        at: { between: [w, k], up: -0.2 },
        fov: 62,
        ...sky,
      });
    });
  },

  // A low, side-tracking Waluigi hero beat. At a run his jump resolves as the long, horizontal
  // leap from the older war footage; the camera crosses his flight instead of dropping frames.
  async leap(take) {
    await take.scenery('grassland', 'day');
    const way = -Math.PI / 2;
    // The remote grassland road gives the leap its own clean horizon and sky, without borrowing
    // either the desert duel language or the snow reserved for the Colgera confrontation.
    const start = floor(-856, 0);
    const waluigi = await cast(take, 'waluigi', start, way);
    const target = { actor: waluigi.id, up: -0.45 };
    const camera = (t: number) => {
      const u = ease(t / 1.6);
      return {
        follow: waluigi.id,
        facing: way,
        // Hold his profile while sliding from just behind to just ahead: the world moves hard
        // behind him, but the whole long-jump silhouette remains clean and continuous.
        back: 3 - u * 6,
        right: -8 + Math.sin(u * Math.PI) * 0.7,
        up: 0.2 + u * 0.55,
        at: target,
        fov: 48,
        sight: 700,
      };
    };
    await take.camera(camera(0));
    await take.settle();
    for (let t = 0; t < 0.45; t += 1 / 30) {
      await waluigi.hold({ yaw: way, my: 1, actions: ['run'] });
      await take.step(1000 / 30);
    }
    const tick = ticks();
    await roll(take, 'leap', 1.6, async (t) => {
      if (tick(t)) {
        await waluigi.hold({ yaw: way, my: 1, actions: ['run'] });
        if (hits(t, 0.12)) await waluigi.jump();
      }
      await take.camera(camera(t));
    });
  },

  // Desert dusk, before the Krusty Krab: Waluigi and Luigi stood off on the ground, guns on each
  // other, Krabs small on the roof behind them with a rifle. The camera goes once round the two,
  // flies up to Krabs, goes down his scope and sees Luigi shot, and then each of the two's face.
  async duel(take) {
    // Grassland keeps the same warm sunset without the desert's tumblers crossing the duel.
    await dusk(take, 'grassland', 0.2);
    const mid = floor(-52, 0);
    const waluigi = await cast(take, 'waluigi', ahead(mid, 0, -1.8), 0);
    const luigi = await cast(take, 'luigi', ahead(mid, 0, 1.8), Math.PI);
    const krabs = await cast(take, 'krabs', on(-100, -3), mid);
    await waluigi.say('/gun');
    await luigi.say('/gun');
    await krabs.say('/sniper');
    await luigi.hearts(1);
    const sight = 700;
    let scoped = false;
    // Where Luigi's eyes last were alive: Waluigi's gun stays on him as he goes down.
    let mark: Vec3 | undefined;
    const pose = async () => {
      const [a, b, c] = [await waluigi.where(), await luigi.where(), await krabs.where()];
      if (!b.dead) {
        mark = eyeOf(b);
        await luigi.hold({ ...aim(b, eyeOf(a)), mx: 0, my: 0 });
      }
      await waluigi.hold({ ...aim(a, mark ?? eyeOf(b)), mx: 0, my: 0 });
      await krabs.hold({ ...aim(c, lift(feet(b), 1.75)), actions: scoped ? ['scope'] : [] });
    };
    // Round the two from the side away from the roof, low, so the roof is behind them as it begins.
    const about = (turned: number) => lift(ahead(mid, Math.PI / 2 + turned, 7.5), 0.6);
    const chest = lift(mid, 1.35);
    await take.camera({ from: about(0), at: chest, fov: 55, sight });
    await take.settle();
    await dusk(take, 'grassland', 0.2);
    const part = async (name: string, seconds: number, frame: (t: number) => Promise<void>, dense = DENSE) => {
      const tick = ticks();
      await roll(
        take,
        name,
        seconds,
        async (t) => {
          if (tick(t)) await pose();
          await frame(t);
        },
        dense,
      );
    };
    await part(
      'duel-orbit',
      3,
      async (t) => take.camera({ from: about((t / 3) * 2 * Math.PI * 1.15), at: chest, fov: 55, sight }),
      120,
    );
    // From where the round began, up and in to Krabs' eyes.
    const eye = eyeOf(await krabs.where());
    const close = lift(ahead(eye, yawTo(eye, mid), 2.6), -0.25);
    await part('duel-zoom', 1.5, async (t) => {
      const u = ease(t / 1.5);
      await take.camera({
        from: mix(about(0), close, u),
        at: mix(chest, lift(eye, -0.3), ease(u * 1.6)),
        fov: 55 - 17 * u,
        sight,
      });
    });
    // Down the scope, settling on Luigi, and the shot.
    scoped = true;
    await take.scope(true);
    const barrel = lift(ahead(eye, yawTo(eye, mid), 1.4), 0.45);
    await part('duel-scope', 0.95, async (t) => {
      const b = eyeOf(await luigi.where());
      const sway = (1 - ease(t / 0.6)) * 1.5;
      await take.camera({ from: barrel, at: lift(ahead(b, 0, 0, sway * 0.7), sway * 0.5 - 0.3), fov: 6, sight });
      if (hits(t, 0.75)) await krabs.tap({ actions: ['shoot'] });
    });
    scoped = false;
    await take.scope(false);
    // Luigi going down, from the ground where the round began, the roof behind the two.
    await part('duel-fall', 3.2, async (t) => {
      await take.camera({
        from: lift(ahead(mid, Math.PI / 2 + 0.12 - t * 0.05, 10.6 - t * 0.5), 0.3),
        at: { between: [waluigi.id, luigi.id], up: 0.9 },
        fov: 50,
        sight,
      });
    });
    // Their full upper-body reactions, broad enough to share a manga split without losing the pose.
    for (const [name, actor, under, side] of [
      ['duel-waluigi', waluigi, -0.15, -0.7],
      ['duel-krabs', krabs, -0.3, 0.5],
    ] as const) {
      const face = lift(eyeOf(await actor.where()), under);
      const way = (await actor.where()).facing;
      await part(
        name,
        0.6,
        async (t) =>
          take.camera({
            from: lift(ahead(face, way + side * (1 - t * 0.25), 4.8 - t * 0.35), -0.12),
            at: lift(face, -0.38),
            fov: 40,
            sight,
          }),
        120,
      );
    }
  },

  // Tundra dusk, the island at the world's end, nothing on it but the two, looking west off the
  // edge of everything. From the road at their feet, a wide lens makes their stance loom in the
  // foreground while the whole of Colgera comes up out of the ground far beyond them.
  async goliath(take) {
    await dusk(take, 'tundra');
    const yaw = -Math.PI / 2;
    const spot = floor(-872, 0);
    const lair = ahead(spot, yaw, 24);
    const waluigi = await cast(take, 'waluigi', ahead(spot, yaw, -0.3, -0.9), yaw);
    const krabs = await cast(take, 'krabs', ahead(spot, yaw, 1.4, 1.5), yaw);
    // Cast in no look of its own: a look an actor is cast in is its for good.
    const wyrm = await take.cast('colgera', { color: '#9fd8ff' }, lair, yaw + Math.PI);
    await wyrm.hold({ yaw: yaw + Math.PI, pitch: -1.5, my: 0 });
    const cinematic = (t: number) => {
      const u = ease(t / 4.3);
      // On the road at their feet: the wide lens makes their stance immense in the foreground,
      // while the full dragon still rises beyond them across the sky.
      return {
        from: lift(ahead(spot, yaw, -2.4 - u * 0.8, -0.15 + u * 0.5), 0.14 + u * 0.18),
        at: lift(ahead(spot, yaw, 18), 11 + u * 3),
        fov: 80 - u * 6,
        sight: 1200,
      };
    };
    await take.camera(cinematic(0));
    await take.settle();
    await dusk(take, 'tundra');
    const tick = ticks();
    await roll(
      take,
      'goliath',
      4.3,
      async (t) => {
        await take.camera(cinematic(t));
        if (!tick(t)) return;
        if (hits(t, 0.2)) await wyrm.say('/colgera');
        const dragon = await wyrm.where();
        const head = t < 0.5 ? lift(lair, 2) : dragon.pos;
        for (const a of [waluigi, krabs]) await a.hold(aim(await a.where(), head));
        // Up, it turns on them and roars.
        if (t > 3.6) await wyrm.hold({ ...aim(dragon, lift(spot, 1)), my: 0 });
        if (hits(t, 3.7)) await wyrm.tap({ actions: ['roar-1'] });
      },
      120,
    );
    // Unarmed bodies only turn physically while stepping: lock both heroes onto Colgera before
    // the reaction rush and final orbit instead of leaving Krabs in his last stale pose.
    let dragon = await wyrm.where();
    await waluigi.face(dragon.pos);
    await krabs.face(dragon.pos);
    // From beside its head, the pair are specks across the road; then the camera flies all the way
    // down to their faces for the answer to the monster's challenge.
    dragon = await wyrm.where();
    const [wa, ka] = [eyeOf(await waluigi.where()), eyeOf(await krabs.where())];
    const faces = lift(mix(wa, ka, 0.5), -0.15);
    await roll(
      take,
      'goliath-rush',
      2,
      async (t) => {
        dragon = await wyrm.where();
        if (every('goliath-rush-facing', t, 1 / 30)) {
          for (const a of [waluigi, krabs]) await a.hold({ ...aim(await a.where(), dragon.pos), my: 0 });
        }
        const u = ease(t / 2);
        const far = lift(ahead(dragon.pos, yaw + Math.PI, 4, 6), 4);
        const near = lift(ahead(faces, yaw, 3.4), -0.3);
        await take.camera({
          from: mix(far, near, u),
          at: faces,
          fov: 58 - u * 22,
          sight: 1200,
        });
      },
      120,
    );
    // One impossible 360 round the whole confrontation while the world changes under it. Far
    // enough out to keep both of the pair and the whole dragon, it follows a gently breathing
    // closed curve around the ground between them rather than a perfect circle around either.
    const finales: readonly [DayId, 'night' | 'day' | 'dusk' | 'dawn'][] = [
      ['tundra', 'night'],
      ['desert', 'dawn'],
      ['tundra', 'dusk'],
      ['grassland', 'day'],
      ['tundra', 'dusk'],
    ];
    let finalScene = -1;
    const orbitCentre = ahead(spot, yaw, 12);
    await roll(
      take,
      'goliath-orbit',
      3.2,
      async (t) => {
        const turning = Math.min(t, 2.4);
        const scene = Math.min(finales.length - 1, Math.floor((turning / 2.4) * finales.length));
        if (scene !== finalScene) {
          finalScene = scene;
          const [day, at] = finales[scene];
          if (at === 'dusk') await dusk(take, day);
          else if (at === 'dawn') await dawn(take, day);
          else await take.scenery(day, at);
        }
        dragon = await wyrm.where();
        if (every('goliath-orbit-facing', t, 1 / 30)) {
          for (const a of [waluigi, krabs]) await a.hold({ ...aim(await a.where(), dragon.pos), my: 0 });
        }
        const angle = yaw + Math.PI + (turning / 2.4) * Math.PI * 2;
        const radius = 30 + Math.sin(angle * 2) * 3;
        await take.camera({
          from: lift(ahead(orbitCentre, angle, radius), 4 + Math.sin(angle) * 1.5),
          at: mix(faces, dragon.pos, 0.35),
          fov: 80,
          sight: 1200,
        });
      },
      120,
    );
  },

  // The same island and dusk, Colgera come right over the two with its head down at them. First
  // from over their faces, turned up to it, down and round behind them to the ground (`turn`),
  // then from there looking up past them at it, and finally from beside its head down at the pair.
  async standoff(take) {
    await dusk(take, 'tundra');
    const yaw = -Math.PI / 2;
    const spot = floor(-872, 0);
    const lair = ahead(spot, yaw, 21);
    const waluigi = await cast(take, 'waluigi', ahead(spot, yaw, -0.3, -0.9), yaw);
    const krabs = await cast(take, 'krabs', ahead(spot, yaw, 1.4, 1.5), yaw);
    const wyrm = await take.cast('colgera', { color: '#9fd8ff' }, lair, yaw + Math.PI);
    await wyrm.hold({ yaw: yaw + Math.PI, pitch: -1.5, my: 0 });
    const low = (back: number, round = 0) => lift(ahead(spot, yaw + round, -back, 0.3), 0.15);
    await take.camera({ from: low(3.2), at: lift(ahead(spot, yaw, 8), 7), fov: 78, sight: 1200 });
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
    await dusk(take, 'tundra');
    const over = (d: typeof dragon): Vec3 => ({
      x: mixed(spot.x, d.pos.x, 0.6),
      y: mixed(spot.y, d.pos.y, 0.5),
      z: spot.z,
    });
    const [a, b] = [eyeOf(await waluigi.where()), eyeOf(await krabs.where())];
    const faces = lift(mix(a, b, 0.5), -0.15);
    // The way from Krabs back to Waluigi: from out along it, the one stands in front of the other.
    const stacked = yawTo(b, a);
    const tick = ticks();
    await roll(take, 'turn', 2.2, async (s) => {
      if (tick(s)) dragon = await act(t + s);
      const u = ease(s / 2.2);
      await take.camera({
        from: lift(ahead(spot, stacked + turn(yaw - 0.2 - stacked) * u, -(5.2 - 2 * u), 0.3 * u), 2.3 - 2.15 * u),
        at: mix(faces, over(dragon), u * u),
        fov: 34 + 44 * u,
        sight: 1200,
      });
    });
    t += 2.2;
    const tock = ticks();
    await roll(take, 'standoff', 1.8, async (s) => {
      if (tock(s)) dragon = await act(t + s);
      if (hits(s, 0.1)) await wyrm.tap({ actions: ['roar-1'] });
      const u = ease(s / 1.8);
      await take.camera({
        from: low(3.2 + u * 1.8, -0.18 + u * 0.36),
        at: over(dragon),
        fov: 78 + u * 4,
        sight: 1200,
      });
    });
    t += 1.8;
    const finalTick = ticks();
    await roll(
      take,
      'colgera-pov',
      1.8,
      async (s) => {
        if (finalTick(s)) dragon = await act(t + s);
        if (hits(s, 0.75)) await wyrm.tap({ actions: ['roar-1'] });
        const u = ease(s / 1.8);
        const toward = yawTo(dragon.pos, spot);
        // Just behind and off Colgera's head, looking down at the pair on the road.
        await take.camera({
          from: lift(ahead(dragon.pos, toward, -8 - u * 6, 14 + u * 4), 6 + u * 4),
          at: lift(spot, 1.3),
          fov: 54 + u * 6,
          sight: 1200,
        });
      },
      120,
    );
  },
};

// The camera going once round the two, stood side by side, in each of six places: one way of
// standing and one way round, so an edit can cut from place to place with the turn carrying on.
const PLACES: [day: DayId, at: 'night' | 'day' | 'dusk' | 'dawn', x: number, z: number][] = [
  ['grassland', 'night', -6, -40],
  ['desert', 'day', -470, -390],
  ['tundra', 'day', -6, -40],
  ['grassland', 'dusk', -150, -410],
  ['desert', 'dawn', -70, -2],
  ['tundra', 'night', -150, -270],
];
for (const [n, [day, at, x, z]] of PLACES.entries()) {
  SCENES[`orbit-${n + 1}`] = async (take) => {
    const light = () => (at === 'dusk' ? dusk(take, day) : at === 'dawn' ? dawn(take, day) : take.scenery(day, at));
    await light();
    const spot = floor(x, z);
    const waluigi = await cast(take, 'waluigi', ahead(spot, 0, 0, -0.8), 0.25);
    const krabs = await cast(take, 'krabs', ahead(spot, 0, 0, 0.9), -0.25);
    await waluigi.hold({ yaw: 0.25, pitch: 0 });
    await krabs.hold({ yaw: -0.25, pitch: 0 });
    // Each place has its own stretch of the round, a little over what the next begins at.
    const from = n * 0.586;
    const cam = (t: number) => ({
      ...round(spot, ((from + t) / 3) * 2 * Math.PI * 1.2, 9.5, 3.3, 1.6, 58),
      sight: 900,
    });
    await take.camera(cam(0));
    await take.settle();
    await light();
    await roll(take, `orbit-${n + 1}`, 0.8, async (t) => take.camera(cam(t)), 120);
  };
}

export default async function duo(take: Take): Promise<void> {
  for (const [name, scene] of Object.entries(SCENES)) {
    if (SHOTS && !SHOTS.includes(name)) continue;
    fired.clear();
    beats.clear();
    await scene(take);
    await take.open();
  }
}
