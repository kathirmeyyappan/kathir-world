// A room: the authoritative simulation for one set of players plus the cubes.
// Transport-agnostic so the Node server (WebSockets) and the browser's offline mode (a loopback)
// can both host one. Ticks on a fixed timestep and broadcasts a snapshot after every tick.
import { CUBE_IDS } from './content/cubes';
import { areaCalled } from './content/areas';
import { CORPSE_DROP, PICKUP_AREAS } from './content/pickups';
import { RESPAWN_AREAS, SPAWN_AREAS, type SpawnArea } from './content/regions';
import {
  BOT_LEVELS,
  FREEPLAY,
  makeMode,
  picked,
  refusal,
  rulesOf,
  type Dying,
  type GameMode,
  type GameModeId,
  type GameState,
  type SceneryChange,
} from './modes';
import {
  isClientMessage,
  type ClientMessage,
  type CubeSnapshot,
  type PickupSnapshot,
  type ServerMessage,
} from './protocol';
import {
  MAX_CHAT_LENGTH,
  EYE_HEIGHT,
  MAX_INPUTS_PER_TICK,
  MAX_INPUT_QUEUE,
  INPUT_WAIT_TICKS,
  MAX_NAME_LENGTH,
  MAX_BOTS,
  MAX_PLAYERS,
  RENAME_SECONDS,
  CHILL_SECONDS,
  NAMED_COLORS,
  SPEEDY_SECONDS,
  STEP_UP,
  PLAYER_RADIUS,
  TICK_DT,
  TICK_RATE,
} from './sim/constants';
import { TELEPORT_USAGE, YOSHI_PARTY_USAGE, parseCommand, type BotCallArgs, type Command } from './commands';
import {
  AVATARS,
  buildOf,
  colourCalled,
  colourOf,
  eyeOf,
  poundOf,
  poundPower,
  strikeOf,
  type AvatarId,
} from './sim/avatars';
import { classOf, heartsOf } from './sim/classes';
import { findStrikeHits, resolveFire, strikeCone } from './sim/combat';
import { crowdOf, stepInCrowd, type Bystander } from './sim/crowd';
import { captive, stepEating } from './sim/eating';
import { paired, part, stepMounts, stepPaired } from './sim/mounts';
import { frostDisc, sprayFrost } from './sim/frost';
import { PositionHistory, rewindTick } from './sim/rewind';
import {
  OUT_OF_BOUNDS_DAMAGE,
  OUT_OF_BOUNDS_SECONDS,
  REGEN_RATE,
  applyDamage,
  dealHeadshot,
  fallDamage,
} from './sim/health';
import {
  BOTS,
  BOT_MAX_SECONDS,
  botArguments,
  botRequest,
  workerRequest,
  type BotId,
  type BotPlacement,
  type BotRequest,
  BOT_DEFAULT_SECONDS,
} from './sim/bots';
import { defaultBotsFor } from './sim/defaultBots';
import { yoshiParty } from './sim/yoshiParty';
import { GEAR, createGear, gearHelp, type GearId } from './sim/gear';
import { ITEMS, createItem, itemHelp, type Element, type ItemAction, type ItemId, type ItemSpec } from './sim/items';
import { createCubes, stepCubes } from './sim/cubes';
import { randomPointInRegion, type Region } from './sim/regions';
import {
  clearDrops,
  createPickups,
  dropPickup,
  stepPickups,
  takePickups,
  type PickupArea,
  type PickupKind,
  type PickupField,
} from './sim/pickups';
import { PROPS, Props, type PropKind } from './sim/props';
import { becomeAvatar, createPlayer, meetsCubes } from './sim/player';
import { placeWalker, throwWalker } from './sim/walker';
import { createRng, type Rng } from './sim/rng';
import type { CubeState, InputFrame, PlayerState, Vec3 } from './sim/types';
import { Structures } from './sim/collision';
import { EAVED } from './content/eaves';
import { STRUCTURES } from './content/structures';
import { DOOR_DEBOUNCE_SECONDS, DOOR_REACH, lookVector } from './sim/doors';
import type { Toy, ToyId } from './sim/toys';
import { TOYS } from './content/toys';
import { Garage } from './sim/vehicles/garage';
import { courseOf, type Track } from './sim/tracks';
import { KARTS } from './sim/vehicles/karts';
import { CAPSULE_TOP } from './sim/health';

// Shared has no DOM or Node lib; both runtimes provide these.
declare function setInterval(cb: () => void, ms: number): unknown;
declare function clearInterval(handle: unknown): void;

const SPAWN_WALL_MARGIN = 3;
const SPAWN_MARGIN = 1; // metres a spawn keeps inside its area: more than a body's radius
// How long a dead bot lies where it fell before its seat is dropped, unless the room says: a bot is
// never brought back. A person is, when the room's game says (modes/rules.ts `Dying`).
const BOT_CORPSE_SECONDS = 5;
const STAGING = 0x5ce4e; // what sets the staging dice apart from the room's own, seeded alike
const OUT_OF_BOUNDS_STEPS = Math.round(OUT_OF_BOUNDS_SECONDS * TICK_RATE);
const SPAWN_CUBE_MARGIN = 4;
const POUND_HEIGHT = 1; // metres over or under where a ground pound lands that its reach goes: a jump clears it
const CALLED_BOT_RANGE = 50; // metres from the caller, across the floor, that a called bot spawns within
const CALLED_AHEAD = { ahead: 10, spread: 4 }; // metres: one that lands in front lands within `spread` of the spot `ahead` of its caller
const BESIDE = 1; // metres behind a player that someone teleported to them stands: too near for a wall to be between
const SPECTATOR_DISTANCE = 10; // metres from someone in the game, across the floor, that a ghost comes in

export interface ClientLink {
  send(msg: ServerMessage): void;
  close?(reason: string): void; // the room is done with this client; the reason reaches it as the close reason
}

// How someone died with nobody to thank for it: what's announced of it.
type Death = { t: 'fell' | 'out' | 'crashed' } | { t: 'spiked'; on: PropKind };

interface Seat {
  lastShotTick: number;
  lastActTick: number; // the class's own actions share one cooldown
  lastRenameTick: number;
  held: ItemAction[]; // last frame's actions, for the press edge of tap ones
  diedTick: number | null;
  outSteps: number; // steps taken stood on the ground past the edge, one heart lost every OUT_OF_BOUNDS_STEPS
  state: PlayerState;
  // The colour its player goes by: their own, or the one the room's game gives them. Their body is
  // in it unless its look is worn in a colour of its own (avatars.ts `colours`).
  colour: string;
  link: ClientLink;
  queue: InputFrame[];
  owed: number; // ticks held waiting for a late frame, not yet made up (INPUT_WAIT_TICKS)
  respawns: boolean; // a bot called with --respawn: brought back from the dead as a person is
}

export interface JoinOptions extends BotPlacement {
  bot?: boolean; // the client says it's a bot (the browser never does; the bot framework always does)
  room?: string; // the public room code the client asked for; bots called from here join it
  // A bot's spawn and avatar are honoured as given, its look fixed for the run. A person always
  // spawns at random, in the avatar if it's one on foot they could switch to by command.
  made?: boolean; // theirs is the join that made the room, as its host knows it
}

// Starts a bot for this room; the host wires it to Modal. Rejects with a message on failure.
export type BotSpawner = (request: BotRequest) => Promise<void>;

export interface RoomOptions {
  mode?: GameModeId; // the game it's created in (modes/); freeplay unless given
  scenery?: SceneryChange; // what its scenery is set to as it's made (modes/scenery.ts); dynamic unless given
  seed?: number;
  structures?: Structures;
  onEmpty?: () => void;
  // The room ended itself (its game's doing: its master left), everyone in it told why. Its host
  // seats nobody in it again.
  onEnd?: (reason: string) => void;
  log?: (msg: string) => void;
  spawnBot?: BotSpawner; // absent: bots can't be called from this room
  pickupAreas?: PickupArea[]; // where pickups float; the world's own (content/pickups.ts) by default
  cubes?: string[]; // the résumé cubes that wander the room: all of them (content/cubes.ts) by default
  corpseDrop?: PickupKind | null; // what a buried body leaves: CORPSE_DROP by default, null nothing
  botCorpseSeconds?: number; // how long a dead bot lies before its seat is dropped
}

