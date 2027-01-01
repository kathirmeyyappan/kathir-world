import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  AREAS,
  areaAt,
  wordFor,
  CAPSULE_TOP,
  CHILL_SECONDS,
  CUBE_IDS,
  CUBE_SIZE,
  EYE_HEIGHT,
  PODIUMS,
  TELEPORT_USAGE,
  PLAYER_RADIUS,
  OUTSIDE_HEIGHT,
  dealHeadshot,
  HEADSHOTS,
  headshotRange,
  INPUT_WAIT_TICKS,
  MAX_INPUTS_PER_TICK,
  ITEMS,
  MAX_HEARTS,
  poundOf,
  strikeOf,
  EGG,
  MOUNT,
  paired,
  saddleOf,
  saddleSeat,
  NAMED_COLORS,
  MAX_BOTS,
  MAX_PITCH,
  MASTER_LEFT,
  MAX_REWIND_TICKS,
  START_SECONDS,
  HOURS,
  daylightAt,
  hourAt,
  heldAt,
  picked,
  stepTime,
  spellAt,
  retroLightsAt,
  sceneryIn,
  isSceneryChange,
  NIGHT_IDS,
  DAY_IDS,
  type Scenery,
  iceAt,
  ICICLE,
  iced,
  offRoad,
  MOVE_SPEED,
  PICKUP_AREAS,
  RENAME_SECONDS,
  Room,
  RESPAWN_AREAS,
  SPAWN_AREAS,
  STEP_UP,
  Structures,
  TICK_DT,
  TICK_RATE,
  DROP_SECONDS,
  WORLD_GROUND,
  WORLD_STRUCTURES,
  CIRCLE_LOOKS,
  DOOR_SWING_SECONDS,
  DUNE_HEIGHT,
  FLOOR,
  FROST_CELL,
  terrain,
  wall,
  ramp,
  dragonShape,
  weakPointAt,
  PINEAPPLE_DOOR,
  PINEAPPLE_HORN,
  middleOf,
  PINEAPPLE_PLACEMENT,
  botRequest,
  BOT_LEVELS,
  BOT_LOOKS,
  lookName,
  BOT_WAIT,
  DEFAULT_BOTS,
  defaultBotsFor,
  RACE,
  isRacing,
  trackOf,
  courseOf,
  finishOf,
  gridOf,
  ROAD_WIDTH,
  layTrack,
  onTrack,
  routes,
  spotAt,
  INDOOR_ROOMS,
  TEAMS,
  teamAt,
  isShootout,
  rulesOf,
  voiceReach,
  AVATARS,
  colourOf,
  placementFromQuery,
  YOSHI_PARTY_RADIUS,
  BLAST,
  KARTS,
  OFF_COURSE,
  RESCUE,
  STRAY,
  SEATED,
  MUSIC,
  SHUFFLE_SECONDS,
  stranded,
  type BotRequest,
  type GameState,
  type InputFrame,
  type ItemAction,
  type Region,
  type ServerMessage,
  type Structure,
  type Vec3,
} from '@world/shared';

const SPACING_SLACK = 5; // metres a spot along a track is found within: its middle is kept every few

function link() {
  const inbox: ServerMessage[] = [];
  return { inbox, send: (m: ServerMessage) => inbox.push(m) };
}

// The hearts any sniper headshot takes: what someone is left with for one to kill them.
const [ONE_HEADSHOT] = headshotRange(ITEMS.sniper);

test('an ice spray frosts what it lands on, for everyone and whoever joins later, and a flame melts it', () => {
  // Alice stands in the middle facing +z, a wall 5 m in front of her, its near side her way, and a
  // mat on the floor before the half of it to her right.
  const mat: Structure = { kind: 'box', x: 1, z: 4, w: 2, d: 1, h: 0.05 };
  const structures = new Structures([wall({ x: -5, z: 5 }, { x: 5, z: 5 }, 4), mat]);
  const room = new Room('frost', { seed: 1, structures });
  const a = link();
  const ida = room.join('alice', a)!;
  const alice = room.players.find((p) => p.id === ida)!;
  alice.pos = { x: 0, y: EYE_HEIGHT, z: 0 };
  room.receive(ida, { t: 'chat', text: '/ice-blower' });
  hold(room, ida, 30);
  const frosted = a.inbox.flatMap((m) => (m.t === 'frost' ? m.on : []));
  assert.ok(frosted.length > 0, 'cells froze');
  assert.ok(
    frosted.some(([piece, face]) => piece === 0 && face === 2),
    'on the near side of the wall (its local +x, with the wall running along world x)',
  );
  // A second's spray leaves the wall solid ice for 1.5 m round where she aims: on its near face,
  // (u, v) is (x + 5, height), so the aim is at (5, 1.7).
  for (let i = 7; i <= 12; i++)
    for (let j = 1; j <= 5; j++) {
      const [u, v] = [(i + 0.5) * FROST_CELL, (j + 0.5) * FROST_CELL];
      if (Math.hypot(u - 5, v - 1.7) <= 1.5)
        assert.ok(room.structures.frost.has(0, 2, i, j), `cell ${i},${j} of the wall's face is frosted`);
    }
  const floor = frosted.find(([piece, face]) => piece === FLOOR && face === 0);
  assert.ok(floor, 'and on the floor under the spray');
  const [, , i, j] = floor;
  assert.equal(room.structures.footing((i + 0.5) * FROST_CELL, (j + 0.5) * FROST_CELL, 1).surface, 'ice');
  assert.ok(
    frosted.some(([piece, face]) => piece === 1 && face === 0),
    'on the mat',
  );
  assert.ok(
    !frosted.some(([piece, , i, j]) => piece === FLOOR && i >= 0 && i < 4 && j >= 7 && j < 9),
    'and none on the floor under it',
  );
  assert.equal(a.inbox.filter((m) => m.t === 'frost' && m.off.length).length, 0, 'nothing melted');

  const b = link();
  room.join('bob', b);
  const welcome = b.inbox[0];
  assert.ok(welcome.t === 'welcome' && welcome.frost.length === room.structures.frost.size, 'bob gets all of it');

  room.receive(ida, { t: 'chat', text: '/flamethrower' });
  const was = room.structures.frost.size;
  const heard = b.inbox.length;
  hold(room, ida, 30);
  const melted = b.inbox.slice(heard).flatMap((m) => (m.t === 'frost' ? m.off : []));
  assert.ok(melted.length > 0 && room.structures.frost.size === was - melted.length, 'the flame melts it');
  assert.ok(
    b.inbox.slice(heard).every((m) => m.t !== 'frost' || m.on.length === 0),
    'and freezes nothing',
  );
});

let seq = 1000;
function frame(pitch: number, actions: ItemAction[], yaw = 0, use: string | null = null): InputFrame {
  return { seq: seq++, mx: 0, my: 0, yaw, pitch, jump: false, reading: null, use, actions };
}

// One press of the shoot action: a tick with it held, then a tick released.
function press(room: Room, id: string, pitch = 0, scoped = false, yaw = 0): void {
  room.receive(id, { t: 'input', f: frame(pitch, scoped ? ['scope', 'shoot'] : ['shoot'], yaw) });
  room.step();
  room.receive(id, { t: 'input', f: frame(pitch, scoped ? ['scope'] : [], yaw) });
  room.step();
}

// A tick with every player's client sending an idle frame on time, as a browser does.
function tick(room: Room): void {
  for (const p of room.players) room.receive(p.id, { t: 'input', f: frame(p.pitch, [], p.yaw) });
  room.step();
}

// Hold the shoot action for `ticks` ticks.
function hold(room: Room, id: string, ticks: number, on = true): void {
  for (let i = 0; i < ticks; i++) {
    room.receive(id, { t: 'input', f: frame(0, on ? ['shoot'] : []) });
    room.step();
  }
}

test('room seats players, applies inputs on step, and broadcasts', () => {
  const room = new Room('t', { seed: 1 });
  const a = link();
  const b = link();
  const ida = room.join('  alice ', a)!;
  const idb = room.join('', b)!;
  assert.equal(a.inbox[0].t, 'welcome');
  assert.equal(b.inbox[0].t === 'welcome' && b.inbox[0].players.length, 2);
  assert.equal(a.inbox[1].t === 'join' && a.inbox[1].p.name, 'guest');

  room.receive(ida, {
    t: 'input',
    f: { seq: 1, mx: 0, my: 1, yaw: 0, pitch: 0, jump: false, reading: 'aws', actions: [] },
  });
  room.receive(ida, {
    t: 'input',
    f: { seq: 1, mx: 0, my: 1, yaw: 0, pitch: 0, jump: false, reading: null, actions: [] },
  });
  room.receive(ida, { t: 'nonsense' });
  const before = room.players.find((p) => p.id === ida)!.pos.z;
  room.step();
  const snap = b.inbox.at(-1)!;
  assert.equal(snap.t, 'snap');
  if (snap.t !== 'snap') return;
  const alice = snap.players.find((p) => p.id === ida)!;
  assert.ok(alice.pos.z > before);
  assert.equal(alice.lastSeq, 1);
  assert.equal(alice.reading, 'aws');
  assert.equal(snap.cubes.length, CUBE_IDS.length);

  room.leave(idb);
  assert.equal(a.inbox.at(-1)?.t, 'leave');
  assert.equal(room.playerCount, 1);
});

test('a late frame is stepped in its own place, waiting up to INPUT_WAIT_TICKS for it; past that the body moves on', () => {
  const room = new Room('late', { seed: 1, structures: new Structures([]) });
  const [ida, idb, idc] = ['alice', 'bob', 'carol'].map((name) => room.join(name, link())!);
  const [alice, bob, carol] = [ida, idb, idc].map((id) => room.players.find((p) => p.id === id)!);
  const up = EYE_HEIGHT + 20;
  for (const p of [alice, bob, carol]) p.pos = { x: p.pos.x, y: up, z: p.pos.z };
  // Alice's frames come on time, falling; bob's first five come together on the sixth tick, after a
  // stall, and he ends where she does; carol sends none.
  const send = (id: string) => room.receive(id, { t: 'input', f: frame(0, []) });
  for (let i = 0; i < 9; i++) {
    send(ida);
    if (i === 5) for (let j = 0; j < 5; j++) send(idb);
    if (i >= 5) send(idb);
    room.step();
  }
  assert.ok(alice.pos.y < up);
  assert.equal(bob.pos.y, alice.pos.y);
  for (let i = 9; i < INPUT_WAIT_TICKS; i++) room.step();
  assert.equal(carol.pos.y, up, 'held for INPUT_WAIT_TICKS');
  room.step();
  assert.ok(carol.pos.y < up, 'then falls without her frames');
});

test('a rename is announced, shows in the next snapshot, and waits RENAME_SECONDS before another', () => {
  const room = new Room('names', { seed: 1 });
  const a = link();
  const b = link();
  const ida = room.join('alice', a)!;
  room.join('bob', b);
  const alice = () => room.players.find((p) => p.id === ida)!;
  room.receive(ida, { t: 'rename', name: '  ali  ' });
  assert.deepEqual(b.inbox.at(-1), { t: 'system', text: 'alice is now called ali' });
  room.step();
  const snap = b.inbox.at(-1)!;
  assert.ok(snap.t === 'snap' && snap.players.find((p) => p.id === ida)?.name === 'ali');

  room.receive(ida, { t: 'rename', name: 'al' });
  assert.deepEqual(a.inbox.at(-1), { t: 'refused', text: 'you can rename again in a few seconds' });
  assert.equal(alice().name, 'ali', 'too soon');

  for (let i = 0; i < RENAME_SECONDS * TICK_RATE; i++) room.step();
  room.receive(ida, { t: 'rename', name: ' \u0007 ' });
  assert.equal(alice().name, 'ali', 'nothing left of it');
  room.receive(ida, { t: 'rename', name: 'al' });
  assert.equal(alice().name, 'al');
});

// The room's game as a client was last told of it, in its welcome or since.
function told(l: { inbox: ServerMessage[] }): GameState {
  const last = [...l.inbox].reverse().find((m) => m.t === 'game' || m.t === 'welcome');
  assert.ok(last && (last.t === 'game' || last.t === 'welcome'));
  return last.game;
}

// A game's room as its master finds it brings bots of its own; most tests are about the people alone,
// the master first on the first team where a game has teams.
function withoutBots(room: Room, master: string, l: { inbox: ServerMessage[] }): void {
  while (told(l).bots.length > 0) room.receive(master, { t: 'settings', change: { bots: 'fewer' } });
  room.receive(master, { t: 'settings', change: { move: master, to: 0 } });
}

test("a room has a master: whoever made it, told to everyone, whose leaving ends the room, and in freeplay whose to set the room's theme; a room nobody made has none", () => {
  const ends: string[] = [];
  const room = new Room('derby', { seed: 1, mode: 'racing', onEnd: (why) => ends.push(why) });
  const closed: string[] = [];
  const seat = (name: string) => ({ ...link(), close: (why: string) => closed.push(`${name}: ${why}`) });
  const [a, b, c] = [seat('alice'), seat('bob'), seat('carol')];
  // Bob, told the code, is seated before the room's maker, and isn't its master for that.
  const idb = room.join('bob', b)!;
  assert.deepEqual([told(b).mode, told(b).master], ['racing', null]);
  const ida = room.join('alice', a, { made: true })!;
  assert.deepEqual([told(a).master, told(b).master], [ida, ida]);
  room.receive(ida, { t: 'settings', change: { audibility: 'team' } });
  assert.equal(told(b).audibility, 'proximity', 'a race has no teams to keep voices to');
  room.receive(ida, { t: 'settings', change: { audibility: 'static' } });
  assert.equal(told(b).audibility, 'static');
  room.join('carol', c, { made: true });
  assert.equal(told(c).master, ida, 'the room has its master: nobody takes it over');

  room.leave(idb);
  assert.deepEqual([closed, ends], [[], []], 'anyone else leaving is one seat gone');
  room.leave(ida);
  assert.deepEqual(closed, [`carol: ${MASTER_LEFT}`], 'everyone left in it is told why it closed');
  assert.deepEqual(ends, [MASTER_LEFT], 'and its host that it ended');
  assert.equal(room.join('dave', link()), null, 'nobody is seated in it again');

  const free = new Room('free', { seed: 1, onEnd: (why) => ends.push(why) });
  const [d, e] = [link(), link()];
  const idd = free.join('dave', d, { made: true })!;
  const ide = free.join('erin', e)!;
  const { scenery, ...rest } = told(d);
  assert.ok(scenery.pick === 'dynamic' && typeof scenery.time === 'object', 'on a clock of its own');
  assert.deepEqual(
    rest,
    {
      mode: 'freeplay',
      master: idd,
      phase: null,
      podium: null,
      until: null,
      bots: [],
      botSkins: 'all',
      soundtrack: null,
      audibility: 'proximity',
      theme: { pick: 'shuffle', on: null, paused: false },
    },
    'a master, the shuffle and no game',
  );
  free.step();
  const first = told(d).theme.on;
  assert.ok(first && MUSIC[first].fit.includes('lobby'), `the shuffle is on a lobby piece: ${first}`);
  for (let i = 0; i < SHUFFLE_SECONDS * TICK_RATE; i++) free.step();
  const second = told(d).theme.on;
  assert.notEqual(second, first, 'and moves on');
  free.receive(idd, { t: 'settings', change: { control: 'pause' } });
  for (let i = 0; i < SHUFFLE_SECONDS * TICK_RATE; i++) free.step();
  assert.deepEqual(told(d).theme, { pick: 'shuffle', on: second, paused: true }, 'held while paused');
  free.receive(idd, { t: 'settings', change: { control: 'back' } });
  assert.deepEqual(told(d).theme, { pick: 'shuffle', on: first, paused: false }, 'and back to the last');
  free.receive(idd, { t: 'game', do: 'start' });
  assert.equal(told(d).phase, null, 'nothing to start');
  free.receive(ide, { t: 'settings', change: { theme: 'rake-hornpipe' } });
  assert.equal(told(e).theme.pick, 'shuffle', "the theme is its master's to set");
  free.receive(idd, { t: 'settings', change: { theme: 'rake-hornpipe' } });
  assert.deepEqual(told(e).theme, { pick: 'rake-hornpipe', on: 'rake-hornpipe', paused: false });
  free.receive(ide, { t: 'settings', change: picked('retro') });
  assert.equal(told(e).scenery.pick, 'dynamic', 'as its scenery is');
  free.receive(idd, { t: 'settings', change: picked('tundra') });
  const { seed, ...held } = told(e).scenery;
  assert.deepEqual(held, { pick: 'tundra', day: 'tundra', time: heldAt(12) }, 'held at that day, at noon');
  assert.ok(Number.isInteger(seed), 'with a seed of its own');
  free.receive(idd, { t: 'settings', change: { scenery: 'retro', hour: 12 } });
  assert.equal(told(e).scenery.pick, 'tundra', 'never Retro at noon');
  const hours = (from: Parameters<typeof stepTime>[0], steps: number) =>
    Array.from({ length: 4 }, (_, i) => stepTime(from, steps * (i + 1)));
  assert.deepEqual(
    hours(picked('tundra'), 3).map(({ scenery, hour }) => `${scenery} ${hour}`),
    ['tundra 13.5', 'tundra 15', 'tundra 16.5', 'retro 18'],
    'an hour stepped into the evening selects Retro',
  );
  assert.deepEqual(
    hours({ scenery: 'retro', hour: 23 }, 5).map(({ scenery, hour }) => `${scenery} ${hour}`),
    ['retro 1.5', 'retro 4', 'grassland 6.5', 'grassland 9'],
    'round midnight, and out of the night into the first day',
  );
  free.receive(ide, { t: 'settings', change: { audibility: 'static' } });
  free.receive(idd, { t: 'settings', change: { audibility: 'invalid' } });
  assert.equal(free.game.audibility, 'proximity');
  free.receive(idd, { t: 'settings', change: { audibility: 'static' } });
  assert.equal(told(e).audibility, 'static');
  const late = link();
  free.join('late', late);
  assert.equal(told(late).audibility, 'static');
  free.receive(idd, { t: 'settings', change: { audibility: 'proximity' } });
  assert.equal(told(late).audibility, 'proximity');
  free.leave(idd);
  assert.deepEqual(ends, [MASTER_LEFT, MASTER_LEFT], 'and ends with its master leaving');

  const global = new Room('global', { seed: 1, scenery: picked('retro') });
  const f = link();
  global.join('frank', f);
  assert.equal(told(f).master, null, 'nobody made global');
  assert.deepEqual(told(f).scenery.time, heldAt(0), 'in the scenery it was made in');
});

test('an icy day hangs icicles under an eave: touching one, with nothing between, breaks it off for everyone and costs a heart, and it grows back', () => {
  const deck: Structure = { kind: 'box', x: 0, z: 0, y: 6, w: 10, d: 10, h: 0.3 };
  const room = new Room('icicles', { seed: 1, scenery: picked('tundra'), structures: new Structures([deck]) });
  const a = link();
  const ida = room.join('alice', a)!;
  const alice = room.players.find((p) => p.id === ida)!;
  tick(room);
  const id = room.props.list.findIndex((prop) => prop.y === 6);
  assert.ok(id >= 0, 'one hangs from the deck');
  const icicle = room.props.list[id];
  assert.ok(Math.max(Math.abs(icicle.x), Math.abs(icicle.z)) < 5, "inside the deck's edge");
  assert.ok(room.props.reach(id, room.tick) > 0, 'grown, by day');

  alice.pos = { x: icicle.x, y: 6.3 + EYE_HEIGHT, z: icicle.z };
  tick(room);
  assert.ok(room.props.reach(id, room.tick) > 0, 'stood on the deck over it, the deck is between');
  assert.equal(alice.hearts, MAX_HEARTS);

  alice.pos = { x: icicle.x, y: icicle.y - 0.3, z: icicle.z };
  const heard = a.inbox.length;
  tick(room);
  const since = a.inbox.slice(heard);
  assert.ok(
    since.some((m) => m.t === 'broke' && m.props.includes(id)),
    'everyone is told it broke',
  );
  assert.equal(since.filter((m) => m.t === 'hit' && m.victim === ida && m.damage === 1).length, 1, 'for a heart');
  assert.equal(room.props.reach(id, room.tick), 0, 'and it is gone');

  const b = link();
  room.join('bob', b);
  const welcome = b.inbox[0];
  assert.ok(welcome.t === 'welcome' && welcome.broken.some(([prop]) => prop === id), 'as whoever joins is told');

  for (let i = 0; i < (ICICLE.gone + ICICLE.regrows) * TICK_RATE; i++) room.step();
  assert.equal(room.props.reach(id, room.tick), icicle.length, 'until it has grown back');
});

