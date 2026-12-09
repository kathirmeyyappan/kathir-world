// Forty-odd seconds of war between the Mushroom Kingdom and Bikini Bottom: each side armed at its
// stronghold (Building 4's keep, SpongeBob's house), the charge, the fighting, and the two leaders
// face to face among the dead, until Tung Tung Tung Sahur snipes them both from Tung Tung Tower.
// Every shot is staged afresh and the camera never stands still; the music and the game's sounds
// are mixed over the cut. `SHOTS=a,b npm run film -- war` films only those, uncut.
import { readdirSync } from 'node:fs';
import {
  EYE_HEIGHT,
  PINEAPPLE_PLACEMENT,
  SCOPED_SIGHT,
  SIGHT,
  eyeOf,
  type AvatarId,
  type PlayerState,
  type Vec3,
} from '@world/shared';
import { Actor, ahead, on, yawTo, type Cue, type Music, type Take } from '../take';

const YOSHIS = ['green', 'red', 'blue', 'light-blue', 'yellow', 'pink', 'black', 'white', 'orange'];
const MARIOS = ['mario', 'luigi', 'wario', 'waluigi', 'peach', 'daisy'];
const BIKINI = ['spongebob', 'patrick', 'krabs', 'squidward', 'sandy', 'puff', 'larry', 'plankton', 'gary'];
const ORDER = [
  'keep', 'waluigi', 'keep-track', 'keep-wide', 'living', 'squad', 'charge', 'karts', 'above',
  'rush', 'puff', 'flame', 'jets', 'pound', 'krabs', 'standoff', 'stare-mario', 'stare-sponge', 'snipe', 'scope',
  'poof', 'sahur',
]; // prettier-ignore
// Each side armed in front of its stronghold: metres out from it, across, and what it holds.
const MARIO_SQUAD: [string, number, number, string][] = [
  ['mario', 31, 0.9, 'flamethrower'], ['luigi', 31, -0.9, 'gun'], ['wario', 29.5, -3.4, 'gun'],
  ['waluigi', 29.5, 3.4, 'sniper'], ['peach', 28, 5.8, 'ice-blower'], ['daisy', 28, -5.8, 'gun'],
]; // prettier-ignore
const BIKINI_SQUAD: [string, number, number, string][] = [
  ['spongebob', 27, -0.9, 'gun'], ['patrick', 27, 0.9, 'gun'], ['krabs', 25.5, -3.3, 'gun'],
  ['squidward', 25.5, 3.3, 'ice-blower'], ['sandy', 24, -5.6, 'gun'], ['puff', 24, 5.6, 'gun'],
  ['larry', 23, -8, 'gun'], ['gary', 28.8, 1.6, 'gun'],
]; // prettier-ignore
const yoshi = (k: number) => (k === 0 ? 'yoshi' : `${YOSHIS[k]}-yoshi`);
const SHOTS = process.env.SHOTS?.split(',');
const LINES = readdirSync(new URL('../../public/assets/sounds/', import.meta.url));
const filming = (...names: string[]) => !SHOTS || names.some((n) => SHOTS.includes(n));

// A stronghold, and the way out of it toward the middle of the world.
interface Site {
  x: number;
  z: number;
  out: number;
}
const site = (x: number, z: number): Site => ({ x, z, out: Math.atan2(-x, -z) });
const KEEP = site(34.2, -94); // Building 4
const HOUSE = site(PINEAPPLE_PLACEMENT.x, PINEAPPLE_PLACEMENT.z);
const TOWER = { x: 112, z: 0 };
// A spot on the house's ground floor, in its frame (metres, the front door toward +z).
const room = (lx: number, lz: number, up = 0) => {
  const { x, y, z, yaw } = PINEAPPLE_PLACEMENT;
  return { x: x + lx * Math.cos(yaw) + lz * Math.sin(yaw), y: y + up, z: z - lx * Math.sin(yaw) + lz * Math.cos(yaw) };
};

// The floor `out` metres from a site toward the middle and `side` to the right that way, `up` over it.
const at = (s: Site, out: number, side = 0, up = 0) => {
  const p = ahead({ x: s.x, y: 0, z: s.z }, s.out, out, side);
  return on(p.x, p.z, up, 10);
};
const lift = (p: Vec3, up: number) => ({ ...p, y: p.y + up });
const ease = (k: number) => (k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k));
const glide = (k: number) => (ease(k) + Math.min(1, Math.max(0, k))) / 2; // under way from the start
const mix = (a: Vec3, b: Vec3, k: number) => ({
  x: a.x + (b.x - a.x) * k,
  y: a.y + (b.y - a.y) * k,
  z: a.z + (b.z - a.z) * k,
});
const feet = (p: PlayerState) => ({ x: p.pos.x, y: p.pos.y - EYE_HEIGHT, z: p.pos.z });
// Metres across the floor between a kart and someone.
const far = (kart: { pos: Vec3 } | undefined, p: PlayerState) =>
  kart ? Math.hypot(kart.pos.x - p.pos.x, kart.pos.z - p.pos.z) : Infinity;

interface Frame {
  from: Vec3;
  at: Vec3;
  fov: number;
}
// A camera moving from one framing to another over `seconds`.
const move = (a: Frame, b: Frame, seconds: number) => (t: number) => {
  const k = glide(t / seconds);
  return { from: mix(a.from, b.from, k), at: mix(a.at, b.at, k), fov: a.fov + (b.fov - a.fov) * k };
};
// A camera going round `centre` from yaw `a` to `b`, `radius` out (or from one radius to another)
// and `up` over it, looking at `look` (`centre` raised `rise` unless given).
const around = (
  centre: Vec3,
  [a, b]: [number, number],
  [r0, r1]: [number, number],
  [up0, up1]: [number, number],
  seconds: number,
  { fov = 40, rise = 1.2, look }: { fov?: number; rise?: number; look?: Vec3 } = {},
) => {
  return (t: number) => {
    const k = glide(t / seconds);
    const from = ahead(centre, a + (b - a) * k, r0 + (r1 - r0) * k);
    return { from: lift(from, up0 + (up1 - up0) * k), at: look ?? lift(centre, rise), fov };
  };
};

// The look and pitch from an actor's eyes to a spot.
function aim(from: PlayerState, to: Vec3) {
  const eye = eyeOf(from);
  return { yaw: yawTo(eye, to), pitch: Math.atan2(eye.y - to.y, Math.hypot(to.x - eye.x, to.z - eye.z)) };
}

let named = 0;
const lookOf = (look: string): [AvatarId, string?] =>
  look.endsWith('yoshi') && look !== 'yoshi' ? ['yoshi', look.slice(0, -6)] : [look as AvatarId];
async function cast(take: Take, look: string, spot: Vec3, facing: number | Vec3): Promise<Actor> {
  const [avatar, color] = lookOf(look);
  return take.cast(`${look}-${named++}`, { avatar, color }, spot, facing);
}

