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
const frameOf = (t: number) => Math.round(t * 1000);
// Whether the world's seconds `at` fall in the frame at `t`, `step` seconds of the world long.
const hits = (t: number, at: number, step = 1 / 30) => frameOf(t) <= frameOf(at) && frameOf(at) < frameOf(t + step);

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

// Someone driving their kart down a road's middle, `across` metres right of it.
function driver(road: ReturnType<typeof alongRoad>, actor: Actor, across: number, reverse = false) {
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
      const target = ahead(to, yaw, 0, across);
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

const SCENES: Record<string, Shot> = {
  // Face to face, the camera low and coming round them slowly.
  async face(take) {
    const { centre } = await night(take, 1.05);
    const cam = (t: number) => ({
      ...round(centre, -Math.PI / 2 - 0.25 + t * 0.2, 7 - t * 0.3, 0.45, 1.7, 50),
      ...sky,
    });
    await take.camera(cam(0));
    await take.settle();
    await take.roll('face', 2.4, async (t) => take.camera(cam(t)), { speed: 0.5 });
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
      await take.roll(name, 0.9, async (t) => take.camera(cam(t)), { speed: 0.4 });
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
    await take.roll('back', 2.6, async (t) => take.camera(cam(t)), { speed: 0.5 });
  },

  // Tundra: the two come at a run through a line of them, Krabs burning and Waluigi shooting, the
  // camera low ahead of them and giving ground slower than they come.
  async charge(take) {
    await take.scenery('tundra', 'day');
    const from = floor(-34, 42);
    const yaw = Math.PI / 2;
    const waluigi = await cast(take, 'waluigi', ahead(from, yaw, 0, -1.2), yaw);
    const krabs = await cast(take, 'krabs', ahead(from, yaw, 0, 1.2), yaw);
    await waluigi.say('/gun');
    await krabs.say('/flamethrower');
    const opps: Actor[] = [];
    const line = [
      ['mario', 14, 3.4], ['luigi', 18, -3.6], ['peach', 23, 3], ['yoshi', 27, -3.2], ['daisy', 32, 3.6], ['mario', 36, -3],
    ] as const; // prettier-ignore
    for (const [look, out, side] of line) {
      const o = await cast(take, look, ahead(from, yaw, out, side), from);
      await o.say('/gun');
      await o.hearts(1);
      opps.push(o);
    }
    const cam = (t: number) => ({
      from: lift(ahead(from, yaw, 10 + t * 10.2, 0.5), 0.4),
      at: lift(ahead(from, yaw, 1 + t * 11.5), 1.8),
      fov: 54,
      ...sky,
    });
    await take.camera(cam(0));
    await take.settle();
    await take.roll(
      'charge',
      3,
      async (t) => {
        await take.camera(cam(t));
        const [w, k] = [await waluigi.where(), await krabs.where()];
        let mark: PlayerState | null = null;
        for (const o of opps) {
          const s = await o.where();
          if (s.dead) continue;
          await o.hold(aim(s, lift(feet(w), 1.5)));
          if (!mark) mark = s;
        }
        const at = mark ? lift(feet(mark), 1.3) : null;
        await waluigi.hold({ ...(at ? aim(w, at) : { yaw }), my: 1, mx: 0, actions: ['run'] });
        await krabs.hold({ ...(at ? aim(k, at) : { yaw }), my: 1, mx: 0, actions: ['run', 'shoot'] });
        // Running at a mark they look at it, so they'd run at it too: the keys steer them down the line.
        const steer = (look: number) => {
          const off = turn(yaw - look);
          return { my: Math.cos(off), mx: Math.sin(off) };
        };
        if (at) {
          await waluigi.hold(steer(aim(w, at).yaw));
          await krabs.hold(steer(aim(k, at).yaw));
        }
        if (Math.round(t * 30) % 8 === 0) await waluigi.tap({ actions: ['shoot'] });
      },
      { speed: 0.6 },
    );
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
    const post = lift(ahead(from, yaw, 9.5, -1.6), 0.3);
    await take.camera({ from: post, at: lift(from, 2), fov: 72, ...sky });
    await take.settle();
    await dusk(take, 'desert');
    let air = false;
    let shot = false;
    await take.roll(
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
      { speed: () => (air ? 0.28 : 0.8) },
    );
  },

  // Grassland: Waluigi backflips out of a ring of them and pounds the lot.
  async pound(take) {
    await take.scenery('grassland', 'day');
    const here = floor(-42, 22);
    const view = yawTo(here, { x: 112, y: 0, z: 0 }); // the tower beyond
    const waluigi = await cast(take, 'waluigi', here, view + Math.PI);
    const krabs = await cast(take, 'krabs', ahead(here, view, 16, 6), here);
    await krabs.say('/gun');
    const opps: Actor[] = [];
    const looks = ['mario', 'luigi', 'yoshi', 'peach', 'daisy', 'mario'] as const;
    for (const [k, look] of looks.entries()) {
      const o = await cast(take, look, ahead(here, view - 1.9 + (k * 3.8) / (looks.length - 1), 3.1), here);
      await o.hearts(2);
      opps.push(o);
    }
    let orbit = 0;
    const cam = () => ({ ...round(here, view + Math.PI - 0.35 + orbit, 7.5, 0.45, 2.3, 58), ...sky });
    await take.camera(cam());
    await take.settle();
    let top = 0;
    let state: 'crouch' | 'up' | 'down' | 'landed' = 'crouch';
    let landed = 0;
    await take.roll(
      'pound',
      3.6,
      async (t) => {
        orbit += state === 'landed' ? 0.006 : 0.004;
        await take.camera(cam());
        const w = await waluigi.where();
        const y = w.pos.y - EYE_HEIGHT - here.y;
        if (t < 0.3) await waluigi.hold({ actions: ['crouch'], my: 0 });
        else if (state === 'crouch') {
          await waluigi.tap({ jump: true });
          if (y > 0.3) state = 'up';
        } else if (state === 'up') {
          await waluigi.hold({ actions: [] });
          if (y < top - 0.02) {
            await waluigi.tap({ actions: ['pound'] });
            state = 'down';
          }
          top = Math.max(top, y);
        } else if (state === 'down' && y < 0.05) {
          state = 'landed';
          landed = t;
        }
      },
      { speed: (t) => (state === 'landed' ? (t - landed < 1.3 ? 0.3 : 0.8) : state === 'down' ? 0.7 : 1) },
    );
  },

  // Desert, the plateau's wide bends: a camera that starts on Krabs' front bumper and comes round
  // his drift, past the sparks at his back tire, to end on his tail with Waluigi drifting ahead.
  async drift(take) {
    await take.scenery('desert', 'day');
    const road = alongRoad(ROADS[1]);
    const { drive, runUp } = await karts(take, [road, road], 95, { gap: 8, lanes: [2.5, -2.5] });
    await take.camera({ from: lift(road.middle[130], 2), at: lift(road.middle[110], 1), fov: 40, sight: 600 });
    await take.settle();
    await runUp(2.2);
    let at: Vec3 | null = null;
    let yaw = 0;
    let side = 1;
    await take.roll('drift', 6.5, async (t) => {
      const [, k] = await drive();
      at = at ? mix(at, k.pos, 0.6) : k.pos;
      yaw = t ? yaw + turn(k.yaw - yaw) * 0.25 : k.yaw;
      if (k.drift) side = -k.drift.way;
      const k1 = ease(t / 4.6);
      const round = side * (0.35 + k1 * (Math.PI - 0.6)); // from off its nose round its outside to its tail
      const from = lift(ahead(at, yaw + round, 3.7 + k1 * 1.6), 0.45 + k1 * 0.5);
      await take.camera({ from, at: lift(ahead(at, yaw, k1 * 3), 0.85), fov: 70, sight: 600 });
    });
  },

  // Grassland at dusk: both off the kicker, tricking, from the road right under the flight.
  async trick(take) {
    await dusk(take, 'grassland');
    const road = alongRoad(ROADS[13]);
    const { drive, runUp, waluigi, krabs } = await karts(take, [road, road], 25, { gap: 7, lanes: [-2.6, 2.6] });
    const crest = road.middle.reduce((best, m, i) => (m.y > road.middle[best].y ? i : best), 0);
    const spot = road.middle[Math.min(road.middle.length - 1, crest + 15)];
    const from = lift(ahead(spot, spot.yaw, 0, 0.4), 0.3);
    await take.camera({ from, at: lift(road.middle[crest], 3), fov: 78, ...sky });
    await take.settle();
    await runUp(0.6);
    await dusk(take, 'grassland');
    let near = false;
    let look: Vec3 | null = null;
    await take.roll(
      'trick',
      5,
      async () => {
        const [a, b] = await drive({ drift: false });
        for (const [k, kart] of [a, b].entries()) {
          if (!kart.grounded && !kart.trick && road.nearest(kart.pos) > crest - 4)
            await (k ? krabs : waluigi).tap({ actions: ['drift'] });
        }
        near = road.nearest(a.pos) > crest - 8 && road.nearest(b.pos) < crest + 30;
        // On whichever of them is nearer overhead.
        const far = (p: Vec3) => Math.hypot(p.x - from.x, p.z - from.z);
        const want = far(a.pos) < far(b.pos) && road.nearest(a.pos) < crest + 18 ? a.pos : b.pos;
        look = look ? mix(look, want, 0.35) : want;
        await take.camera({ from, at: lift(look, 0.5), fov: 78, ...sky });
      },
      { speed: () => (near ? 0.3 : 1) },
    );
  },

  // Night, the high road's split: from straight above the two of them, one to a strand, down
  // between the strands onto their tails.
  async split(take) {
    await take.scenery('grassland', 'night');
    const [left, right] = [alongRoad(ROADS[15], [0, 1, 3]), alongRoad(ROADS[15], [0, 2, 3])];
    const { drive, runUp } = await karts(take, [left, right], 150, { gap: 0, lanes: [-1.2, 1.2] });
    await take.camera({ from: lift(left.middle[190], 30), at: left.middle[230], fov: 60, sight: 900 });
    await take.settle();
    await runUp(2.2);
    let centre: Vec3 | null = null;
    let heading = 0;
    await take.roll('split', 8, async (t) => {
      const [a, b] = await drive();
      const mid = middleOf(a.pos, b.pos);
      heading = centre ? heading + turn(a.yaw - heading) * 0.08 : a.yaw;
      centre = centre ? mix(centre, mid, 0.3) : mid;
      const k = ease(t / 6.5);
      const from = lift(ahead(centre, heading + (1 - k) * 0.9, -(3 + k * 9)), 34 - k * 30);
      await take.camera({ from, at: lift(ahead(centre, heading, 2 + k * 10), 0.5), fov: 62, sight: 900 });
    });
  },

  // Tundra, the chicanes: a camera lying in the road as the two come by either side of it, turning
  // after them as they go.
  async flyby(take) {
    await take.scenery('tundra', 'day');
    const road = alongRoad(ROADS[2]);
    const { drive, runUp } = await karts(take, [road, road], 70, { gap: 9, lanes: [-2.4, 2.4] });
    const lens = 178;
    const post = lift(road.middle[lens], 0.35);
    await take.camera({ from: post, at: lift(road.middle[lens - 30], 1), fov: 76, ...sky });
    await take.settle();
    await runUp(2.4);
    let near = false;
    let look: Vec3 | null = null;
    await take.roll(
      'flyby',
      4.5,
      async () => {
        const [a, b] = await drive();
        const [ia, ib] = [road.nearest(a.pos), road.nearest(b.pos)];
        near = ia > lens - 14 && ib < lens + 12;
        const want = ia < lens + 5 ? a.pos : b.pos;
        look = look ? mix(look, ib > lens + 5 ? middleOf(a.pos, b.pos) : want, 0.4) : want;
        await take.camera({ from: post, at: lift(look, 1.5), fov: 76, ...sky });
      },
      { speed: () => (near ? 0.25 : 1) },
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
    const cam = { from: lift(ahead(here, yaw, 5, 2.2), 0.4), at: lift(here, 1.5), fov: 50, ...sky };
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
    await take.roll(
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
      { speed: () => (dead ? 0.35 : 1) },
    );
  },

  // Desert at dusk: the two walk off from a kart as it blows up behind them, the Krusty Krab beyond.
  async boom(take) {
    await dusk(take, 'desert');
    const here = floor(-58, 0); // the way out of the Krusty Krab's grounds
    const yaw = Math.PI / 2;
    const dropper = await cast(take, 'luigi', ahead(here, yaw, -11, 0), yaw + Math.PI);
    await dropper.say('/kart');
    await take.wait(2);
    await dropper.leave();
    const waluigi = await cast(take, 'waluigi', ahead(here, yaw, -5, -1.8), yaw);
    const krabs = await cast(take, 'krabs', ahead(here, yaw, -5, 1.8), yaw);
    await waluigi.say('/sniper');
    await krabs.say('/flamethrower');
    const parked = (await waluigi.kart())!.pos;
    const gunner = await cast(take, 'mario', ahead(parked, yaw + Math.PI / 2, 16), parked);
    await gunner.say('/gun');
    const cam = (t: number) => ({
      from: lift(ahead(here, yaw, 3 + t * 1.3), 0.4),
      at: lift(ahead(here, yaw, -5 + t * 1.3), 1.9),
      fov: 62,
      ...sky,
    });
    await take.camera(cam(0));
    await take.settle();
    await dusk(take, 'desert');
    let blown: number | null = null;
    let frames = 0;
    await take.roll(
      'boom',
      3.6,
      async (t) => {
        frames++;
        await take.camera(cam(t));
        await waluigi.hold({ yaw, pitch: 0, my: 0.3 });
        await krabs.hold({ yaw, pitch: 0, my: 0.34 });
        const g = await gunner.where();
        const there = (await gunner.kart())?.pos;
        if (there && Math.hypot(there.x - parked.x, there.z - parked.z) < 6) {
          await gunner.hold(aim(g, lift(there, 0.5)));
          // A press every eighth frame: a gun fires on a fresh press, and no sooner than its cooldown.
          if (t > 0.5 && frames % 8 === 0) await gunner.tap({ actions: ['shoot'] });
        } else blown ??= t;
      },
      { speed: (t) => (blown !== null && t - blown < 0.9 ? 0.3 : 0.8) },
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
    await waluigi.say('/sniper');
    await krabs.say('/flamethrower');
    // Cast in no look of its own: a look an actor is cast in is its for good.
    const wyrm = await take.cast('colgera', { color: '#9fd8ff' }, lair, yaw + Math.PI);
    await wyrm.hold({ yaw: yaw + Math.PI, pitch: -1.2, my: 0 });
    const behind = (t: number) => ({
      from: lift(ahead(spot, yaw, -7.5 + t * 0.2, 1.4), 0.45),
      at: lift(ahead(spot, yaw, 27), 5 + ease(t / 3.2) * 12),
      fov: 72,
      ...sky,
    });
    // Their faces as the ice comes: from in front, looking up past the camera.
    const front = (t: number) => ({
      from: lift(ahead(spot, yaw, 6 - t * 0.6, 3.6), 0.5),
      at: lift(spot, 1.9),
      fov: 46,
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
    await take.roll('colgera-faces', 1.4, async (t) => {
      await take.camera(front(t));
      await act(t);
    });
    await take.roll(
      'colgera',
      5.5,
      async (t) => {
        await take.camera(behind(t + 1.4));
        await act(t + 1.4);
      },
      { speed: 0.7 },
    );
  },
};

export default async function duo(take: Take): Promise<void> {
  for (const [name, scene] of Object.entries(SCENES)) {
    if (SHOTS && !SHOTS.includes(name)) continue;
    await scene(take);
    await take.open();
  }
}