test("an icy day lays ice while it's light, along a road's sides far more than down its middle, and it's ice underfoot", () => {
  const day: Scenery = { day: 'tundra', time: heldAt(12), seed: 7 };
  assert.equal(iceAt({ ...day, time: heldAt(0) }, 0), null, 'none by night');
  assert.equal(iceAt({ ...day, day: 'grassland' }, 0), null, 'nor on a day that lays none');
  const ice = iceAt(day, 0);
  assert.ok(ice);
  // Along the Krusty Krab's road, which runs straight down z = 0.
  const along = Array.from({ length: 150 }, (_, i) => -320 + i);
  const side = along.filter((x) => iced(ice, x, 9, offRoad(x, 0, 9)));
  const middle = along.filter((x) => iced(ice, x, 0, offRoad(x, 0, 0)));
  assert.ok(
    side.length > 40 && middle.length < side.length / 5,
    `${side.length} at its side, ${middle.length} down its middle`,
  );
  const structures = new Structures([]);
  assert.equal(structures.footing(side[0], 9, 0.5).surface, 'hard');
  structures.ice = ice;
  assert.equal(structures.footing(side[0], 9, 0.5).surface, 'ice');
});

test('Retro follows the night cycle in room links and across both twilight boundaries', () => {
  const read = (query: string) => sceneryIn((key) => new URLSearchParams(query).get(key));
  assert.deepEqual(read('scenery=retro'), { scenery: 'retro', hour: 0 });
  assert.deepEqual(read('scenery=retro&hour=23.5'), { scenery: 'retro', hour: 23.5 });
  assert.equal(read('scenery=retro&hour=12'), null);
  for (const scenery of [...NIGHT_IDS, ...DAY_IDS]) {
    for (const hour of [0, 6, 6.5, 12, 17.5, 18, 23.5]) {
      const night = hour <= 6 || hour >= 18;
      assert.equal(isSceneryChange({ scenery, hour }), night === NIGHT_IDS.some((id) => id === scenery));
    }
  }
  assert.deepEqual(stepTime({ scenery: 'grassland', hour: 6.5 }, -1), { scenery: 'retro', hour: 6 });
  assert.deepEqual(stepTime({ scenery: 'retro', hour: 18 }, -1), { scenery: 'grassland', hour: 17.5 });
});

test('Retro lights use the room seed and four-hour blocks even at a held midnight', () => {
  const held: Scenery = { day: 'grassland', time: heldAt(0), seed: 0 };
  const at = (seconds: number, seed = 0) => retroLightsAt({ ...held, seed }, seconds * TICK_RATE);
  const block = 2 * HOURS.dawn;
  assert.deepEqual(at(10), { aurora: 1, disco: 0 });
  assert.deepEqual(at(block - 2), { aurora: 0.5, disco: 0 });
  assert.deepEqual(at(block), { aurora: 0, disco: 0 });
  assert.deepEqual(at(block + 2), { aurora: 0, disco: 0.5 });
  assert.deepEqual(at(block + 20), at(20, 1));
  assert.deepEqual(at(20, 4), { aurora: 0, disco: 0 });
  let auroras = 0,
    discos = 0;
  for (let i = 0; i < 10000; i++) {
    const { aurora, disco } = at(i * block + 50);
    assert.ok(aurora + disco <= 1);
    auroras += aurora;
    discos += disco;
  }
  assert.ok(Math.abs(auroras - 5000) < 200 && Math.abs(discos - 2500) < 200);
});

test("weather's spells: one of its length somewhere in every stretch of the clock's hours, by the scenery's seed, a share of them hard", () => {
  const scenery: Scenery = { day: 'tundra', time: heldAt(12), seed: 7 };
  const stretch = 6 * (HOURS.dawn / 2); // seconds in six of the clock's hours
  const seconds = (from: number, of: Scenery) =>
    Array.from({ length: stretch }, (_, s) => spellAt({ every: 6, lasts: 3, hard: 0.25 }, of, (from + s) * TICK_RATE));
  for (const from of [0, stretch, 5 * stretch]) {
    const spell = seconds(from, scenery).filter((s) => s !== null);
    assert.equal(spell.length, stretch / 2);
    assert.ok(spell[0].run < 1 && spell[spell.length - 1].left <= 1, 'run from its start to its end');
    assert.ok(new Set(spell.map((s) => s.hard)).size === 1, 'hard or not all through');
  }
  const hard = Array.from({ length: 400 }, (_, i) => seconds(i * stretch, scenery).find((s) => s !== null)?.hard);
  const share = hard.filter(Boolean).length / hard.length;
  assert.ok(share > 0.18 && share < 0.32, `a quarter of them hard, not ${share}`);
  const starts = [1, 2, 3, 4].map((seed) => seconds(0, { ...scenery, seed }).findIndex((s) => s !== null));
  assert.ok(new Set(starts).size > 1, 'begun somewhere else by another seed');
});

test("a room's clock: night from 7pm, the light coming up through dawn and down through dusk, the sun and the moon half a turn apart and both up at twilight", () => {
  const clock = { day: 'grassland', time: { from: 30 }, seed: 0 } as const;
  const at = (seconds: number) => daylightAt(clock, 30 + seconds * TICK_RATE);
  assert.deepEqual(
    [0, HOURS.night, HOURS.night + HOURS.dawn].map((seconds) => hourAt(clock, 30 + seconds * TICK_RATE)),
    [19, 5, 7],
  );
  const turn = HOURS.night + HOURS.dawn + HOURS.day + HOURS.dusk;
  assert.deepEqual(at(HOURS.night / 2), { light: 0, sun: 0, moon: 0.5 });
  assert.equal(at(HOURS.night + HOURS.dawn / 2).light, 0.5);
  const noon = at(HOURS.night + HOURS.dawn + HOURS.day / 2);
  assert.deepEqual(noon, { light: 1, sun: 0.5, moon: 0 });
  assert.equal(at(turn - HOURS.dusk / 4).light, 0.25);
  const dusk = at(turn - HOURS.dusk / 2);
  assert.ok(dusk.moon > 0 && Math.abs(dusk.moon - (1 - dusk.sun)) < 1e-9, 'the moon as far up as the sun is from down');
  assert.deepEqual(at(turn + HOURS.night / 2), { light: 0, sun: 0, moon: 0.5 }, 'and round again');
});

test("a game's flow: its master starts it from the lobby, counted down, on a world cleared with everyone in a new body, and ends it back to the lobby", () => {
  const room = new Room('flow', { seed: 2, mode: 'shootout', structures: new Structures([]), pickupAreas: [] });
  const [a, b] = [link(), link()];
  const ida = room.join('alice', a, { made: true })!;
  withoutBots(room, ida, a);
  const idb = room.join('bob', b)!;
  let botClosed = '';
  const idc = room.join('circle-bot', { ...link(), close: (why: string) => (botClosed = why) }, { bot: true })!;
  const player = (id: string) => room.players.find((p) => p.id === id)!;
  const snap = () => {
    const last = [...a.inbox].reverse().find((m) => m.t === 'snap');
    assert.ok(last?.t === 'snap');
    return last;
  };
  // The lobby is left lived in: a dragon, a gun and three kills, a kart, frost, and a body's heart.
  room.receive(ida, { t: 'chat', text: '/light-dragon' });
  room.receive(idb, { t: 'chat', text: '/kart' });
  room.receive(idb, { t: 'chat', text: '/ice-blower' });
  hold(room, idb, 10);
  player(idb).kills = 3;
  const idd = room.join('dave', link())!;
  player(idd).dead = true;
  room.leave(idd);
  room.step();
  assert.ok(snap().karts.length === 1 && snap().pickups.length === 1 && room.structures.frost.size > 0);
  assert.equal(told(a).phase, 'lobby');
  // The lobby is somewhere to wait: its dead lie a few seconds with no death screen over them, and
  // are back no sooner for asking.
  const fall = () => {
    player(idb).pos.y += 100;
    while (!player(idb).dead) room.step();
    return room.tick;
  };
  const lobby = rulesOf(told(a)).dying(told(a));
  const died = fall();
  room.receive(idb, { t: 'respawn' });
  while (room.tick < died + lobby.seconds * TICK_RATE - 5) room.step();
  assert.ok(player(idb).dead, 'lying there until just short of it, whatever was asked');
  for (let i = 0; i < 10; i++) room.step();
  assert.ok(!player(idb).dead && player(idb).hearts === MAX_HEARTS, 'and back at full hearts');

  room.receive(idb, { t: 'game', do: 'start' });
  assert.equal(told(a).phase, 'lobby', "the game is its master's to start");
  const lobbyClock = told(a).scenery.time;
  room.receive(ida, { t: 'game', do: 'start' });
  const starts = room.tick + START_SECONDS * TICK_RATE;
  assert.deepEqual([told(b).phase, told(b).until], ['starting', starts], 'counted down for everyone');
  assert.ok(player(idc).dead, "the lobby's bots die as it starts");
  assert.equal(room.join('late-bot', link(), { bot: true }), null, 'and no bot is seated until the lobby is back');
  while (room.tick < starts) room.step();
  assert.equal(told(a).phase, 'starting');
  room.step();
  assert.equal(told(b).phase, 'playing');
  assert.notDeepEqual(told(b).scenery.time, lobbyClock, 'at a time of day of its own');
  assert.ok(
    snap().karts.length === 0 && snap().pickups.length === 0 && room.structures.frost.size === 0,
    'a clear world',
  );
  assert.ok(!room.players.some((p) => p.id === idc) && botClosed === 'dead', "the bot's seat is gone");
  const [alice, bob] = [player(ida), player(idb)];
  assert.deepEqual(
    [alice.avatar, alice.dragon, alice.hearts],
    ['standard', null, MAX_HEARTS],
    'off the dragon, on foot',
  );
  assert.deepEqual(
    [bob.item, bob.kills, bob.body],
    [null, 0, 3],
    'a new body, nothing in hand, the score from nothing',
  );
  // A game is people alone, so the bots' commands are refused through it, and nothing else is.
  for (const command of ['/circle-bot', '/kill-bots']) {
    room.receive(idb, { t: 'chat', text: command });
    assert.deepEqual(b.inbox.at(-1), { t: 'refused', text: 'not during a game' });
  }
  room.receive(idb, { t: 'chat', text: '/gun' });
  assert.equal(player(idb).item?.id, 'gun');
  // In the game the dead lie as freeplay's do: longer, under the death screen, back for the asking.
  const game = rulesOf(told(a)).dying(told(a));
  assert.ok(!lobby.screen && game.screen && game.seconds > lobby.seconds);
  fall();
  for (let i = 0; i < lobby.seconds * TICK_RATE + 10; i++) room.step();
  assert.ok(player(idb).dead, "past the lobby's time, still lying there");
  room.receive(idb, { t: 'respawn' });
  assert.ok(!player(idb).dead);

  room.receive(idb, { t: 'game', do: 'end' });
  assert.equal(told(a).phase, 'playing', "and its master's to end");
  room.receive(ida, { t: 'game', do: 'end' });
  assert.equal(told(b).phase, 'lobby');
  assert.equal(player(idb).body, 5, 'everyone back in the lobby in a new body');
  room.receive(idb, { t: 'chat', text: '/kill-bots' });
  assert.deepEqual(b.inbox.at(-1), { t: 'refused', text: 'no bots here' }, 'where a bot command is a command again');
});

test('a ghost: who joins a game being played comes in beside someone in it, and nothing they do touches the world, nor anything in it them, until the lobby is back', () => {
  const room = new Room('ghost', { seed: 6, mode: 'shootout', structures: new Structures([]), pickupAreas: [] });
  const [a, c] = [link(), link()];
  const ida = room.join('alice', a, { made: true })!;
  withoutBots(room, ida, a);
  const idb = room.join('bob', link())!;
  const player = (id: string) => room.players.find((p) => p.id === id)!;
  room.receive(ida, { t: 'game', do: 'start' });
  const idd = room.join('dave', link())!;
  assert.ok(!player(idd).ghost, 'in before the countdown is out, in the game');
  while (told(a).phase !== 'playing') room.step();

  const idc = room.join('carol', c)!;
  assert.ok(player(idc).ghost);
  const away = [ida, idb, idd].map((id) =>
    Math.hypot(player(id).pos.x - player(idc).pos.x, player(id).pos.z - player(idc).pos.z),
  );
  assert.ok(
    away.some((d) => Math.abs(d - 10) < 0.01),
    `10 m from someone: ${away.map((d) => d.toFixed(1))}`,
  );

  // In a line along +z: bob, carol 5 m in front of him, alice 5 m past her, each with a gun.
  const line = (id: string, z: number) => (player(id).pos = { x: 0, y: EYE_HEIGHT, z });
  [idb, idc, ida].forEach((id, i) => line(id, i * 5));
  for (const id of [idb, idc]) room.receive(id, { t: 'chat', text: '/gun' });
  room.step();
  press(room, idb);
  const hurt = player(ida).hearts;
  assert.ok(player(idc).hearts === MAX_HEARTS && hurt < MAX_HEARTS, "bob's shot goes through her to alice");
  press(room, idc);
  assert.equal(player(ida).hearts, hurt, 'and her own lands on nobody');
  room.receive(idc, { t: 'chat', text: '/ice-blower' });
  hold(room, idc, 10);
  assert.equal(room.structures.frost.size, 0, 'her spray frosts nothing');
  room.receive(idc, { t: 'chat', text: '/kart' });
  assert.deepEqual(c.inbox.at(-1), { t: 'refused', text: 'not as a ghost' });
  const near = player(ida).hearts;
  room.receive(idc, { t: 'chat', text: '/colgera' });
  room.step();
  assert.equal(player(idc).avatar, 'colgera', 'she may be a dragon');
  assert.equal(room.structures.frost.size, 0, 'that rises in no storm');
  assert.equal(player(ida).hearts, near);
  room.receive(idc, { t: 'chat', text: '/standard' });
  player(idc).pos.y += 100;
  for (let i = 0; i < 6 * TICK_RATE; i++) room.step();
  assert.deepEqual([player(idc).hearts, player(idc).dead], [MAX_HEARTS, false], 'no fall hurts her');

  room.receive(ida, { t: 'game', do: 'end' });
  assert.ok(!player(idc).ghost, 'a player like any, back in the lobby');
});

test("shootout's lobby: everyone goes on the team with the fewest, its master moves them, adds and takes away teams and sets the clock, and it starts only on even teams", () => {
  const room = new Room('teams', { seed: 7, mode: 'shootout', structures: new Structures([]), pickupAreas: [] });
  const a = link();
  const ida = room.join('alice', a, { made: true })!;
  withoutBots(room, ida, a);
  const [idb, idc] = ['bob', 'carol'].map((name) => room.join(name, link())!);
  const game = () => {
    const told_ = told(a);
    assert.ok(isShootout(told_));
    return told_;
  };
  const set = (id: string, change: unknown) => room.receive(id, { t: 'settings', change });
  assert.deepEqual(game().teams, [[ida, idc], [idb]]);
  assert.deepEqual(
    [...game().colours].sort(),
    TEAMS.map((_, i) => i),
    "the room's teams are every colour once",
  );
  room.receive(ida, { t: 'game', do: 'start' });
  assert.equal(game().phase, 'lobby', 'not on uneven teams');
  assert.equal(rulesOf(game()).starts(game()), 'every team needs the same number of players');

  set(idb, { teams: 3 });
  assert.equal(game().teams.length, 2, "it's its master's to set up");
  set(ida, { teams: 3 });
  set(ida, { move: idc, to: 2 });
  assert.deepEqual(game().teams, [[ida], [idb], [idc]]);
  set(ida, { clock: 95 });
  assert.equal(game().seconds, 90, 'the clock moves in steps');
  set(ida, { teams: 9 });
  assert.equal(game().teams.length, 4, 'as many teams as there can be');
  assert.equal(rulesOf(game()).starts(game()), 'every team needs a player');
  set(ida, { teams: 2 });
  assert.deepEqual(game().teams, [[ida, idc], [idb]], 'a team that goes has its players dealt round the rest');
  room.leave(idc);
  assert.deepEqual(game().teams, [[ida], [idb]], 'whoever leaves is off their team');

  room.receive(ida, { t: 'game', do: 'start' });
  assert.equal(game().phase, 'starting');
  set(ida, { teams: 3 });
  assert.equal(game().teams.length, 2, 'and set up in the lobby alone');
});

