// Forty seconds of war between the Mushroom Kingdom and Bikini Bottom: each side at its stronghold
// (Building 4's keep, SpongeBob's house), lined up, the charge, the fighting, and the two leaders
// face to face among the dead, until Tung Tung Tung Sahur snipes them both from Tung Tung Tower.
// Every shot is staged afresh; the music and the game's sounds are mixed over the cut.
import { EYE_HEIGHT, PINEAPPLE_PLACEMENT, eyeOf, type AvatarId, type PlayerState, type Vec3 } from '@world/shared';
import { Actor, ahead, on, yawTo, type Cue, type Music, type Take } from '../take';

const YOSHIS = ['green', 'red', 'blue', 'light-blue', 'yellow', 'pink', 'black', 'white', 'orange'];
const MARIOS = ['mario', 'luigi', 'wario', 'waluigi', 'peach', 'daisy'];
const BIKINI = ['spongebob', 'patrick', 'krabs', 'squidward', 'sandy', 'puff', 'larry', 'plankton', 'gary'];
const ORDER = [
  'keep', 'waluigi', 'keep-line', 'house', 'larry', 'house-line', 'charge', 'karts', 'above', 'puff', 'flame',
  'pound', 'krabs', 'standoff', 'snipe', 'sahur',
]; // prettier-ignore
// Each side's line-up, metres across from the middle: the leaders in it, and the smallest in front.
const MARIO_LINE: Record<string, number> = {
  daisy: -6.5,
  wario: -3.9,
  luigi: -1.3,
  mario: 1.3,
  waluigi: 3.9,
  peach: 6.5,
};
const BIKINI_LINE: Record<string, [number, number]> = {
  larry: [0, -7.3], sandy: [0, -5.2], krabs: [0, -3.1], spongebob: [0, -1], patrick: [0, 1], squidward: [0, 3.1],
  puff: [0, 5.2], plankton: [3, -0.4], gary: [3, 1.2],
}; // prettier-ignore
const yoshi = (k: number) => (k === 0 ? 'yoshi' : `${YOSHIS[k]}-yoshi`);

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

// The floor `out` metres from a site toward the middle and `side` to the right that way, `up` over it.
const at = (s: Site, out: number, side = 0, up = 0) => {
  const p = ahead({ x: s.x, y: 0, z: s.z }, s.out, out, side);
  return on(p.x, p.z, up, 10);
};
const lift = (p: Vec3, up: number) => ({ ...p, y: p.y + up });
const ease = (k: number) => (k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k));
const feet = (p: PlayerState) => ({ x: p.pos.x, y: p.pos.y - EYE_HEIGHT, z: p.pos.z });

// The look and pitch from an actor's eyes to a spot.
function aim(from: PlayerState, to: Vec3) {
  const eye = eyeOf(from);
  return { yaw: yawTo(eye, to), pitch: Math.atan2(eye.y - to.y, Math.hypot(to.x - eye.x, to.z - eye.z)) };
}

let named = 0;
async function cast(take: Take, look: string, spot: Vec3, facing: number | Vec3): Promise<Actor> {
  const [avatar, color] =
    look.endsWith('yoshi') && look !== 'yoshi' ? ['yoshi' as const, look.slice(0, -6)] : [look as AvatarId];
  return take.cast(`${look}-${named++}`, { avatar, color }, spot, facing);
}

async function clear(take: Take, ...crews: Actor[][]): Promise<void> {
  for (const actor of crews.flat()) await actor.leave();
  await take.wait(0.2);
}

// Two fighters `apart` metres either side of `middle`, guns drawn, strafing and trading shots: what
// goes on behind the shot. Returns what moves them, a frame at a time.
async function duel(take: Take, a: string, b: string, middle: Vec3, yaw: number, apart = 4) {
  const one = await cast(take, a, ahead(middle, yaw, -apart), middle);
  const two = await cast(take, b, ahead(middle, yaw, apart), middle);
  for (const f of [one, two]) {
    await f.say('/gun');
    await f.hearts(40); // what goes on behind lasts the shot
  }
  const phase = Math.random() * 6;
  return {
    actors: [one, two],
    async fight(t: number) {
      for (const [k, [me, them]] of [
        [one, two],
        [two, one],
      ].entries()) {
        const [mine, theirs] = await Promise.all([me.where(), them.where()]);
        if (mine.dead || theirs.dead) continue;
        await me.hold({ ...aim(mine, lift(feet(theirs), 1)), mx: Math.sin(t * 2.2 + phase + k * 2) > 0 ? 1 : -1 });
        if (Math.floor((t + k * 0.21 + phase) / 0.42) !== Math.floor((t + k * 0.21 + phase - 1 / 30) / 0.42))
          await me.tap({ actions: ['shoot'] });
      }
    },
  };
}