export class Room {
  readonly id: string;
  readonly structures: Structures;
  readonly garage: Garage; // its karts
  readonly props: Props; // what its day has standing
  tick = 0;

  private readonly seats = new Map<string, Seat>();
  private readonly history = new PositionHistory(); // where everyone was, for lag compensation
  private readonly cubes: CubeState[];
  private readonly pickups: PickupField;
  private readonly corpseDrop: PickupKind | null;
  private readonly botCorpseTicks: number;
  private readonly rng: Rng;
  private readonly stagingRng: Rng; // its music and its scenery are dealt by dice of their own
  private readonly mode: GameMode; // its game (modes/)
  private ended: string | null = null; // why it ended itself, once it has
  private readonly onEmpty?: () => void;
  private readonly onEnd?: (reason: string) => void;
  private readonly log: (msg: string) => void;
  private readonly spawnBot?: BotSpawner;
  private publicName: string | null = null; // the room code clients asked for, learnt at the first join
  private readonly doorSwung = new Map<string, number>(); // the tick each door last swung
  private readonly toySetOff = new Map<ToyId, number>(); // the tick each toy was last set off
  private timer: unknown = null;
  private nextPlayerId = 1;

  constructor(id: string, opts: RoomOptions = {}) {
    this.id = id;
    this.stagingRng = createRng(((opts.seed ?? Math.random() * 2 ** 32) ^ STAGING) >>> 0);
    this.mode = makeMode(opts.mode ?? FREEPLAY, opts.scenery ?? picked('dynamic'), {
      tick: () => this.tick,
      random: () => this.rng(),
      stagingRandom: () => this.stagingRng(),
      publish: () => this.broadcast({ t: 'game', game: this.mode.state }),
      close: (reason) => this.end(reason),
      people: () => this.players.filter((p) => !p.bot),
      everyone: () => [...this.seats.values()].filter((s) => !s.state.dead || this.revives(s)).map((s) => s.state),
      call: ({ bot, worker }, name, { avatar, colour }) => {
        if (!this.spawnBot || !this.publicName) return false;
        const call = {
          bot,
          room: this.publicName,
          seconds: BOT_MAX_SECONDS,
          caller: 'room',
          name,
          avatar,
          ...(colour && { color: colour }),
        };
        this.spawnBot(workerRequest(call, worker)).catch((err: unknown) => {
          this.log(`the game's bot ${bot} for ${this.id}: ${err instanceof Error ? err.message : String(err)}`);
        });
        return true;
      },
      embody: (player, areas) => {
        const seat = this.seats.get(player.id)!;
        this.rebody(seat, this.spawnPoint(areas));
        return seat.state;
      },
      seat: (player, at, yaw) => {
        const seat = this.seats.get(player.id)!;
        this.rebody(seat, { x: at.x, y: at.y + EYE_HEIGHT, z: at.z });
        this.garage.park(seat.state, 'standard', at, yaw);
        return seat.state;
      },
      stand: (player, at, yaw) => {
        const seat = this.seats.get(player.id)!;
        this.stand(seat, at, yaw);
        return seat.state;
      },
      haunt: (player) => {
        const seat = this.seats.get(player.id)!;
        const at = { ...player.pos };
        this.garage.take(seat.state);
        this.rebody(seat, at);
        seat.state.ghost = true;
        return seat.state;
      },
      recolour: (player, colour) => {
        const seat = this.seats.get(player.id)!;
        const was = seat.colour;
        if (seat.state.color === was) seat.state.color = colour;
        seat.colour = colour;
        return was;
      },
      kartOf: (player) => this.garage.list.find((k) => k.id === player.riding) ?? null,
      dropBots: () => this.dropBots(),
      clear: () => this.clear(),
    });
    this.structures = opts.structures ?? new Structures(STRUCTURES); // its own: doors swing per room
    this.garage = new Garage(this.structures);
    this.props = new Props(this.structures, EAVED);
    this.rng = createRng(opts.seed ?? (Math.random() * 2 ** 32) >>> 0);
    this.cubes = createCubes(opts.cubes ?? CUBE_IDS, this.rng);
    this.structures.placeCubes(this.cubeSnapshot());
    this.pickups = createPickups(opts.pickupAreas ?? PICKUP_AREAS, this.rng);
    this.corpseDrop = opts.corpseDrop === undefined ? CORPSE_DROP : opts.corpseDrop;
    this.botCorpseTicks = (opts.botCorpseSeconds ?? BOT_CORPSE_SECONDS) * TICK_RATE;
    this.onEmpty = opts.onEmpty;
    this.onEnd = opts.onEnd;
    this.log = opts.log ?? (() => {});
    this.spawnBot = opts.spawnBot;
  }

  get playerCount(): number {
    return this.seats.size;
  }

  // People, not bots. A room lives while it has one of these.
  get humanCount(): number {
    let n = 0;
    for (const seat of this.seats.values()) if (!seat.state.bot) n++;
    return n;
  }

  get botCount(): number {
    return this.seats.size - this.humanCount;
  }

  get game(): GameState {
    return this.mode.state;
  }

  get players(): PlayerState[] {
    return [...this.seats.values()].map((s) => s.state);
  }

  // Everyone the world can touch: all but the ghosts, who are in the room and not in it.
  private get bodies(): PlayerState[] {
    return this.players.filter((p) => !p.ghost);
  }