test("a shootout: the teams start apart indoors in their colours; a kill of the other side is three points, a death one off its team's and a suicide two, never below nothing, and a teammate's kill worth none; the clock out, the results stand, and the lobby is back in everyone's own colour", () => {
  const room = new Room('shootout', { seed: 8, mode: 'shootout', pickupAreas: [] });
  const a = link();
  const ida = room.join('alice', a, { made: true })!;
  withoutBots(room, ida, a);
  const [idb, idc, idd] = ['bob', 'carol', 'dave'].map((name) => room.join(name, link())!);
  const player = (id: string) => room.players.find((p) => p.id === id)!;
  const game = () => {
    const told_ = told(a);
    assert.ok(isShootout(told_));
    return told_;
  };
  assert.deepEqual(game().teams, [
    [ida, idc],
    [idb, idd],
  ]);
  const own = [ida, idb, idc, idd].map((id) => player(id).color);
  const pink = AVATARS.yoshi.colours!.pink;
  room.receive(idd, { t: 'chat', text: '/pink-yoshi' });
  room.receive(ida, { t: 'settings', change: { clock: 60 } });
  room.receive(ida, { t: 'settings', change: { audibility: 'team' } });
  assert.equal(voiceReach(game(), ida, idb), Infinity, 'in the lobby, with no sides, everyone hears everyone');
  room.receive(ida, { t: 'game', do: 'start' });
  while (game().phase !== 'playing') room.step();
  assert.deepEqual(
    [voiceReach(game(), ida, idc), voiceReach(game(), ida, idb)],
    [Infinity, 0],
    'and once it begins, only their teammates',
  );
  const ends = game().until!;
  assert.equal(ends - room.tick, 60 * TICK_RATE - 1, 'on its clock from the tick it began');

  assert.deepEqual(
    [ida, idb, idc, idd].map((id) => player(id).color),
    [teamAt(game(), 0).colour, teamAt(game(), 1).colour, teamAt(game(), 0).colour, pink],
    "a look worn in a colour of its own keeps it, whatever the team's",
  );
  room.receive(idd, { t: 'chat', text: '/standard' });
  assert.equal(player(idd).color, teamAt(game(), 1).colour, "and out of it, its player is in their team's");
  const roomOf = (id: string) =>
    INDOOR_ROOMS.findIndex((r) => {
      const { x, y, z } = player(id).pos;
      const across =
        r.kind === 'rect'
          ? Math.max(Math.abs(x - r.x) / r.w, Math.abs(z - r.z) / r.d) * 2
          : Math.hypot(x - r.x, z - r.z) / r.r;
      return across <= 1 && Math.abs(y - EYE_HEIGHT - r.y) < 2;
    });
  const rooms = [ida, idb, idc, idd].map(roomOf);
  assert.ok(
    rooms.every((r) => r >= 0),
    `everyone indoors: ${rooms}`,
  );
  assert.ok(
    ![rooms[0], rooms[2]].some((r) => r === rooms[1] || r === rooms[3]),
    `no room shared by the teams: ${rooms}`,
  );
  assert.deepEqual(rulesOf(game()).side(game(), idb), teamAt(game(), 1));
  const sees = (other: string) => rulesOf(game()).sees(game(), { id: ida, ghost: false }, other);
  assert.deepEqual(
    [sees(idc), sees(idb)],
    ['side', 'plain'],
    'a teammate is of their side, and the rest are shown plainly',
  );

  // One snipes another put 5 m in front of them on the open floor, through the head, each pair on
  // a line of its own, clear of whoever shot last.
  let lines = 0;
  const snipe = (shooter: string, victim: string) => {
    for (const id of [shooter, victim]) if (player(id).dead) room.receive(id, { t: 'respawn' });
    room.receive(shooter, { t: 'chat', text: '/sniper' });
    const x = 6 * lines++;
    player(shooter).pos = { x, y: EYE_HEIGHT, z: 0 };
    player(victim).pos = { x, y: EYE_HEIGHT, z: 5 };
    for (let i = 0; i < ITEMS.sniper.cooldownTicks; i++) room.step();
    player(victim).hearts = ONE_HEADSHOT;
    press(room, shooter, 0, true);
    assert.ok(player(victim).dead);
  };
  snipe(ida, idb);
  assert.deepEqual(game().points, [3, 0], 'three for the kill, and nothing to take off a team with none');
  snipe(idb, ida);
  assert.deepEqual(game().points, [2, 3]);
  snipe(idc, ida);
  assert.deepEqual(game().points, [1, 3], "a teammate's kill: the death alone");
  player(idd).pos.y += 300;
  while (!player(idd).dead) room.step();
  assert.deepEqual(game().points, [1, 1], 'a fall is a suicide');
  assert.deepEqual(
    rulesOf(game())
      .standings(game())
      .map((s) => [s.side.name, s.points, s.won]),
    [
      [teamAt(game(), 0).name, 1, true],
      [teamAt(game(), 1).name, 1, true],
    ],
  );

  while (room.tick < ends) room.step();
  assert.equal(game().phase, 'playing');
  room.step();
  assert.equal(game().phase, 'results');
  snipe(idb, ida);
  assert.deepEqual(game().points, [1, 1], 'nothing scores once it is over');
  while (game().phase === 'results') room.step();
  assert.equal(game().phase, 'ceremony');
  const stage = PODIUMS[game().podium!];
  assert.equal(stage.kind, 'platform');
  assert.ok(
    [ida, idb, idc, idd].every((id) => Math.abs(player(id).pos.y - EYE_HEIGHT - stage.y) < 0.01),
    'level, so nobody is up on it: everyone is in the crowd, on its floor',
  );
  while (game().phase === 'ceremony') room.step();
  assert.equal(game().phase, 'lobby');
  assert.deepEqual(
    [ida, idb, idc, idd].map((id) => player(id).color),
    own,
  );
  assert.equal(rulesOf(game()).side(game(), idb), null, 'and nobody is on a side');
  assert.equal(sees(idc), 'plain');
});

test("a race: racers start held on the grid in karts there's no getting out of; the first over the line starts the clock on the rest; whoever's kart blows up, or who runs out of time, is out of it and a ghost; places score, the next race puts everyone still here back on a grid in the places they came, to another soundtrack, and after the last the results stand", () => {
  const room = new Room('race', { seed: 9, mode: 'racing', pickupAreas: [] });
  const a = link();
  const ida = room.join('alice', a, { made: true })!;
  withoutBots(room, ida, a);
  const [idb, idc] = ['bob', 'carol'].map((name) => room.join(name, link())!);
  const player = (id: string) => room.players.find((p) => p.id === id)!;
  const kart = (id: string) => room.garage.list.find((k) => k.driver === id)!;
  const game = () => {
    const told_ = told(a);
    assert.ok(isRacing(told_));
    return told_;
  };
  const round = () => game().round!;
  room.receive(ida, { t: 'settings', change: { races: 2 } });
  room.receive(idb, { t: 'settings', change: { soundtrack: 'none' } });
  assert.deepEqual(game().soundtrack, { pick: 'random', on: null }, "the soundtrack is its master's to set");
  room.step();
  const lobby = game().theme.on;
  assert.ok(lobby && MUSIC[lobby].fit.includes('lobby'), `its lobby has a theme: ${lobby}`);
  room.receive(ida, { t: 'game', do: 'start' });
  while (game().phase !== 'playing') room.step();
  assert.ok(
    [ida, idb, idc].every((id) => player(id).riding),
    'everyone in a kart on the grid',
  );
  assert.equal(game().theme.on, null, 'until the game begins');
  const first = game().soundtrack!.on;
  assert.ok(first && MUSIC[first].fit.includes('racing'), `to one of racing's soundtracks: ${first}`);
  assert.equal(rulesOf(game()).track(game()), trackOf(round().track), 'its track is the floor in play');

  const from = { ...kart(ida).pos };
  for (let i = 0; i < TICK_RATE; i++) driving(room, ida, 1);
  driving(room, ida, 1, ['exit']);
  const moved = () => Math.hypot(kart(ida).pos.x - from.x, kart(ida).pos.z - from.z);
  assert.ok(moved() < 0.5 && player(ida).riding, `held where it stands, its driver in it: ${moved()}`);
  while (room.tick < round().go) room.step();
  for (let i = 0; i < 2 * TICK_RATE; i++) driving(room, ida, 1);
  assert.ok(moved() > 5, `and let go: ${moved()}`);

  // A kart put just over the line has finished.
  const over = (id: string) => {
    const track = trackOf(round().track);
    const s = spotAt(track, track.finish + 2);
    Object.assign(kart(id).pos, { x: s.x, y: s.y, z: s.z });
    room.step();
  };
  over(ida);
  assert.deepEqual([round().finished, round().closes], [[ida], room.tick - 1 + RACE.close * TICK_RATE]);
  for (let i = 0; i <= RACE.free * TICK_RATE; i++) room.step();
  assert.ok(
    player(ida).ghost && !player(ida).riding && room.garage.list.length === 2,
    'and let out a while on: a ghost, their kart gone with them',
  );
  room.garage.shoot(kart(idb).id, 99, ida);
  room.step();
  room.step();
  assert.ok(round().out.includes(idb) && player(idb).ghost, 'out with their kart, and a ghost');
  while (round().over === null) room.step();
  assert.deepEqual([round().out, player(idc).ghost], [[idb, idc], true], 'out of time');
  assert.deepEqual(game().points, [3, 0, 0], 'a point a racer for first');

  while (round().number === 0) room.step();
  assert.ok(
    [ida, idb, idc].every((id) => player(id).riding && !player(id).ghost),
    'the next race: all back on a grid',
  );
  assert.notEqual(game().soundtrack!.on, first, 'to another of its soundtracks');
  // The grid is the last race's places: its winner at the front, then the last to be out of it.
  const track = trackOf(round().track);
  const behind = (id: string) => {
    const { x, z } = kart(id).pos;
    return gridOf(track, 3).findIndex((spot) => Math.hypot(spot.x - x, spot.z - z) < 1);
  };
  assert.deepEqual([ida, idc, idb].map(behind), [0, 1, 2]);
  room.leave(idb);
  assert.ok(game().racers[1].gone && round().out.includes(idb), 'a leaver is out of it, and stays on the board');
  while (room.tick < round().go) room.step();
  // Flown through the sheet across the finish, off the side of the road, is over the line.
  const { middle, yaw } = finishOf(track);
  const thrown = (along: number) => {
    const out = ROAD_WIDTH / 2 + 8;
    const [x, z] = [middle.x + Math.cos(yaw) * out, middle.z - Math.sin(yaw) * out];
    const at = { x: x + Math.sin(yaw) * along, y: middle.y + 4, z: z + Math.cos(yaw) * along };
    Object.assign(kart(idc).pos, at);
    Object.assign(kart(idc).vel, { x: 0, y: 0, z: 0 });
    room.step();
  };
  thrown(-1);
  assert.deepEqual(round().finished, []);
  thrown(1);
  over(ida);
  assert.deepEqual(round().finished, [idc, ida]);
  assert.ok(round().over !== null, 'run, with nobody left racing');
  while (game().phase === 'playing') room.step();
  assert.equal(game().phase, 'results');
  assert.deepEqual(
    rulesOf(game())
      .standings(game())
      .map((s) => [s.side.name, s.points, s.won]),
    [
      ['alice', 5, true],
      ['carol', 3, false],
      ['bob', 0, false],
    ],
  );
  while (game().phase === 'results') room.step();
  const stage = PODIUMS[game().podium!];
  const up = (id: string) => Math.round((player(id).pos.y - EYE_HEIGHT - stage.y) * 10) / 10;
  const heights = stage.blocks.map((block) => block.h);
  assert.deepEqual(
    [game().phase, stage.kind, up(ida), up(idc), player(idc).ghost],
    ['ceremony', 'steps', heights[0], heights[1], false],
    'the winners are shown off: each on the step of their place, in a body',
  );
});

test("a game's bots: each added at the last one's level in a look of its own and stepped by its place; asked of the host as the game starts by the name it's to come as, in that look; the start waits for them, taking them in and no other bot, and begins without one that's slow, which is taken in as it comes, as one that was lost is; they play beside everyone, go with the game, and have missed it once it's over", () => {
  const asked: BotRequest[] = [];
  const room = new Room('derby', {
    seed: 5,
    mode: 'racing',
    pickupAreas: [],
    spawnBot: (req) => Promise.resolve(void asked.push(req)),
  });
  const a = link();
  const ida = room.join('alice', a, { made: true, room: 'derby' })!;
  const game = () => {
    const told_ = told(a);
    assert.ok(isRacing(told_));
    return told_;
  };
  const set = (change: unknown) => room.receive(ida, { t: 'settings', change });
  assert.deepEqual(
    game().bots.map((bot) => bot.level),
    [1, 2, 3, 4, 5],
    'a new room has a bot at each level, to make a field with its master',
  );
  assert.equal(game().bots.length, DEFAULT_BOTS);
  withoutBots(room, ida, a);
  room.receive(ida, { t: 'game', do: 'start' });
  assert.equal(game().phase, 'lobby', 'one racer is no race');
  set({ bots: 'more' });
  set({ bot: 0, level: 9 });
  assert.deepEqual(
    game().bots.map((bot) => bot.level),
    [BOT_LEVELS.first],
    'no level past the most',
  );
  set({ bot: 0, level: 1 });
  set({ bots: 'more' });
  set({ bots: 'more' });
  assert.deepEqual(
    game().bots.map((bot) => bot.level),
    [1, 1, 1],
    "each added at the last one's level",
  );
  set({ bots: 'fewer' });
  const named = () => game().bots.map(({ look }) => lookName(look.avatar, look.colour));
  const anyLooks = BOT_LOOKS.map(({ look }) => lookName(look.avatar, look.colour));
  assert.ok(named().every((look) => anyLooks.includes(look)) && named()[0] !== named()[1], 'no two alike');
  set({ skins: 'standard' });
  const standard = named();
  assert.ok(
    game().botSkins === 'standard' &&
      standard.every((look) => /^[a-z]+-standard$/.test(look)) &&
      standard[0] !== standard[1],
    'standard skins alone, in a colour each',
  );
  set({ bot: 1, look: 'another' });
  assert.ok(named()[1] !== standard[1] && named()[1] !== standard[0], 'drawn again, as none of them was');
  set({ skins: 'custom' });
  const looks = named();
  assert.ok(
    looks.every((look) => anyLooks.includes(look) && !look.endsWith('standard')) && looks[0] !== looks[1],
    'every skin but the standard body',
  );
  set({ bot: 0, level: 5 });
  assert.deepEqual(
    game().bots.map(({ level, look, id }) => [level, lookName(look.avatar, look.colour), id]),
    [
      [5, looks[0], null],
      [1, looks[1], null],
    ],
    'a level stepped, and the bot who it was',
  );
  asked.length = 0;
  room.receive(ida, { t: 'game', do: 'start' });
  assert.deepEqual(
    asked.map((req) => [req.bot, req.worker, req.name, req.avatar]),
    [
      ['racer', 'dumb', 'bot 1', looks[0]],
      ['racer', 'dumb', 'bot 2', looks[1]],
    ],
  );
  const givesUp = room.tick + BOT_WAIT * TICK_RATE;
  assert.deepEqual([game().phase, game().until], ['gathering', givesUp], 'waiting for them');
  assert.equal(room.join('circle-bot', link(), { bot: true }), null, 'no bot but its own');
  const bot = room.join('bot 1', link(), { bot: true })!;
  assert.deepEqual(
    game().bots.map(({ id }) => id),
    [bot, null],
    'which of its bots has come, for the bot to read its level by',
  );
  while (game().phase === 'gathering') room.step();
  assert.ok(room.tick >= givesUp, 'going on without bot 2, which was slow');
  while (game().phase === 'starting') room.step();
  assert.ok(room.tick >= givesUp + START_SECONDS * TICK_RATE, 'once counted down');
  assert.deepEqual(
    game().racers.map((racer) => racer.name),
    ['bot 1', 'alice'],
    'it races, in front of the people',
  );
  const seated = room.players.find((p) => p.id === bot)!;
  assert.ok(seated.riding && seated.bot, 'on the grid with everyone, a bot still');
  const late = room.join('bot 2', link(), { bot: true })!;
  assert.deepEqual(
    [game().racers.map((racer) => racer.name), game().bots.map(({ id }) => id)],
    [
      ['bot 1', 'alice', 'bot 2'],
      [bot, late],
    ],
    'the slow one races from when it comes',
  );
  assert.ok(room.players.find((p) => p.id === late)!.riding, 'off the grid');
  room.leave(late);
  assert.ok(room.join('bot 2', link(), { bot: true }), 'and one that was lost is let back in');
  room.leave(bot);
  const [racers, heard] = [game().racers.length, a.inbox.length];
  room.receive(ida, { t: 'game', do: 'end' });
  assert.deepEqual(
    room.players.map((p) => p.name),
    ['alice'],
    'gone with the game',
  );
  assert.ok(
    a.inbox
      .slice(heard)
      .every((m) => m.t !== 'game' || !isRacing(m.game) || m.game.phase === 'lobby' || m.game.racers.length === racers),
    'whose state is told whole until the lobby is back: its racers as they stood as its bots go',
  );
  assert.equal(room.join('bot 1', link(), { bot: true }), null, 'one that comes once it is over has missed it');
  room.receive(ida, { t: 'game', do: 'start' });
  for (const name of ['bot 1', 'bot 2']) room.join(name, link(), { bot: true });
  room.step();
  assert.equal(game().phase, 'starting', 'counted down as soon as the last of them is here');
  room.receive(ida, { t: 'game', do: 'end' });
  assert.deepEqual(
    game().bots.map(({ level, id }) => [level, id]),
    [
      [5, null],
      [1, null],
    ],
    'and set for the next as they were',
  );
});

test("a shootout's bots: each goes on the team with the fewest as it's added and is moved like anyone, and the one taken away is the last on the team with the most; they count toward even teams, are asked for as fighters, take their team's side and colour, one lying dead as it begins too, come back from the dead while it's played, and are on their teams still when it's over", () => {
  const asked: BotRequest[] = [];
  const room = new Room('melee', {
    seed: 3,
    mode: 'shootout',
    pickupAreas: [],
    spawnBot: (req) => Promise.resolve(void asked.push(req)),
  });
  const a = link();
  const ida = room.join('alice', a, { made: true, room: 'melee' })!;
  const player = (id: string) => room.players.find((p) => p.id === id)!;
  const game = () => {
    const told_ = told(a);
    assert.ok(isShootout(told_));
    return told_;
  };
  const set = (change: unknown) => room.receive(ida, { t: 'settings', change });
  assert.deepEqual(
    game().teams.map((team) => team.length),
    [(DEFAULT_BOTS + 1) / 2, (DEFAULT_BOTS + 1) / 2],
    'a new room has even teams, its master and its bots on them',
  );
  withoutBots(room, ida, a);
  for (let i = 0; i < 3; i++) set({ bots: 'more' });
  const [k1, k2, k3] = game().bots.map((bot) => bot.key);
  assert.deepEqual(
    game().teams,
    [
      [ida, k2],
      [k1, k3],
    ],
    'each on the team with the fewest',
  );
  set({ move: k3, to: 0 });
  assert.deepEqual(game().teams, [[ida, k2, k3], [k1]], 'moved as anyone is');
  set({ bots: 'fewer' });
  assert.deepEqual(game().teams, [[ida, k2], [k1]], 'the last on the team with the most is the one to go');
  assert.equal(rulesOf(game()).starts(game()), 'every team needs the same number of players');
  const idb = room.join('bob', link())!;
  assert.equal(rulesOf(game()).starts(game()), null, 'even, its bots counted');

  asked.length = 0;
  room.receive(ida, { t: 'game', do: 'start' });
  assert.deepEqual(
    asked.map((req) => [req.bot, req.worker, req.name]),
    [
      ['fighter', 'combat', 'bot 1'],
      ['fighter', 'combat', 'bot 2'],
    ],
  );
  const [bot1, bot2] = ['bot 1', 'bot 2'].map((name) => room.join(name, link(), { bot: true })!);
  player(bot2).dead = true; // shot through the countdown
  while (game().phase !== 'playing') room.step();
  assert.deepEqual(
    [bot1, bot2].map((id) => [rulesOf(game()).side(game(), id), player(id).color, player(id).dead]),
    [
      [teamAt(game(), 1), teamAt(game(), 1).colour, false],
      [teamAt(game(), 0), teamAt(game(), 0).colour, false],
    ],
    "each on its team, in its team's colour",
  );

  // Shot by the other side it costs its team as anyone does, and comes back as anyone does.
  room.receive(ida, { t: 'chat', text: '/sniper' });
  player(ida).pos = { x: 0, y: EYE_HEIGHT, z: 0 };
  player(bot1).pos = { x: 0, y: EYE_HEIGHT, z: 5 };
  for (let i = 0; i < ITEMS.sniper.cooldownTicks; i++) room.step();
  player(bot1).hearts = ONE_HEADSHOT;
  press(room, ida, 0, true);
  assert.ok(player(bot1).dead);
  assert.deepEqual(game().points, [3, 0]);
  const body = player(bot1).body;
  room.receive(bot1, { t: 'respawn' });
  assert.ok(!player(bot1).dead && player(bot1).body === body + 1, 'back from the dead');

  room.receive(ida, { t: 'game', do: 'end' });
  assert.deepEqual(
    room.players.map((p) => p.name),
    ['alice', 'bob'],
    'gone with the game',
  );
  assert.deepEqual(
    game().teams,
    [
      [ida, k2],
      [k1, idb],
    ],
    'and on their teams for the next',
  );
});

test('room calls onEmpty when the last player leaves', () => {
  let empty = 0;
  const room = new Room('t', { onEmpty: () => empty++ });
  const id = room.join('x', link())!;
  room.leave(id);
  assert.equal(empty, 1);
});