// An actor standing armed, looking `yaw` and a little down.
async function armed(take: Take, look: string, spot: Vec3, yaw: number, item: string): Promise<Actor> {
  const actor = await cast(take, look, spot, yaw);
  await actor.say(`/${item}`);
  await actor.hold({ yaw, pitch: 0.06 });
  return actor;
}

// The middle of a crowd, eased toward where it is each frame so a camera following it glides.
function follower(crowd: Actor[] | (() => Promise<Vec3[]>)) {
  let middle: Vec3 | null = null;
  return async () => {
    const spots = Array.isArray(crowd) ? (await Promise.all(crowd.map((a) => a.where()))).map(feet) : await crowd();
    const sum = spots.reduce((s, p) => ({ x: s.x + p.x, y: s.y + p.y, z: s.z + p.z }), { x: 0, y: 0, z: 0 });
    const now = { x: sum.x / spots.length, y: sum.y / spots.length, z: sum.z / spots.length };
    middle = middle ? mix(middle, now, 0.15) : now;
    return middle;
  };
}

// A fight going on behind a shot: who's in it, and what moves them a frame at a time.
interface Fight {
  actors: Actor[];
  step(t: number): Promise<void>;
}

let seed = 11;
const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const between = (a: number, b: number) => a + rand() * (b - a);
// Whether a beat of `period` seconds, offset by `phase`, falls in the frame at `t`.
const beat = (t: number, period: number, phase: number) =>
  Math.floor((t + phase) / period) !== Math.floor((t + phase - 1 / 30) / period);

// An actor as last seen: one gone from the room is seen as it last was, dead.
const last = new Map<Actor, PlayerState>();
async function seen(a: Actor): Promise<PlayerState> {
  const state = await a.where().catch(() => ({ ...last.get(a)!, dead: true }));
  last.set(a, state);
  return state;
}

// Two on jetpacks `up` metres over `centre`, either side of it across `bearing`, circling and
// trading shots until one falls, each shot swaying wide of the other by `sway` metres at most.
async function duel(
  take: Take,
  centre: Vec3,
  bearing: number,
  looks: string[],
  hearts: number[],
  { up = 14, sway = [0.8, 0.8] }: { up?: number; sway?: number[] } = {},
): Promise<Fight> {
  const pilots: Actor[] = [];
  for (const [k, look] of looks.entries()) {
    const p = await cast(take, look, lift(ahead(centre, bearing + Math.PI / 2, k ? 5 : -5), up), centre);
    await p.say('/jetpack');
    await p.say('/gun');
    await p.hearts(hearts[k]);
    pilots.push(p);
  }
  const height = centre.y + up - 2;
  const fly = (me: Actor, them: Actor, k: number) => async (t: number) => {
    const [mine, theirs] = await Promise.all([seen(me), seen(them)]);
    if (mine.dead) return me.hold({ my: 0, mx: 0, actions: [] });
    const rising = mine.pos.y - EYE_HEIGHT < height + Math.sin(t * 1.9 + k * 2) * 1.5;
    const wide = ahead(lift(feet(theirs), 1), yawTo(feet(mine), feet(theirs)), 0, Math.sin(t * 6 + k * 4) * sway[k]);
    await me.hold({ ...aim(mine, wide), mx: k ? 1 : -1, my: 0.3, actions: rising ? ['thrust'] : [] });
    if (!theirs.dead && beat(t, 0.4, k * 0.2)) await me.tap({ actions: ['shoot'] });
  };
  const [one, two] = [fly(pilots[0], pilots[1], 0), fly(pilots[1], pilots[0], 1)];
  return { actors: pilots, step: async (t) => void (await one(t), await two(t)) };
}