// Bodies dropped all at once from high behind `middle` (the +x side, toward the tower), each a few
// metres higher than the last, so they die landing over a couple of seconds and lie there, then
// go in a poof one by one five seconds after.
async function fallen(take: Take, middle: Vec3, looks: string[]): Promise<Actor[]> {
  const dead: Actor[] = [];
  for (const [k, look] of looks.entries()) {
    const spot = ahead(middle, 0.6 + ((k * 7) % looks.length) * (1.9 / looks.length), 3.5 + (k % 3) * 2);
    const [avatar, color] =
      look.endsWith('yoshi') && look !== 'yoshi' ? ['yoshi' as const, look.slice(0, -6)] : [look as AvatarId];
    const placement = { avatar, color, spawn: { ...spot, y: spot.y + 20 + k * 5 } };
    const id = await take.page.evaluate(([name, placement, yaw]) => window.__film!.cast(name, placement, yaw), [
      `${look}-${named++}`,
      placement,
      k * 1.7,
    ] as const);
    const body = new Actor(take, id);
    await body.hearts(0.5);
    dead.push(body);
  }
  return dead;
}

export default async function war(take: Take): Promise<void> {
  // Each roll's seconds, and the sounds laid over it at seconds into it: the shots are filmed in
  // whatever order stages best (a kart can't be dropped once the room has its fill of them) and cut
  // in ORDER.
  const seconds: Record<string, number> = {};
  const said: (Cue & { roll: string })[] = [];
  let rolling = '';
  const roll = async (name: string, length: number, frame: (t: number) => Promise<void>) => {
    [rolling, seconds[name]] = [name, length];
    await take.roll(name, length, frame);
  };
  const cue = (file: string, at: number, volume: number) => said.push({ roll: rolling, file, at, volume });

  // Mr. Krabs runs down Luigi and Daisy, who draw on his kart and back away too late.
  {
    const spot = on(-20, 10, 0, 10);
    const yaw = 1.2;
    const krabs = await cast(take, 'krabs', ahead(spot, yaw, -30), yaw);
    await krabs.board();
    const victims = [
      await cast(take, 'luigi', ahead(spot, yaw, 0, -1.2), yaw + Math.PI),
      await cast(take, 'daisy', ahead(spot, yaw, 0.6, 1.3), yaw + Math.PI),
    ];
    for (const v of victims) {
      await v.say('/gun');
      await v.hearts(1);
    }
    const behind = { from: lift(ahead(spot, yaw, 6, 3.5), 1.4), at: lift(ahead(spot, yaw, -14), 0.8), fov: 42 };
    await take.camera(behind);
    await take.settle();
    await krabs.hold({ my: 1 });
    await take.wait(0.6);
    await roll('krabs', 2.6, async (t) => {
      const kart = await krabs.kart();
      for (const [k, v] of victims.entries()) {
        const me = await v.where();
        if (!kart || me.dead) continue;
        await v.hold({ ...aim(me, lift(kart.pos, 0.6)), my: t > 0.9 + k * 0.2 ? -0.6 : 0 });
      }
    });
    await clear(take, [krabs], victims);
  }

  // The Mushroom Kingdom at Building 4: a slow pass along the keep's front, the Yoshis hopping.
  {
    const crew: Actor[] = [];
    for (const [k, look] of MARIOS.entries())
      crew.push(await cast(take, look, at(KEEP, 29 + (k % 2) * 3, -9 + k * 3.2), KEEP.out + Math.sin(k) * 0.6));
    for (let k = 0; k < 9; k++)
      crew.push(
        await cast(take, yoshi(k), at(KEEP, 24 + (k % 3) * 2.5, -12 + k * 2.4), KEEP.out + Math.cos(k * 2) * 1.2),
      );
    const pass = (t: number) => ({
      from: lift(at(KEEP, 45, -16 + t * 4), 4.5 - t * 0.6),
      at: lift(at(KEEP, 20, -4 + t), 5.5),
      fov: 42,
    });
    await take.camera(pass(0));
    await take.settle();
    await roll('keep', 3, async (t) => {
      await take.camera(pass(t));
      for (let k = 6; k < crew.length; k += 2) if (Math.floor(t * 30) % 24 === k) await crew[k].tap({ jump: true });
    });
    // Waluigi, close, the Yoshis behind him.
    const waluigi = crew[3];
    await waluigi.walkTo(at(KEEP, 33, -1));
    await waluigi.face(KEEP.out);
    const close = (t: number) => ({
      from: lift(at(KEEP, 36.4 - t * 0.35, 0.7), 2.35),
      at: { actor: waluigi.id, up: -0.15 },
      fov: 32,
    });
    await take.camera(close(0));
    await take.settle();
    await roll('waluigi', 2.5, async (t) => {
      await take.camera(close(t));
      for (let k = 6; k < crew.length; k++) if (Math.floor(t * 30) === (k - 6) * 8) await crew[k].tap({ jump: true });
    });
    // Lined up in front of the keep, the Marios in front.
    for (const [k, actor] of crew.entries()) {
      const spot = k < 6 ? at(KEEP, 30, MARIO_LINE[MARIOS[k]]) : at(KEEP, 27.5, -9.6 + (k - 6) * 2.4);
      await actor.walkTo(spot, { seconds: 3 });
    }
    for (const actor of crew) await actor.face(KEEP.out);
    const line = (t: number) => ({
      from: lift(at(KEEP, 45 - t * 1.2, -1.5), 2),
      at: lift(at(KEEP, 22, -1.5), 6),
      fov: 48,
    });
    await take.camera(line(0));
    await take.settle();
    await roll('keep-line', 2.2, async (t) => take.camera(line(t)));
    await clear(take, crew);
  }

  // Bikini Bottom at SpongeBob's house: the camera rises over them to the pineapple.
  {
    const crew: Actor[] = [];
    for (const [k, look] of BIKINI.entries()) {
      const [front, side] = BIKINI_LINE[look];
      const spot = at(HOUSE, 24 + front + (k % 3) * 1.5, side * 1.2 + Math.sin(k * 5));
      crew.push(await cast(take, look, spot, HOUSE.out + Math.sin(k * 3) * 0.8));
    }
    const rise = (t: number) => ({
      from: lift(at(HOUSE, 38 + ease(t / 3) * 8, 3), 0.8 + ease(t / 3) * 7),
      at: lift(at(HOUSE, 26 - ease(t / 3) * 20, 0), 1.5 + ease(t / 3) * 10),
      fov: 46,
    });
    await take.camera(rise(0));
    await take.settle();
    await roll('house', 3, async (t) => take.camera(rise(t)));
    // Larry has words with SpongeBob.
    const [spongebob, larry] = [crew[0], crew[6]];
    await spongebob.walkTo(at(HOUSE, 30, 1));
    await larry.walkTo(at(HOUSE, 30, 3.2));
    await spongebob.face(await larry.where().then(feet));
    await larry.face(await spongebob.where().then(feet));
    const talk = { from: lift(at(HOUSE, 37, 2.6), 1.7), at: lift(at(HOUSE, 30, 2.1), 1.4), fov: 36 };
    await take.camera(talk);
    await take.settle();
    await roll('larry', 3.4, async (t) => {
      if (t === 0) cue('larry-enter.mp3', 0.2, 0.4);
      if (Math.floor(t * 30) === 50) cue('spongebob-enter.mp3', 1.75, 0.35);
      if (Math.floor(t * 30) === 12) await larry.tap({ jump: true });
    });
    for (const [k, actor] of crew.entries()) {
      const [front, side] = BIKINI_LINE[BIKINI[k]];
      await actor.walkTo(at(HOUSE, 26 + front, side), { seconds: 4 });
    }
    for (const actor of crew) await actor.face(HOUSE.out);
    const line = (t: number) => ({ from: lift(at(HOUSE, 40 - t, 0), 1.1), at: lift(at(HOUSE, 18, 0), 5.5), fov: 50 });
    await take.camera(line(0));
    await take.settle();
    await roll('house-line', 2.6, async (t) => {
      if (t === 0) cue('plankton-enter.mp3', 0.1, 0.4);
      await take.camera(line(t));
    });
    await clear(take, crew);
  }

  // The charge: the Mushroom Kingdom pours out of the keep, long jumps, triple jumps and flutters.
  {
    const crew: Actor[] = [];
    const looks = [...MARIOS, ...MARIOS.slice(0, 3), ...YOSHIS.map((_, k) => yoshi(k))];
    for (const [k, look] of looks.entries())
      crew.push(await cast(take, look, at(KEEP, 22 + (k % 4) * 2.5, -12 + ((k * 7) % 17)), KEEP.out));
    const low = { from: lift(at(KEEP, 50, 2.5), 0.5), at: lift(at(KEEP, 26, -2), 3.2), fov: 44 };
    await take.camera(low);
    await take.settle();
    await roll('charge', 2.6, async (t) => {
      for (const [k, actor] of crew.entries()) {
        const yoshi = k >= 9;
        const kind = yoshi ? 'flutter' : ['leap', 'run', 'triple', 'leap', 'run', 'triple'][k % 6];
        const go = t > (k % 5) * 0.05;
        const actions = go && kind !== 'triple' ? (['run'] as const) : ([] as const);
        await actor.hold({
          my: go ? 1 : 0,
          yaw: KEEP.out,
          actions: [...actions, ...(yoshi && t > 0.6 + k * 0.03 ? (['float'] as const) : [])],
        });
        const frame = Math.round(t * 30);
        if (kind === 'leap' && frame === 10 + (k % 3) * 6) await actor.jump();
        if (kind === 'triple' && frame > 6) await actor.jump();
        if (yoshi && frame === 14 + (k % 4) * 3) await actor.jump();
      }
    });
    await clear(take, crew);
  }

  // Bikini Bottom takes to its karts.
  {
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
    const low = { from: lift(at(HOUSE, 41, 16), 0.6), at: lift(at(HOUSE, 27, 2), 1.2), fov: 44 };
    await take.camera(low);
    await take.settle();
    for (const [k, actor] of crew.entries()) await actor.hold({ my: 1, mx: Math.sin(k * 1.9) * 0.15 });
    await take.wait(0.5);
    await roll('karts', 2, async () => {});
    await clear(take, crew);
  }

  // From above, the two sides closing on each other across the main disc.
  {
    const runners: Actor[] = [];
    const drivers: Actor[] = [];
    for (let k = 0; k < 10; k++) {
      const look = k < 6 ? MARIOS[k] : yoshi(k);
      runners.push(await cast(take, look, on(12 + (k % 5) * 3.5, -30 - Math.floor(k / 5) * 3.5 + (k % 2), 0, 10), 0));
    }
    for (let k = 0; k < 9; k++) {
      const driver = await cast(take, BIKINI[k], on(8 + k * 2.6, 32 + (k % 2) * 4, 0, 10), Math.PI);
      await driver.board();
      drivers.push(driver);
    }
    const above = (t: number) => ({
      from: { x: 2 + t * 1.5, y: 16 - t, z: -12 + t * 2.5 },
      at: { x: 21, y: 0, z: -2 + t * 1.5 },
      fov: 48,
    });
    await take.camera(above(0));
    await take.settle();
    for (const r of runners) await r.hold({ my: 1, yaw: 0, actions: ['run'] });
    for (const d of drivers) await d.hold({ my: 1 });
    await take.wait(0.8);
    await roll('above', 3, async (t) => take.camera(above(t)));
    await clear(take, runners, drivers);
  }

  // Mrs. Puff, alone in a ring of Yoshis, spins round with a gun and shoots every one of them.
  {
    const middle = on(6, 14, 0, 10);
    const puff = await cast(take, 'puff', middle, 0);
    await puff.say('/gun');
    const ring: Actor[] = [];
    for (let k = 0; k < 9; k++) {
      ring.push(await cast(take, yoshi(k), ahead(middle, (k * 2 * Math.PI) / 9, 5.5), middle));
      await ring[k].hearts(2);
    }
    const back = [
      await duel(take, 'sandy', 'peach', ahead(middle, 0.4, 22), 1.2),
      await duel(take, 'larry', 'luigi', ahead(middle, 2.6, 24), 2.9),
      await duel(take, 'krabs', 'wario', ahead(middle, 4.4, 20), 0.3),
    ];
    const orbit = (t: number) => ({
      from: lift(ahead(middle, -0.6 + t * 0.3, 9), 4.2),
      at: { actor: puff.id, up: -0.3 },
      fov: 46,
    });
    await take.camera(orbit(0));
    await take.settle();
    const spin = (2 * Math.PI) / 2.6; // radians a second
    let next = 0;
    await roll('puff', 4.4, async (t) => {
      await take.camera(orbit(t));
      for (const duel of back) await duel.fight(t);
      for (const [k, y] of ring.entries()) if (Math.round(t * 30) === 9 + k * 11) await y.jump();
      const me = await puff.where();
      const yaw = 0.3 * Math.min(t, 0.3) + spin * Math.max(0, t - 0.3);
      if (next < 9 && yaw >= (next * 2 * Math.PI) / 9) {
        const target = await ring[next].where();
        await puff.hold(aim(me, lift(feet(target), 0.9)));
        await puff.tap({ actions: ['shoot'] });
        next++;
      } else if (next < 9) await puff.hold({ yaw, pitch: 0.12 });
      // Her lap of honour: hops, a turn back to the camera.
      if (next === 9 && Math.round(t * 30) % 16 === 0 && t > 3) await puff.jump();
      if (next === 9) await puff.hold({ yaw: yawTo(middle, orbit(t).from), pitch: -0.4 });
    });
    await clear(take, [puff], ring, ...back.map((d) => d.actors));
  }

  // Mario turns a flamethrower on Squidward.
  {
    const spot = on(-6, -16, 0, 10);
    const mario = await cast(take, 'mario', spot, 0.4);
    await mario.say('/flamethrower');
    const squidward = await cast(take, 'squidward', ahead(spot, 0.4, 3.6), spot);
    await squidward.hearts(2);
    const back = [
      await duel(take, 'patrick', 'daisy', ahead(spot, 0.9, 18), 2.4),
      await duel(take, 'gary', 'waluigi', ahead(spot, -0.5, 24), 0.2),
    ];
    const side = (t: number) => ({
      from: lift(ahead(spot, 0.4 + Math.PI / 2, 6 + t * 0.3, -1.6), 1.4),
      at: lift(ahead(spot, 0.4, 1.9), 1.7),
      fov: 46,
    });
    await take.camera(side(0));
    await take.settle();
    await roll('flame', 2.2, async (t) => {
      await take.camera(side(t));
      for (const duel of back) await duel.fight(t);
      const target = await squidward.where();
      await mario.hold({
        ...aim(await mario.where(), lift(feet(target), 1.1)),
        actions: t > 0.25 && t < 1.7 ? ['shoot'] : [],
      });
      if (!target.dead) await squidward.hold({ my: -0.4 });
    });
    await clear(take, [mario, squidward], ...back.map((d) => d.actors));
  }

  // Wario ground-pounds Patrick and Plankton.
  {
    const spot = on(-26, 24, 0, 10);
    const wario = await cast(take, 'wario', spot, 2.2);
    const victims = [
      await cast(take, 'patrick', ahead(spot, 2.2, 2.3, -1.2), spot),
      await cast(take, 'plankton', ahead(spot, 2.2, 2.1, 1.4), spot),
    ];
    for (const v of victims) await v.hearts(1);
    const back = [await duel(take, 'sandy', 'yoshi', ahead(spot, 2.2, 20, 6), 0.9)];
    const low = {
      from: lift(ahead(spot, 2.2 + Math.PI / 2, 5.8, -1.5), 0.5),
      at: lift(ahead(spot, 2.2, 1.4), 1.6),
      fov: 46,
    };
    await take.camera(low);
    await take.settle();
    await roll('pound', 2.2, async (t) => {
      for (const duel of back) await duel.fight(t);
      const frame = Math.round(t * 30);
      if (frame === 3) await wario.hold({ my: 0.5 });
      if (frame === 4) await wario.jump();
      if (frame === 14) await wario.hold({ my: 0 });
      if (frame === 15) await wario.tap({ actions: ['pound'] });
    });
    await clear(take, [wario], victims, ...back.map((d) => d.actors));
  }

  // Mario and SpongeBob, the last two standing on the bridge to the tower, guns drawn, the dead
  // round them.
  const standoff = async (middle: Vec3) => {
    const mario = await cast(take, 'mario', ahead(middle, 0, -2.2), middle);
    const spongebob = await cast(take, 'spongebob', ahead(middle, 0, 2.2), middle);
    for (const a of [mario, spongebob]) await a.say('/gun');
    await take.wait(0.2);
    await mario.hold(aim(await mario.where(), lift(feet(await spongebob.where()), 1)));
    await spongebob.hold(aim(await spongebob.where(), lift(feet(await mario.where()), 1.2)));
    return { mario, spongebob };
  };
  const theDead = [
    'red-yoshi',
    'patrick',
    'luigi',
    'squidward',
    'blue-yoshi',
    'sandy',
    'peach',
    'krabs',
    'wario',
    'puff',
    'yellow-yoshi',
  ];

  // Two cracks from the tower: Mario drops, then SpongeBob. Filmed first, away from where the
  // standoff's dead leave their hearts, which would heal whoever lands on them.
  const PERCH = { x: TOWER.x - 22.4, y: 20, z: 1.5 }; // the first balcony's west side, at its parapet
  const SNIPED = on(66, 0, 0, 10);
  const sahur = await cast(take, 'sahur', PERCH, Math.PI * 1.5);
  await sahur.say('/sniper');
  await take.wait(0.3);
  await sahur.hold({ actions: ['scope'] });
  const sniped = lift(ahead(SNIPED, -Math.PI / 2, 9, -3), 1.6);
  {
    const { mario, spongebob } = await standoff(SNIPED);
    await mario.hearts(2);
    await spongebob.hearts(2);
    const two = { from: sniped, at: lift(ahead(SNIPED, 0, 0, -0.5), 1.2), fov: 38 };
    await take.camera(two);
    await take.settle();
    const dead = await fallen(take, SNIPED, theDead.slice(0, 8));
    await sahur.hold(aim(await sahur.where(), lift(feet(await mario.where()), 1)));
    await take.wait(4.2);
    await roll('snipe', 2.6, async (t) => {
      const frame = Math.round(t * 30);
      const me = await sahur.where();
      if (frame === 12) {
        await sahur.hold(aim(me, lift(feet(await mario.where()), 1)));
        await sahur.tap({ actions: ['shoot'] });
        cue('mario-death.mp3', 0.55, 0.32);
      }
      if (frame === 40) await sahur.hold(aim(me, lift(feet(await spongebob.where()), 0.6)));
      if (frame === 46) await sahur.tap({ actions: ['shoot'] });
    });
    await clear(take, [mario, spongebob], dead);
  }

  // And the camera finds him up there.
  {
    const zoom = (t: number) => ({
      from: sniped,
      at: { actor: sahur.id, up: -0.6 },
      fov: t < 0.45 ? 40 - ease(t / 0.45) * 34 : 6 - (t - 0.45) * 0.6,
    });
    await sahur.hold({ actions: [], ...aim(await sahur.where(), sniped) });
    await take.camera(zoom(0));
    await take.settle();
    await roll('sahur', 4.6, async (t) => {
      await take.camera(zoom(t));
      const frame = Math.round(t * 30);
      if (frame === 0) cue('sahur-enter.mp3', 0.5, 0.45);
      if (frame === 45 || frame === 90) await sahur.tap({ actions: ['strike'] });
      if (frame === 70) await sahur.jump();
    });
    await clear(take, [sahur]);
  }

  // Then the standoff itself, the dead round them going one by one; then each, close, eye to eye.
  {
    const middle = on(54, 0, 0, 10);
    const { mario, spongebob } = await standoff(middle);
    const wide = (t: number) => ({
      from: lift(ahead(middle, -Math.PI / 2, 13 - t * 0.8, 0.5), 2.4),
      at: lift(middle, 1.4),
      fov: 40,
    });
    await take.camera(wide(0));
    await take.settle();
    const dead = await fallen(take, middle, theDead);
    await take.wait(5.6);
    await roll('standoff', 4.6, async (t) => {
      if (t < 2.6) await take.camera(wide(t));
      else if (t < 3.6)
        await take.camera({
          from: { actor: spongebob.id, up: 0.1 },
          at: { actor: mario.id, up: 0 },
          fov: 13 - (t - 2.6) * 2,
        });
      else
        await take.camera({
          from: { actor: mario.id, up: 0.1 },
          at: { actor: spongebob.id, up: 0 },
          fov: 13 - (t - 3.6) * 2,
        });
    });
    await clear(take, [mario, spongebob], dead);
  }

  const start: Record<string, number> = {};
  ORDER.reduce((at, name) => ((start[name] = at), at + seconds[name]), 0);
  const music: Music[] = [
    { music: 'underground-power-plant', at: 0, until: start.house, fade: 0.25 },
    { music: 'twelfth-street-rag', at: start.house, until: start.charge, swell: 0.1, fade: 0.3 },
    { music: 'luffys-fierce-attack', at: start.charge, until: start.standoff + 1.4, fade: 1.4, level: -17 },
  ];
  const cues = said.map(({ roll, ...c }) => ({ ...c, at: start[roll] + c.at }));
  take.edit('war', { clips: ORDER.map((roll) => ({ roll })), music, cues, near: 2.5 });
}