test('players spawn at random spots in every spawn area, on its floor, and the dead come back in the respawn areas', () => {
  const room = new Room('spawn', { seed: 3 });
  const inside = (r: Region, p: Vec3) =>
    r.kind === 'disc'
      ? Math.hypot(p.x - r.x, p.z - r.z) <= r.r
      : r.kind === 'rect' && Math.abs(p.x - r.x) <= r.w / 2 && Math.abs(p.z - r.z) <= r.d / 2;
  const comeIn = () => {
    const id = room.join('new', link())!;
    const me = room.players.find((p) => p.id === id)!;
    room.leave(id);
    return me;
  };
  const ghost = room.join('ghost', link())!;
  const comeBack = () => {
    room.players.find((p) => p.id === ghost)!.dead = true;
    room.receive(ghost, { t: 'respawn' });
    return room.players.find((p) => p.id === ghost)!;
  };
  for (const [areas, spawn, times] of [
    [SPAWN_AREAS, comeIn, 40],
    [RESPAWN_AREAS, comeBack, 120],
  ] as const) {
    const used = new Set<number>();
    const spots = new Set<string>();
    for (let i = 0; i < times; i++) {
      const me = spawn();
      const area = areas.findIndex(({ region }) => inside(region, me.pos));
      assert.ok(area >= 0, 'in a spawn area');
      used.add(area);
      spots.add(`${me.pos.x.toFixed(1)},${me.pos.z.toFixed(1)}`);
      const floor = areas[area].region.y;
      assert.ok(me.pos.y - EYE_HEIGHT <= floor + STEP_UP + 1e-9, 'on the floor, or a step up from it');
    }
    assert.equal(used.size, areas.length, 'every area gets some');
    assert.equal(spots.size, times, 'all different');
  }
});

test('/speedy boosts the sender and tell everyone in grey', () => {
  const room = new Room('cmd', { seed: 1 });
  const a = link();
  const b = link();
  const ida = room.join('alice', a)!;
  room.join('bob', b);
  const alice = room.players.find((p) => p.id === ida)!;
  room.receive(ida, { t: 'chat', text: '/speedy' });
  assert.equal(alice.boost, 20);
  const notice = b.inbox.at(-1)!;
  assert.deepEqual(notice, { t: 'system', text: 'alice increased their movement speed for 20s' });
  assert.ok(!b.inbox.some((m) => m.t === 'chat'), 'the command itself is not broadcast as chat');

  room.receive(ida, { t: 'chat', text: '/fly' });
  assert.deepEqual(a.inbox.at(-1), { t: 'refused', text: 'unknown command /fly' });
  assert.notDeepEqual(b.inbox.at(-1), { t: 'refused', text: 'unknown command /fly' }, 'only the sender is told');
});

test('/teleport goes to a spot, or the nearest clear of what is there, a player or else a place by name, answers a bad one, and refuses a dragon', () => {
  const room = new Room('teleport', { seed: 1 });
  const a = link();
  const ida = room.join('alice', a)!;
  const alice = room.players.find((p) => p.id === ida)!;
  room.receive(ida, { t: 'chat', text: '/teleport 4000 30 -200' });
  assert.deepEqual(alice.pos, { x: 4000, y: 30 + EYE_HEIGHT, z: -200 });
  const sent = (x: number, y: number, z: number) => {
    room.receive(ida, { t: 'chat', text: `/teleport ${x} ${y} ${z}` });
    return { x: alice.pos.x, y: alice.pos.y - EYE_HEIGHT, z: alice.pos.z };
  };
  assert.deepEqual(sent(5, -30, 5), { x: 5, y: 0, z: 5 }, 'up onto the floor from under it');
  const deck = { x: 0, z: 24 }; // the terrace's, with open air over and under it
  const top = WORLD_STRUCTURES.groundAt(deck.x, deck.z, Infinity);
  const under = WORLD_STRUCTURES.ceilingAt(deck.x, deck.z, top - 2) - (EYE_HEIGHT + CAPSULE_TOP);
  assert.deepEqual(sent(deck.x, top - 0.1, deck.z), { ...deck, y: top }, 'up out of the top of a deck');
  const down = sent(deck.x, under + 0.1, deck.z).y;
  assert.ok(Math.abs(down - under) < 1e-3, `down from the underside of one, at ${down}, not ${under}`);
  const idb = room.join('Terrace', link())!;
  const bob = room.players.find((p) => p.id === idb)!;
  const near = () => Math.hypot(alice.pos.x - bob.pos.x, alice.pos.z - bob.pos.z);
  room.receive(ida, { t: 'chat', text: '/t terrace' });
  assert.ok(near() <= 1 && near() > PLAYER_RADIUS, 'beside the player, who comes before the place');
  room.leave(idb);
  for (const area of AREAS) {
    room.receive(ida, { t: 'chat', text: `/t ${wordFor(area.name)}` });
    assert.equal(areaAt(alice.pos), area);
  }

  room.receive(ida, { t: 'chat', text: '/teleport' });
  assert.deepEqual(a.inbox.at(-1), { t: 'refused', text: TELEPORT_USAGE });
  room.receive(ida, { t: 'chat', text: '/teleport nowhere' });
  assert.equal(a.inbox.at(-1)?.t, 'refused');

  room.receive(ida, { t: 'chat', text: '/light-dragon' });
  const at = { ...alice.pos };
  room.receive(ida, { t: 'chat', text: '/teleport 4100 30 -200' });
  assert.equal(a.inbox.at(-1)?.t, 'refused');
  assert.deepEqual(alice.pos, at);
});

test('/gun then shoot: the server resolves the hit, kills the target, and the dead stop moving', () => {
  const room = new Room('gun', { seed: 5 });
  const a = link();
  const b = link();
  const ida = room.join('alice', a)!;
  const idb = room.join('bob', b)!;
  const alice = room.players.find((p) => p.id === ida)!;
  const bob = room.players.find((p) => p.id === idb)!;
  bob.pos = { x: alice.pos.x, y: alice.pos.y, z: alice.pos.z + 8 };

  press(room, ida, 0, false);
  assert.ok(!bob.dead, 'nothing to shoot with yet');
  room.receive(ida, { t: 'chat', text: '/gun' });
  assert.deepEqual(alice.item, { id: 'gun', locked: false, fuel: null });
  const chest = Math.atan2(0.8, 8);
  press(room, ida, chest, false);
  assert.equal(bob.hearts, MAX_HEARTS - ITEMS.gun.damage, "a body shot takes the gun's damage");
  assert.ok(!bob.dead, 'bob is directly ahead but not dead yet');
  assert.ok(
    b.inbox.some(
      (m) => m.t === 'hit' && m.victim === idb && m.shooter === ida && m.damage === 2 && !m.headshot && m.hearts === 8,
    ),
  );
  while (!bob.dead) {
    for (let i = 0; i < ITEMS.gun.cooldownTicks; i++) room.step();
    press(room, ida, chest, false);
  }
  assert.equal(bob.hearts, 0);
  assert.equal(b.inbox.filter((m) => m.t === 'hit').length, 5, 'ten hearts, two a shot');
  assert.ok(b.inbox.some((m) => m.t === 'kill' && m.victim === idb && m.shooter === ida));
  assert.ok(
    b.inbox.some((m) => m.t === 'kill' && m.item === 'gun' && !m.headshot),
    'the kill says what did it',
  );
  assert.equal(alice.kills, 1, 'and counts for the shooter');
  assert.equal(bob.kills, 0);

  const before = { ...bob.pos };
  room.receive(idb, {
    t: 'input',
    f: { seq: 1, mx: 0, my: 1, yaw: 0, pitch: 0, jump: true, reading: null, actions: [] },
  });
  room.step();
  assert.deepEqual(bob.pos, before, 'dead players cannot move or jump');

  const c = link();
  room.join('carol', c);
  const welcome = c.inbox[0];
  assert.ok(welcome.t === 'welcome' && welcome.players.find((p) => p.id === idb)!.dead, 'late joiners see who is dead');
});

test("lag compensation: a shot is judged where the target was on the shooter's screen", () => {
  const room = new Room('rewind', { seed: 5 });
  const ida = room.join('alice', link())!;
  const idb = room.join('bob', link())!;
  const alice = room.players.find((p) => p.id === ida)!;
  const bob = room.players.find((p) => p.id === idb)!;
  room.receive(ida, { t: 'chat', text: '/gun' });
  const chest = Math.atan2(0.8, 8);
  const shoot = (view?: number) => {
    room.receive(ida, { t: 'input', f: { ...frame(chest, ['shoot']), view } });
    room.step();
    room.receive(ida, { t: 'input', f: frame(chest, []) });
    for (let i = 0; i < ITEMS.gun.cooldownTicks; i++) room.step();
  };

  // Bob is dead ahead at tick `seen`, then strafes 6 ticks at run speed: 1.6 m to the side.
  bob.pos = { x: alice.pos.x, y: alice.pos.y, z: alice.pos.z + 8 };
  room.step();
  const seen = room.tick;
  for (let i = 0; i < 6; i++) {
    bob.pos = { ...bob.pos, x: bob.pos.x + MOVE_SPEED * TICK_DT };
    room.step();
  }

  shoot(seen);
  assert.equal(bob.hearts, MAX_HEARTS - ITEMS.gun.damage, 'alice saw bob dead ahead: a hit');
  shoot();
  assert.equal(bob.hearts, MAX_HEARTS - ITEMS.gun.damage, 'no view: judged against now, and bob has moved on');
  assert.ok(room.tick - seen > MAX_REWIND_TICKS);
  shoot(seen);
  assert.equal(bob.hearts, MAX_HEARTS - ITEMS.gun.damage, 'too far back to rewind: clamped, so it misses');
});

test('hearts: walking into one heals 3 up to full, a full player leaves it, and it comes back 30 s later', () => {
  const welcome = link();
  new Room('default-hearts', { seed: 1 }).join('a', welcome);
  const listed = PICKUP_AREAS.reduce((n, a) => n + a.count, 0);
  assert.equal(welcome.inbox[0].t === 'welcome' && welcome.inbox[0].pickups.length, listed, 'every area starts full');

  const area = {
    region: { kind: 'disc', x: 0, z: 0, r: 4, y: 0 },
    kind: 'heart',
    count: 1,
    respawnSeconds: 30,
  } as const;
  const room = new Room('hearts', { seed: 2, structures: new Structures([]), pickupAreas: [area] });
  const a = link();
  const id = room.join('alice', a)!;
  const alice = room.players.find((p) => p.id === id)!;
  const hearts = () => {
    const snap = [...a.inbox].reverse().find((m) => m.t === 'snap');
    return snap?.t === 'snap' ? snap.pickups : [];
  };
  room.step();
  const [heart] = hearts();
  Object.assign(alice.pos, { x: heart.x, z: heart.z });
  room.step();
  assert.equal(hearts().length, 1, 'full health: left where it is');
  alice.hearts = 8.5;
  room.step();
  assert.equal(alice.hearts, MAX_HEARTS, 'healed, capped at full');
  assert.equal(hearts().length, 0);
  for (let i = 0; i < TICK_RATE * 30; i++) room.step();
  assert.equal(hearts().length, 1, 'another 30 s later');
});

test("a dead player's body leaves a big heart that stays where it lay, heals 10, and goes for good, or after a minute", () => {
  const room = new Room('corpse', { seed: 4, structures: new Structures([]), pickupAreas: [] });
  const a = link();
  const ida = room.join('alice', a)!;
  const idb = room.join('bob', link())!;
  const alice = room.players.find((p) => p.id === ida)!;
  const bob = room.players.find((p) => p.id === idb)!;
  bob.dead = true;
  room.leave(idb);
  for (let i = 0; i < TICK_RATE * 5; i++) room.step(); // it bobs and spins, but stays put
  const pickups = () => {
    const snap = [...a.inbox].reverse().find((m) => m.t === 'snap');
    return snap?.t === 'snap' ? snap.pickups : [];
  };
  const [drop] = pickups();
  assert.equal(drop?.kind, 'big-heart');
  assert.deepEqual(drop.from, { avatar: bob.avatar, color: bob.color }, 'his to look at');
  assert.ok(Math.hypot(drop.x - bob.pos.x, drop.z - bob.pos.z) < 0.01, 'where the body was');
  alice.hearts = 1;
  Object.assign(alice.pos, { x: drop.x, z: drop.z });
  room.step();
  assert.equal(alice.hearts, MAX_HEARTS, 'back to full');
  for (let i = 0; i < TICK_RATE * 60; i++) room.step();
  assert.equal(pickups().length, 0, 'and it never comes back');
  const idc = room.join('carol', link())!;
  room.players.find((p) => p.id === idc)!.dead = true;
  room.leave(idc);
  room.step();
  assert.ok(Math.abs((pickups()[0]?.left ?? 0) - DROP_SECONDS) < 0.1, 'one left untaken counts down');
  for (let i = 0; i < TICK_RATE * DROP_SECONDS; i++) room.step();
  assert.equal(pickups().length, 0, 'and goes when it runs out');
});

test('a hard landing hurts like a shot with no shooter, a fatal one is announced as a fall, and the ground past the edge bleeds a heart a half second', () => {
  const room = new Room('falls', { seed: 3, structures: new Structures([]) });
  const a = link();
  const id = room.join('alice', a)!;
  const alice = room.players.find((p) => p.id === id)!;
  const fall = (feet: number) => {
    alice.pos.y = feet + EYE_HEIGHT;
    for (let i = 0; i < TICK_RATE * 3; i++) room.step();
  };
  fall(41);
  assert.deepEqual(
    a.inbox.find((m) => m.t === 'hit'),
    { t: 'hit', shooter: null, victim: id, damage: 5, headshot: null, hearts: MAX_HEARTS - 5 },
  );
  fall(14);
  assert.equal(alice.hearts, MAX_HEARTS - 5, 'under 15 m is free');
  fall(70);
  assert.ok(alice.dead);
  assert.ok(a.inbox.some((m) => m.t === 'fell' && m.victim === id));

  // A step down onto the ground past the edge (at a bearing of 340°, clear of the fan and the
  // bridge) hurts nothing as a fall, then a heart every half second it stays down there.
  const b = link();
  const bobId = room.join('bob', b)!;
  const bob = room.players.find((p) => p.id === bobId)!;
  bob.pos = {
    x: 60 * Math.cos((340 * Math.PI) / 180),
    y: OUTSIDE_HEIGHT + 1 + EYE_HEIGHT,
    z: 60 * Math.sin((340 * Math.PI) / 180),
  };
  for (let i = 0; i < TICK_RATE * 2; i++) room.step();
  assert.ok(!bob.dead && bob.hearts < MAX_HEARTS, `${bob.hearts} hearts`);
  for (let i = 0; i < TICK_RATE * 5; i++) room.step();
  assert.ok(bob.dead);
  assert.ok(b.inbox.some((m) => m.t === 'out' && m.victim === bobId));
});

test('commands and their shortcuts swap items freely, gear goes on beside, items stay, and the gun only reaches 20 m', () => {
  const room = new Room('items', { seed: 6 });
  const a = link();
  const b = link();
  const ida = room.join('alice', a)!;
  const idb = room.join('bob', b)!;
  const alice = room.players.find((p) => p.id === ida)!;
  const bob = room.players.find((p) => p.id === idb)!;
  bob.pos = { x: alice.pos.x, y: alice.pos.y, z: alice.pos.z + 25 };

  room.receive(ida, { t: 'chat', text: '/gun' });
  room.receive(ida, { t: 'chat', text: '/sniper' });
  assert.equal(alice.item?.id, 'sniper', 'swapped');
  assert.ok(b.inbox.some((m) => m.t === 'system' && m.text === 'alice swapped their gun for a sniper'));
  room.receive(ida, { t: 'chat', text: '/gun' });
  assert.equal(alice.item?.id, 'gun', 'and back');

  press(room, ida, 0, false);
  assert.equal(bob.hearts, MAX_HEARTS, '25 m is past the gun');

  for (let i = 0; i < 30 * 60; i++) room.step();
  assert.equal(alice.item?.id, 'gun', 'still armed a minute later');
  room.receive(ida, { t: 'chat', text: '/sniper' });
  assert.equal(room.players.find((p) => p.id === ida)!.item?.id, 'sniper');
  press(room, ida, 0, false);
  assert.ok(!bob.dead, 'the sniper only fires while scoped');
  press(room, ida, 0, true);
  assert.ok(bob.hearts <= MAX_HEARTS - ONE_HEADSHOT, 'scoped, the sniper reaches 25 m');

  for (const [command, item] of [
    ['/g', 'gun'],
    ['/ft', 'flamethrower'],
  ] as const) {
    room.receive(ida, { t: 'chat', text: command });
    assert.equal(alice.item?.id, item);
  }
  room.receive(ida, { t: 'chat', text: '/j' });
  assert.equal(alice.gear?.id, 'jetpack', 'gear goes on beside the weapon');
  assert.equal(alice.item?.id, 'flamethrower');

  room.receive(ida, { t: 'chat', text: '/unequip' });
  assert.equal(alice.item, null, '/unequip puts the weapon down');
  assert.equal(alice.gear, null, 'and takes the gear off');
});

test('the dead: a person comes back after 10 s, or at once when they ask, in their own seat with their score, in a new body where the old one leaves its heart; a dead bot is dropped after 5 s', () => {
  const room = new Room('respawn', { seed: 5, pickupAreas: [] });
  const a = link();
  const ida = room.join('alice', a)!;
  room.receive(ida, { t: 'chat', text: '/sniper' });
  const closed: string[] = [];
  const closing = (who: string) => ({ ...link(), close: () => closed.push(who) });
  const idb = room.join('bob', closing('bob'))!;
  const idc = room.join('circle-bot', closing('bot'), { bot: true })!;
  const player = (id: string) => room.players.find((p) => p.id === id)!;
  // Alice snipes whoever is put 5 m in front of her, through the head.
  const snipe = (victim: string) => {
    const alice = player(ida);
    player(victim).pos = { x: alice.pos.x, y: alice.pos.y, z: alice.pos.z + 5 };
    for (let i = 0; i < ITEMS.sniper.cooldownTicks; i++) room.step();
    player(victim).hearts = ONE_HEADSHOT;
    press(room, ida, 0, true);
    assert.ok(player(victim).dead);
  };
  room.receive(idb, { t: 'chat', text: '/gun' });
  player(idb).kills = 2;
  snipe(idb);
  const died = room.tick - 1; // on the press, a tick before its release
  snipe(idc);
  const lay = { ...player(idb).pos };

  while (room.tick < died + rulesOf(told(a)).dying(told(a)).seconds * TICK_RATE - 5) room.step();
  assert.ok(player(idb).dead, 'still lying there just short of 10 s');
  assert.deepEqual(closed, ['bot'], 'the bot was dropped on the way, its connection closed');
  assert.ok(!room.players.some((p) => p.id === idc));
  const seen = room.tick;
  for (let i = 0; i < 10; i++) room.step();
  const bob = player(idb);
  assert.ok(!bob.dead && bob.hearts === MAX_HEARTS && bob.item === null, 'a new body, with nothing in hand');
  assert.ok(Math.hypot(bob.pos.x - lay.x, bob.pos.z - lay.z) > 1, 'somewhere else');
  assert.deepEqual([bob.name, bob.kills, bob.deaths], ['bob', 2, 1], 'the same player, with their score');
  assert.deepEqual(closed, ['bot'], 'bob never left');
  assert.ok(!a.inbox.some((m) => m.t === 'leave' && m.id === idb));
  const snap = [...a.inbox].reverse().find((m) => m.t === 'snap')!;
  const hearts = snap.pickups.filter((p) => p.kind === 'big-heart');
  assert.equal(hearts.length, 2, "a heart each where bob's body and the bot's lay");
  assert.ok(hearts.some((p) => Math.hypot(p.x - lay.x, p.z - lay.z) < 0.01));
  // A shot at where the body lay, judged at a tick it lay there, finds nobody: bob isn't hit where he was.
  room.receive(ida, { t: 'input', f: { ...frame(0, ['scope', 'shoot']), view: seen } });
  room.step();
  assert.equal(player(idb).hearts, MAX_HEARTS);

  // Dead again as a dragon, bob asks to come back: at once, on foot. Out on open floor, where it fits.
  player(idb).pos = { x: 20, y: EYE_HEIGHT, z: 20 };
  room.receive(idb, { t: 'chat', text: '/light-dragon' });
  assert.equal(player(idb).avatar, 'light-dragon');
  player(idb).dead = true;
  room.receive(idb, { t: 'respawn' });
  assert.ok(!player(idb).dead && player(idb).avatar === 'standard' && player(idb).dragon === null);
});