// Bikini Bottom against the Mushroom Kingdom all round `middle`, between `ring` metres out and
// within `arc` (yaws) and off the ways `away`, each of Bikini Bottom's not `used` in the shot set on by one or two of the
// other side (a Yoshi as often as not, the only face that may be seen twice): gunfights, a spray
// chasing someone down, a kart run at people and shot up, a Yoshi's tongue, a sniper and whoever
// charges him. Some of them die as it goes.
async function battle(
  take: Take,
  middle: Vec3,
  used: string[],
  {
    ring: [r0, r1],
    arc: [a, b] = [0, 2 * Math.PI],
    seats = 22,
    away = [],
    sky,
  }: { ring: number[]; arc?: number[]; seats?: number; away?: number[]; sky?: number },
): Promise<Fight[]> {
  const bikini = BIKINI.filter((l) => !used.includes(l));
  const marios = MARIOS.filter((l) => !used.includes(l));
  const mushroom = (yoshiOnly = false) =>
    !yoshiOnly && marios.length && rand() < 0.55 ? marios.shift()! : yoshi(Math.floor(rand() * 9));
  const kinds = ['guns', 'flame', 'kart', 'tongue', 'guns', 'sniper', 'flame', 'guns'] as const;
  const fights: Fight[] = [];
  const spot = (p: Vec3) => on(p.x, p.z, 0, 10);
  const shooter =
    (me: Actor, them: Actor, period: number, phase: number, back = 0) =>
    async (t: number) => {
      const [mine, theirs] = await Promise.all([seen(me), seen(them)]);
      if (mine.dead || theirs.dead) return me.hold({ my: 0, mx: 0, actions: [] });
      // A sway of about a metre either side, so about half the shots go wide.
      const sway = ahead(lift(feet(theirs), 1), yawTo(feet(mine), feet(theirs)), 0, Math.sin(t * 5 + phase * 9) * 1.1);
      await me.hold({ ...aim(mine, sway), mx: Math.sin(t * 1.7 + phase * 3) > 0 ? 1 : -1, my: back });
      if (beat(t, period, phase)) await me.tap({ actions: ['shoot'] });
    };
  let left = seats;
  // Two on jetpacks, high off `sky` (a bearing).
  if (sky !== undefined && bikini.length) {
    fights.push(await duel(take, ahead(middle, sky, r1 + 6), sky, [bikini.pop()!, mushroom()], [30, 7]));
    left -= 2;
  }
  for (const [k, look] of bikini.entries()) {
    if (left < 2) break;
    const kind = kinds[k % kinds.length];
    let bearing = a + ((k + between(0.3, 0.7)) / bikini.length) * (b - a);
    for (const way of away)
      if (Math.abs(Math.atan2(Math.sin(bearing - way), Math.cos(bearing - way))) < 0.5) bearing += 1;
    const centre = spot(ahead(middle, bearing, between(r0, r1)));
    const yaw = between(0, 2 * Math.PI);
    const apart = between(3.5, 6);
    const there = spot(ahead(centre, yaw, apart / 2));
    const here = spot(ahead(centre, yaw, -apart / 2));
    if (kind === 'kart') {
      const driver = await cast(take, look, here, yaw);
      try {
        await driver.board();
      } catch {
        await driver.leave();
        continue;
      }
      const gunner = await cast(take, mushroom(), spot(ahead(centre, yaw + 1.2, 7)), centre);
      await gunner.say('/gun');
      const shoot = shooter(gunner, driver, 0.3, rand());
      const turn = between(0.4, 0.7) * (rand() < 0.5 ? 1 : -1);
      fights.push({
        actors: [driver, gunner],
        async step(t) {
          await driver.hold({ my: 1, mx: turn });
          await shoot(t);
        },
      });
      left -= 2;
      continue;
    }
    const target = await cast(take, look, here, there);
    const attacker = await cast(take, mushroom(kind === 'tongue'), there, here);
    const [period, phase] = [between(0.35, 0.6), rand()];
    if (kind === 'guns') {
      for (const f of [target, attacker]) {
        await f.say('/gun');
        await f.hearts(between(8, 16));
      }
      const [one, two] = [
        shooter(target, attacker, period, phase),
        shooter(attacker, target, period * 1.1, phase + 0.2),
      ];
      fights.push({ actors: [target, attacker], step: async (t) => void (await one(t), await two(t)) });
    } else if (kind === 'flame') {
      // One burns the other, who runs from it and turns to shoot back now and then.
      const [sprayer, prey] = [attacker, target];
      await sprayer.say('/flamethrower');
      await prey.say('/gun');
      await prey.hearts(between(6, 10));
      const back = shooter(prey, sprayer, 0.5, phase);
      fights.push({
        actors: [sprayer, prey],
        async step(t) {
          const [me, them] = await Promise.all([seen(sprayer), seen(prey)]);
          if (me.dead || them.dead) return sprayer.hold({ my: 0, actions: [] });
          const far = Math.hypot(me.pos.x - them.pos.x, me.pos.z - them.pos.z);
          await sprayer.hold({
            ...aim(me, lift(feet(them), 1)),
            my: far > 4 ? 1 : 0,
            actions: far < 9 ? ['shoot'] : [],
          });
          if (Math.sin(t * 1.3 + phase * 6) > 0.4) await back(t);
          else await prey.hold({ yaw: yawTo(feet(me), feet(them)) + Math.sin(t * 2) * 0.5, pitch: 0, my: 1, mx: 0 });
        },
      });
    } else if (kind === 'tongue') {
      // A Yoshi runs at someone shooting at him, and eats them.
      await target.say('/gun');
      const back = shooter(target, attacker, period, phase, -0.5);
      fights.push({
        actors: [target, attacker],
        async step(t) {
          const [me, them] = await Promise.all([seen(attacker), seen(target)]);
          await back(t);
          if (me.dead || them.dead || them.eaten) return attacker.hold({ my: 0, actions: [] });
          const far = Math.hypot(me.pos.x - them.pos.x, me.pos.z - them.pos.z);
          await attacker.hold({ ...aim(me, lift(feet(them), 1)), my: far > 2.5 ? 1 : 0, actions: ['run'] });
          if (far < 3.5 && beat(t, 0.7, phase)) await attacker.tap({ actions: ['tongue'] });
        },
      });
    } else {
      // A sniper picking at someone charging him with a gun, who closes and long-jumps in.
      await target.say('/sniper');
      await attacker.say('/gun');
      await attacker.hearts(between(7, 11));
      const jump = between(0.5, 2.5);
      fights.push({
        actors: [target, attacker],
        async step(t) {
          const [me, them] = await Promise.all([seen(target), seen(attacker)]);
          if (!me.dead && !them.dead) {
            await target.hold({ ...aim(me, lift(feet(them), 1)), actions: ['scope'], mx: 0, my: 0 });
            if (beat(t, 1.1, phase)) await target.tap({ actions: ['shoot'] });
          }
          if (them.dead || me.dead) return attacker.hold({ my: 0, actions: [] });
          await attacker.hold({ ...aim(them, lift(feet(me), 1)), my: 1, actions: ['run'] });
          if (Math.abs(t - jump) < 1 / 60) await attacker.jump();
          if (beat(t, 0.45, phase)) await attacker.tap({ actions: ['shoot'] });
        },
      });
    }
    left -= 2;
  }
  return fights;
}

// Runs the fights a while before a shot, so it opens on them under way.
async function warm(take: Take, fights: Fight[], seconds = 0.8): Promise<void> {
  for (let t = 0; t < seconds; t += 1 / 30) {
    for (const f of fights) await f.step(t);
    await take.step(1000 / 30);
  }
}
const fought = (fights: Fight[], t: number) => Promise.all(fights.map((f) => f.step(0.8 + t)));

// Bodies dropped all at once from high round `middle`, between `from` and `to` metres out and
// between yaws `a` and `b`, each a few metres higher than the last, so they die landing over a
// couple of seconds and lie there.
async function fallen(take: Take, middle: Vec3, looks: string[], [a, b]: number[], rings: number[]) {
  for (const [k, look] of looks.entries()) {
    const spot = ahead(middle, a + ((k * 7) % looks.length) * ((b - a) / looks.length), rings[k % rings.length]);
    const [avatar, color] = lookOf(look);
    const placement = { avatar, color, spawn: { ...spot, y: spot.y + 20 + k * 5 } };
    const id = await take.page.evaluate(([name, placement, yaw]) => window.__film!.cast(name, placement, yaw), [
      `${look}-${named++}`,
      placement,
      k * 1.7,
    ] as const);
    await new Actor(take, id).hearts(0.5);
  }
}