  start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => this.step(), 1000 / TICK_RATE);
  }

  // Stops ticking and disconnects whoever is still seated, telling them why (bots, when the last
  // person left).
  stop(reason = 'room closed'): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    for (const seat of this.seats.values()) seat.link.close?.(reason);
    this.seats.clear();
  }

  // The room is over, by its own game's doing: everyone in it is told why and its host that it's
  // done with, and nobody is seated in it again.
  private end(reason: string): void {
    this.ended = reason;
    this.stop(reason);
    this.onEnd?.(reason);
  }

  // Seats a new player and sends them the world. Returns null (after an error message) when
  // the room is full, or when a bot would be alone: bots don't keep a room open, so one that
  // arrives after everyone left (a slow spawn) must not start a room that nothing would close.
  join(rawName: string, link: ClientLink, opts: JoinOptions = {}): string | null {
    if (this.ended !== null) {
      link.send({ t: 'error', message: this.ended });
      return null;
    }
    if (this.seats.size >= MAX_PLAYERS) {
      link.send({ t: 'error', message: 'room is full' });
      return null;
    }
    if (opts.bot && this.botCount >= MAX_BOTS) {
      link.send({ t: 'error', message: 'enough bots here' });
      return null;
    }
    if (opts.bot && this.humanCount === 0) {
      link.send({ t: 'error', message: 'no one here' });
      return null;
    }
    if (opts.bot && opts.avatar && !classOf(opts.avatar).bots) {
      link.send({ t: 'error', message: `bots can't be ${opts.avatar}` });
      return null;
    }
    const name = sanitizeName(rawName);
    const joining = this.mode.joining({ bot: !!opts.bot, name });
    if (typeof joining === 'object') {
      link.send({ t: 'error', message: joining.away });
      return null;
    }
    const ghost = joining === 'ghost';
    const id = `p${this.nextPlayerId++}`;
    const at =
      opts.bot && opts.spawn
        ? this.placedSpawn(opts.spawn)
        : ghost
          ? this.besideSomeone()
          : this.spawnPoint(SPAWN_AREAS);
    const names = Object.keys(NAMED_COLORS);
    const named =
      opts.color && Object.hasOwn(NAMED_COLORS, opts.color) ? opts.color : names[Math.floor(this.rng() * names.length)];
    const color = NAMED_COLORS[named];
    const state = this.newBody(id, name, color, at, !!opts.bot);
    state.ghost = ghost;
    if (opts.bot && opts.avatar) {
      becomeAvatar(state, opts.avatar, colourCalled(opts.avatar, opts.color));
      state.avatarLocked = true;
    }
    const look = !opts.bot && opts.avatar ? AVATARS[opts.avatar] : null;
    if (look && look.class === 'walker' && look.command !== null)
      becomeAvatar(state, look.id, colourCalled(look.id, opts.color));
    if (opts.room && !this.publicName) this.publicName = opts.room;
    this.seats.set(id, {
      state,
      colour: color,
      link,
      queue: [],
      owed: 0,
      lastShotTick: -Infinity,
      lastActTick: -Infinity,
      lastRenameTick: -Infinity,
      held: [],
      diedTick: null,
      outSteps: 0,
      respawns: state.bot && this.takeRespawning(state.name),
    });
    link.send({
      t: 'welcome',
      id,
      room: this.id,
      game: this.mode.state,
      tick: this.tick,
      players: this.players,
      cubes: this.cubeSnapshot(),
      pickups: this.pickupSnapshot(),
      doors: this.structures.doorIds.map((door) => ({ id: door, open: this.structures.isOpen(door) })),
      frost: this.structures.frost.list(),
      broken: this.props.broken,
      karts: this.garage.list,
    });
    this.broadcast({ t: 'join', p: state }, id);
    this.log(`${state.name} (${id}) joined ${this.id}${state.bot ? ' as a bot' : ''}, ${this.seats.size} online`);
    this.mode.joined(state, !!opts.made);
    if (!state.bot && this.humanCount === 1) this.addDefaultBots();
    return id;
  }

  // The room's starting bots (see sim/defaultBots.ts), spawned once, when the first person
  // arrives. Needs a host that can spawn and the room's public name, like callBot.
  private defaultBotsAdded = false;
  private addDefaultBots(): void {
    if (this.defaultBotsAdded || !this.spawnBot || !this.publicName) return;
    this.defaultBotsAdded = true;
    const bots = defaultBotsFor(this.publicName);
    if (bots.length === 0) return;
    this.broadcast({ t: 'system', text: `${botRollCall(bots.map((b) => BOTS[b.bot].playerName))} on the way` });
    for (const { bot, seconds, targets, ...placement } of bots) {
      const req = botRequest({ bot, room: this.publicName, seconds, caller: 'room', ...placement }, { targets });
      this.spawnBot(req).catch((err: unknown) => {
        this.log(`default bot ${bot} for ${this.id}: ${err instanceof Error ? err.message : String(err)}`);
      });
    }
  }

  // The seat goes, its client gone or its bot dead long enough, and a dead one's body with it.
  leave(id: string): void {
    const seat = this.seats.get(id);
    if (!seat) return;
    this.seats.delete(id);
    this.garage.getOut(seat.state);
    if (seat.state.dead) this.buryBody(seat.state);
    this.broadcast({ t: 'leave', id, name: seat.state.name });
    this.log(`${seat.state.name} (${id}) left ${this.id}, ${this.seats.size} online`);
    this.mode.left(seat.state);
    if (this.ended === null && this.humanCount === 0) this.onEmpty?.(); // bots alone don't keep a room open
  }

  // A dead body goes, which every client sees as a poof, and leaves the room's corpse drop on
  // whatever it was lying on (a long body, at points along it), each theirs to look at.
  private buryBody(body: PlayerState): void {
    if (!this.corpseDrop) return;
    const from = { avatar: body.avatar, color: body.color };
    for (const at of classOf(body.avatar).lies(body, this.structures))
      dropPickup(this.pickups, this.corpseDrop, at, this.rng, from);
  }

  // Karts are held to the track in play, where the room's game has one: the world's structures are
  // handed it as their course whenever it changes.
  private track: Track | null = null;
  private holdToTrack(): void {
    const game = this.mode.state;
    const track = rulesOf(game).track(game);
    if (track === this.track) return;
    this.track = track;
    this.structures.course = track && courseOf(track);
  }

  // What no hearts means for a person as the room's game stands.
  private get dying(): Dying {
    const game = this.mode.state;
    return rulesOf(game).dying(game);
  }

  // Whether someone dead in `seat` is brought back: whoever the room's game revives, and a bot
  // called with --respawn.
  private revives(seat: Seat): boolean {
    return seat.respawns || this.mode.revives(seat.state);
  }

  // A dead person comes back, the body they left buried, in a new one where the room's game stands
  // them, or else somewhere in RESPAWN_AREAS.
  private respawn(seat: Seat): void {
    this.buryBody(seat.state);
    const spot = this.mode.returns(seat.state);
    if (spot) this.stand(seat, spot, spot.yaw);
    else this.rebody(seat, this.spawnPoint(RESPAWN_AREAS));
  }

  // A new body for whoever has `seat`, on foot with its feet at `feet`, facing `yaw`.
  private stand(seat: Seat, feet: Vec3, yaw: number): void {
    this.rebody(seat, { ...feet, y: feet.y + EYE_HEIGHT });
    seat.state.yaw = seat.state.facing = yaw;
  }

  // A new body for whoever has a seat (a person, or a bot of the game's own) at `at`, its eye
  // point: the same seat, name, colour and score, and otherwise as whoever comes in is given (a full life, nothing held or worn, out of any kart),
  // in the look they had if it's one on foot. The frames still queued were the old body's, and
  // where that was is forgotten: nothing is judged against it.
  private rebody(seat: Seat, at: Vec3): void {
    const was = seat.state;
    this.garage.getOut(was);
    const body = this.newBody(was.id, was.name, was.color, at, was.bot);
    if (classOf(was.avatar).id === 'walker') becomeAvatar(body, was.avatar);
    body.avatarLocked = was.avatarLocked;
    body.kills = was.kills;
    body.deaths = was.deaths;
    body.lastSeq = was.lastSeq;
    body.body = was.body + 1;
    seat.state = body;
    seat.diedTick = null;
    seat.outSteps = 0;
    seat.held = [];
    seat.queue = [];
    this.history.forget(was.id);
  }

  // The world as a room starts with it: no karts, no frost, no hearts left lying, and no bots
  // dead for good, whose seats go at once.
  private clear(): void {
    for (const [id, seat] of [...this.seats]) {
      if (!seat.state.dead || this.revives(seat)) continue;
      this.leave(id);
      seat.link.close?.('dead');
    }
    for (const seat of this.seats.values()) this.garage.getOut(seat.state);
    this.garage.clear();
    const frost = this.structures.frost.list();
    for (const cell of frost) this.structures.frost.set(cell, false);
    if (frost.length) this.broadcast({ t: 'frost', on: [], off: frost });
    clearDrops(this.pickups);
  }

  // A body new to the world at `at`, facing any way, so no landmark greets every spawn.
  private newBody(id: string, name: string, color: string, at: Vec3, bot: boolean): PlayerState {
    const body = createPlayer(id, name, color, at, bot);
    body.yaw = body.facing = this.rng() * 2 * Math.PI;
    return body;
  }

  receive(id: string, raw: unknown): void {
    const seat = this.seats.get(id);
    if (!seat || !isClientMessage(raw)) return;
    const msg: ClientMessage = raw;
    switch (msg.t) {
      case 'input': {
        const newest = seat.queue.length ? seat.queue[seat.queue.length - 1].seq : seat.state.lastSeq;
        if (msg.f.seq <= newest) return;
        if (seat.queue.length >= MAX_INPUT_QUEUE) seat.queue.shift();
        seat.queue.push(msg.f);
        return;
      }
      case 'chat': {
        const text = msg.text
          .replace(/[\u0000-\u001f]/g, '')
          .trim()
          .slice(0, MAX_CHAT_LENGTH);
        if (!text) return;
        this.log(`[${this.id}] ${seat.state.name}: ${text}`);
        const command = parseCommand(text);
        if (command) this.runCommand(seat, command);
        else this.broadcast({ t: 'chat', id, name: seat.state.name, text });
        return;
      }
      case 'rename':
        this.rename(seat, msg.name);
        return;
      case 'respawn':
        if (seat.state.dead && this.revives(seat) && this.dying.screen) this.respawn(seat);
        return;
      case 'game':
        this.mode.asked(seat.state, msg.do);
        return;
      case 'settings':
        this.mode.changed(seat.state, msg.change);
        return;
      case 'ping':
        seat.link.send({ t: 'pong', at: msg.at });
        return;
    }
  }

  // A new name for a player, which every client sees in the next snapshot (names ride in every
  // PlayerState) and the room is told of. A name's tags (an avatar's, an item's) are read when a
  // player joins, so a rename changes what they're called, not what they are.
  private rename(seat: Seat, raw: string): void {
    const me = seat.state;
    const name = cleanName(raw);
    if (!name || name === me.name) return;
    if (this.tick - seat.lastRenameTick < RENAME_SECONDS * TICK_RATE) {
      this.refuse(seat, 'you can rename again in a few seconds');
      return;
    }
    seat.lastRenameTick = this.tick;
    this.broadcast({ t: 'system', text: `${me.name} is now called ${name}` });
    me.name = name;
  }

  // The actions in one frame. The shoot action: a tap weapon fires on the press, a hold weapon fires
  // every cooldown while the sim says it's firing (held, scoped if needed, fuel left). The class's
  // own: announced on the press, one at a time.
  private applyActions(seat: Seat, frame: InputFrame): void {
    const me = seat.state;
    const pressed = (action: ItemAction) => frame.actions.includes(action) && !seat.held.includes(action);
    if (me.riding) {
      const game = this.mode.state;
      if (pressed('exit') && !this.garage.rescuing(me) && !rulesOf(game).seated(game, me.id)) this.garage.getOut(me);
      seat.held = frame.actions;
      return;
    }
    if (captive(me)) {
      seat.held = frame.actions;
      return;
    }
    if (me.mounted && paired(me)) {
      const other = this.seats.get(me.mounted.with)?.state;
      if (pressed('exit') && other) part(me, other, this.structures);
      seat.held = frame.actions;
      return;
    }
    const cls = classOf(me.avatar);
    for (const action of Object.keys(cls.actions) as ItemAction[])
      if (pressed(action) && !me.dead && this.tick - seat.lastActTick >= cls.actionTicks) {
        seat.lastActTick = this.tick;
        this.broadcast({ t: 'action', id: me.id, action });
      }
    const shot = pressed('shoot');
    seat.held = frame.actions;
    const spec = me.item && ITEMS[me.item.id];
    const shoot = spec?.actions.shoot;
    if (!spec || !shoot || me.dead) return;
    const wants = shoot === 'hold' ? me.firing : shot && (!spec.fireNeedsScope || me.scoped);
    if (!wants || this.tick - seat.lastShotTick < spec.cooldownTicks) return;
    seat.lastShotTick = this.tick;
    if (shoot === 'tap') this.broadcast({ t: 'shot', id: me.id });
    if (me.ghost) return; // seen to fire, and nothing comes of it
    // Judge the shot where the targets were on the shooter's screen (rewind.ts), a driver where
    // they are; the shooter fires from where they are now, which is what their own prediction
    // showed them.
    const at = rewindTick(frame.view, this.tick);
    const targets = this.players.map((p) => {
      const was = p.riding ? null : this.history.at(p.id, at);
      return {
        id: p.id,
        dead: p.dead,
        ghost: p.ghost,
        avatar: p.avatar,
        pos: was?.pos ?? p.pos,
        dragon: was ? was.dragon : p.dragon,
        riding: p.riding,
        mounted: p.mounted,
        player: p,
      };
    });
    // A kart takes a bullet that reaches it first: one that would, stopped short of it, hits nobody
    // nearer. A spray washes over a kart, as over a dragon's crystal, and reaches whoever is past it.
    const eye = eyeOf(me);
    const aim = cls.aim(me);
    const kart =
      spec.fire.kind === 'cone'
        ? null
        : this.garage.at(eye, aim, Math.min(spec.range, this.structures.raycast(eye, aim, spec.range)));
    const hits = resolveFire(kart ? { ...spec, range: kart.t } : spec, me, targets, this.structures);
    if (kart && hits.length === 0) this.garage.shoot(kart.kart.id, spec.damage, me.id);
    // Ice chills from the last touch; fire thaws, as it thaws the frost it lands on.
    for (const hit of hits) {
      const victim = hit.target.player;
      const headshot = hit.headshot ? dealHeadshot(this.rng) : null;
      const dealt = spec.damage * (headshot ?? 1);
      const hearts = classOf(victim.avatar).hurt?.(victim, hit.part, dealt, spec) ?? dealt;
      if (hearts === 0) continue; // off a dragon's shell: nothing
      if (spec.element === 'ice') victim.chilled = CHILL_SECONDS;
      else if (spec.element === 'fire') victim.chilled = 0;
      this.damage(victim, hearts, { shooter: seat, headshot });
    }
    if (spec.element && spec.fire.kind === 'cone') this.spray(me, spec.fire.halfAngle, spec.range, spec.element);
  }

  // What a spray lands on (sim/frost.ts): an ice one frosts it, for good, and a fire one melts it.
  // Everyone hears of every cell that turned, the oldest frost melting to make room past MAX_FROST.
  private spray(me: PlayerState, halfAngle: number, range: number, element: Element): void {
    const dir = classOf(me.avatar).aim(me);
    const ice = element === 'ice';
    const changed = sprayFrost(this.structures, eyeOf(me), dir, halfAngle, range, this.tick, ice);
    const on = ice ? changed : [];
    const off = ice ? this.structures.frost.trim() : changed;
    if (on.length || off.length) this.broadcast({ t: 'frost', on, off });
  }

  // What a click uses: a door, a toy, or an empty kart, got into from beside it.
  private use(seat: Seat, id: string): void {
    const me = seat.state;
    if (me.dead || me.ghost || captive(me) || me.mounted?.as === 'steed') return;
    if (this.structures.doorIds.includes(id)) return this.swing(me, id);
    const toy = TOYS.get(id);
    if (toy) return this.setOff(me, toy);
    this.garage.board(me, id);
  }

  // A click on a door within reach swings it the other way, for everyone, a second click hard on
  // the first being the same click.
  private swing(me: PlayerState, id: string): void {
    if (this.tick - (this.doorSwung.get(id) ?? -Infinity) < DOOR_DEBOUNCE_SECONDS * TICK_RATE) return;
    if (this.structures.doorAt(me.pos, lookVector(me.yaw, me.pitch), DOOR_REACH) !== id) return;
    const open = !this.structures.isOpen(id);
    this.structures.setDoor(id, open);
    this.doorSwung.set(id, this.tick);
    this.broadcast({ t: 'door', id, open, by: me.id });
  }

  // A click on a toy within reach sets it off, for everyone, once it has rested from the last.
  private setOff(me: PlayerState, toy: Toy): void {
    if (this.tick - (this.toySetOff.get(toy.id) ?? -Infinity) < toy.rest * TICK_RATE) return;
    if (TOYS.at(this.structures, me.pos, lookVector(me.yaw, me.pitch)) !== toy) return;
    this.toySetOff.set(toy.id, this.tick);
    this.broadcast({ t: 'toy', id: toy.id });
  }

  // Takes hearts off `victim`, for a shot by `by.shooter` (or their `move`: a ground pound, a
  // strike, a kart run into them, a kart blown up beside them) or, with no `by` or by their own
  // doing, a fall or whatever else `death` says, and kills them at zero, out of any kart they
  // drive. A death is one structured message; clients word the announcement.
  private damage(
    victim: PlayerState,
    damage: number,
    by: { shooter: Seat; headshot?: number | null; move?: 'pound' | 'strike' | 'kart' | 'explosion' } | null,
    death: Death = { t: 'fell' },
  ): void {
    if (victim.ghost) return; // nothing hurts a ghost, whatever reached this far
    const killed = applyDamage(victim, damage);
    const shooter = by?.shooter.state ?? null;
    const headshot = by?.headshot ?? null;
    this.broadcast({
      t: 'hit',
      shooter: shooter?.id ?? null,
      victim: victim.id,
      damage,
      headshot,
      hearts: victim.hearts,
    });
    if (!killed) return;
    this.garage.getOut(victim);
    victim.deaths++;
    const seat = this.seats.get(victim.id);
    if (seat) seat.diedTick = this.tick;
    this.mode.died(victim, shooter === victim ? null : shooter);
    if (!shooter || shooter === victim) return this.broadcast({ ...death, victim: victim.id });
    shooter.kills++;
    const item = by?.move ?? shooter.item!.id;
    this.broadcast({ t: 'kill', shooter: shooter.id, victim: victim.id, item, headshot: headshot !== null });
  }

  // What the end of a step does: a ground pound landing this tick goes off, then a landing at
  // `speed` m/s hurts by its speed, so a pound from high enough to kill its player still lands.
  private land(seat: Seat, speed: number): void {
    this.pound(seat);
    this.fall(seat.state, speed);
    this.outOfBounds(seat);
  }

  // What a landing at `speed` m/s costs whoever came down with it.
  private fall(me: PlayerState, speed: number): void {
    const damage = fallDamage(speed);
    if (damage > 0 && !me.dead) this.damage(me, damage, null);
  }

  // Whoever touches one of the day's props (sim/props.ts) breaks it off, and a body on foot is
  // hurt by it, once a tick however many it touches.
  private touchProps(): void {
    const touched = this.props.touch(this.bodies, this.tick);
    if (touched.length === 0) return;
    this.broadcast({ t: 'broke', tick: this.tick, props: touched.map(({ prop }) => prop) });
    const hurt = new Set<PlayerState>();
    for (const { body, prop } of touched) {
      if (hurt.has(body) || body.dead || classOf(body.avatar).id !== 'walker') continue;
      hurt.add(body);
      const { kind } = this.props.list[prop];
      this.damage(body, PROPS[kind].hurts, null, { t: 'spiked', on: kind });
    }
  }

  // A body on foot stood on the ground past the edge (ground.ts) bleeds hearts there.
  private outOfBounds(seat: Seat): void {
    const me = seat.state;
    if (me.dead || classOf(me.avatar).id !== 'walker') return;
    if (!this.structures.ground.beyond({ ...me.pos, y: me.pos.y - EYE_HEIGHT })) return;
    if (++seat.outSteps % OUT_OF_BOUNDS_STEPS === 0) this.damage(me, OUT_OF_BOUNDS_DAMAGE, null, { t: 'out' });
  }

  // A ground pound landing this tick (avatars.ts `Pound`) hurts everyone else on foot within its
  // reach across the floor, about level with it and in its sight, so not through a wall or a floor,
  // and throws them back from it, harder and further the higher it began (`poundPower`). A kart
  // within it takes the blow as wrenches, sheltering its driver.
  private pound(seat: Seat): void {
    const me = seat.state;
    const pound = poundOf(me.avatar);
    if (!pound || me.dead || me.pound?.stage !== 'land' || me.pound.t !== 0) return;
    const { damage: hurt, reach } = poundPower(pound, me.pound.from - me.pos.y);
    for (const p of this.bodies) {
      if (p === me || p.dead || p.riding || classOf(p.avatar).id !== 'walker') continue;
      if (Math.hypot(p.pos.x - me.pos.x, p.pos.z - me.pos.z) > reach) continue;
      if (Math.abs(p.pos.y - me.pos.y) > POUND_HEIGHT || !this.structures.clear(me.pos, p.pos)) continue;
      const dx = p.pos.x - me.pos.x;
      const dz = p.pos.z - me.pos.z;
      const flat = Math.hypot(dx, dz);
      const out = flat > 1e-6 ? { x: dx / flat, z: dz / flat } : { x: 1, z: 0 };
      const { speed, lift, grip } = pound.knock;
      throwWalker(p, { x: out.x * speed, y: lift, z: out.z * speed }, grip);
      this.damage(p, hurt, { shooter: seat, move: 'pound' });
    }
    const feet = me.pos.y - EYE_HEIGHT;
    for (const k of this.garage.within(me.pos, { x: 0, y: 0, z: 1 }, reach, Math.PI))
      if (Math.abs(k.pos.y - feet) <= POUND_HEIGHT) this.garage.shoot(k.id, hurt, me.id);
  }

  // A strike's blow (avatars.ts `Strike`), on the step its windup runs out in (`was` being how far
  // into it the step began): everyone it lands on is hurt, and a walker thrown back from the
  // striker. It breaks a dragon's crystal as a bullet does, and a kart it lands on takes it as
  // wrenches, sheltering its driver.
  private strike(seat: Seat, was: number | null): void {
    const me = seat.state;
    const strike = strikeOf(me.avatar);
    if (!strike || me.dead || was === null || me.strike === null) return;
    const due = strike.windup - 1e-9; // six ticks of a thirtieth come a hair short of a fifth
    if (was >= due || me.strike < due) return;
    for (const hit of findStrikeHits(me, this.players, strike, this.structures)) {
      const victim = hit.target;
      if (victim.riding) continue;
      const cls = classOf(victim.avatar);
      const hearts = cls.hurt?.(victim, hit.part, strike.damage, { shatters: true }) ?? strike.damage;
      if (hearts === 0) continue;
      if (cls.id === 'walker') {
        const dx = victim.pos.x - me.pos.x;
        const dz = victim.pos.z - me.pos.z;
        const flat = Math.hypot(dx, dz);
        const out = flat > 1e-6 ? { x: dx / flat, z: dz / flat } : { x: Math.sin(me.yaw), z: Math.cos(me.yaw) };
        const { speed, lift, grip } = strike.knock;
        throwWalker(victim, { x: out.x * speed, y: lift, z: out.z * speed }, grip);
      }
      this.damage(victim, hearts, { shooter: seat, move: 'strike' });
    }
    const { o, dir } = strikeCone(me);
    for (const k of this.garage.within(o, dir, strike.reach, strike.arc)) this.garage.shoot(k.id, strike.damage, me.id);
  }

  // One step of a seat's player, on `frame` or with none, kept out of the `crowd`, and what comes of
  // it: for a ghost, nothing, however it lands and whatever it swings.
  private advance(seat: Seat, frame: InputFrame | null, crowd: readonly Bystander[]): void {
    if (seat.state.riding) {
      const game = this.mode.state;
      const held = rulesOf(game).held(game, seat.state.id, this.tick);
      return this.garage.drive(seat.state, frame, TICK_DT, held);
    }
    // A rider's step is their steed's, whose landing is the fall of them both; a steed's own moves
    // nothing.
    const mounted = seat.state.mounted;
    if (mounted && paired(seat.state)) {
      const steed = mounted.as === 'rider' ? this.seats.get(mounted.with) : undefined;
      const landed = stepPaired(seat.state, steed?.state ?? null, frame, TICK_DT, this.structures, crowd);
      if (!steed) return;
      this.land(steed, landed);
      this.fall(seat.state, landed);
      return;
    }
    const struck = seat.state.strike;
    const landing = stepInCrowd(seat.state, frame, TICK_DT, this.structures, crowd);
    if (seat.state.ghost) return;
    this.land(seat, landing);
    this.strike(seat, struck);
  }

  step(): void {
    this.mode.step();
    this.structures.ice = this.mode.ice(this.tick);
    this.props.follow(this.mode.growth(this.tick), this.tick);
    this.holdToTrack();
    const lies = Math.round(this.dying.seconds * TICK_RATE); // ticks a dead person's body lies
    const crowd = crowdOf(this.bodies, 0);
    for (const [id, seat] of this.seats) {
      const me = seat.state;
      const lain = seat.diedTick === null ? 0 : this.tick - seat.diedTick;
      const revived = this.revives(seat);
      if (!revived && lain >= this.botCorpseTicks) {
        this.leave(id);
        seat.link.close?.('dead');
        continue;
      }
      if (revived && lain >= lies) {
        this.respawn(seat);
        continue;
      }
      if (AVATARS[me.avatar].regen && !me.dead)
        me.hearts = Math.min(heartsOf(me.avatar), me.hearts + REGEN_RATE * TICK_DT);
      const n = Math.min(seat.queue.length, MAX_INPUTS_PER_TICK);
      if (n === 0) {
        if (seat.owed < INPUT_WAIT_TICKS) seat.owed++;
        else this.advance(seat, null, crowd);
        continue;
      }
      seat.owed = Math.max(0, seat.owed - (n - 1));
      for (let i = 0; i < n; i++) {
        this.advance(seat, seat.queue[i], crowd);
        this.applyActions(seat, seat.queue[i]);
        const use = seat.queue[i].use;
        if (use) this.use(seat, use);
      }
      seat.queue.splice(0, n);
    }
    stepEating(this.bodies, this.structures);
    stepMounts(this.players, TICK_DT);
    const { blows, booms } = this.garage.step(this.bodies);
    for (const blow of blows) {
      const victim = this.seats.get(blow.victim)?.state;
      const by = blow.by === null ? undefined : this.seats.get(blow.by);
      if (victim && !victim.dead)
        this.damage(victim, blow.hearts, by ? { shooter: by, move: blow.how } : null, {
          t: 'crashed',
        });
    }
    for (const boom of booms) this.broadcast({ t: 'boom', ...boom });
    this.touchProps();
    stepCubes(this.cubes, TICK_DT, this.rng, this.bodies.filter(meetsCubes));
    this.structures.placeCubes(this.cubeSnapshot());
    stepPickups(this.pickups, TICK_DT, this.rng);
    for (const p of this.bodies) takePickups(this.pickups, p, EYE_HEIGHT);
    this.tick++;
    const players = this.players;
    this.broadcast({
      t: 'snap',
      tick: this.tick,
      players,
      cubes: this.cubeSnapshot(),
      pickups: this.pickupSnapshot(),
      karts: this.garage.list,
    });
    this.history.record(this.tick, players);
  }

  private broadcast(msg: ServerMessage, except?: string): void {
    const told = this.told(msg);
    if (told !== null) this.log(`[${this.id}] ${told}`);
    for (const [id, seat] of this.seats) {
      if (id !== except) seat.link.send(msg);
    }
  }

  // The log's line for what the room tells everyone, where it's something a player did or that
  // happened to them; chat is logged as it's typed.
  private told(msg: ServerMessage): string | null {
    const name = (id: string) => this.seats.get(id)?.state.name ?? id;
    switch (msg.t) {
      case 'system':
        return msg.text;
      case 'kill':
        return `${name(msg.shooter)} killed ${name(msg.victim)} with ${msg.item}${msg.headshot ? ', headshot' : ''}`;
      case 'fell':
      case 'out':
      case 'crashed':
        return `${name(msg.victim)} ${msg.t}`;
      default:
        return null;
    }
  }

  private pickupSnapshot(): PickupSnapshot[] {
    const r = (v: number) => Math.round(v * 100) / 100;
    return this.pickups.items.map((p) => ({
      id: p.id,
      kind: p.kind,
      ...(p.from && { from: p.from }),
      x: r(p.pos.x),
      y: r(p.pos.y),
      z: r(p.pos.z),
      ry: r(p.ry),
      ...(p.left !== null && { left: r(p.left) }),
    }));
  }

  private cubeSnapshot(): CubeSnapshot[] {
    return this.cubes.map((c) => ({ id: c.id, x: c.pos.x, y: c.pos.y, z: c.pos.z, rx: c.rot.x, ry: c.rot.y }));
  }

  // Tells `seat` alone that what it asked for can't be done, and why.
  private refuse(seat: Seat, text: string): void {
    seat.link.send({ t: 'refused', text });
  }

  private runCommand(seat: Seat, command: Command): void {
    const me = seat.state;
    const refused = refusal(this.mode.state, me, command);
    if (refused !== null) return this.refuse(seat, refused);
    // A driver holds the wheel: no kit, no body that can't sit in a kart and no leaving their seat
    // for somewhere else, till they get out.
    const kit =
      command.name === 'speedy' || command.name === 'equip' || command.name === 'wear' || command.name === 'kart';
    const unseated =
      (command.name === 'avatar' && AVATARS[command.avatar].class !== 'walker') || command.name === 'teleport';
    if (me.riding && (kit || command.name === 'unequip' || unseated))
      return this.refuse(seat, "you're driving: get out first (E)");
    if (paired(me) && (kit || command.name === 'unequip' || unseated))
      return this.refuse(
        seat,
        me.mounted?.as === 'rider'
          ? "you're riding: get off first (E)"
          : "you're being ridden: shake them off first (E)",
      );
    switch (command.name) {
      case 'speedy':
        if (!classOf(me.avatar).kit) return this.refuse(seat, `not as ${me.avatar}`);
        me.boost = SPEEDY_SECONDS;
        this.broadcast({ t: 'system', text: `${me.name} increased their movement speed for ${SPEEDY_SECONDS}s` });
        return;
      case 'equip':
        this.equip(seat, command.item);
        return;
      case 'wear':
        if (!classOf(me.avatar).kit) return this.refuse(seat, `not as ${me.avatar}`);
        this.wear(seat, command.gear);
        return;
      case 'unequip':
        this.unequip(seat);
        return;
      case 'avatar':
        if (this.become(seat, command.avatar, command.color))
          this.broadcast({
            t: 'system',
            text: `${me.name} is now ${[colourOf(me), me.avatar].filter(Boolean).join(' ')}`,
          });
        return;
      case 'color': {
        // A colour is the standard body's, so it brings its wearer back to that body.
        const colour = NAMED_COLORS[command.color];
        if (!this.become(seat, 'standard', colour)) return;
        seat.colour = colour;
        this.broadcast({ t: 'system', text: `${me.name} is now ${command.color}` });
        return;
      }
      case 'bot':
        this.callBot(seat, command.bot, command.call);
        return;
      case 'kill-bots':
        this.killBots(seat);
        return;
      case 'yoshi-party':
        if (command.count === null) return this.refuse(seat, YOSHI_PARTY_USAGE);
        for (const { colour, spawn } of yoshiParty({ ...me.pos, y: me.pos.y - EYE_HEIGHT }, command.count, this.rng)) {
          const call = { seconds: BOT_DEFAULT_SECONDS, botName: `${colour}-yoshi`, avatar: 'yoshi' as const, colour };
          this.callBot(seat, 'dumb', { ...call, respawn: false, targets: [], level: null }, spawn);
        }
        return;
      case 'kart': {
        if (classOf(me.avatar).id !== 'walker') return this.refuse(seat, `not as ${me.avatar}`);
        const kart = this.garage.drop(me, command.kart, this.seats.size);
        if (typeof kart === 'string') return this.refuse(seat, kart);
        this.broadcast({ t: 'system', text: `${me.name} dropped a ${KARTS[command.kart].name}` });
        return;
      }
      case 'teleport':
        if (classOf(me.avatar).id !== 'walker') return this.refuse(seat, `not as ${me.avatar}`);
        this.teleport(seat, command.to);
        return;
      case 'unknown':
        this.refuse(seat, `unknown command /${command.raw}`);
        return;
    }
  }

  // Takes `seat` to a spot for their feet, or as near it as they fit, or by name (whatever its case)
  // to another player, any one of those called that, or else to a place.
  private teleport(seat: Seat, to: Vec3 | string | null): void {
    const me = seat.state;
    if (to === null) return this.refuse(seat, TELEPORT_USAGE);
    if (typeof to !== 'string') return placeWalker(me, this.clearSpot(to, me.avatar));
    const called = this.players.filter((p) => p !== me && p.name.toLowerCase() === to.toLowerCase());
    if (called.length > 0) return placeWalker(me, this.beside(called[Math.floor(this.rng() * called.length)]));
    const area = areaCalled(to);
    if (!area) return this.refuse(seat, `no player or place called ${to}`);
    placeWalker(me, this.pointIn(area.arrival));
  }

  // Switches `seat` to `avatar`, in `color` where one is asked for, else in the colour its player
  // goes by, or tells them why not.
  private become(seat: Seat, avatar: AvatarId, color: string | null = null): boolean {
    const colour = color ?? seat.colour;
    const why = this.cantBecome(seat.state, avatar, colour);
    if (why) {
      this.refuse(seat, why);
      return false;
    }
    const at = this.roomAs(seat.state, avatar);
    if (!at) {
      this.refuse(seat, `no room for ${avatar} here`);
      return false;
    }
    seat.state.pos = { ...at };
    becomeAvatar(seat.state, avatar, colour);
    this.storm(seat);
    return true;
  }

  // A dragon that rises in a storm (its shape's `rising`): the floor under it ices over, and the
  // gale throws everyone on foot near it back and up, hurt, with the rider to thank for it. A
  // ghost's rises in none.
  private storm(seat: Seat): void {
    const me = seat.state;
    const look = AVATARS[me.avatar];
    const rising = look.class === 'asian-dragon' ? look.dragon.rising : null;
    if (!rising || me.ghost) return;
    const feet = me.pos.y - EYE_HEIGHT;
    if (Math.abs(feet) < 0.01) {
      const on = frostDisc(this.structures, me.pos.x, me.pos.z, rising.ice);
      const off = this.structures.frost.trim();
      if (on.length || off.length) this.broadcast({ t: 'frost', on, off });
    }
    const { reach, speed, lift, damage, grip } = rising.blast;
    for (const p of this.bodies) {
      if (p === me || p.dead || classOf(p.avatar).id !== 'walker') continue;
      const dx = p.pos.x - me.pos.x;
      const dz = p.pos.z - me.pos.z;
      const flat = Math.hypot(dx, dz);
      if (flat > reach || Math.abs(p.pos.y - me.pos.y) > reach) continue;
      const out = flat > 1e-6 ? { x: dx / flat, z: dz / flat } : { x: 1, z: 0 };
      throwWalker(p, { x: out.x * speed, y: lift, z: out.z * speed }, grip);
      this.damage(p, damage, { shooter: seat });
    }
  }

  // A bot's look can't be changed, and the dead stay in the class they died in.
  private cantBecome(me: PlayerState, avatar: AvatarId, color: string): string | null {
    if (me.avatarLocked) return `you're ${me.avatar} for good`;
    if (me.avatar === avatar && color === me.color) return `you're already ${avatar}`;
    if (me.dead && classOf(avatar) !== classOf(me.avatar)) return "not while you're dead";
    return null;
  }

  // Where `me` goes as `avatar` (the eye point), null with no room: where they are, unless it's a
  // new class or a bigger body, which has to fit there. A kart seats anyone.
  private roomAs(me: PlayerState, avatar: AvatarId): Vec3 | null {
    const [was, build] = [buildOf(me.avatar), buildOf(avatar)];
    const bigger = build.height > was.height || build.radius > was.radius;
    const to = classOf(avatar);
    if (me.dead || me.riding || (to === classOf(me.avatar) && !bigger)) return me.pos;
    return to.room(me, avatar, this.structures);
  }

  // "/circle-bot -t 60 -n bob" or "/sniper-bot -s tung --target kat": ask the host to start a bot
  // in this room, under its own name and look or the ones given, hunting `targets` if it's a combat
  // bot.
  // People only, and only where the host can reach Modal. There is no bot cap beyond the room's
  // 32 seats.
  private callBot(seat: Seat, id: BotId, call: BotCallArgs | null, at?: Vec3): void {
    const me = seat.state;
    const bot = BOTS[id];
    if (call === null) return this.refuse(seat, `usage: /${bot.playerName} ${botArguments(id)}`);
    const { seconds, targets } = call;
    const name = call.botName === null ? undefined : sanitizeName(call.botName);
    if (me.bot) return this.refuse(seat, "bots can't call bots");
    if (!this.spawnBot || !this.publicName) return this.refuse(seat, "bots can't be called in this room");
    if (this.seats.size >= MAX_PLAYERS) return this.refuse(seat, 'this room is full');
    if (this.botCount >= MAX_BOTS) return this.refuse(seat, 'this room has enough bots');
    if (call.avatar && !classOf(call.avatar).bots) return this.refuse(seat, `bots can't be ${call.avatar}`);

    const who = name === undefined ? bot.playerName : `${name} (${bot.playerName})`;
    const after = targets.length > 0 ? ` after ${targets.join(', ')}` : '';
    const { least, most } = BOT_LEVELS.called;
    const level = bot.levels ? (call.level ?? least + Math.floor(this.rng() * (most - least + 1))) : undefined;
    const rated = level === undefined ? '' : ` at level ${level}`;
    const again = call.respawn ? ', respawning' : '';
    this.broadcast({ t: 'system', text: `${me.name} called ${who}${rated} for ${seconds}s${after}${again}` });
    const joinsAs = name ?? bot.playerName;
    if (call.respawn) this.respawning.set(joinsAs, (this.respawning.get(joinsAs) ?? 0) + 1);
    const near = bot.ahead
      ? {
          ...me.pos,
          x: me.pos.x + CALLED_AHEAD.ahead * Math.sin(me.yaw),
          z: me.pos.z + CALLED_AHEAD.ahead * Math.cos(me.yaw),
        }
      : me.pos;
    const within = bot.ahead ? CALLED_AHEAD.spread : CALLED_BOT_RANGE;
    const spawn = at ?? this.standingSpot(() => this.pointNear(near, 0, within), me.pos.y - EYE_HEIGHT);
    const named = name === undefined ? {} : { name };
    const dressed = call.avatar === null ? {} : { avatar: call.avatar, ...(call.colour && { color: call.colour }) };
    const req = botRequest(
      { bot: id, room: this.publicName, seconds, caller: me.name, spawn, ...named, ...dressed },
      { targets, level },
    );
    this.spawnBot(req).catch((err: unknown) => {
      this.log(`bot ${id} for ${this.id}: ${err instanceof Error ? err.message : String(err)}`);
      if (call.respawn) this.takeRespawning(joinsAs);
      this.refuse(seat, `couldn't call ${bot.playerName}`);
    });
  }

  // Bots called with --respawn that haven't joined yet, by the name each joins as: a bot's join
  // carries no word of the call, so the first to join under a name takes it.
  private readonly respawning = new Map<string, number>();

  // Whether a bot joining as `name` was called with --respawn, taking that call if so.
  private takeRespawning(name: string): boolean {
    const n = this.respawning.get(name) ?? 0;
    if (n <= 1) this.respawning.delete(name);
    else this.respawning.set(name, n - 1);
    return n > 0;
  }

  // "/kill-bots": every living bot drops dead. People only.
  private killBots(seat: Seat): void {
    if (seat.state.bot) return this.refuse(seat, "bots can't kill bots");
    const bots = this.dropBots();
    if (bots.length === 0) return this.refuse(seat, 'no bots here');
    this.broadcast({ t: 'system', text: `${seat.state.name} killed ${botRollCall(bots.map((b) => b.name))}` });
  }

  // Every living bot drops dead where it stands, as if shot, so each lies as a corpse until its seat
  // is dropped, called with --respawn or not; a bot's run ends when the room closes its connection.
  // Returns them.
  private dropBots(): PlayerState[] {
    for (const seat of this.seats.values()) seat.respawns = false;
    const bots = [...this.seats.values()].filter((s) => s.state.bot && !s.state.dead);
    for (const bot of bots) {
      bot.state.hearts = 0;
      bot.state.dead = true;
      bot.state.deaths++;
      bot.diedTick = this.tick;
    }
    return bots.map((b) => b.state);
  }

  // Gear goes on beside whatever weapon they hold; wearing it again restarts its timer and tank.
  private wear(seat: Seat, id: GearId): void {
    const me = seat.state;
    me.gear = createGear(id);
    seat.link.send({ t: 'system', text: `you put on a ${id} for ${GEAR[id].seconds}s. ${gearHelp(id)}.` });
    this.broadcast({ t: 'system', text: `${me.name} put on a ${id}` }, me.id);
  }

  // One item at a time. A locked holder can't swap; anyone else can.
  private equip(seat: Seat, id: ItemId): void {
    const me = seat.state;
    const held = me.item;
    if (held?.locked) {
      this.refuse(seat, held.id === id ? `you already have a ${id}` : `you can't put down your ${held.id}`);
      return;
    }
    const spec = ITEMS[id];
    me.item = createItem(id, false);
    seat.link.send({ t: 'system', text: `you drew a ${id}. ${howTo(spec)}.` });
    this.broadcast(
      {
        t: 'system',
        text: held && held.id !== id ? `${me.name} swapped their ${held.id} for a ${id}` : `${me.name} drew a ${id}`,
      },
      me.id,
    );
  }

  // Puts down the weapon and takes off the gear. A locked item is the look's own and stays.
  private unequip(seat: Seat): void {
    const me = seat.state;
    const held = me.item && !me.item.locked ? me.item.id : null;
    const worn = me.gear?.id ?? null;
    if (!held && !worn) {
      this.refuse(seat, 'nothing to unequip');
      return;
    }
    if (held) me.item = null;
    me.gear = null;
    const what = [held, worn].filter((id) => id !== null).join(' and ');
    seat.link.send({ t: 'system', text: `you put away your ${what}` });
    this.broadcast({ t: 'system', text: `${me.name} put away their ${what}` }, me.id);
  }

  // A bot's chosen spot (feet at `feet`), kept inside the world and settled there: a spot asked for
  // on a floor lands on it, one in the air falls from there, and one in a slope or a wall is put on
  // it or beside it.
  private placedSpawn(feet: Vec3): Vec3 {
    const p = { ...feet };
    this.structures.ground.clamp(p, SPAWN_WALL_MARGIN);
    const at = this.settle(p);
    return { ...at, y: at.y + EYE_HEIGHT };
  }

  // Somewhere in one of `areas`, by their weights, on its floor (or anything within a step of it):
  // inside a building's ground floor, never on a roof. Returns the eye position.
  private spawnPoint(areas: SpawnArea[]): Vec3 {
    let pick = this.rng() * areas.reduce((sum, a) => sum + a.weight, 0);
    const { region } = areas.find((a) => (pick -= a.weight) < 0) ?? areas[areas.length - 1];
    return this.pointIn(region);
  }

  // Somewhere to stand in `region` (the eye point).
  private pointIn(region: Region): Vec3 {
    const feet = this.standingSpot(() => randomPointInRegion(region, SPAWN_MARGIN, this.rng), region.y);
    return { ...feet, y: feet.y + EYE_HEIGHT };
  }

  // Where someone comes in beside `other` (the eye point): behind them on what they're over, or as
  // near behind as a body fits.
  private beside({ pos: { x, y, z }, facing }: PlayerState): Vec3 {
    const under = { x, y: this.structures.groundAt(x, z, y - EYE_HEIGHT + STEP_UP), z };
    const behind = this.structures.as('walker', () =>
      this.structures.stepOff(under, facing, -BESIDE, BESIDE, EYE_HEIGHT + CAPSULE_TOP, PLAYER_RADIUS),
    );
    const feet = behind ?? this.settle(under);
    return { ...feet, y: feet.y + EYE_HEIGHT };
  }

  // The first of twenty spots from `pick`, with feet put down at `height` and settled there, that
  // isn't on top of a cube; the last one tried if none is. Returns the feet.
  private standingSpot(pick: () => { x: number; z: number }, height: number): Vec3 {
    let spot: Vec3 = { x: 0, y: height, z: 0 };
    for (let i = 0; i < 20; i++) {
      spot = this.settle({ ...pick(), y: height });
      if (this.cubes.every((c) => Math.hypot(c.pos.x - spot.x, c.pos.z - spot.z) >= SPAWN_CUBE_MARGIN)) break;
    }
    return spot;
  }

  // Where a walker in `avatar` sent to `feet` goes, clear of whatever is there (Structures.clearOf):
  // the eye point.
  private clearSpot(feet: Vec3, avatar: AvatarId): Vec3 {
    const { height, radius } = buildOf(avatar);
    const clear = this.structures.as('walker', () => this.structures.clearOf(feet, height, radius));
    return { ...clear, y: clear.y + EYE_HEIGHT };
  }

  // Where a walker's feet put down at `feet` come to rest (Structures.settle).
  private settle(feet: Vec3): Vec3 {
    return this.structures.as('walker', () => this.structures.settle(feet, EYE_HEIGHT + CAPSULE_TOP, PLAYER_RADIUS));
  }

  // A random point `from` to `to` metres from `near` across the floor and SPAWN_WALL_MARGIN inside
  // the world; `near` itself if twenty tries all land outside (at the world's edge, over half the
  // circle can).
  private pointNear(near: Vec3, from: number, to: number): { x: number; z: number } {
    const around = { kind: 'ring' as const, x: near.x, y: near.y, z: near.z, inner: from, r: to };
    for (let i = 0; i < 20; i++) {
      const p = randomPointInRegion(around, 0, this.rng);
      if (this.structures.ground.edge(p.x, p.z) <= -SPAWN_WALL_MARGIN) return p;
    }
    return { x: near.x, z: near.z };
  }

  // Where a ghost comes in (its eye point): SPECTATOR_DISTANCE from someone in the game, picked at
  // random, at their height, on whatever is within a step of it there or in the air to fall from.
  // With nobody to stand by, where anyone comes in.
  private besideSomeone(): Vec3 {
    const playing = this.bodies.filter((p) => !p.dead);
    if (playing.length === 0) return this.spawnPoint(SPAWN_AREAS);
    const near = playing[Math.floor(this.rng() * playing.length)].pos;
    const pick = () => this.pointNear(near, SPECTATOR_DISTANCE, SPECTATOR_DISTANCE);
    const feet = this.standingSpot(pick, near.y - EYE_HEIGHT);
    return { ...feet, y: feet.y + EYE_HEIGHT };
  }
}

// "circle-bot x2, stalker-bot x3": names in first-seen order, repeats counted.
function botRollCall(names: string[]): string {
  const counts = new Map<string, number>();
  for (const n of names) counts.set(n, (counts.get(n) ?? 0) + 1);
  return [...counts].map(([n, k]) => (k > 1 ? `${n} x${k}` : n)).join(', ');
}

function howTo(spec: ItemSpec): string {
  const help = itemHelp(spec.id);
  if (spec.fireNeedsScope) return `${help}. it only fires while scoped`;
  if (spec.fuelSeconds !== null) return `${help}. ${spec.fuelSeconds}s of fuel, refills while you don't`;
  return help;
}

// A typed name made fit to show: no control characters, trimmed, at most MAX_NAME_LENGTH long; ''
// when nothing is left.
export function cleanName(raw: string): string {
  return raw
    .replace(/[\u0000-\u001f]/g, '')
    .trim()
    .slice(0, MAX_NAME_LENGTH);
}

// The name a player joins with: their cleaned one, or 'guest'.
export function sanitizeName(raw: string): string {
  return cleanName(raw) || 'guest';
}

export function isValidRoomId(id: string): boolean {
  return /^[a-z0-9][a-z0-9-]{0,23}$/.test(id);
}