test('looks: /elizabeth is for good, and /red recolours', () => {
  const room = new Room('av', { seed: 1 });
  const a = link();
  const b = link();
  const ida = room.join('ann', a, { avatar: 'elizabeth' })!;
  const idb = room.join('bob', b)!;
  const ann = room.players.find((p) => p.id === ida)!;
  const bob = room.players.find((p) => p.id === idb)!;
  assert.equal(ann.avatar, 'elizabeth');
  assert.equal(bob.avatar, 'standard');

  room.receive(idb, { t: 'chat', text: '/siwon' });
  assert.equal(bob.avatar, 'siwon');
  assert.ok(AVATARS.siwon.hidden);
  assert.ok(!BOT_LOOKS.some(({ look }) => look.avatar === 'siwon') && !CIRCLE_LOOKS.includes('siwon'));

  room.receive(idb, { t: 'chat', text: '/elizabeth' });
  assert.equal(bob.avatar, 'elizabeth');
  assert.ok(a.inbox.some((m) => m.t === 'system' && m.text === 'bob is now elizabeth'));
  for (let i = 0; i < 30 * 120; i++) room.step();
  assert.equal(bob.avatar, 'elizabeth', 'no timer: still elizabeth two minutes later');
  assert.equal(bob.item, null, 'looks change nothing else');
  room.receive(idb, { t: 'chat', text: '/elizabeth' });
  assert.deepEqual(b.inbox.at(-1), { t: 'refused', text: "you're already elizabeth" });
  room.receive(idb, { t: 'chat', text: '/standard' });
  assert.equal(bob.avatar, 'standard', 'and back by choice');

  room.receive(idb, { t: 'chat', text: '/sahur' });
  assert.deepEqual(b.inbox.at(-1), { t: 'refused', text: 'unknown command /sahur' }, 'a look goes by its command');
  room.receive(idb, { t: 'chat', text: '/tung' });
  assert.equal(bob.avatar, 'sahur');

  room.receive(idb, { t: 'chat', text: '/RED' });
  assert.equal(bob.color, NAMED_COLORS.red, 'a colour by name, any case');
  assert.equal(bob.avatar, 'standard', "a colour is the standard body's: back to it");
  assert.ok(a.inbox.some((m) => m.t === 'system' && m.text === 'bob is now red'));
  room.receive(ida, { t: 'chat', text: '/red' });
  assert.equal(ann.avatar, 'standard', 'a look chosen on joining is changed like any other');
  room.receive(idb, { t: 'chat', text: '/constructor' });
  assert.deepEqual(b.inbox.at(-1), { t: 'refused', text: 'unknown command /constructor' });

  const { green, red } = AVATARS.yoshi.colours!;
  room.receive(idb, { t: 'chat', text: '/red-yoshi' });
  assert.deepEqual([bob.avatar, bob.color], ['yoshi', red], 'a look that comes in colours, in one of them');
  assert.ok(a.inbox.some((m) => m.t === 'system' && m.text === 'bob is now red yoshi'));
  room.receive(idb, { t: 'chat', text: '/yoshi' });
  assert.deepEqual([bob.avatar, bob.color], ['yoshi', green], 'and by its own command, in its own');
  room.receive(idb, { t: 'chat', text: '/green-yoshi' });
  assert.deepEqual(b.inbox.at(-1), { t: 'refused', text: "you're already yoshi" });
  room.receive(ida, { t: 'chat', text: '/yoshi' });
  assert.equal(ann.color, green, "its wearer's colour is one of its own");
  room.receive(idb, { t: 'chat', text: '/mario' });
  room.receive(idb, { t: 'chat', text: '/standard' });
  assert.equal(bob.color, NAMED_COLORS.red, 'and out of it, back in his own');
  const idc = room.join('cy', link(), { avatar: 'yoshi', color: 'red' })!;
  assert.equal(room.players.find((p) => p.id === idc)!.color, red, 'and joined in, in the one asked for');
});

test('a headshot takes 2x the damage most of the time, 2.5x some and 3x now and then, and says which', () => {
  const deals = Array.from({ length: 1000 }, (_, i) => dealHeadshot(() => (i + 0.5) / 1000));
  for (const { times, share } of HEADSHOTS) assert.equal(deals.filter((t) => t === times).length, share * 1000);

  const room = new Room('head', { seed: 5 });
  const a = link();
  const ida = room.join('alice', a)!;
  room.receive(ida, { t: 'chat', text: '/gun' });
  const idb = room.join('bob', link())!;
  const idc = room.join('carol', link())!;
  room.receive(idc, { t: 'chat', text: '/sniper' });
  const [alice, bob, carol] = [ida, idb, idc].map((id) => room.players.find((p) => p.id === id)!);
  bob.pos = { x: alice.pos.x, y: alice.pos.y, z: alice.pos.z + 8 };
  carol.pos = { x: alice.pos.x, y: alice.pos.y, z: alice.pos.z - 30 };

  press(room, ida, 0, false);
  press(room, idc, 0, true);
  const hits = a.inbox.filter((m) => m.t === 'hit');
  assert.equal(hits.length, 2);
  for (const [hit, spec, victim] of [
    [hits[0], ITEMS.gun, bob],
    [hits[1], ITEMS.sniper, alice],
  ] as const) {
    assert.ok(hit.headshot !== null && HEADSHOTS.some(({ times }) => times === hit.headshot));
    assert.equal(hit.damage, spec.damage * hit.headshot);
    assert.equal(victim.hearts, Math.max(0, MAX_HEARTS - hit.damage));
  }
});

test('flamethrower: hold to spray a 20 m cone, 0.5 hearts every 5 ticks, on a 7.5 s tank that takes 25 s to refill', () => {
  const room = new Room('flame', { seed: 9 });
  const a = link();
  const ida = room.join('alice', a)!;
  const idb = room.join('bob', link())!;
  const idc = room.join('carol', link())!;
  const idd = room.join('dave', link())!;
  const [alice, bob, carol, dave] = [ida, idb, idc, idd].map((id) => room.players.find((p) => p.id === id)!);
  bob.pos = { x: alice.pos.x + 1.5, y: alice.pos.y, z: alice.pos.z + 6 }; // 14 degrees off axis: in the cone
  carol.pos = { x: alice.pos.x, y: alice.pos.y, z: alice.pos.z + 22 }; // straight ahead but past 20 m
  dave.pos = { x: alice.pos.x + 5, y: alice.pos.y, z: alice.pos.z + 6 }; // 40 degrees off: outside

  room.receive(ida, { t: 'chat', text: '/flamethrower' });
  assert.deepEqual(alice.item, { id: 'flamethrower', locked: false, fuel: 7.5 });
  hold(room, ida, 30);
  assert.equal(bob.hearts, MAX_HEARTS - 3, 'six 0.5 ticks in a second (ticks 0, 5, 10, 15, 20, 25)');
  assert.equal(carol.hearts, MAX_HEARTS, 'out of reach');
  assert.equal(dave.hearts, MAX_HEARTS, 'outside the cone');
  assert.ok(!a.inbox.some((m) => m.t === 'shot'), 'no muzzle event for a hold weapon');
  assert.ok(Math.abs(alice.item!.fuel! - 6.5) < 1e-6, 'a second of fuel burnt');
  assert.ok(alice.firing);

  hold(room, ida, 30 * 6.5);
  assert.ok(alice.item!.fuel! < 1e-6, 'tank empty');
  assert.ok(!alice.firing, 'and it stops');
  const before = bob.hearts;
  hold(room, ida, 30);
  assert.equal(bob.hearts, before, 'holding with an empty tank does nothing');

  hold(room, ida, 30 * 12.5, false);
  assert.ok(Math.abs(alice.item!.fuel! - 3.75) < 1e-6, '12.5 s off the trigger refills half');
  hold(room, ida, 30 * 13, false);
  assert.ok(Math.abs(alice.item!.fuel! - 7.5) < 1e-6, 'full at 25 s, no further');
});

test('ice blower: every touch costs a quarter heart and chills from the last one; the chilled still act, and fire thaws them', () => {
  const room = new Room('ice', { seed: 9 });
  const a = link();
  const ida = room.join('alice', a)!;
  const idb = room.join('bob', link())!;
  room.receive(idb, { t: 'chat', text: '/gun' });
  const [alice, bob] = [ida, idb].map((id) => room.players.find((p) => p.id === id)!);
  bob.pos = { x: alice.pos.x, y: alice.pos.y, z: alice.pos.z + 6 };

  room.receive(ida, { t: 'chat', text: '/ib' });
  assert.deepEqual(alice.item, { id: 'ice-blower', locked: false, fuel: 7.5 });
  hold(room, ida, 30);
  const { damage } = ITEMS['ice-blower'];
  const touches = a.inbox.filter((m) => m.t === 'hit' && m.victim === idb && m.damage === damage).length;
  assert.ok(touches >= 5, 'a touch every cooldown');
  assert.equal(bob.hearts, MAX_HEARTS - touches * damage, 'a quarter heart each, nothing more');
  assert.ok(bob.chilled > CHILL_SECONDS - 10 * TICK_DT, 'the chill restarts at every touch');

  press(room, idb);
  assert.ok(
    a.inbox.some((m) => m.t === 'shot' && m.id === idb),
    'chilled: the trigger still works',
  );

  room.receive(ida, { t: 'chat', text: '/ft' });
  const heard = a.inbox.length;
  hold(room, ida, ITEMS.flamethrower.cooldownTicks + 1);
  assert.ok(
    a.inbox.slice(heard).some((m) => m.t === 'hit' && m.victim === idb),
    'the flame reaches him',
  );
  assert.equal(bob.chilled, 0, 'and thaws him at once');
});

test("a click on the house's door within reach swings it for everyone, once a swing; from afar it does nothing", () => {
  const room = new Room('door', { seed: 4 });
  const a = link();
  const b = link();
  const ida = room.join('alice', a)!;
  room.join('bob', b);
  const alice = room.players.find((p) => p.id === ida)!;
  // The slab's middle shut or open, and the way out from the house through the doorway.
  const door = PINEAPPLE_DOOR;
  const middle = (open: boolean) => {
    const a = door.bearing + (open ? door.swing : 0);
    return { x: door.hinge.x + (door.reach / 2) * Math.cos(a), z: door.hinge.z + (door.reach / 2) * Math.sin(a) };
  };
  const shut = middle(false);
  const out = { x: shut.x - PINEAPPLE_PLACEMENT.x, z: shut.z - PINEAPPLE_PLACEMENT.z };
  const len = Math.hypot(out.x, out.z);
  out.x /= len;
  out.z /= len;
  // Standing `away` metres outside the doorway at the dune's height, looking at the slab's middle
  // wherever it stands.
  const use = (away: number) => {
    alice.pos = { x: shut.x + out.x * away, y: DUNE_HEIGHT + 1.7, z: shut.z + out.z * away };
    const at = middle(swings().at(-1)?.t === 'door' && !!swings().at(-1)?.open);
    const dx = at.x - alice.pos.x;
    const dz = at.z - alice.pos.z;
    const pitch = -Math.atan2(door.y + door.height / 2 - alice.pos.y, Math.hypot(dx, dz));
    room.receive(ida, { t: 'input', f: frame(pitch, [], Math.atan2(dx, dz), door.id) });
    room.step();
  };
  const swings = () => b.inbox.filter((m) => m.t === 'door');

  use(30);
  assert.equal(swings().length, 0, 'out of reach: nothing');
  use(5);
  assert.deepEqual(
    swings().at(-1),
    { t: 'door', id: door.id, open: true, by: ida },
    'in reach: it opens, for everyone',
  );
  use(5);
  assert.equal(swings().length, 1, 'while it swings, a click does nothing');
  for (let i = 0; i < DOOR_SWING_SECONDS * TICK_RATE; i++) room.step();
  use(5);
  assert.equal(swings().at(-1)?.t === 'door' && swings().at(-1)?.open, false, 'swung: a click shuts it again');
  for (let i = 0; i < DOOR_SWING_SECONDS * TICK_RATE; i++) room.step();
  alice.ghost = true;
  use(5);
  assert.equal(swings().length, 2, "a ghost's click swings nothing");
});

test("a click on the bedroom's foghorn within reach sets it off for everyone, once it has rested", () => {
  const room = new Room('toy', { seed: 4 });
  const a = link();
  const b = link();
  const ida = room.join('alice', a)!;
  room.join('bob', b);
  const alice = room.players.find((p) => p.id === ida)!;
  const horn = middleOf(PINEAPPLE_HORN);
  // Standing `away` metres in front of the horn, looking at its middle.
  const use = (away: number) => {
    const yaw = PINEAPPLE_PLACEMENT.yaw;
    alice.pos = { x: horn.x + Math.sin(yaw) * away, y: horn.y, z: horn.z + Math.cos(yaw) * away };
    room.receive(ida, { t: 'input', f: frame(0, [], yaw + Math.PI, PINEAPPLE_HORN.id) });
    room.step();
  };
  const heard = () => b.inbox.filter((m) => m.t === 'toy');

  use(PINEAPPLE_HORN.reach + 2);
  assert.equal(heard().length, 0, 'out of reach: nothing');
  use(2.5);
  assert.deepEqual(heard(), [{ t: 'toy', id: PINEAPPLE_HORN.id }], 'in reach: it sounds, for everyone');
  use(2.5);
  assert.equal(heard().length, 1, 'while it rests, a click does nothing');
  for (let i = 0; i < PINEAPPLE_HORN.rest * TICK_RATE; i++) room.step();
  alice.ghost = true;
  use(2.5);
  assert.equal(heard().length, 1, "a ghost's click sets nothing off");
  alice.ghost = false;
  use(2.5);
  assert.equal(heard().length, 2, 'rested: it sounds again');
});

test('a tap weapon fires once per press however long the key is held', () => {
  const room = new Room('tap', { seed: 3 });
  const ida = room.join('alice', link())!;
  const b = link();
  const idb = room.join('bob', b)!;
  const [alice, bob] = [ida, idb].map((id) => room.players.find((p) => p.id === id)!);
  bob.pos = { x: alice.pos.x, y: alice.pos.y, z: alice.pos.z + 5 };
  room.receive(ida, { t: 'chat', text: '/gun' });
  hold(room, ida, 60);
  assert.equal(b.inbox.filter((m) => m.t === 'hit').length, 1, 'one headshot, not six');
});

test('bots are flagged at join, never keep a room open, and are dropped when it closes', () => {
  let empties = 0;
  let botClosed = false;
  const room = new Room('bots', { seed: 4, onEmpty: () => empties++ });
  let botCloseReason = '';
  const bot = {
    ...link(),
    close: (reason: string) => {
      botClosed = true;
      botCloseReason = reason;
    },
  };
  assert.equal(room.join('circle-bot', bot, { bot: true }), null, 'a bot never starts a room on its own');
  assert.deepEqual(bot.inbox.at(-1), { t: 'error', message: 'no one here' });
  const ida = room.join('alice', link())!;
  const idb = room.join('circle-bot', bot, { bot: true })!;
  assert.equal(room.players.find((p) => p.id === idb)!.bot, true);
  assert.equal(room.players.find((p) => p.id === ida)!.bot, false);
  assert.equal(room.humanCount, 1);
  assert.equal(room.playerCount, 2);

  room.leave(ida);
  assert.equal(empties, 1, 'the last person leaving empties the room even with a bot seated');
  room.stop();
  assert.ok(botClosed, 'closing the room disconnects the bot');
  assert.equal(botCloseReason, 'room closed', 'and says why, unlike a corpse (dead)');
  assert.equal(room.playerCount, 0);
});

test('a bot stands where it asks, looking how it asks; a person only chooses a look', () => {
  const room = new Room('placed', { seed: 4 });
  const human = room.join('alice', link(), { spawn: { x: 5, y: 0, z: 5 }, avatar: 'elizabeth' })!;
  const alice = room.players.find((p) => p.id === human)!;
  assert.notDeepEqual([alice.pos.x, alice.pos.z], [5, 5]);
  assert.equal(alice.avatar, 'elizabeth');
  assert.ok(!alice.avatarLocked);
  const idr = room.join('bob', link(), { color: 'red' })!;
  const red = room.players.find((p) => p.id === idr)!;
  assert.equal(red.color, NAMED_COLORS.red, 'or the standard body in a named color');
  const idd = room.join('carol', link(), { avatar: 'light-dragon' })!;
  assert.equal(room.players.find((p) => p.id === idd)!.avatar, 'standard', 'but never a dragon');

  const onFloor = room.join('stalker-bot', link(), { bot: true, spawn: { x: 112, y: 20, z: 0 }, avatar: 'elizabeth' })!;
  const stalker = room.players.find((p) => p.id === onFloor)!;
  assert.deepEqual(stalker.pos, { x: 112, y: 20 + EYE_HEIGHT, z: 0 }, "on the tower's first floor");
  assert.equal(stalker.avatar, 'elizabeth');
  assert.ok(stalker.avatarLocked, 'and stays that way');

  const outside = room.join('circle-bot', link(), { bot: true, spawn: { x: 0, y: 30, z: 500 } })!;
  const lost = room.players.find((p) => p.id === outside)!;
  assert.ok(WORLD_GROUND.edge(lost.pos.x, lost.pos.z) <= -1 + 1e-9, 'clamped inside the outline');
  assert.equal(lost.pos.y, 30 + EYE_HEIGHT, 'at the height it asked for, to fall from there');

  // A slope rising 0.3 m a metre along +x from x 0, and a wall across z 5.
  const hill = terrain({ x: 20, z: 0, w: 40, d: 40, height: (lx) => 0.3 * (lx + 20) });
  const structures = new Structures([hill, wall({ x: -20, z: 5 }, { x: 20, z: 5 }, 4)]);
  const sloped = new Room('sloped', { seed: 4, structures });
  sloped.join('alice', link());
  const at = (name: string, spawn: Vec3) => {
    const id = sloped.join(name, link(), { bot: true, spawn });
    return sloped.players.find((p) => p.id === id)!.pos;
  };
  assert.deepEqual(
    at('slope-bot', { x: 10, y: 0, z: -10 }),
    { x: 10, y: 3 + EYE_HEIGHT, z: -10 },
    'on a slope above it, not in it',
  );
  const walled = at('wall-bot', { x: -10, y: 0, z: 5 });
  assert.ok(
    walled.y === EYE_HEIGHT && Math.abs(walled.z - 5) > 0.5,
    'beside a wall it asks to be in, not on top of it',
  );
});

test('a dumb bot lands in front of its caller; one called with --respawn is brought back when it dies, until /kill-bots', async () => {
  const spawned: BotRequest[] = [];
  const room = new Room('again', { seed: 4, spawnBot: async (req) => void spawned.push(req) });
  const ida = room.join('alice', link(), { room: 'again' })!;
  room.receive(ida, { t: 'chat', text: '/dumb-bot -n lazarus --respawn' });
  await Promise.resolve();
  const alice = room.players.find((p) => p.id === ida)!;
  const { spawn } = spawned.at(-1)!;
  const ahead = { x: alice.pos.x + 10 * Math.sin(alice.yaw), z: alice.pos.z + 10 * Math.cos(alice.yaw) };
  assert.ok(Math.hypot(spawn!.x - ahead.x, spawn!.z - ahead.z) <= 4, 'a dumb bot lands 10 m in front of its caller');
  const idl = room.join('lazarus', link(), { bot: true })!;
  const lazarus = () => room.players.find((p) => p.id === idl)!;
  Object.assign(lazarus().pos, { x: 0, y: 200, z: 0 }); // a fall it can't live through
  for (let i = 0; i <= 20 * TICK_RATE; i++) room.step();
  assert.equal(lazarus().deaths, 1);
  assert.ok(!lazarus().dead && lazarus().body === 2, 'back in a new body in its own seat');
  room.receive(ida, { t: 'chat', text: '/kill-bots' });
  for (let i = 0; i <= 10 * TICK_RATE; i++) room.step();
  assert.equal(
    room.players.find((p) => p.id === idl),
    undefined,
    '/kill-bots ends it for good',
  );
});