export default async function war(take: Take): Promise<void> {
  // Each roll's seconds, and the sounds laid over it at seconds into it: the shots are filmed in
  // whatever order stages best (a kart can't be dropped once the room has its fill of them) and cut
  // in ORDER.
  const seconds: Record<string, number> = {};
  const said: (Cue & { roll: string; till?: [string, number] })[] = [];
  let rolling = '';
  const roll = async (name: string, length: number, frame: (t: number) => Promise<void>) => {
    [rolling, seconds[name]] = [name, length];
    if (filming(name)) await take.roll(name, length, frame);
  };
  // `till`: the roll and the seconds into it the sound has faded out by.
  const cue = (file: string, at: number, volume: number, till?: [string, number], fade?: number) =>
    said.push({ roll: rolling, file, at, volume, till, fade });
  // Voices from all round, under the shot's own: one every half second or so from `looks`, between
  // `from` and `until` seconds into the roll just taken; calls and jumps, and where they're
  // `fighting`, hurts and kills too.
  let voice = 5;
  const pick = <T>(of: T[]) => of[((voice = (voice * 16807) % 2147483647) - 1) % of.length];
  const chatter = ({
    looks = [...MARIOS, ...BIKINI, 'yoshi'],
    from = 0,
    until = seconds[rolling],
    fighting = true,
  } = {}) => {
    const kinds = fighting ? /-(enter|hurt|kill|jump|leap)/ : /-(enter|jump|leap)/;
    for (let at = from + 0.2; at < until - 0.3; at += 0.35 + (pick([0, 1, 2, 3, 4]) / 4) * 0.45) {
      const look = pick(looks);
      cue(pick(LINES.filter((f) => f.startsWith(`${look}-`) && kinds.test(f))), at, 0.06 + pick([0, 1, 2]) * 0.02);
    }
  };

  // Mr. Krabs runs down Luigi and Daisy, who draw on his kart and stand their ground.
  if (filming('krabs')) {
    const spot = on(-20, 10, 0, 10);
    const yaw = 1.2;
    const krabs = await cast(take, 'krabs', ahead(spot, yaw, -30), yaw);
    await krabs.board();
    const victims = [
      await cast(take, 'luigi', ahead(spot, yaw, 0, -0.3), yaw + Math.PI),
      await cast(take, 'daisy', ahead(spot, yaw, 2.5, 0.4), yaw + Math.PI),
    ];
    for (const v of victims) {
      await v.say('/gun');
      await v.hearts(20); // till the kart's on them, clear of the strays
    }
    const back = await battle(take, spot, ['krabs', 'luigi', 'daisy'], {
      ring: [7, 19],
      arc: [yaw - 1.2, yaw + 1.2],
      seats: 26,
      away: [yaw],
    });
    // Trailing the kart off its left, until it's on them, where the camera lets it go on.
    const tracked = follower(async () => [(await krabs.kart())!.pos]);
    const chase = (k: Vec3) => {
      const along = Math.min((k.x - spot.x) * Math.sin(yaw) + (k.z - spot.z) * Math.cos(yaw) - 5.5, -4);
      const from = ahead(spot, yaw, along, -3.4);
      return { from: lift(from, 1.5), at: lift(mix(k, spot, 0.5), 0.9), fov: 46 };
    };
    await take.camera(chase(await tracked()));
    await take.settle();
    await krabs.hold({ my: 1 });
    for (let t = 0; t < 0.9; t += 1 / 30) {
      await take.camera(chase(await tracked()));
      await Promise.all(back.map((f) => f.step(t - 0.1)));
      await take.step(1000 / 30);
    }
    await roll('krabs', 2.4, async (t) => {
      await take.camera(chase(await tracked()));
      await fought(back, t);
      const kart = await krabs.kart();
      for (const v of victims) {
        const me = await v.where();
        if (!kart || me.dead) continue;
        await v.hold(aim(me, lift(kart.pos, 0.6)));
        const near = Math.hypot(kart.pos.x - me.pos.x, kart.pos.z - me.pos.z);
        if (near < 6 && me.hearts > 1) await v.hearts(1);
      }
    });
    chatter();
    await take.open();
  }

  // The Mushroom Kingdom armed in front of Building 4's keep, the Yoshis behind.
  if (filming('keep', 'waluigi', 'keep-track', 'keep-wide')) {
    const crew: Actor[] = [];
    for (const [k, [look, out, side, item]] of MARIO_SQUAD.entries())
      crew.push(await armed(take, look, at(KEEP, out, side), KEEP.out + Math.sin(k * 2.7) * 0.2, item));
    for (let k = 0; k < 9; k++) {
      const spot = at(KEEP, 25.5 - (k % 2) * 1.8, -10 + k * 2.5);
      crew.push(await cast(take, yoshi(k), spot, KEEP.out + Math.sin(k * 1.3) * 0.5));
    }
    // Down out of the sky onto them.
    const descend = move(
      { from: lift(at(KEEP, 62, -24), 17), at: lift(at(KEEP, 14, 0), 9), fov: 44 },
      { from: lift(at(KEEP, 40, -6), 2.2), at: lift(at(KEEP, 28, 0.5), 2), fov: 44 },
      3.2,
    );
    await take.camera(descend(0));
    await take.settle();
    await roll('keep', 3.2, async (t) => take.camera(descend(t)));
    // Round Waluigi, close.
    const head = eyeOf(await crew[3].where());
    const close = around(head, [KEEP.out - 0.55, KEEP.out + 0.25], [4.2, 3.5], [-0.1, -0.2], 2.4, {
      fov: 34,
      look: lift(head, -0.45),
    });
    await take.camera(close(0));
    await take.settle();
    await roll('waluigi', 2.4, async (t) => {
      if (t === 0) cue('waluigi-enter.mp3', 0.3, 0.35);
      await take.camera(close(t));
    });
    // Along their faces.
    const track = (t: number) => {
      const side = -8 + glide(t / 3) * 13.5;
      return { from: lift(at(KEEP, 34.5, side), 1.5), at: lift(at(KEEP, 30, side + 2), 1.6), fov: 36 };
    };
    await take.camera(track(0));
    await take.settle();
    // Each calls out as the camera comes to them, over one another.
    const calls: [string, number][] = [
      ['daisy-enter', 0.1], ['yoshi-enter', 0.4], ['wario-enter', 0.65], ['luigi-enter', 1.05], ['mario-enter', 1.4],
      ['peach-enter', 2.2],
    ]; // prettier-ignore
    await roll('keep-track', 3, async (t) => {
      if (t === 0) for (const [line, at] of calls) cue(`${line}.mp3`, at, 0.2);
      await take.camera(track(t));
    });
    // From Mario's face back out to all of them and the keep, then round to the pineapple far off.
    const out = move(
      { from: lift(at(KEEP, 33.4, 0.5), 1.75), at: lift(at(KEEP, 31, 0.9), 1.6), fov: 40 },
      { from: lift(at(KEEP, 58, -8), 8), at: lift(at(KEEP, 20, 0), 5), fov: 46 },
      3.6,
    );
    const house = { x: HOUSE.x, y: 12, z: HOUSE.z };
    const wide = (t: number) => {
      const { from, at: look, fov } = out(t);
      const [keep, pineapple] = [yawTo(from, look), yawTo(from, house)];
      const k = ease((t - 1.4) / 2.2);
      const yaw = keep + Math.atan2(Math.sin(pineapple - keep), Math.cos(pineapple - keep)) * k;
      const far = (a: Vec3) => Math.hypot(a.x - from.x, a.z - from.z);
      const spot = ahead(from, yaw, far(look) + (far(house) - far(look)) * k);
      const sight = SIGHT + (SCOPED_SIGHT - SIGHT) * k;
      return { from, at: { ...spot, y: look.y + (house.y - look.y) * k }, fov: fov - 8 * k, sight };
    };
    await take.camera(wide(0));
    await take.settle();
    await roll('keep-wide', 3.6, async (t) => take.camera(wide(t)));
    await take.open();
  }

  // SpongeBob and Patrick walk out of the kitchen and through the living room for the front door.
  if (filming('living')) {
    // Through the kitchen's doorway, up the room round its furniture and into the vestibule (the house's frame).
    const way = [
      room(-0.25, -1.2), room(-0.25, 1.4), room(0.2, 3.5), room(0.9, 5.6), room(0.9, 8), room(0.2, 10), room(0, 12),
      room(0, 14),
    ]; // prettier-ignore
    const toward = PINEAPPLE_PLACEMENT.yaw;
    const crew = [
      await armed(take, 'spongebob', room(-0.25, -2.6), toward, 'gun'),
      await armed(take, 'patrick', room(0.6, -4.6), toward, 'gun'),
    ];
    const next = crew.map(() => 0);
    const pace = [0.3, 0.3]; // a slow walk
    const run = async (k: number) => {
      const me = feet(await crew[k].where());
      while (next[k] < way.length - 1 && Math.hypot(way[next[k]].x - me.x, way[next[k]].z - me.z) < 1) next[k]++;
      await crew[k].hold({ yaw: yawTo(me, way[next[k]]), pitch: 0.05, my: pace[k], mx: 0 });
    };
    const pair = follower(crew);
    // From by the front door, the kitchen's doorway down the room, turning with them as they come.
    const meet = async (t: number) => {
      const k = glide(t / 4.4);
      const from = mix(room(-1.8, 9.2, 1.5), room(-1.6, 10.6, 1.6), k);
      return { from, at: lift(await pair(), 1.1), fov: 62 };
    };
    await take.camera(await meet(0));
    await take.settle();
    await roll('living', 4.4, async (t) => {
      if (t === 0) cue('spongebob-enter.mp3', 0.6, 0.4);
      for (const k of crew.keys()) await run(k);
      await take.camera(await meet(t));
    });
    await take.open();
  }

  // Bikini Bottom armed in front of the pineapple, the camera along them and onto Plankton in his kart.
  if (filming('squad')) {
    const crew: Actor[] = [];
    for (const [k, [look, out, side, item]] of BIKINI_SQUAD.entries())
      crew.push(await armed(take, look, at(HOUSE, out, side), HOUSE.out + Math.sin(k * 2.3) * 0.2, item));
    const plankton = await cast(take, 'plankton', at(HOUSE, 34, -0.3), HOUSE.out); // out ahead of the rest
    await plankton.board();
    await plankton.hold({ yaw: HOUSE.out + Math.PI, pitch: -0.1 });
    const kart = (await plankton.kart())!;
    // He stands on his steering wheel, up over the seat and a little ahead of it.
    const wheel = lift(ahead(kart.pos, HOUSE.out, 0.35), 1.05);
    const dune = at(HOUSE, 34, 0).y;
    const pan = (t: number) => {
      const k = glide(t / 4);
      const side = 8 - 8.5 * Math.min(1, k * 1.4);
      const level = (p: Vec3, up: number) => ({ ...p, y: dune + up }); // over the sand, not each stone in it
      const along = { from: level(at(HOUSE, 38, side), 1.3), at: level(at(HOUSE, 28, side - 1.5), 1.4), fov: 40 };
      // Low and looking up past him, so the pineapple stands behind him.
      const close = { from: lift(ahead(kart.pos, HOUSE.out, 2.2, 0.3), 0.5), at: lift(wheel, 0.05), fov: 26 };
      const c = ease((t - 1.6) / 2.2);
      return {
        from: mix(along.from, close.from, c),
        at: mix(along.at, close.at, c),
        fov: along.fov + (close.fov - along.fov) * c,
      };
    };
    await take.camera(pan(0));
    await take.settle();
    await roll('squad', 5, async (t) => {
      if (t === 0) cue('plankton-enter.mp3', 3.3, 0.45);
      await take.camera(pan(t));
    });
    chatter({ looks: BIKINI, until: 3, fighting: false });
    await take.open();
  }

  // The charge: the Mushroom Kingdom pours out of the keep at a run, the camera backing away ahead.
  if (filming('charge')) {
    const crew: Actor[] = [];
    const looks = [...MARIOS, ...YOSHIS.map((_, k) => yoshi(k))];
    for (const [k, look] of looks.entries())
      crew.push(
        await cast(
          take,
          look,
          k < 6
            ? at(KEEP, 23 + (k % 2) + (k < 2 ? 4 : 0), MARIO_SQUAD[k][2] * 1.4)
            : at(KEEP, 20 - (k % 2) * 1.5, -11 + (k - 6) * 2.75),
          KEEP.out,
        ),
      );
    const middle = follower(crew);
    const lead = (t: number, m: Vec3) => {
      const from = ahead(m, KEEP.out, 17 - t * 1.5, 2);
      return { from: on(from.x, from.z, 1.3, 10), at: lift(on(m.x, m.z, 0, 10), 1.9), fov: 52 };
    };
    await take.camera(lead(0, await middle()));
    await take.settle();
    await roll('charge', 3, async (t) => {
      const frame = Math.round(t * 30);
      for (const [k, actor] of crew.entries()) {
        const go = t > (k % 5) * 0.06;
        await actor.hold({ my: go ? 1 : 0, yaw: KEEP.out + Math.sin(k) * 0.05, actions: go ? ['run'] : [] });
      }
      // Mario and Luigi each a triple jump, walking (a jump at a run is a long jump) from a step
      // ahead of the rest to keep up; Waluigi a long jump, Peach floating on, a Yoshi's hop and
      // another's flutter.
      for (const [k, from] of [2, 10].entries())
        if (frame >= from && frame < from + 75) {
          await crew[k].hold({ my: 1, yaw: KEEP.out + Math.sin(k) * 0.05, actions: [] });
          await crew[k].jump();
        }
      if (frame === 20) await crew[3].jump();
      if (frame === 26) await crew[4].jump();
      if (frame > 26) await crew[4].hold({ actions: ['run', 'float'] });
      if (frame === 34) await crew[8].jump();
      if (frame === 14) await crew[11].jump();
      if (frame > 14 && frame < 60) await crew[11].hold({ actions: ['run', 'float'] });
      await take.camera(lead(t, await middle()));
    });
    chatter({ looks: [...MARIOS, 'yoshi'], fighting: false });
    await take.open();
  }

  // Luigi sprints through the thick of it, firing ahead, the camera running beside him.
  if (filming('rush')) {
    const middle = on(12, 15, 0, 10);
    const way = Math.PI / 2;
    const luigi = await cast(take, 'luigi', ahead(middle, way, -12), way);
    await luigi.say('/gun');
    await luigi.hearts(40);
    const back = await battle(take, ahead(middle, way, 10), ['luigi'], {
      ring: [5, 16],
      arc: [Math.PI - 1.3, Math.PI + 1.3],
      seats: 30,
      away: [way, way + Math.PI],
      sky: Math.PI + 0.2,
    });
    const track = follower([luigi]);
    const beside = (m: Vec3) => ({
      from: lift(ahead(m, way, 2.2, -4.2), 1.3),
      at: lift(ahead(m, way, 2), 1.1),
      fov: 48,
    });
    await take.camera(beside(await track()));
    await take.settle();
    await warm(take, back);
    await roll('rush', 3, async (t) => {
      await fought(back, t);
      await luigi.hold({ yaw: way, pitch: 0.04, my: 1, actions: ['run'] });
      if (Math.round(t * 30) === 50) await luigi.jump();
      if (beat(t, 0.3, 0)) await luigi.tap({ actions: ['shoot'] });
      await take.camera(beside(await track()));
    });
    chatter();
    await take.open();
  }

  // Bikini Bottom takes to its karts, the camera running alongside.
  if (filming('karts')) {
    const crew: Actor[] = [];
    // Back row first, so nobody's kart lands in front of another's way in: SpongeBob in the middle of the front.
    const rows: [string, number, number][] = [
      ['larry', 17, -6.75], ['plankton', 17, -2.25], ['gary', 17, 2.25], ['squidward', 17, 6.75],
      ['sandy', 24, -9], ['patrick', 24, -4.5], ['spongebob', 24, 0], ['krabs', 24, 4.5], ['puff', 24, 9],
    ]; // prettier-ignore
    for (const [look, out, side] of rows) {
      const actor = await cast(take, look, at(HOUSE, out, side), HOUSE.out);
      await actor.board();
      crew.push(actor);
    }
    const pack = follower(async () => (await Promise.all(crew.map((a) => a.kart()))).map((k) => k!.pos));
    const beside = (t: number, m: Vec3) => {
      const from = ahead(m, HOUSE.out, 6 - t * 1.2, 21);
      return { from: lift(from, 1.8), at: lift(ahead(m, HOUSE.out, 2), 0.8), fov: 40 };
    };
    await take.camera(beside(0, await pack()));
    await take.settle();
    for (const [k, actor] of crew.entries()) await actor.hold({ my: 1, mx: Math.sin(k * 1.9) * 0.1 });
    for (let t = 0; t < 0.6; t += 1 / 30) {
      await take.camera(beside(0, await pack()));
      await take.step(1000 / 30);
    }
    await roll('karts', 2.6, async (t) => take.camera(beside(t, await pack())));
    chatter({ looks: BIKINI, fighting: false });
    await take.open();
  }

  // From above, the two sides charging at each other across the main disc, cut just before they
  // meet: each kart steering for the nearest of them on foot, who fire at it as they run.
  if (filming('above')) {
    const runners: Actor[] = [];
    const drivers: Actor[] = [];
    for (let k = 0; k < 15; k++) {
      const look = k < 6 ? MARIOS[k] : yoshi(k - 6);
      runners.push(await cast(take, look, on(10 + (k % 5) * 3.5, -30 - Math.floor(k / 5) * 3.5 + (k % 2), 0, 10), 0));
      await runners[k].say('/gun');
      await runners[k].hearts(3);
    }
    for (let k = 0; k < 9; k++) {
      const driver = await cast(take, BIKINI[k], on(8 + k * 2.6, 32 + (k % 2) * 4, 0, 10), Math.PI);
      await driver.board();
      drivers.push(driver);
    }
    // Down from high over the disc onto where they'll meet.
    const above = (t: number) => {
      const k = glide(t / 1.5);
      return {
        from: mix({ x: -4, y: 22, z: -14 }, { x: 5, y: 6.5, z: -15 }, k),
        at: mix({ x: 20, y: 0, z: -2 }, { x: 16, y: 0.8, z: -6 }, k),
        fov: 48 - 14 * k,
      };
    };
    const clash = async (t: number) => {
      const karts = (await Promise.all(drivers.map((d) => d.kart()))).filter((k) => k !== null);
      const them = await Promise.all(runners.map(seen));
      const claimed = new Set<PlayerState>();
      for (const d of drivers) {
        const kart = karts.find((c) => c.driver === d.id);
        const free = them.filter((p) => !p.dead && !claimed.has(p));
        const prey = free.sort((p, q) => far(kart, p) - far(kart, q))[0];
        claimed.add(prey);
        if (!kart || !prey) continue;
        const turn = Math.atan2(
          Math.sin(yawTo(kart.pos, prey.pos) - kart.yaw),
          Math.cos(yawTo(kart.pos, prey.pos) - kart.yaw),
        );
        await d.hold({ my: 1, mx: Math.max(-1, Math.min(1, turn * 3)) });
      }
      for (const [k, r] of runners.entries()) {
        const me = them[k];
        if (me.dead) continue;
        const kart = [...karts].sort((c, e) => far(c, me) - far(e, me))[0];
        if (!kart || far(kart, me) > 14) {
          await r.hold({ my: 1, yaw: 0, actions: ['run'] });
          continue;
        }
        const wide = ahead(lift(kart.pos, 0.8), 0, Math.sin(t * 5 + k) * 0.8);
        await r.hold({ ...aim(me, wide), my: 1, actions: ['run'] });
        const [way, reach] = [yawTo(me.pos, kart.pos), far(kart, me)];
        const blocked = them.some((p) => {
          if (p === me || p.dead) return false;
          const [dx, dz] = [p.pos.x - me.pos.x, p.pos.z - me.pos.z];
          const along = dx * Math.sin(way) + dz * Math.cos(way);
          return along > 0 && along < reach && Math.abs(dx * Math.cos(way) - dz * Math.sin(way)) < 1.5;
        });
        if (!blocked && beat(t, 0.4, k * 0.13)) await r.tap({ actions: ['shoot'] });
      }
    };
    await take.camera(above(0));
    await take.settle();
    for (let t = -0.8; t < 0; t += 1 / 30) {
      await clash(t);
      await take.step(1000 / 30);
    }
    await roll('above', 1.5, async (t) => {
      await clash(t);
      await take.camera(above(t));
    });
    chatter({ fighting: false });
    await take.open();
  }

  // Mrs. Puff, alone in a ring of Yoshis, spins round with a gun and shoots every one of them, the
  // camera wheeling round her the other way.
  if (filming('puff')) {
    const middle = on(-26, -8, 0, 10);
    const puff = await cast(take, 'puff', middle, 0);
    await puff.say('/gun');
    const ring: Actor[] = [];
    for (let k = 0; k < 9; k++) {
      ring.push(await cast(take, yoshi(k), ahead(middle, (k * 2 * Math.PI) / 9, 5), middle));
      await ring[k].hearts(2);
    }
    const back = await battle(take, middle, ['puff'], { ring: [9, 18], seats: 20 });
    const wheel = around(middle, [0.4, 0.4 - 3.4], [4.4, 3.9], [3, 2.3], 3.8, { fov: 64, rise: 1 });
    await take.camera(wheel(0));
    await take.settle();
    await warm(take, back);
    const spin = (2 * Math.PI) / 2.4; // radians a second
    let next = 0;
    await roll('puff', 3.8, async (t) => {
      await take.camera(wheel(t));
      await fought(back, t);
      const me = await puff.where();
      const yaw = spin * Math.max(0, t - 0.2);
      if (next < 9 && yaw >= (next * 2 * Math.PI) / 9) {
        const target = await ring[next].where();
        await puff.hold(aim(me, lift(feet(target), 0.9)));
        await puff.tap({ actions: ['shoot'] });
        next++;
      } else if (next < 9) await puff.hold({ yaw, pitch: 0.12 });
      else await puff.hold({ yaw: yawTo(middle, wheel(t).from), pitch: -0.2 });
    });
    chatter();
    await take.open();
  }

  // Mario turns a flamethrower on Squidward, the camera swinging out from behind him.
  if (filming('flame')) {
    const spot = on(-6, -16, 0, 10);
    const mario = await cast(take, 'mario', spot, 0.4);
    await mario.say('/flamethrower');
    const squidward = await cast(take, 'squidward', ahead(spot, 0.4, 3.6), spot);
    await squidward.hearts(2);
    const back = await battle(take, spot, ['mario', 'squidward'], {
      ring: [7, 18],
      arc: [-1.2, 1],
      seats: 28,
      sky: 0.7,
    });
    const swing = around(
      ahead(spot, 0.4, 1.8),
      [0.4 + Math.PI + 0.5, 0.4 + Math.PI / 2 + 0.1],
      [6, 6.5],
      [1.5, 1.3],
      2.2,
      {
        fov: 46,
        rise: 1.6,
      },
    );
    await take.camera(swing(0));
    await take.settle();
    await warm(take, back);
    let screeched = false;
    await roll('flame', 2.2, async (t) => {
      await take.camera(swing(t));
      await fought(back, t);
      const target = await squidward.where();
      if (target.dead && !screeched) {
        cue('squidward-hurt-3.mp3', t, 0.45);
        screeched = true;
      }
      await mario.hold({
        ...aim(await mario.where(), lift(feet(target), 1.1)),
        actions: t > 0.25 && t < 1.7 ? ['shoot'] : [],
      });
      if (!target.dead) await squidward.hold({ my: -0.4 });
    });
    chatter();
    await take.open();
  }

  // Sandy and Waluigi on jetpacks high over the fighting, circling and firing, the camera wheeling
  // round them up there, until Waluigi drops.
  if (filming('jets')) {
    const ground = on(-30, -36, 0, 10);
    const duelled = await duel(take, ground, 0.6, ['sandy', 'waluigi'], [30, 30], { up: 16, sway: [0.5, 1.2] });
    const [sandy, waluigi] = duelled.actors;
    const back = await battle(take, ground, ['sandy', 'waluigi'], { ring: [3, 16], seats: 26 });
    const pair = follower(async () => (await Promise.all([seen(sandy), seen(waluigi)])).map(feet));
    const high = follower(async () => [feet(await seen(sandy))]);
    // At Sandy's height, so Waluigi is watched falling away under her.
    const wheel = async (t: number) => {
      const [m, h] = [await pair(), await high()];
      const from = ahead(m, 0.6 + Math.PI / 2 + 1.6 * glide(t / 4), -11 + t * 0.4);
      return { from: { ...from, y: h.y + 2.5 }, at: lift(m, 0.6), fov: 52 };
    };
    for (let t = 0; t < 1.2; t += 1 / 30) {
      await duelled.step(t);
      await take.step(1000 / 30);
    }
    await take.camera(await wheel(0));
    await take.settle();
    await warm(take, [...back, duelled]);
    await roll('jets', 4, async (t) => {
      await fought([...back, duelled], t);
      await take.camera(await wheel(t));
      if (Math.round(t * 30) === 54) await waluigi.hearts(2);
    });
    chatter();
    await take.open();
  }

  // Wario ground-pounds Patrick and Plankton, the camera low and sliding in.
  if (filming('pound')) {
    const spot = on(-26, 24, 0, 10);
    const wario = await cast(take, 'wario', spot, 2.2);
    const victims = [
      await cast(take, 'patrick', ahead(spot, 2.2, 2.3, -1.2), spot),
      await cast(take, 'plankton', ahead(spot, 2.2, 2.1, 1.4), spot),
    ];
    for (const v of victims) await v.hearts(20); // till the pound comes down, clear of the strays
    const back = await battle(take, spot, ['wario', 'patrick', 'plankton'], {
      ring: [6, 16],
      arc: [0, 1.8],
      seats: 28,
      sky: 1,
    });
    const slide = around(
      ahead(spot, 2.2, 1.3),
      [2.2 + Math.PI / 2 + 0.6, 2.2 + Math.PI / 2 - 0.15],
      [7, 5],
      [0.5, 0.8],
      3.2,
      {
        fov: 44,
        rise: 1.4,
      },
    );
    await take.camera(slide(0));
    await take.settle();
    await warm(take, back);
    await roll('pound', 3.2, async (t) => {
      await take.camera(slide(t));
      await fought(back, t);
      const frame = Math.round(t * 30);
      if (frame === 3) await wario.hold({ my: 0.5 });
      if (frame === 4) await wario.jump();
      if (frame === 14) await wario.hold({ my: 0 });
      if (frame === 15) await wario.tap({ actions: ['pound'] });
      if (frame === 26) for (const v of victims) await v.hearts(1);
    });
    chatter();
    await take.open();
  }

  // Mario and SpongeBob, the last two standing among the dead, guns drawn on each other: seen from
  // high over them as the camera wheels down, then each face. Tung Tung Tung Sahur drops Mario from
  // the tower, and down his scope turns to SpongeBob, who turns to him. The two go, and the camera
  // finds him up there.
  if (filming('standoff', 'stare-mario', 'stare-sponge', 'snipe', 'scope', 'poof', 'sahur')) {
    const middle = on(28, 0, 0, 10);
    const perch = { x: TOWER.x - 21.4, y: 20, z: 1.5 }; // the first balcony's west side, clear of its parapet
    const sahur = await cast(take, 'sahur', perch, Math.PI * 1.5);
    await sahur.say('/sniper');
    const mario = await cast(take, 'mario', ahead(middle, 0, -2.2), middle);
    const spongebob = await cast(take, 'spongebob', ahead(middle, 0, 2.2), middle);
    for (const a of [mario, spongebob]) {
      await a.say('/gun');
      await a.hearts(2);
    }
    const dead = [
      'red-yoshi', 'patrick', 'luigi', 'squidward', 'blue-yoshi', 'sandy', 'peach', 'krabs', 'wario', 'puff',
      'yellow-yoshi', 'larry', 'daisy', 'pink-yoshi', 'waluigi', 'black-yoshi',
    ]; // prettier-ignore
    await fallen(take, middle, dead, [0, 2 * Math.PI], [11, 14.5, 18]);
    await take.wait(0.2);
    const [m, s] = [await mario.where(), await spongebob.where()];
    await mario.hold(aim(m, lift(feet(s), 1)));
    await spongebob.hold(aim(s, lift(feet(m), 1.2)));
    await sahur.hold({ actions: ['scope'], ...aim(await sahur.where(), lift(feet(m), 1)) });
    const above = around(middle, [-Math.PI / 2 - 2.6, -Math.PI / 2 + 0.5], [3, 7], [34, 2.2], 5, { fov: 46 });
    await take.camera(above(0));
    await take.settle();
    await take.wait(4.6); // the dead come down
    await roll('standoff', 5, async (t) => take.camera(above(t)));

    // A push in on each face, over the other's shoulder.
    const [mEye, sEye] = [eyeOf(await mario.where()), eyeOf(await spongebob.where())];
    const stare = (eye: Vec3, toward: Vec3, back: number, right: number, up: number) => {
      const yaw = yawTo(eye, toward);
      const from = lift(ahead(eye, yaw, back, right), up);
      const face = lift(eye, -0.08);
      return (t: number) => ({ from: mix(from, face, 0.12 * glide(t / 1.8)), at: face, fov: 30 - 16 * glide(t / 1.8) });
    };
    const onMario = stare(mEye, sEye, 5, 1.2, 0.2);
    await take.camera(onMario(0));
    await take.settle();
    await roll('stare-mario', 1.8, async (t) => take.camera(onMario(t)));
    const onSponge = stare(sEye, mEye, 4, 0.9, 0.1);
    await take.camera(onSponge(0));
    await take.settle();
    await roll('stare-sponge', 1.8, async (t) => take.camera(onSponge(t)));

    // The crack, and Mario going over.
    const side = { from: lift(ahead(feet(m), Math.PI / 2 + 0.3, -3.6, -1.2), 1.5), at: lift(feet(m), 1.1) };
    const hit = (t: number) => ({ ...side, from: lift(side.from, -0.1 * t), fov: 38 - 4 * t });
    await take.camera(hit(0));
    await take.settle();
    await roll('snipe', 1.3, async (t) => {
      await take.camera(hit(t));
      if (Math.round(t * 30) === 6) {
        await sahur.hold(aim(await sahur.where(), lift(feet(await mario.where()), 1)));
        await sahur.tap({ actions: ['shoot'] });
        cue('mario-death.mp3', 0.3, 0.32);
      }
    });

    // Down his scope: from Mario lying there across to SpongeBob, who turns to the tower.
    const eye = eyeOf(await sahur.where());
    const [lying, standing] = [lift(feet(await mario.where()), 0.4), lift(feet(s), 1)];
    const sight = (t: number) => mix(lying, standing, ease((t - 0.25) / 0.75));
    const scope = (t: number) => {
      const at = sight(t);
      return { from: ahead(eye, yawTo(eye, at), 1), at, fov: 6, sight: SCOPED_SIGHT };
    };
    await take.camera(scope(0));
    await take.scope(true);
    await take.settle();
    const turn = yawTo(feet(s), perch);
    const facing = aim(s, lift(feet(m), 1.2)).yaw;
    await roll('scope', 2.4, async (t) => {
      await take.camera(scope(t));
      const me = await sahur.where();
      await sahur.hold(aim(me, sight(t)));
      const k = ease((t - 0.5) / 0.5);
      if (!(await spongebob.where()).dead)
        await spongebob.hold({ yaw: facing + (turn - facing) * k, pitch: -0.25 * k });
      if (Math.round(t * 30) === 38) {
        await sahur.hold(aim(me, lift(feet(await spongebob.where()), 1.2)));
        await sahur.tap({ actions: ['shoot'] });
        cue('spongebob-death.mp3', 1.4, 0.32, ['sahur', 0.4], 2);
      }
    });
    await take.scope(false);

    // The two going, the tower beyond them; then up to him and in on his face.
    const low = on(middle.x - 7.5, middle.z - 0.3, 1.1, 10);
    const ground = lift(middle, 0.3);
    await sahur.hold({ actions: [], ...aim(await sahur.where(), low) });
    const face = lift(eyeOf(await sahur.where()), -0.15);
    const gone = (t: number) => ({
      from: mix(low, ground, 0.12 * glide(t / 2)),
      at: ground,
      fov: 40 - 6 * glide(t / 2),
    });
    await take.camera(gone(0));
    await take.settle();
    await roll('poof', 2, async (t) => {
      await take.camera(gone(t));
      const frame = Math.round(t * 30);
      if (frame === 15) await mario.leave();
      if (frame === 33) await spongebob.leave();
    });
    const from = mix(low, ground, 0.12);
    const up = (t: number) => ({
      from,
      at: mix(ground, face, ease(t / 0.9)),
      fov: t < 1.6 ? 34 - ease((t - 0.3) / 1.3) * 29 : 5 - (t - 1.6) * 0.32,
    });
    await take.camera(up(0));
    await take.settle();
    // In on him over his song until he shoots down the lens, and black.
    await roll('sahur', 9.4, async (t) => {
      await take.camera(up(t));
      const frame = Math.round(t * 30);
      if (frame === 0) cue('sahur-enter.mp3', 0.4, 0.45);
      if (frame === 225) await sahur.hold({ actions: ['scope'], ...aim(await sahur.where(), from) });
      if (frame === 270) {
        await sahur.tap({ actions: ['shoot'] });
        cue('sniper.mp3', 9, 0.6);
      }
      if (frame === 272) await take.black(true);
    });
    await take.black(false);
    await take.open();
  }

  if (SHOTS) return;
  const start: Record<string, number> = {};
  ORDER.reduce((at, name) => ((start[name] = at), at + seconds[name]), 0);
  const music: Music[] = [
    { music: 'underground-power-plant', at: 0, until: start.living + 0.8, fade: 1.6 },
    { music: 'twelfth-street-rag', at: start.living - 0.8, until: start.charge + 0.6, swell: 1.6, fade: 1.4 },
    {
      music: 'luffys-fierce-attack',
      at: start.charge - 0.6,
      until: start.snipe,
      swell: 1.2,
      fade: 2.5,
      level: -17,
    },
  ];
  const cues = said.map(({ roll, till, ...c }) => ({
    ...c,
    at: start[roll] + c.at,
    until: till && start[till[0]] + till[1],
  }));
  // Wario's line over the two he pounds, a cheer the shot ends on.
  const clips = ORDER.map((roll) => ({ roll, kill: roll === 'pound' ? 0.6 : undefined }));
  take.edit('war', { clips, music, cues, near: 2.5 });
}
