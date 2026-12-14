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
// turn about on the two roads. The pack lifts off the gas now and then, so the two pull away, and
// each of its karts wanders `weave` metres about its lane.
async function grid(
  take: Take,
  roads: [ReturnType<typeof alongRoad>, ReturnType<typeof alongRoad>],
  metres: number,
  { ahead: clear = 8, count = 16, lanes = [-3, 3], gap = 2.4, weave = 1.2 } = {},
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
  const two = await karts(take, roads, metres, { lanes, gap: 0 });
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

const SCENES: Record<string, Shot> = {
  // Night, the roof of Tung Tung Tower: the two at its edge looking out over the world, the
  // camera coming in on them from far out and high over it, down to their shoulders.
  async lookout(take) {
    await take.scenery('grassland', 'night');
    const yaw = -Math.PI / 2; // west, over the main disc and the roads beyond
    const edge = on(101, 0);
    const waluigi = await cast(take, 'waluigi', ahead(edge, yaw, 0, -1), yaw);
    const krabs = await cast(take, 'krabs', ahead(edge, yaw, 0, 1), yaw);
    for (const a of [waluigi, krabs]) await a.hold({ yaw, pitch: 0.12 });
    console.log('lookout: the roof at', edge.y);
    const cam = (t: number) => {
      const k = ease(t / 4.4);
      const round = 1.9 * (1 - k); // from out over the world's east, round to behind them
      return {
        from: lift(ahead(edge, yaw + round, -(6.5 + 150 * (1 - k) ** 1.6), 0.9 * k), 3.2 + 55 * (1 - k) ** 1.3),
        at: lift(ahead(edge, yaw, 2 + k * 60), 1.6 - k * 4),
        fov: 74 - k * 16,
        sight: 900,
      };
    };
    await take.camera(cam(0));
    await take.settle();
    await roll(take, 'lookout', 5, async (t) => take.camera(cam(t)), 0.9);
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

  // Desert, in front of the Krusty Krab: the two in the middle of a crowd. The camera comes down
  // on them out of the sky in a spiral; Waluigi backflips out of the ring round him and pounds it
  // flat while Krabs burns the ones beyond, and the camera goes round low and pulls away.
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
    const opps: { actor: Actor }[] = [];
    const rings = [
      { radius: 3.3, count: 7, hearts: 2, gap: 1.3 },
      { radius: 7.4, count: 9, hearts: 1, gap: 0.9 },
      { radius: 10.6, count: 11, hearts: 1, gap: 0 },
    ];
    for (const [r, ring] of rings.entries()) {
      for (let k = 0; k < ring.count; k++) {
        const angle = toKrabs + ring.gap / 2 + ((k + 0.5) / ring.count) * (2 * Math.PI - ring.gap);
        const actor = await castAs(take, CROWD[opps.length % CROWD.length], ahead(mid, angle, ring.radius), mid);
        await actor.hearts(ring.hearts);
        if (r && k % 2) await actor.say('/gun');
        opps.push({ actor });
      }
    }
    let spin = 0;
    let state: 'stand' | 'crouch' | 'up' | 'down' | 'landed' = 'stand';
    let landed = 0;
    let top = 0;
    let up = 0;
    const cam = (t: number) => {
      const k = ease(t / 1.7);
      const away = state === 'landed' ? ease((t - landed) / 2.2) : 0;
      return {
        ...round(
          mid,
          out - 0.3 - 2.6 * (1 - k) + spin,
          34 - 19 * k + away * 8,
          28 - 24.6 * k + away * 7,
          1.2 + up * 0.6,
          62,
        ),
        sight: 600,
      };
    };
    await take.camera(cam(0));
    await take.settle();
    await roll(
      take,
      'brawl',
      5.4,
      async (t) => {
        if (state === 'landed') spin += 0.011;
        await take.camera(cam(t));
        const w = await waluigi.where();
        up = w.pos.y - EYE_HEIGHT - mid.y;
        await krabs.hold({ yaw: toKrabs + Math.sin(t * 2.6) * 1.5, pitch: 0.05, actions: ['shoot'] });
        for (const { actor } of opps) {
          const o = await actor.where();
          if (o.dead) continue;
          await actor.hold({ ...aim(o, lift(feet(w), 1.5)), my: 0 });
        }
        if (state === 'stand') {
          // Shooting into the crowd until it's time to go up.
          const mark = opps[7 + (Math.floor(t / 0.3) % 9)];
          const m = await mark.actor.where();
          await waluigi.hold({ ...aim(w, lift(feet(m), 1.3)), my: 0 });
          if (every('gun', t, 0.28)) await waluigi.tap({ actions: ['shoot'] });
          if (t > 1.25) state = 'crouch';
        } else if (state === 'crouch') {
          if (t < 1.55) await waluigi.hold({ actions: ['crouch'], my: 0 });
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
      (t) => (state === 'landed' ? (t - landed < 1.1 ? 0.25 : 0.9) : state === 'down' ? 0.7 : 1),
    );
  },

  // Desert, the plateau's wide bends, the two of them clear of the pack: a camera that comes down
  // out of the sky ahead of them onto the road, lets them by either side, turns after them and
  // stays, going up over the road as they and the pack go off into the desert.
  async swoop(take) {
    await take.scenery('desert', 'day');
    const road = alongRoad(ROADS[1]);
    const race = await grid(take, [road, road], 118, { ahead: 10, count: 18, lanes: [3, -3] });
    await take.camera({ from: lift(road.middle[190], 14), at: lift(road.middle[130], 1), fov: 60, sight: 900 });
    await take.settle();
    await race.runUp(2);
    let ref: Vec3 | null = null;
    let near = false;
    let stays: { post: Vec3; at: number } | null = null;
    const along = (i: number) => road.middle[Math.max(0, Math.min(road.middle.length - 1, Math.round(i)))];
    await roll(
      take,
      'swoop',
      6.4,
      async (t) => {
        const [a, b] = await race.drive(t);
        ref = ref ? mix(ref, middleOf(a.pos, b.pos), 0.5) : middleOf(a.pos, b.pos);
        const d = 55 - 70 * ease(t / 3.6);
        near = Math.abs(d) < 8;
        if (d < -7) stays ??= { post: along(road.nearest(ref) + d), at: t };
        const post = stays?.post ?? along(road.nearest(ref) + d);
        const up = stays ? ease((t - stays.at) / 2.6) : 0;
        const high = 17 * (1 - ease(t / 2.3)) ** 2 + 0.55 + Math.max(0, -d) * 0.16 + up * 30;
        await take.camera({ from: lift(post, high), at: lift(ref, 0.9), fov: 70 + up * 8, sight: 900 });
      },
      () => (near ? 0.35 : 1.15),
    );
  },

  // Tundra, the chicanes on their causeway: the two side by side ahead of the pack, the world all
  // but stopped while the camera goes right round them, and off again.
  async bullet(take) {
    await take.scenery('tundra', 'day');
    const road = alongRoad(ROADS[2]);
    const race = await grid(take, [road, road], 150, { ahead: 9, count: 16, lanes: [-2.3, 2.3] });
    await take.camera({ from: lift(road.middle[200], 6), at: lift(road.middle[160], 1), fov: 60, sight: 700 });
    await take.settle();
    await race.runUp(2);
    let centre: Vec3 | null = null;
    let heading = 0;
    let spin = 0;
    const still = (t: number) => t > 0.5 && t < 1.15;
    await roll(
      take,
      'bullet',
      2.6,
      async (t) => {
        const [a, b] = await race.drive(t);
        centre = centre ? mix(centre, middleOf(a.pos, b.pos), 0.5) : middleOf(a.pos, b.pos);
        heading = t ? heading + turn(a.yaw - heading) * 0.1 : a.yaw;
        if (still(t)) spin += 0.034;
        else if (t >= 1.15) spin += 0.006;
        await take.camera({
          ...round(centre, heading + 0.55 + spin, 9, 1.1 + Math.sin(spin / 2) * 2.4, 0.8, 68),
          sight: 700,
        });
      },
      (t) => (still(t) ? 0.22 : 1.1),
    );
  },

  // Grassland at dusk: the two off the kicker, tricking, and the pack after them, from the road
  // right under the flight.
  async air(take) {
    await dusk(take, 'grassland');
    const road = alongRoad(ROADS[13]);
    const race = await grid(take, [road, road], 44, { ahead: 9, count: 8, lanes: [-2.6, 2.6], gap: 3, weave: 0 });
    const crest = road.middle.reduce((best, m, i) => (m.y > road.middle[best].y ? i : best), 0);
    const spot = road.middle[Math.min(road.middle.length - 1, crest + 15)];
    const from = lift(ahead(spot, spot.yaw, 0, 0.4), 0.3);
    await take.camera({ from, at: lift(road.middle[crest], 3), fov: 82, ...sky });
    await take.settle();
    await race.runUp(0.5);
    await dusk(take, 'grassland');
    let near = false;
    let look: Vec3 | null = null;
    await roll(
      take,
      'air',
      6,
      async (t) => {
        const [a, b] = await race.drive(t, { drift: false });
        for (const [k, kart] of [a, b].entries()) {
          if (!kart.grounded && !kart.trick && road.nearest(kart.pos) > crest - 4)
            await (k ? race.krabs : race.waluigi).tap({ actions: ['drift'] });
        }
        near = road.nearest(a.pos) > crest - 8 && road.nearest(b.pos) < crest + 30;
        // On whichever of them is nearer overhead.
        const far = (p: Vec3) => Math.hypot(p.x - from.x, p.z - from.z);
        const want = far(a.pos) < far(b.pos) && road.nearest(a.pos) < crest + 18 ? a.pos : b.pos;
        look = look ? mix(look, want, 0.2) : want;
        await take.camera({ from, at: lift(look, 0.5), fov: 82, ...sky });
      },
      () => (near ? 0.3 : 1),
    );
  },

  // Night, the high road's split: the pack parting onto its two strands, one of the two at the
  // head of each, from straight above them round and down onto their tails.
  async strands(take) {
    await take.scenery('grassland', 'night');
    const [left, right] = [alongRoad(ROADS[15], [0, 1, 3]), alongRoad(ROADS[15], [0, 2, 3])];
    const race = await grid(take, [left, right], 150, { ahead: 9, count: 8, lanes: [-1.2, 1.2], gap: 2.6, weave: 0 });
    await take.camera({ from: lift(left.middle[190], 22), at: left.middle[225], fov: 66, sight: 900 });
    await take.settle();
    await race.runUp(2.4);
    let centre: Vec3 | null = null;
    let heading = 0;
    await roll(take, 'strands', 5.6, async (t) => {
      const [a, b] = await race.drive(t);
      const mid = middleOf(a.pos, b.pos);
      heading = centre ? heading + turn(a.yaw - heading) * 0.05 : a.yaw;
      centre = centre ? mix(centre, mid, 0.2) : mid;
      const k = ease(t / 5);
      const from = lift(ahead(centre, heading + (1 - k) * 2.8, -(5 + k * 7)), 24 * (1 - k) ** 1.5 + 2.4);
      await take.camera({ from, at: lift(ahead(centre, heading, -4 + k * 12), 0.5), fov: 72, sight: 900 });
    });
  },

  // Desert at dusk: Waluigi long-jumps the camera and shoots Luigi from the top of it.
  async leap(take) {
    await dusk(take, 'desert');
    const from = floor(8, 70);
    const yaw = yawTo(from, { x: 42.4, y: 0, z: 116.5 }) - 0.55; // the house off to his right
    const waluigi = await cast(take, 'waluigi', from, yaw);
    await waluigi.say('/gun');
    const luigi = await cast(take, 'luigi', ahead(from, yaw, 24), from);
    await luigi.say('/gun');
    await luigi.hearts(1);
    const krabs = await cast(take, 'krabs', ahead(from, yaw, 15, 7), yaw + 0.9);
    await krabs.say('/flamethrower');
    const mario = await cast(take, 'mario', ahead(from, yaw, 19, 12), from);
    await mario.hearts(4);
    const post = lift(ahead(from, yaw, 12.5, -2.4), 0.3);
    await take.camera({ from: post, at: lift(from, 2), fov: 72, ...sky });
    await take.settle();
    await dusk(take, 'desert');
    let air = false;
    let shot = false;
    await roll(
      take,
      'leap',
      2.6,
      async (t) => {
        const [w, l, k, m] = [await waluigi.where(), await luigi.where(), await krabs.where(), await mario.where()];
        await take.camera({ from: post, at: lift(w.pos, -0.5), fov: 72, ...sky });
        await krabs.hold({ ...aim(k, lift(feet(m), 1)), actions: ['shoot'] });
        if (!m.dead) await mario.hold({ ...aim(m, lift(feet(k), 1)), my: 0.6 });
        const up = w.pos.y - EYE_HEIGHT - from.y;
        air = up > 0.25;
        await waluigi.hold({ ...aim(w, lift(feet(l), 1.5)), my: 1, mx: 0, actions: ['run'] });
        if (hits(t, 0.45)) await waluigi.jump();
        if (!l.dead) await luigi.hold(aim(l, lift(feet(w), 1.5)));
        if (air && !shot && up > 1.1) {
          await waluigi.tap({ actions: ['shoot'] });
          shot = true;
        }
      },
      () => (air ? 0.28 : 0.8),
    );
  },

  // Desert at dusk: Krabs' kart runs Luigi down, the Krusty Krab beyond.
  async rundown(take) {
    await dusk(take, 'desert');
    const here = floor(-6, -40);
    const yaw = Math.PI / 2;
    const krabs = await cast(take, 'krabs', ahead(here, yaw, -62), yaw);
    await krabs.board();
    const luigi = await cast(take, 'luigi', here, yaw + Math.PI);
    await luigi.say('/gun');
    await luigi.hearts(1);
    const cam = { from: lift(ahead(here, yaw, 8, 3.6), 0.4), at: lift(here, 1.4), fov: 62, ...sky };
    await take.camera(cam);
    await take.settle();
    let dead = false;
    let began = false;
    await dusk(take, 'desert', 0.2);
    for (let t = 0; t < 6 && !began; t += 1 / 30) {
      const kart = (await krabs.kart())!;
      await krabs.hold({ my: 1, mx: Math.max(-1, Math.min(1, turn(yawTo(kart.pos, here) - kart.yaw) * 3)) });
      began = Math.hypot(kart.pos.x - here.x, kart.pos.z - here.z) < 22;
      await take.step(1000 / 30);
    }
    await roll(
      take,
      'rundown',
      2.2,
      async (t) => {
        const kart = (await krabs.kart())!;
        const l = await luigi.where();
        dead ||= l.dead;
        if (!dead) {
          await krabs.hold({ my: 1, mx: Math.max(-1, Math.min(1, turn(yawTo(kart.pos, feet(l)) - kart.yaw) * 3)) });
          await luigi.hold(aim(l, lift(kart.pos, 1)));
          if (hits(t, 0.2) || hits(t, 0.5)) await luigi.tap({ actions: ['shoot'] });
        } else await krabs.hold({ my: 1, mx: 0.5, actions: ['drift'] });
      },
      () => (dead ? 0.35 : 1),
    );
  },

  // Grassland at dawn: the two of them off the terrace's rim by jetpack, out over the main disc and
  // the drop past it, the camera coming round them from ahead to behind.
  async jet(take) {
    await dawn(take, 'grassland');
    const yaw = Math.PI; // south, the tower off to their left
    const rim = on(0, -25);
    const waluigi = await cast(take, 'waluigi', ahead(rim, yaw, 0, -1.3), yaw);
    const krabs = await cast(take, 'krabs', ahead(rim, yaw, 0, 1.3), yaw);
    for (const a of [waluigi, krabs]) await a.say('/jetpack');
    const height = rim.y + 7;
    const fly = async () => {
      for (const a of [waluigi, krabs]) {
        const up = feet(await a.where()).y < height;
        await a.hold({ yaw, pitch: 0, my: 1, mx: 0, actions: up ? ['run', 'thrust'] : ['run'] });
      }
    };
    const cam = async (t: number) => {
      const centre = middleOf(feet(await waluigi.where()), feet(await krabs.where()));
      const k = ease(t / 3.6);
      return { ...round(centre, yaw + 0.5 + k * 2.1, 8.5 - k * 3, 0.5 + k * 3.5, 1.4, 74), sight: 900 };
    };
    await take.camera(await cam(0));
    await take.settle();
    await dawn(take, 'grassland');
    for (let t = 0; t < 1.3; t += 1 / 30) {
      await fly();
      await take.step(1000 / 30);
    }
    await roll(
      take,
      'jet',
      3.6,
      async (t) => {
        await fly();
        await take.camera(await cam(t));
      },
      0.45,
    );
  },

  // Tundra at dusk, the roof of Tung Tung Tower, eighty metres up: Colgera comes up off the bridge
  // below, climbs the tower's whole height in front of the two of them and hangs over the roof.
  // The camera starts at their shoulders and goes out and round to a long lens far off to the
  // side, where the frame is the tower's top, the two of them on it and all of the wyrm.
  async goliath(take) {
    await dusk(take, 'tundra');
    const tower = { x: 112, y: 0, z: 0 };
    // On the bridge's floor, clear of the tower's wall and out from under the sky bridge, which
    // would stop its climb.
    const lair = on(79, -6.5, 0, 10);
    const yaw = yawTo(tower, lair); // the way the two look, out over it
    const edge = on(tower.x + Math.sin(yaw) * 12, tower.z + Math.cos(yaw) * 12);
    const waluigi = await cast(take, 'waluigi', ahead(edge, yaw, 0, -1.1), yaw);
    const krabs = await cast(take, 'krabs', ahead(edge, yaw, 0, 1.1), yaw);
    // Cast in no look of its own: a look an actor is cast in is its for good.
    const wyrm = await take.cast('colgera', { color: '#9fd8ff' }, lair, yaw + Math.PI);
    const up = { yaw: yaw + Math.PI, pitch: -1.5 };
    await wyrm.hold({ ...up, my: 0 });
    const faces = (t: number) => ({
      from: lift(ahead(edge, yaw, 5.5 - t * 0.5, 2.4 - t), 2.6),
      at: lift(edge, 1.7),
      fov: 44,
      sight: 900,
    });
    await take.camera(faces(0));
    await take.settle();
    await wyrm.say('/colgera');
    let over = false; // its head over the roof, where it stops climbing and turns on them
    let roared = false;
    const act = async () => {
      const dragon = await wyrm.where();
      for (const a of [waluigi, krabs]) await a.hold(aim(await a.where(), dragon.pos));
      over ||= dragon.pos.y > edge.y + 17;
      if (!over) await wyrm.hold({ ...up, my: 1 });
      else {
        await wyrm.hold({ ...aim(dragon, lift(edge, 1)), my: 0.1 });
        if (!roared) await wyrm.tap({ actions: ['roar-1'] });
        roared = true;
      }
      return dragon;
    };
    // Up the tower's side, unseen, until its head is a few seconds under the roof.
    for (let t = 0; t < 40 && (await act()).pos.y < edge.y - 24; t += 1 / 30) await take.step(1000 / 30);
    await dusk(take, 'tundra');
    await roll(take, 'goliath-faces', 1.3, async (t) => {
      await take.camera(faces(t));
      await act();
    });
    let head: Vec3 | null = null;
    const between = lift(mix(edge, { ...lair, y: edge.y }, 0.4), 8);
    const far = lift(ahead(between, yaw + Math.PI / 2, 118), -3); // off to the side, level with the roof
    await roll(
      take,
      'goliath',
      6.5,
      async (t) => {
        const dragon = await act();
        head = head ? mix(head, dragon.pos, 0.2) : dragon.pos;
        const k = ease((t - 1.9) / 3.6);
        const near = lift(ahead(edge, yaw, -3.4, 2.4), 2.3);
        const from = mix(near, far, k);
        // Close, it follows the head up; far, the frame is hung between the roof and the head.
        const at = mix(lift(head, -1), between, k);
        await take.camera({ from: lift(from, Math.sin(k * Math.PI) * 14), at, fov: 68 - k * 38, sight: 900 });
      },
      (t) => (t < 1.9 ? 0.75 : 0.6),
    );
  },

  // Tundra at dusk, out on the west island: Colgera comes up out of the ice in front of the two of
  // them, and roars.
  async colgera(take) {
    await dusk(take, 'tundra');
    const yaw = -Math.PI / 2; // they look west
    const spot = floor(-725, -45);
    const lair = ahead(spot, yaw, 27);
    const waluigi = await cast(take, 'waluigi', ahead(spot, yaw, 0, -1), yaw);
    const krabs = await cast(take, 'krabs', ahead(spot, yaw, 0, 1), yaw);
    // Cast in no look of its own: a look an actor is cast in is its for good.
    const wyrm = await take.cast('colgera', { color: '#9fd8ff' }, lair, yaw + Math.PI);
    await wyrm.hold({ yaw: yaw + Math.PI, pitch: -1.2, my: 0 });
    // From behind them, falling back and down as its view opens: the two dwindle and the wyrm
    // doesn't.
    const behind = (t: number) => {
      const k = ease((t - 1.4) / 4.6);
      return {
        from: lift(ahead(spot, yaw, -5.5 - k * 14, 0.9 - k * 0.9), 1.6 - k * 1.3),
        at: lift(ahead(spot, yaw, 27), 3 + k * 15),
        fov: 48 + k * 48,
        ...sky,
      };
    };
    // Their faces as the ice comes: from in front, looking up past the camera.
    const front = (t: number) => ({
      from: lift(ahead(spot, yaw, 9 - t * 1.2, 4.8), 0.5),
      at: lift(spot, 1.9),
      fov: 52,
      ...sky,
    });
    const act = async (t: number) => {
      if (hits(t, 0.4)) await wyrm.say('/colgera');
      const dragon = await wyrm.where();
      const head = t < 0.4 ? lift(lair, 2) : dragon.pos;
      for (const a of [waluigi, krabs]) await a.hold(aim(await a.where(), head));
      if (t > 2.6) await wyrm.hold({ ...aim(dragon, lift(spot, 1)), my: t > 3.6 ? 0.2 : 0 });
      if (hits(t, 2.8)) await wyrm.tap({ actions: ['roar-1'] });
    };
    await take.camera(front(0));
    await take.settle();
    await dusk(take, 'tundra');
    await roll(take, 'colgera-faces', 1.4, async (t) => {
      await take.camera(front(t));
      await act(t);
    });
    await roll(
      take,
      'colgera',
      5.5,
      async (t) => {
        await take.camera(behind(t + 1.4));
        await act(t + 1.4);
      },
      0.7,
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