test('/kill-bots drops every living bot where it stands, people only', () => {
  const room = new Room('cull', { seed: 4 });
  const a = link();
  const ida = room.join('alice', a)!;
  const bots = [link(), link()].map((l) => {
    let closed = '';
    const id = room.join('circle-bot', { ...l, close: (reason: string) => (closed = reason) }, { bot: true })!;
    return { id, l, closed: () => closed };
  });
  room.receive(bots[0].id, { t: 'chat', text: '/kill-bots' });
  assert.deepEqual(bots[0].l.inbox.at(-1), { t: 'refused', text: "bots can't kill bots" });

  room.receive(ida, { t: 'chat', text: '/kill-bots' });
  assert.ok(room.players.filter((p) => p.bot).every((p) => p.dead && p.hearts === 0));
  assert.ok(!room.players.find((p) => p.id === ida)!.dead);
  assert.deepEqual(a.inbox.at(-1), { t: 'system', text: 'alice killed circle-bot x2' });
  room.receive(ida, { t: 'chat', text: '/kill-bots' });
  assert.deepEqual(a.inbox.at(-1), { t: 'refused', text: 'no bots here' });

  for (let i = 0; i <= 5 * TICK_RATE; i++) room.step();
  assert.equal(room.playerCount, 1, 'corpses are dropped like any bot corpse');
  assert.ok(
    bots.every((b) => b.closed() === 'dead'),
    'which ends each bot run',
  );
});

test("the first person in brings the room's default bots; nobody else does", async () => {
  const spawned: BotRequest[] = [];
  const room = new Room('sess-d', {
    seed: 4,
    spawnBot: async (req) => {
      spawned.push(req);
    },
  });
  assert.equal(
    room.join('circle-bot', link(), { bot: true, room: 'global' }),
    null,
    'a bot alone is refused, so it never triggers them',
  );
  const a = link();
  room.join('alice', a, { room: 'global' });
  await Promise.resolve();
  const expected = defaultBotsFor('global').map(({ bot, seconds, targets, ...placement }) =>
    botRequest({ bot, room: 'global', seconds, caller: 'room', ...placement }, { targets }),
  );
  // The circle bots' looks are the room's own draw: two different ones from the list.
  const looks = spawned.filter((r) => r.bot === 'circle').map((r) => r.avatar);
  assert.ok(
    looks.length === 2 && looks[0] !== looks[1] && looks.every((a) => CIRCLE_LOOKS.some((look) => look === a)),
    String(looks),
  );
  const sansLook = <T extends Pick<BotRequest, 'bot' | 'avatar'>>(r: T): T =>
    r.bot === 'circle' ? { ...r, avatar: undefined } : r;
  assert.deepEqual(spawned.map(sansLook), expected.map(sansLook), 'placements ride along with the request');
  assert.ok(a.inbox.some((m) => m.t === 'system' && m.text === 'circle-bot x2, stalker-bot x3 on the way'));
  room.join('bob', link(), { room: 'global' });
  room.join('circle-bot', link(), { bot: true, room: 'global' });
  await Promise.resolve();
  assert.equal(spawned.length, expected.length, 'only the first person');

  const quiet = new Room('sess-q', { seed: 4 });
  assert.ok(quiet.join('carol', link(), { room: 'global' }), 'no spawner: joins fine, no bots');
});

test('/yoshi-party calls five dumb bots, each its own colour of Yoshi, evenly round the caller', async () => {
  const spawned: BotRequest[] = [];
  const room = new Room('party', { seed: 4, spawnBot: async (req) => void spawned.push(req) });
  const ida = room.join('alice', link(), { room: 'party' })!;
  await Promise.resolve();
  spawned.length = 0;
  const alice = room.players.find((p) => p.id === ida)!;
  room.receive(ida, { t: 'chat', text: '/yoshi-party' });
  await Promise.resolve();
  assert.equal(spawned.length, 5);
  assert.ok(spawned.every((r) => r.bot === 'dumb' && r.name === r.avatar));
  assert.equal(new Set(spawned.map((r) => r.avatar)).size, 5, 'all different colours');
  const angles = spawned.map((r) => {
    assert.ok(Math.abs(Math.hypot(r.spawn!.x - alice.pos.x, r.spawn!.z - alice.pos.z) - YOSHI_PARTY_RADIUS) < 1e-9);
    return Math.atan2(r.spawn!.x - alice.pos.x, r.spawn!.z - alice.pos.z);
  });
  for (let i = 1; i < 5; i++)
    assert.ok(Math.abs(Math.cos(angles[i] - angles[i - 1]) - Math.cos((2 * Math.PI) / 5)) < 1e-9, 'equidistant');

  // A bot's join names its look in its colour.
  const id = room.join('red-yoshi', link(), {
    bot: true,
    ...placementFromQuery((k) => (k === 'avatar' ? 'red-yoshi' : null)),
  })!;
  const red = room.players.find((p) => p.id === id)!;
  assert.equal(red.avatar, 'yoshi');
  assert.equal(colourOf(red), 'red');
  // And the standard body in one of the named colours, as a game's bots in standard skins come.
  const blue = room.join('blue-standard', link(), {
    bot: true,
    ...placementFromQuery((k) => (k === 'avatar' ? 'blue-standard' : null)),
  })!;
  const plain = room.players.find((p) => p.id === blue)!;
  assert.deepEqual([plain.avatar, plain.color], ['standard', NAMED_COLORS.blue]);

  spawned.length = 0;
  room.receive(ida, { t: 'chat', text: '/yoshi-party --count 9' });
  for (const bad of ['--count 0', '--count 10', '--count', '3'])
    room.receive(ida, { t: 'chat', text: `/yoshi-party ${bad}` });
  await Promise.resolve();
  assert.equal(new Set(spawned.map((r) => r.avatar)).size, 9);
  assert.equal(spawned.length, 9);
});

test('/circle-bot asks the host to start a bot in this room; people only, default 300 s, full room', async () => {
  const spawned: BotRequest[] = [];
  let fail = false;
  const room = new Room('sess-1', {
    seed: 4,
    spawnBot: async (req) => {
      if (fail) throw new Error('modal down');
      spawned.push(req);
    },
  });
  const a = link();
  const ida = room.join('alice', a, { room: 'late-night' })!;
  const b = link();
  const idb = room.join('circle-bot', b, { bot: true, room: 'late-night' })!;
  await Promise.resolve();
  spawned.length = 0; // alice's arrival spawned the room's default bots; this test is about calls

  const alice = room.players.find((p) => p.id === ida)!;
  // The middle of the tower's top floor, 62 m from the main disc's edge and 60 m up.
  Object.assign(alice.pos, { x: 112, y: 60 + EYE_HEIGHT, z: 0 });
  room.receive(ida, { t: 'chat', text: '/circle-bot -t 60' });
  await Promise.resolve();
  const { spawn: _, ...call } = spawned[0];
  assert.deepEqual(call, { bot: 'circle', room: 'late-night', seconds: 60, caller: 'alice', worker: 'dumb' });
  assert.ok(
    b.inbox.some((m) => m.t === 'system' && m.text === 'alice called circle-bot for 60s'),
    'everyone hears',
  );

  room.receive(ida, { t: 'chat', text: '/stalker' });
  await Promise.resolve();
  assert.equal(spawned[1].seconds, 300, "no number: the bot's default");
  room.receive(ida, { t: 'chat', text: '/circle --time 9999' });
  await Promise.resolve();
  assert.equal(spawned[2].seconds, 3500, 'capped');
  // Flags in any order, short or long; a combat bot also takes --target. Plain /sniper is the rifle.
  room.receive(ida, { t: 'chat', text: '/sniper-bot -t 60 --target Kat bob' });
  room.receive(ida, { t: 'chat', text: '/sniper-bot --target kat --skin tung -n hunter' });
  // A fighter plays at a level, drawn from the called range unless given.
  room.receive(ida, { t: 'chat', text: '/fighter-bot' });
  room.receive(ida, { t: 'chat', text: '/fighter-bot -l 5' });
  await Promise.resolve();
  const levels = spawned.slice(3).map((r) => r.worker === 'combat' && r.level);
  assert.deepEqual(levels.slice(0, 2), [undefined, undefined], 'the sniper plays at none');
  assert.ok(levels[2] && BOT_LEVELS.called.least <= levels[2] && levels[2] <= BOT_LEVELS.called.most);
  assert.equal(levels[3], 5);
  assert.deepEqual(
    spawned.slice(3).map((r) => r.worker === 'combat' && [r.seconds, r.name, r.avatar, r.targets]),
    [
      [60, undefined, undefined, ['Kat', 'bob']],
      [300, 'hunter', 'sahur', ['kat']],
      [300, undefined, undefined, []],
      [300, undefined, undefined, []],
    ],
  );
  assert.ok(b.inbox.some((m) => m.t === 'system' && m.text === 'alice called hunter (sniper-bot) for 300s after kat'));
  assert.ok(b.inbox.some((m) => m.t === 'system' && m.text === 'alice called fighter-bot at level 5 for 300s'));
  for (const { spawn } of spawned) {
    assert.ok(spawn && Math.hypot(spawn.x - 112, spawn.z) <= 50, `a called bot spawns near the caller: ${spawn?.x}`);
    assert.ok(Math.abs(spawn.y - 60) <= STEP_UP, `at the caller's height, in the air or not: ${spawn.y}`);
  }
  for (const text of [
    '/circle-bot 60',
    '/circle-bot -t soon',
    '/circle-bot -n',
    '/circle-bot -s nobody',
    '/circle-bot --target kat',
    '/sniper-bot -l 3',
    '/fighter-bot -l 6',
    '/circle-bot -t 5 --time 6',
  ])
    room.receive(ida, { t: 'chat', text });
  assert.equal(spawned.length, 7, 'no bare words, bad or missing values, wrong flags or repeats');
  assert.deepEqual(a.inbox.at(-1), {
    t: 'refused',
    text: 'usage: /circle-bot -t [seconds] -n [name] -s [skin] --respawn',
  });

  room.receive(idb, { t: 'chat', text: '/circle-bot' });
  assert.deepEqual(b.inbox.at(-1), { t: 'refused', text: "bots can't call bots" });

  while (room.botCount < MAX_BOTS) room.join('bot', link(), { bot: true });
  room.receive(ida, { t: 'chat', text: '/stalker-bot' });
  assert.deepEqual(a.inbox.at(-1), { t: 'refused', text: 'this room has enough bots' });
  assert.equal(spawned.length, 7);
  assert.equal(room.join('late-bot', link(), { bot: true }), null);
  assert.ok(room.join('carol', link()));

  fail = true;
  const c = link();
  const room2 = new Room('sess-2', {
    seed: 1,
    spawnBot: async () => {
      throw new Error('modal down');
    },
  });
  const idc = room2.join('carol', c, { room: 'x' })!;
  room2.receive(idc, { t: 'chat', text: '/circle-bot' });
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(c.inbox.at(-1), { t: 'refused', text: "couldn't call circle-bot" });

  const d = link();
  const room3 = new Room('sess-3', { seed: 1 });
  const idd = room3.join('dave', d, { room: 'x' })!;
  room3.receive(idd, { t: 'chat', text: '/circle-bot' });
  assert.deepEqual(d.inbox.at(-1), { t: 'refused', text: "bots can't be called in this room" });
});

test('/colgera: a crystal heart a ring, shattered by a bullet up into its underside and by nothing else (a spray washes over it), the third shot killing it; it rises in a storm that ices the floor and throws the bystanders', () => {
  const room = new Room('colgera', { seed: 5, structures: new Structures([]), spawnBot: async () => {} });
  const a = link();
  const ida = room.join('alice', a, { room: 'colgera' })!;
  const alice = room.players.find((p) => p.id === ida)!;
  const b = link();
  const idb = room.join('bob', b)!;
  const bob = room.players.find((p) => p.id === idb)!;
  room.receive(idb, { t: 'chat', text: '/gun' });
  bob.pos = { x: alice.pos.x + 6, y: EYE_HEIGHT, z: alice.pos.z };
  room.receive(ida, { t: 'chat', text: '/colgera' });
  assert.equal(alice.hearts, 3, 'a crystal a ring');
  assert.deepEqual(alice.item, { id: 'frostbreath', locked: true, fuel: 7.5 });
  // The storm: ice on the floor under it, and bob, 6 m off, thrown away and up for two hearts.
  assert.ok(
    a.inbox.some((m) => m.t === 'frost' && m.on.length > 100),
    'the floor iced over',
  );
  assert.equal(bob.hearts, 8);
  assert.ok(bob.vx > 0 && bob.vy > 0 && bob.thrown !== null, `thrown away and up: ${bob.vx}, ${bob.vy}, ${bob.thrown}`);
  bob.vx = bob.vy = bob.vz = 0;
  bob.thrown = null;

  // Out and flying level 15 m up (in a gun's reach), the body laid along -x behind the head.
  const shape = dragonShape('colgera');
  const up = 15;
  alice.pos = { x: 0, y: up, z: 0 };
  const behind = shape.links.reduce<number[]>((at, link) => [...at, (at.at(-1) ?? 0) + link], []);
  alice.dragon!.spine = behind.flatMap((x) => [-x, up, 0]);
  alice.dragon!.risen = true;
  room.step(); // shots are judged where the snapshots had her
  // A shot straight up into a ring's middle from under it: MAX_PITCH leans the shot a little in
  // +z, so bob stands that much back; the ring's crystal shatters and a heart goes with it.
  const reload = () => {
    for (let i = 0; i < ITEMS.gun.cooldownTicks; i++) room.step();
  };
  const lean = ((up - 0.2 - EYE_HEIGHT) * Math.cos(MAX_PITCH)) / Math.sin(MAX_PITCH);
  const stand = (link: number) => {
    bob.pos = { x: -(behind[link - 1] + behind[link]) / 2, y: EYE_HEIGHT, z: -lean };
  };
  const under = (link: number) => {
    stand(link);
    reload();
    press(room, idb, -MAX_PITCH);
  };
  under(1);
  assert.equal(alice.hearts, 2);
  assert.deepEqual(alice.dragon!.shattered, [0]);
  assert.ok(
    b.inbox.some((m) => m.t === 'hit' && m.victim === ida && m.damage === 1),
    'a heart off',
  );
  under(1);
  assert.equal(alice.hearts, 2, 'a shattered one is a hole');
  // A level shot through the ring's middle from the side, over the crystal: nothing.
  bob.pos = { x: -(behind[0] + behind[1]) / 2, y: up - 0.2, z: 10 };
  reload();
  press(room, idb, 0, false, Math.PI);
  assert.equal(alice.hearts, 2, 'the shell takes nothing');
  assert.equal(b.inbox.filter((m) => m.t === 'hit' && m.victim === ida).length, 1);
  // A flame sprayed up into the next ring's crystal washes over it: only a bullet shatters one.
  room.receive(idb, { t: 'chat', text: '/flamethrower' });
  stand(6);
  for (let i = 0; i < ITEMS.flamethrower.cooldownTicks * 2; i++) {
    room.receive(idb, { t: 'input', f: frame(-MAX_PITCH, ['shoot']) });
    room.step();
  }
  room.receive(idb, { t: 'input', f: frame(-MAX_PITCH, []) }); // let go, so the next press is one
  room.step();
  assert.equal(alice.hearts, 2, 'a spray shatters nothing');
  assert.deepEqual(alice.dragon!.shattered, [0]);
  room.receive(idb, { t: 'chat', text: '/gun' });
  // A shot up at the crystal at a slant from back along the body: the body's sphere behind it,
  // which reaches far under the ring, doesn't stand in its way.
  const crystal = weakPointAt(alice.pos, alice.dragon!.spine, shape.weak[1])!;
  bob.pos = { x: crystal.x - 12, y: EYE_HEIGHT, z: 0 };
  reload();
  press(room, idb, -Math.atan2(crystal.y - EYE_HEIGHT, 12), false, Math.PI / 2);
  assert.deepEqual(alice.dragon!.shattered, [0, 1], 'shot at a slant');
  under(16);
  assert.equal(alice.hearts, 0);
  assert.ok(alice.dead, 'the third crystal was the last');
  assert.ok(b.inbox.some((m) => m.t === 'kill' && m.victim === ida && m.shooter === idb));
});

test('/light-dragon: 40 hearts, full, breath for good and no kit, 1.5 hearts back a second, one roar at a time, no bots; dead, it leaves hearts along its body', () => {
  const room = new Room('dragon', { seed: 3, structures: new Structures([]), spawnBot: async () => {} });
  const a = link();
  const ida = room.join('alice', a, { room: 'dragon' })!;
  const alice = room.players.find((p) => p.id === ida)!;
  room.receive(ida, { t: 'chat', text: '/gun' });
  room.receive(ida, { t: 'chat', text: '/jetpack' });
  room.receive(ida, { t: 'chat', text: '/speedy' });
  alice.hearts = 7;
  room.receive(ida, { t: 'chat', text: '/light-dragon' });
  assert.equal(alice.avatar, 'light-dragon');
  assert.equal(alice.hearts, 40);
  assert.deepEqual(alice.item, { id: 'firebreath', locked: true, fuel: 7.5 });
  assert.equal(alice.gear, null);
  assert.equal(alice.boost, 0);
  assert.ok(a.inbox.some((m) => m.t === 'system' && m.text === 'alice is now light-dragon'));
  room.receive(ida, { t: 'chat', text: '/gun' });
  assert.deepEqual(a.inbox.at(-1), { t: 'refused', text: "you can't put down your firebreath" });
  room.receive(ida, { t: 'chat', text: '/jetpack' });
  assert.deepEqual(a.inbox.at(-1), { t: 'refused', text: 'not as light-dragon' });
  room.receive(ida, { t: 'chat', text: '/speedy' });
  assert.deepEqual(a.inbox.at(-1), { t: 'refused', text: 'not as light-dragon' });
  room.receive(ida, { t: 'chat', text: '/light-dragon' });
  assert.deepEqual(a.inbox.at(-1), { t: 'refused', text: "you're already light-dragon" });

  // Nothing can hit it while it's rising: a sniper's shots at its head pass through until it's risen.
  const b = link();
  const idb = room.join('bob', b)!;
  room.receive(idb, { t: 'chat', text: '/sniper' });
  const bob = room.players.find((p) => p.id === idb)!;
  const shootAlice = () => {
    bob.pos = { x: alice.pos.x, y: alice.pos.y, z: alice.pos.z - 6 };
    press(room, idb, 0, true);
    for (let i = 0; i < ITEMS.sniper.cooldownTicks; i++) room.step();
  };
  shootAlice();
  assert.ok(!alice.dragon!.risen && alice.hearts >= 40, 'a shot at a rising dragon passes through');
  while (!alice.dragon!.risen) {
    room.receive(ida, { t: 'input', f: frame(0, []) });
    room.step();
  }
  alice.hearts = 28;
  shootAlice();
  const [least, most] = headshotRange(ITEMS.sniper);
  assert.ok(
    alice.hearts >= 28 - most && alice.hearts < 28 - least + 2,
    'a risen one is hit, regenerating a little over the cooldown',
  );
  alice.hearts = 28;
  for (let i = 0; i < 2 * TICK_RATE; i++) room.step();
  assert.ok(Math.abs(alice.hearts - 31) < 1e-6, '3 hearts back in 2 s');
  room.receive(ida, { t: 'input', f: frame(0, ['roar-1']) });
  room.step();
  room.receive(ida, { t: 'input', f: frame(0, ['roar-1']) });
  room.step();
  room.receive(ida, { t: 'input', f: frame(0, []) });
  room.step();
  room.receive(ida, { t: 'input', f: frame(0, ['roar-2']) });
  room.step();
  assert.deepEqual(
    a.inbox.filter((m) => m.t === 'action'),
    [{ t: 'action', id: ida, action: 'roar-1' }],
    'one roar on the press, and none over it',
  );

  const bot = link();
  assert.equal(room.join('circle-bot', bot, { bot: true, avatar: 'light-dragon' }), null);
  assert.deepEqual(bot.inbox.at(-1), { t: 'error', message: "bots can't be light-dragon" });
  room.receive(ida, { t: 'chat', text: '/circle-bot -s light-dragon' });
  assert.deepEqual(a.inbox.at(-1), { t: 'refused', text: "bots can't be light-dragon" });

  // Shot dead by a sniper at its head, level with it (the body hangs under the head, in the way of
  // a shot from the ground): it drops to the ground and lies there until alice goes, then poofs with
  // a heart under the head and four along the body. Bob is set back down before the fall from up
  // there can kill him.
  bob.pos = { x: alice.pos.x, y: alice.pos.y, z: alice.pos.z - 6 };
  alice.hearts = ONE_HEADSHOT - 1; // with the tick's regen, still under one
  press(room, idb, 0, true);
  assert.ok(alice.dead, 'a headshot: 4 x 2 at the least');
  bob.pos = { ...bob.pos, y: EYE_HEIGHT };
  bob.vy = 0;
  assert.ok(b.inbox.some((m) => m.t === 'kill' && m.victim === ida && m.headshot));
  room.receive(ida, { t: 'chat', text: '/standard' });
  assert.deepEqual(a.inbox.at(-1), { t: 'refused', text: "not while you're dead" });
  for (let i = 0; i < 9 * TICK_RATE; i++) room.step();
  assert.equal(alice.pos.y, dragonShape('light-dragon').underside.head, 'the head came to rest on the ground');
  room.leave(ida);
  room.step();
  const snap = [...b.inbox].reverse().find((m) => m.t === 'snap')!;
  assert.equal(snap.pickups.filter((p) => p.kind === 'big-heart').length, 5);
});

test('a ground pound: pressed in the air it hangs, drops faster than a fall, plants its feet, and hurts whoever is on foot near where it lands, harder and further from higher up, and lands as a fall from where it began, whatever fell before', () => {
  const room = new Room('pound', { seed: 3, structures: new Structures([]) });
  const [a, b, c] = [link(), link(), link()];
  const [ida, idb, idc] = [room.join('alice', a)!, room.join('bob', b)!, room.join('carol', c)!];
  const [alice, bob, carol] = [ida, idb, idc].map((id) => room.players.find((p) => p.id === id)!);
  room.receive(ida, { t: 'chat', text: '/mario' });
  // Alice 11 m up, bob 3.5 m from under her (a metre past her reach from a short drop), carol 5 m.
  alice.pos = { x: 0, y: EYE_HEIGHT + 11, z: 0 };
  bob.pos = { x: 3.5, y: EYE_HEIGHT, z: 0 };
  carol.pos = { x: 5, y: EYE_HEIGHT, z: 0 };
  tick(room);
  const pound = poundOf('mario')!;
  const stage = () => alice.pound?.stage;
  room.receive(ida, { t: 'input', f: frame(0, ['pound']) });
  room.step();
  const from = alice.pos.y;
  assert.equal(stage(), 'twirl');
  for (let i = 0; i < Math.round(pound.twirl * TICK_RATE) - 1; i++) tick(room);
  assert.ok(stage() === 'twirl' && alice.pos.y === from, 'hanging where it began, turning over');
  let ticks = 0;
  while (stage() !== 'land' && ticks++ < 60) tick(room);
  // A plain fall of that height takes sqrt(2h/g): about 45 ticks.
  assert.ok(ticks < 20, `down in ${ticks} ticks`);
  assert.equal(alice.pos.y, EYE_HEIGHT);
  // Two 5 m steps of the drop are a heart more, one 10 m step a metre further.
  assert.equal(bob.hearts, MAX_HEARTS - pound.damage - 1, 'bob, within reach, is hurt');
  tick(room);
  assert.ok(bob.pos.x > 3.5 && bob.pos.y > EYE_HEIGHT, 'and knocked back off his feet');
  assert.equal(carol.hearts, MAX_HEARTS, 'carol, past it, is not');
  assert.equal(alice.hearts, MAX_HEARTS, 'and it lands as a fall of that height, unhurt');
  room.receive(ida, { t: 'input', f: { ...frame(0, []), my: 1 } });
  room.step();
  assert.equal(alice.pos.z, 0, 'feet planted');
  for (let i = 0; i < Math.round(pound.recover * TICK_RATE); i++) tick(room);
  assert.equal(alice.pound, null);
  assert.equal(bob.hearts, MAX_HEARTS - pound.damage - 1, 'hurt once');
  // Begun 3 m up at the end of a fall fast enough to kill, it lands as the 3 m it is.
  alice.pos = { x: 40, y: EYE_HEIGHT + 3, z: 0 };
  alice.vy = -45;
  room.receive(ida, { t: 'input', f: frame(0, ['pound']) });
  for (let i = 0; i < 60 && stage() !== 'land'; i++) tick(room);
  assert.ok(stage() === 'land' && alice.hearts === MAX_HEARTS, 'a pound begun low breaks the fall');
  // From past a fatal fall it still goes off, killing bob as it kills alice.
  for (let i = 0; i < 4 * TICK_RATE && alice.pound; i++) room.step();
  alice.pos = { x: 0, y: EYE_HEIGHT + 100, z: 0 };
  bob.pos = { x: 2, y: EYE_HEIGHT, z: 0 };
  room.step();
  room.receive(ida, { t: 'input', f: frame(0, ['pound']) });
  for (let i = 0; i < 4 * TICK_RATE && !alice.dead; i++) room.step();
  assert.ok(alice.dead && bob.dead, 'a kamikaze');
});

test('a strike: a windup after the press its blow lands once on whoever on foot is in front of the body within its reach, a weapon in hand or none, and throws them back', () => {
  const room = new Room('strike', { seed: 3, structures: new Structures([]) });
  const links = [link(), link(), link(), link()];
  const ids = ['alice', 'bob', 'carol', 'dave'].map((name, i) => room.join(name, links[i])!);
  const [alice, bob, carol, dave] = ids.map((id) => room.players.find((p) => p.id === id)!);
  room.receive(ids[0], { t: 'chat', text: '/tung' });
  room.receive(ids[0], { t: 'chat', text: '/gun' });
  // Alice faces +z: bob stands 2.5 m in front of her, carol as far behind, dave 4 m in front.
  alice.pos = { x: 0, y: EYE_HEIGHT, z: 0 };
  bob.pos = { x: 0.5, y: EYE_HEIGHT, z: 2.5 };
  carol.pos = { x: 0, y: EYE_HEIGHT, z: -2.5 };
  dave.pos = { x: 0, y: EYE_HEIGHT, z: 4 };
  const strike = strikeOf('sahur')!;
  // Looking at the sky: the blow goes the way the body faces all the same.
  room.receive(ids[0], { t: 'input', f: frame(-1, ['strike']) });
  room.step();
  assert.equal(alice.strike, 0);
  const windup = Math.round(strike.windup * TICK_RATE);
  for (let i = 0; i < windup - 1; i++) tick(room);
  assert.equal(bob.hearts, MAX_HEARTS, 'not before the windup is over');
  tick(room);
  assert.equal(bob.hearts, MAX_HEARTS - strike.damage, 'bob, in front and in reach, is hit');
  tick(room);
  assert.ok(bob.pos.z > 2.5 && bob.pos.y > EYE_HEIGHT, 'and knocked back off his feet');
  assert.equal(carol.hearts, MAX_HEARTS, 'carol, behind, is not');
  assert.equal(dave.hearts, MAX_HEARTS, 'nor dave, out of reach');
  // Pressed again mid-swing it does nothing; once the swing is over it can be swung again.
  room.receive(ids[0], { t: 'input', f: frame(0, ['strike']) });
  for (let i = 0; i < Math.round(strike.recover * TICK_RATE); i++) tick(room);
  assert.equal(alice.strike, null);
  assert.equal(bob.hearts, MAX_HEARTS - strike.damage, 'hit once');
  const kills = () => links[0].inbox.filter((m) => m.t === 'kill');
  bob.pos = { x: 0, y: EYE_HEIGHT, z: 2 };
  bob.hearts = strike.damage;
  room.receive(ids[0], { t: 'input', f: frame(0, ['strike']) });
  for (let i = 0; i <= windup; i++) tick(room);
  assert.ok(bob.dead);
  assert.deepEqual(
    kills().map((m) => m.t === 'kill' && m.item),
    ['strike'],
    "a kill by it is the strike's, whatever is in the other hand",
  );
});

test('a tongue: the first body on foot its tip touches is carried into the mouth and laid behind in an egg, which holds its player until their keys break it, and is spared a while after', () => {
  const room = new Room('eat', { seed: 3, structures: new Structures([]) });
  const ids = ['alice', 'bob', 'carol'].map((name) => room.join(name, link())!);
  const [alice, bob, carol] = ids.map((id) => room.players.find((p) => p.id === id)!);
  room.receive(ids[0], { t: 'chat', text: '/yoshi' });
  // Alice faces +z: bob stands 2 m in front of her, carol as far behind.
  alice.pos = { x: 0, y: EYE_HEIGHT, z: 0 };
  bob.pos = { x: 0, y: EYE_HEIGHT, z: 2 };
  carol.pos = { x: 0, y: EYE_HEIGHT, z: -2.5 };
  const stage = (): string | null => bob.eaten?.in ?? null;
  const lick = () => room.receive(ids[0], { t: 'input', f: frame(0, ['tongue']) });
  const walking = (id: string) => room.receive(id, { t: 'input', f: { ...frame(0, ['shoot']), my: 1 } });
  lick();
  room.step();
  for (let i = 0; i < 4 && stage() === null; i++) tick(room);
  assert.deepEqual(bob.eaten && [bob.eaten.in, 'by' in bob.eaten && bob.eaten.by], ['mouth', ids[0]]);
  assert.equal(carol.eaten, null, 'nobody behind her is caught');
  for (let i = 0; i < 13; i++) tick(room);
  assert.ok(Math.hypot(bob.pos.x - alice.pos.x, bob.pos.z - alice.pos.z) < 0.6, 'carried to her mouth');
  while (stage() === 'mouth') tick(room);
  assert.equal(stage(), 'egg');
  assert.ok(bob.pos.z < alice.pos.z, 'laid behind her');
  // In the egg his keys move nothing and fire nothing, whatever he holds, until it has held him
  // long enough and they've been held long enough.
  room.receive(ids[1], { t: 'chat', text: '/gun' });
  for (let i = 0; i < 30; i++) tick(room);
  const at = { ...bob.pos };
  for (let i = 0; i < Math.round(EGG.least * TICK_RATE) - 35; i++) {
    walking(ids[1]);
    room.step();
  }
  assert.equal(stage(), 'egg', 'held however he mashes');
  assert.deepEqual(bob.pos, at);
  assert.equal(alice.hearts, MAX_HEARTS, 'and his gun fires nothing');
  for (let i = 0; i < 12 && stage() === 'egg'; i++) {
    walking(ids[1]);
    room.step();
  }
  assert.equal(stage(), 'out', 'out as soon as it lets him');
  bob.pos = { x: 0, y: EYE_HEIGHT, z: 2 };
  lick();
  room.step();
  for (let i = 0; i < 6; i++) tick(room);
  assert.equal(stage(), 'out', 'and not caught again yet');
});

test('bodies on foot keep apart: walking into someone stops you touching them without moving them, two set on one spot are eased apart, and nobody is pushed off a head', () => {
  const room = new Room('crowd', { seed: 1, structures: new Structures([]) });
  const ids = ['alice', 'bob'].map((name) => room.join(name, link())!);
  const [alice, bob] = ids.map((id) => room.players.find((p) => p.id === id)!);
  const touching = AVATARS[alice.avatar].hitbox.radius + AVATARS[bob.avatar].hitbox.radius;
  const apart = () => Math.hypot(alice.pos.x - bob.pos.x, alice.pos.z - bob.pos.z);
  alice.pos = { x: 0, y: EYE_HEIGHT, z: -5 };
  bob.pos = { x: 0, y: EYE_HEIGHT, z: 0 };
  for (let i = 0; i < 2 * TICK_RATE; i++) {
    room.receive(ids[0], { t: 'input', f: { ...frame(0, []), my: 1 } });
    room.receive(ids[1], { t: 'input', f: frame(0, []) });
    room.step();
  }
  assert.ok(Math.abs(apart() - touching) < 0.01, `she stops touching him: ${apart()}`);
  assert.deepEqual(bob.pos, { x: 0, y: EYE_HEIGHT, z: 0 }, 'and he is not moved');
  alice.pos = { ...bob.pos };
  for (let i = 0; i < TICK_RATE; i++) tick(room);
  assert.ok(Math.abs(apart() - touching) < 0.01, `set on one spot, they part to touching: ${apart()}`);
  bob.pos = { ...alice.pos, y: alice.pos.y + AVATARS[alice.avatar].hitbox.top };
  const head = { ...bob.pos };
  room.step();
  assert.deepEqual([bob.pos.x, bob.pos.z], [head.x, head.z], 'stood on her head, he is not pushed off it');
});

test('a cube is solid to a body on foot, and holds still while anyone touches it; a ghost falls through it', () => {
  const room = new Room('cube', { seed: 1, structures: new Structures([]), cubes: ['a'] });
  const inbox = link();
  const id = room.join('alice', inbox)!;
  const alice = room.players.find((p) => p.id === id)!;
  const cube = () => {
    const snap = [...inbox.inbox].reverse().find((m) => m.t === 'snap');
    return snap?.t === 'snap' ? snap.cubes[0] : null;
  };
  room.step();
  const at = cube()!;
  const onTop = { x: at.x, y: at.y + CUBE_SIZE / 2 + EYE_HEIGHT, z: at.z };
  alice.pos = { ...onTop };
  for (let i = 0; i < TICK_RATE; i++) tick(room);
  assert.ok(Math.abs(alice.pos.y - onTop.y) < 1e-6, `she stands on it: ${alice.pos.y} vs ${onTop.y}`);
  assert.deepEqual(cube(), at, 'and it holds still under her');
  alice.pos = { x: at.x + 10, y: EYE_HEIGHT, z: at.z };
  for (let i = 0; i < TICK_RATE; i++) tick(room);
  assert.notDeepEqual(cube(), at, 'left alone, it floats on');
  const free = cube()!;
  alice.ghost = true;
  alice.pos = { x: free.x, y: free.y + CUBE_SIZE / 2 + EYE_HEIGHT, z: free.z };
  for (let i = 0; i < TICK_RATE; i++) tick(room);
  assert.ok(alice.pos.y < free.y, 'a ghost falls through it');
});

test('a saddle: a person coming down on its back rides it, their keys walking it at its ridden walk with both their hands empty, a fall hurting them both, until they get off or, the ride settled, are thrown off', () => {
  const room = new Room('ride', { seed: 3, structures: new Structures([]) });
  const ids = ['alice', 'bob'].map((name) => room.join(name, link())!);
  const [alice, bob] = ids.map((id) => room.players.find((p) => p.id === id)!);
  room.receive(ids[0], { t: 'chat', text: '/yoshi' });
  room.receive(ids[1], { t: 'chat', text: '/gun' });
  const saddle = saddleOf('yoshi')!;
  // Bob comes down over her back, where a jump onto her would bring him.
  const drop = () => {
    alice.pos = { x: 0, y: EYE_HEIGHT, z: 0 };
    alice.facing = 0;
    bob.pos = { x: 0, y: EYE_HEIGHT + saddle.up + 0.6, z: -saddle.back };
    bob.vy = -1;
    for (let i = 0; i < 10 && bob.mounted?.as !== 'rider'; i++) tick(room);
  };
  const send = (id: string, actions: ItemAction[], my = 0) =>
    room.receive(id, { t: 'input', f: { ...frame(0, actions), my } });
  drop();
  assert.deepEqual([bob.mounted?.as, alice.mounted?.as, bob.item], ['rider', 'steed', null]);
  for (let i = 0; i < TICK_RATE; i++) {
    send(ids[0], [], -1); // her own keys move nothing
    send(ids[1], ['shoot'], 1);
    room.step();
  }
  assert.ok(Math.abs(alice.pos.z - saddle.walk) < 0.5, `walked a second at her ridden walk: ${alice.pos.z}`);
  assert.deepEqual(bob.pos, saddleSeat(alice, saddle), 'and him on her back');
  assert.equal(alice.hearts, MAX_HEARTS, 'his gun put away');
  send(ids[1], ['exit']);
  room.step();
  assert.deepEqual([bob.mounted?.as, alice.mounted, bob.item?.id], ['off', null, 'gun'], 'he gets off');
  assert.ok(bob.pos.z < alice.pos.z - 0.5 && bob.pos.y === alice.pos.y, `behind her: ${bob.pos.z}, ${alice.pos.z}`);
  drop();
  assert.equal(bob.mounted?.as, 'off', 'and is not taken straight back on');
  for (let i = 0; i < MOUNT.off * TICK_RATE; i++) tick(room);
  drop();
  send(ids[0], ['exit']);
  room.step();
  assert.ok(paired(bob), 'she can not throw him off yet');
  alice.pos.y += 40;
  for (let i = 0; i < MOUNT.settle * TICK_RATE; i++) tick(room);
  assert.ok(
    alice.hearts < MAX_HEARTS && bob.hearts === alice.hearts,
    `the fall hurt both: ${alice.hearts}, ${bob.hearts}`,
  );
  send(ids[0], ['exit']);
  room.step();
  assert.ok(bob.mounted?.as === 'off' && bob.thrown !== null && bob.vy > 0, 'she throws him off');
  for (let i = 0; i < MOUNT.shaken * TICK_RATE; i++) tick(room);
  drop();
  const carolId = room.join('carol', link())!;
  const carol = room.players.find((p) => p.id === carolId)!;
  room.receive(carol.id, { t: 'chat', text: '/yoshi' });
  carol.pos = { x: 0, y: EYE_HEIGHT, z: 2.5 };
  carol.yaw = Math.PI;
  room.receive(carol.id, { t: 'input', f: frame(0, ['tongue'], Math.PI) });
  room.step();
  for (let i = 0; i < 4 && alice.eaten === null; i++) tick(room);
  assert.deepEqual([alice.eaten?.in, alice.mounted, bob.mounted], ['mouth', null, null], 'eaten from under him');
});

// A room on an empty world with `names` in it, each standing where given, facing +z.
function kartRoom(...at: Vec3[]): { room: Room; ids: string[]; inboxes: ServerMessage[][] } {
  return kartRoomIn(new Structures([wall({ x: -10, z: 40 }, { x: 10, z: 40 }, 4)]), ...at);
}

function kartRoomIn(structures: Structures, ...at: Vec3[]): { room: Room; ids: string[]; inboxes: ServerMessage[][] } {
  const room = new Room('karts', { seed: 1, structures });
  const links = at.map(() => link());
  const ids = at.map((feet, i) => {
    const id = room.join(`p${i}`, links[i])!;
    const p = room.players.find((q) => q.id === id)!;
    p.pos = { x: feet.x, y: feet.y + EYE_HEIGHT, z: feet.z };
    p.yaw = 0;
    return id;
  });
  return { room, ids, inboxes: links.map((l) => l.inbox) };
}

// `id` drops a kart, waits for it to land, and walks into its tail to get in.
function getIn(room: Room, id: string): string {
  const me = room.players.find((p) => p.id === id)!;
  const kart = room.garage.drop(me, 'standard', room.playerCount);
  assert.ok(typeof kart !== 'string', 'a kart dropped');
  for (let i = 0; i < TICK_RATE; i++) tick(room);
  assert.equal(me.riding, null, 'not in it yet, standing off');
  me.pos = { x: kart.pos.x, y: kart.pos.y + EYE_HEIGHT, z: kart.pos.z - KARTS.standard.body.length / 2 };
  tick(room);
  assert.equal(me.riding, kart.id, 'in the kart');
  return kart.id;
}

function driving(room: Room, id: string, gas: number, actions: ItemAction[] = []): void {
  room.receive(id, { t: 'input', f: { ...frame(0, actions), my: gas } });
  room.step();
}

test('a room has at most two karts for each player in it', () => {
  const { room } = kartRoom({ x: 0, y: 0, z: 0 });
  const me = room.players[0];
  for (let i = 0; i < 2; i++) assert.equal(typeof room.garage.drop(me, 'standard', room.playerCount), 'object');
  assert.equal(typeof room.garage.drop(me, 'standard', room.playerCount), 'string', 'a third refused');
});

test('a kart dropped on a climb of stacked pieces, as a graded road is banked, lands on the climb, and is got out of onto it', () => {
  // Lengths 4 m long, each rising 0.8 m: a wedge on a block as high as the lengths before it.
  const climb = new Structures(
    [0, 1, 2, 3].flatMap((k): Structure[] => [
      ...(k > 0 ? [{ kind: 'box' as const, x: 0, z: 4 * k + 2, w: 20, d: 4, h: 0.8 * k }] : []),
      ramp({ x: 0, z: 4 * k }, { x: 0, z: 4 * k + 4 }, 0.8, 20, 0.8 * k),
    ]),
  );
  const { room } = kartRoomIn(climb, { x: 0, y: 0.6, z: 3 });
  const kart = room.garage.drop(room.players[0], 'standard', room.playerCount);
  assert.ok(typeof kart !== 'string');
  for (let i = 0; i < TICK_RATE; i++) tick(room);
  assert.ok(Math.abs(kart.pos.y - climb.groundAt(kart.pos.x, kart.pos.z, 10)) < 0.05, 'on the climb, not under it');
  const me = room.players[0];
  me.pos = { x: kart.pos.x, y: kart.pos.y + KARTS.standard.body.height + EYE_HEIGHT, z: kart.pos.z };
  tick(room);
  assert.equal(me.riding, kart.id);
  driving(room, me.id, 0, ['exit']);
  const feet = me.pos.y - EYE_HEIGHT;
  assert.ok(Math.abs(feet - climb.groundAt(me.pos.x, me.pos.z, 10)) < 0.05, `on the climb, not the kart: ${feet}`);
});

test('a kart is got into by walking into it, driven, and got out of with E, what the driver held put away meanwhile; a bot gets into one only by using it', () => {
  const { room, ids } = kartRoom({ x: 0, y: 0, z: 0 });
  const [id] = ids;
  const me = room.players[0];
  room.receive(id, { t: 'chat', text: '/gun' });
  const kart = getIn(room, id);
  assert.equal(me.item, null, 'the gun put away');
  const from = room.garage.list[0].pos.z;
  for (let i = 0; i < 2 * TICK_RATE; i++) driving(room, id, 1);
  const k = room.garage.list[0];
  assert.ok(k.pos.z > from + 10, `driven forward: ${k.pos.z}`);
  assert.ok(Math.hypot(me.pos.x - k.pos.x, me.pos.z - k.pos.z) < 1, 'sat in it');
  driving(room, id, 0, ['exit']);
  const out = room.players[0];
  assert.equal(out.riding, null);
  assert.equal(out.item?.id, 'gun', 'the gun handed back');
  assert.equal(room.garage.list[0].driver, null);
  assert.ok(out.pos.z < k.pos.z - KARTS.standard.body.length / 2, `stood behind it: ${out.pos.z}, ${k.pos.z}`);
  assert.equal(room.garage.list[0].id, kart);
  // Standing by it they stay out, and jumping down onto it they're back in.
  for (let i = 0; i < TICK_RATE; i++) tick(room);
  assert.equal(out.riding, null, 'still out');
  out.pos = { x: k.pos.x, y: k.pos.y + KARTS.standard.body.height + EYE_HEIGHT, z: k.pos.z };
  tick(room);
  assert.equal(out.riding, kart, 'in again');
  // A bot that walks into a kart lying about, its own or anyone's, isn't in it for that: it gets
  // in by using it, from beside it.
  const botId = room.join('fighter-bot', link(), { bot: true })!;
  const bot = room.players.find((p) => p.id === botId)!;
  const lying = room.garage.drop(out, 'standard', room.playerCount);
  assert.ok(typeof lying !== 'string');
  for (let i = 0; i < TICK_RATE; i++) tick(room);
  const beside = (metres: number) => {
    const z = lying.pos.z - KARTS.standard.body.length / 2 - metres;
    bot.pos = { x: lying.pos.x, y: lying.pos.y + EYE_HEIGHT, z };
  };
  beside(0);
  tick(room);
  assert.equal(bot.riding, null, 'walked into');
  const uses = () => {
    room.receive(botId, { t: 'input', f: frame(0, [], 0, lying.id) });
    room.step();
    return bot.riding;
  };
  beside(5);
  assert.equal(uses(), null, 'used from too far off');
  beside(1);
  assert.equal(uses(), lying.id, 'used from beside it');
});

test("a driver's late frames step their kart once each, however long the Room drove it on without them", () => {
  // Twenty-five frames on the gas: all on time, or the last fifteen held up past INPUT_WAIT_TICKS
  // and then come at once, to be run several to a tick.
  const driven = (late: boolean): number => {
    const { room, ids } = kartRoom({ x: 0, y: 0, z: 0 });
    const [id] = ids;
    getIn(room, id);
    for (let i = 0; i < 10; i++) driving(room, id, 1);
    const held = INPUT_WAIT_TICKS + 5;
    if (late) for (let i = 0; i < held; i++) room.step();
    for (let i = 0; i < held; i++) {
      room.receive(id, { t: 'input', f: { ...frame(0, []), my: 1 } });
      if (!late) room.step();
    }
    if (late) for (let i = 0; i < held / MAX_INPUTS_PER_TICK; i++) room.step();
    return room.garage.list[0].pos.z;
  };
  assert.equal(driven(true), driven(false));
});

test('a kart hurts whoever it runs into by how fast they closed, credited to its driver', () => {
  const { room, ids, inboxes } = kartRoom({ x: 0, y: 0, z: 0 }, { x: 20, y: 0, z: 0 });
  const [driver, victim] = ids;
  getIn(room, driver);
  const k = room.garage.list[0];
  const bob = room.players.find((p) => p.id === victim)!;
  bob.pos = { x: k.pos.x, y: EYE_HEIGHT, z: k.pos.z + KARTS.standard.body.length / 2 + 0.6 };
  k.vel = { x: 0, y: 0, z: 20 };
  driving(room, driver, 1);
  const hit = inboxes[0].find((m) => m.t === 'hit' && m.victim === victim);
  assert.ok(hit && hit.t === 'hit' && hit.shooter === driver, 'hit, by the driver');
  assert.ok(Math.abs(bob.hearts - (MAX_HEARTS - 5)) < 0.6, `about 5 hearts off at 20 m/s: ${bob.hearts}`);
  assert.equal((bob.hearts * 4) % 1, 0, `in quarters of a heart: ${bob.hearts}`);
  assert.ok(bob.vy > 0, 'thrown');
});

test("a kart worn out by a wall blows up, hurting its driver and everyone near but not by the wall's knock", () => {
  const { room, ids, inboxes } = kartRoom({ x: 0, y: 0, z: 0 }, { x: 20, y: 0, z: 0 });
  const [driver, near] = ids;
  getIn(room, driver);
  const k = room.garage.list[0];
  k.wrenches = 1;
  k.pos.z = 30;
  k.vel = { x: 0, y: 0, z: 20 };
  const carol = room.players.find((p) => p.id === near)!;
  carol.pos = { x: 3, y: EYE_HEIGHT, z: 36 };
  for (let i = 0; i < 20 && room.garage.list.length; i++) driving(room, driver, 1);
  assert.equal(room.garage.list.length, 0, 'blown up');
  assert.ok(inboxes[0].some((m) => m.t === 'boom'));
  const me = room.players.find((p) => p.id === driver)!;
  assert.equal(me.riding, null, 'thrown out');
  assert.ok(me.vz < 0 && me.vy > -me.vz, `up, and back off its tail: ${me.vy}, ${me.vz}`);
  assert.equal(me.hearts, MAX_HEARTS - BLAST.damage);
  assert.equal(carol.hearts, MAX_HEARTS - BLAST.damage);
});

test('a ground pound and a strike that reach a kart wear it, sheltering its driver', () => {
  const { room, ids } = kartRoom({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 });
  const [driver, pounder, striker] = ids;
  getIn(room, driver);
  const k = room.garage.list[0];
  const [them, mario, tung] = ids.map((id) => room.players.find((p) => p.id === id)!);
  room.receive(pounder, { t: 'chat', text: '/mario' });
  room.receive(striker, { t: 'chat', text: '/tung' });
  // Mario 2.5 m off its side and 2 m up, too low for the pound to grow; Tung a metre off its tail.
  mario.pos = { x: k.pos.x + 2.5, y: k.pos.y + EYE_HEIGHT + 2, z: k.pos.z };
  tung.pos = { x: k.pos.x, y: k.pos.y + EYE_HEIGHT, z: k.pos.z - KARTS.standard.body.length / 2 - 1 };
  tung.yaw = 0;
  room.receive(pounder, { t: 'input', f: frame(0, ['pound']) });
  for (let i = 0; i < 2 * TICK_RATE && mario.pound?.stage !== 'land'; i++) tick(room);
  const pounded = KARTS.standard.wrenches - poundOf('mario')!.damage;
  assert.equal(k.wrenches, pounded, 'the pound wears it');
  room.receive(striker, { t: 'input', f: frame(0, ['strike']) });
  for (let i = 0; i <= Math.round(strikeOf('sahur')!.windup * TICK_RATE); i++) tick(room);
  assert.equal(k.wrenches, pounded - strikeOf('sahur')!.damage, 'and so does the strike');
  assert.ok(them.hearts === MAX_HEARTS && them.riding === k.id, 'its driver unhurt and still in it');
});

test('a shot that reaches a kart first wears it, and one over it hits the driver, whose kart rolls on to a stop', () => {
  const { room, ids } = kartRoom({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 });
  const [driver, shooter] = ids;
  getIn(room, driver);
  const k = room.garage.list[0];
  const me = room.players.find((p) => p.id === shooter)!;
  me.pos = { x: k.pos.x + 8, y: EYE_HEIGHT, z: k.pos.z };
  room.receive(shooter, { t: 'chat', text: '/gun' });
  // Level with the kart's side, below the driver sat over it: 0.45 m up, 8 m off.
  press(room, shooter, Math.atan2(EYE_HEIGHT - 0.45, 8), false, -Math.PI / 2);
  assert.equal(room.garage.list[0].wrenches, KARTS.standard.wrenches - ITEMS.gun.damage);
  const them = room.players.find((p) => p.id === driver)!;
  assert.equal(them.hearts, MAX_HEARTS);
  // Shot dead over the kart mid-drift (once the gun can fire again), they're out of it, and it rolls
  // on with no drift and no mini-turbo, slowing.
  for (let i = 0; i < ITEMS.gun.cooldownTicks; i++) tick(room);
  k.vel = { x: -15, y: 0, z: 0 }; // away from the shooter, along the line of the shot
  k.drift = { way: 1, t: 4 * KARTS.standard.miniTurboTime, from: 1, brake: 0 };
  them.hearts = 1;
  const head = them.pos.y - EYE_HEIGHT + AVATARS[them.avatar].hitbox.top * SEATED - 0.1;
  me.pos = { x: them.pos.x + 8, y: EYE_HEIGHT, z: them.pos.z };
  press(room, shooter, Math.atan2(EYE_HEIGHT - head, 8), false, -Math.PI / 2);
  assert.ok(them.dead && them.riding === null, 'dead, and out of it');
  const kart = room.garage.list[0];
  assert.equal(kart.turbo, null);
  const speed = Math.hypot(kart.vel.x, kart.vel.z);
  for (let i = 0; i < TICK_RATE; i++) tick(room);
  assert.ok(Math.hypot(kart.vel.x, kart.vel.z) < speed, 'slowing');
});

test('a kart driven off the world is fished back onto the middle of the road it left, no worse for it', () => {
  // On the road out behind the Krusty Krab, which runs along x, facing its side.
  const { room, ids } = kartRoom({ x: -250, y: 0, z: -6 });
  const [id] = ids;
  const me = room.players[0];
  getIn(room, id);
  const k = room.garage.list[0];
  for (let i = 0; i < 5 * TICK_RATE && !stranded(k, WORLD_GROUND); i++) driving(room, id, 1);
  assert.ok(stranded(k, WORLD_GROUND), 'down past the edge');
  const [wrenches, hearts] = [k.wrenches, me.hearts];
  for (let i = 0; i < RESCUE.stranded * TICK_RATE; i++) driving(room, id, 0);
  assert.ok(k.rescue, 'Lakitu has it');
  driving(room, id, 0, ['exit']);
  assert.equal(me.riding, k.id, "there's no getting out of his hands");
  for (let i = 0; i < 10 * TICK_RATE && k.rescue; i++) driving(room, id, 0);
  for (let i = 0; i < TICK_RATE / 2; i++) driving(room, id, 0);
  assert.ok(
    k.grounded && k.pos.y === 0 && Math.abs(k.pos.z) < 0.5,
    `in the middle of the road: ${k.pos.y}, ${k.pos.z}`,
  );
  assert.ok(Math.abs(Math.sin(k.yaw)) > 0.99, `turned along it: ${k.yaw}`);
  assert.equal(me.riding, k.id, 'its driver still in it');
  assert.deepEqual([k.wrenches, me.hearts], [wrenches, hearts], 'neither the worse for it');
});

test("a kart held to a course (a race's track) is slowed off it but for a boost, and fished back onto its middle once it strays", () => {
  const track = layTrack(routes()[0]);
  // On the island the track starts from, 10 m along it and 15 m off its middle: floor, and off it.
  const s = spotAt(track, 10);
  const { room, ids } = kartRoom({ x: s.x, y: 0, z: s.z });
  room.structures.course = courseOf(track);
  getIn(room, ids[0]);
  const k = room.garage.list[0];
  Object.assign(k.pos, { x: s.x + Math.cos(s.yaw) * 15, z: s.z - Math.sin(s.yaw) * 15 });
  k.yaw = s.yaw + 1;
  const speed = () => Math.hypot(k.vel.x, k.vel.z);
  for (let i = 0; i < 1.6 * TICK_RATE; i++) driving(room, ids[0], 1);
  const slowed = OFF_COURSE * KARTS[k.kart].speed;
  assert.ok(Math.abs(speed() - slowed) < 0.1, `held to ${slowed} m/s off it: ${speed()}`);
  k.turbo = { hold: 1, t: 0, spark: null };
  for (let i = 0; i < 0.2 * TICK_RATE; i++) driving(room, ids[0], 1);
  assert.ok(speed() > slowed + 5, `carried on past it by a boost: ${speed()}`);
  const aside = (m: number) => {
    Object.assign(k.pos, { x: s.x + Math.cos(s.yaw) * m, z: s.z - Math.sin(s.yaw) * m });
    k.vel.x = k.vel.z = 0;
    k.turbo = null;
  };
  aside(15);
  for (let i = 0; i < RESCUE.strayed * TICK_RATE + 2; i++) driving(room, ids[0], 0);
  assert.ok(!k.rescue, `let be within ${STRAY} m of it`);
  aside(25);
  for (let i = 0; i < RESCUE.strayed * TICK_RATE + 2; i++) driving(room, ids[0], 0);
  assert.ok(k.rescue, 'Lakitu has it past that, though it never left the floor');
  for (let i = 0; i < 10 * TICK_RATE && k.rescue; i++) driving(room, ids[0], 0);
  const on = onTrack(track, k.pos);
  assert.ok(on.off < 0.5 && Math.abs(on.at - 10) < SPACING_SLACK, `on its middle where it left: ${on.at}, ${on.off}`);
  assert.ok(Math.abs(Math.sin(k.yaw - s.yaw)) < 0.01 && Math.cos(k.yaw - s.yaw) > 0, `the way it runs: ${k.yaw}`);
  // Off the world, he's there all but at once, the kart bouncing where it fell or not.
  Object.assign(k.pos, { x: 5000, y: OUTSIDE_HEIGHT + 0.5, z: 5000 });
  for (let i = 0; i < RESCUE.fallen * TICK_RATE + 1; i++) driving(room, ids[0], 0);
  assert.ok(k.rescue, 'and sooner for one that fell off the world');
});

test('a kart fished back onto a track is set down nearest where it was picked up, no further on than it flew, and past a gap', () => {
  for (const track of [6, 24, 80].map(trackOf)) {
    const course = courseOf(track);
    const flown = (at: number, metres: number, yaw: number) => {
      const safe = spotAt(track, at);
      const from = { x: safe.x + Math.sin(yaw) * metres, y: OUTSIDE_HEIGHT, z: safe.z + Math.cos(yaw) * metres };
      return { safe, from, ...course.back(safe, from) };
    };
    for (let at = track.start; at < track.finish - 80; at += 20) {
      if (track.gaps.some((g) => at > g.from - 80 && at < g.to + 10)) continue;
      for (let way = 0; way < 8; way++) {
        const { from, safe, to } = flown(at, 60, (way * Math.PI) / 4);
        const on = onTrack(track, to);
        assert.ok(on.off < 0.01 && on.at > at - 0.1 && on.at < at + 60.1, `${at} m along, set down at ${on.at}`);
        const apart = (p: { x: number; z: number }) => Math.hypot(p.x - from.x, p.z - from.z);
        assert.ok(apart(to) <= apart(safe) + 1e-6, 'no further from where it was picked up than where it left');
      }
    }
    const [gap] = track.gaps;
    const lip = spotAt(track, gap.from - 1);
    assert.ok(
      onTrack(track, flown(gap.from - 1, 3, lip.yaw).to).at > gap.to,
      'short of the far side, set down past it',
    );
  }
});

test('a kart dropped from out of bounds is fished back onto the road, not set down out there again', () => {
  // On the ground past the edge of a road whose bank stands 3.7 m over the floor there.
  const { room, ids } = kartRoomIn(WORLD_STRUCTURES, { x: -295, y: OUTSIDE_HEIGHT, z: 97 });
  const [id] = ids;
  getIn(room, id);
  const k = room.garage.list[0];
  assert.ok(stranded(k, WORLD_GROUND), 'dropped out of bounds');
  for (let i = 0; i < (RESCUE.stranded + 10) * TICK_RATE; i++) driving(room, id, 0);
  assert.ok(k.grounded && k.pos.y > 3, `back on top of the road: ${k.pos.y}`);
  const from = { ...k.pos };
  for (let i = 0; i < 2 * TICK_RATE; i++) driving(room, id, 1);
  assert.ok(Math.hypot(k.pos.x - from.x, k.pos.z - from.z) > 5, 'and driven off');
});
