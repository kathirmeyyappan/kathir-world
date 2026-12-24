// A film's director (docs/filming.md): the page's side of a film script (film/film.ts), there in an
// offline room on a dev build as `window.__film`. It seats actors in the room, holds their keys for
// them a tick at a time, and puts the camera. Everything it's handed and gives back is plain data,
// since the script calls it from outside the page.
import {
  SIGHT,
  TICK_RATE,
  eyeOf,
  type DayId,
  type InputFrame,
  type ItemAction,
  type Kart,
  type PlayerState,
  type ServerMessage,
  type Vec3,
} from '@world/shared';
import type { BotPlacement } from '@world/shared';
import type { LocalConnection, Seat } from '../net/Connection';
import type { RemotePlayer } from '../net/Interpolation';
import type { Direction, Shot } from './shot';

// A spot, an actor's eyes (its look's own) with `up` metres more, or halfway `between` two actors'.
export type Mark = Vec3 | { actor: string; up?: number } | { between: [string, string]; up?: number };

// Where the camera stands: at `from` looking at `at`, or `follow`ing an actor, `back` metres behind
// the way it faces (or the yaw `facing`, for a camera that keeps its side of an actor however the
// actor turns), `up` over its eyes and `right` of it, looking at `at` (its eyes unless given).
// `fov` is the vertical field of view in degrees, and `sight` how far it sees (SIGHT unless given).
export type Camera = (
  { from: Mark; at: Mark } | { follow: string; back: number; up: number; right?: number; facing?: number; at?: Mark }
) & { fov?: number; sight?: number };

// What an actor holds down: the walk keys (`mx` right, `my` forward, each -1 to 1), its look in
// radians (yaw 0 facing +z, pitch down positive) and the actions held.
export interface Keys {
  mx: number;
  my: number;
  yaw: number;
  pitch: number;
  actions: ItemAction[];
}

// What an actor does for one tick only: a jump (a short hop, `shortHop`, with its key let go in
// the same tick), a press of tap actions, a door or a kart used.
export interface Tap {
  jump?: boolean;
  shortHop?: boolean;
  actions?: ItemAction[];
  use?: string;
}

// What the room said happened, for a film's sound (film/mix.py): when, by the page's clock in ms;
// the message (a sprayer starting or stopping is `firing`, a corpse going `poof`); each player it names as they were; and
// where the camera stood.
export type Event =
  | Extract<ServerMessage, { t: 'shot' | 'hit' | 'kill' | 'action' | 'boom' | 'fell' | 'crashed' }>
  | { t: 'firing'; id: string; on: boolean }
  | { t: 'poof'; id: string };
export interface Heard {
  at: number;
  event: Event;
  who: Record<string, { avatar: string; item: string | null; pos: Vec3 }>;
  camera: Vec3 | null;
}
const HEARD = new Set<string>(['shot', 'hit', 'kill', 'action', 'boom', 'fell', 'crashed']);

const FOV = 65; // degrees, the walker's own view

interface Actor {
  seat: Seat;
  keys: Keys;
  tap: Tap;
  seq: number;
}

// What the director needs of the game.
export interface Stage {
  direct(direction: Direction | null): void;
  stage(day: DayId, at: 'night' | 'day' | number, seed: number): void;
  showSkyObjects(visible: boolean): void;
  redraw(): void;
  readonly loaded: boolean;
}

export class Director {
  private readonly actors = new Map<string, Actor>();
  private players = new Map<string, PlayerState>(); // everyone, as the room last sent them
  private karts: Kart[] = [];
  private tick = 0;
  private heard: Heard[] = [];
  private readonly logged = new WeakSet<object>(); // a message every seat is sent, logged once
  private shot: Shot | null = null;

  constructor(
    private readonly room: LocalConnection,
    private readonly stage: Stage,
  ) {
    setInterval(() => this.act(), 1000 / TICK_RATE);
  }

  // Seats an actor, standing at `placement.spawn` (feet) in its look, and gives its id.
  cast(name: string, placement: BotPlacement, yaw = 0): string {
    const seat = this.room.seat(name, placement, (msg) => {
      if (HEARD.has(msg.t) && !this.logged.has(msg)) {
        this.logged.add(msg);
        this.log(msg as Event);
      }
      if (msg.t !== 'snap' || msg.tick === this.tick) return;
      for (const p of msg.players) {
        if (p.firing !== !!this.players.get(p.id)?.firing) this.log({ t: 'firing', id: p.id, on: p.firing });
      }
      const here = new Set(msg.players.map((p) => p.id));
      for (const p of this.players.values()) if (p.dead && !here.has(p.id)) this.log({ t: 'poof', id: p.id });
      this.tick = msg.tick;
      this.players = new Map(msg.players.map((p) => [p.id, p]));
      this.karts = msg.karts;
    });
    if (!seat) throw new Error(`${name} wasn't let in`);
    this.actors.set(seat.id, { seat, keys: { mx: 0, my: 0, yaw, pitch: 0, actions: [] }, tap: {}, seq: 0 });
    return seat.id;
  }

  hold(id: string, keys: Partial<Keys>): void {
    const actor = this.actor(id);
    actor.keys = { ...actor.keys, ...keys };
  }

  tap(id: string, tap: Tap): void {
    const actor = this.actor(id);
    actor.tap = { ...actor.tap, ...tap, actions: [...(actor.tap.actions ?? []), ...(tap.actions ?? [])] };
  }

  // Says `text` in the chat as the actor, a command if it starts with a slash.
  say(id: string, text: string): void {
    this.actor(id).seat.send({ t: 'chat', text });
  }

  dismiss(id: string): void {
    this.actor(id).seat.leave();
    this.actors.delete(id);
  }

  showSkyObjects(visible: boolean): void {
    this.stage.showSkyObjects(visible);
  }

  drive(id: string, at: Vec3, yaw: number, speed = 0) {
    const kart = this.actor(id).seat.drive(at, yaw);
    kart.vel = { x: speed * Math.sin(yaw), y: 0, z: speed * Math.cos(yaw) };
  }

  // The live body for staging a shot, before the next snapshot.
  body(id: string): PlayerState {
    const p = this.actor(id).seat.body();
    if (!p) throw new Error('Actor has left the room');
    return p;
  }

  // Sets the actor's hearts, so the next hit kills it or doesn't.
  hearts(id: string, hearts: number): void {
    const body = this.actor(id).seat.body();
    if (body) body.hearts = hearts;
  }

  // What's been heard since this was last asked.
  events(): Heard[] {
    const heard = this.heard;
    this.heard = [];
    return heard;
  }

  // The actor as the room last sent it, null once it's gone.
  where(id: string): PlayerState | null {
    return this.players.get(id) ?? null;
  }

  // The kart the actor drives, or else the empty one nearest it.
  kart(id: string): Kart | null {
    const driven = this.karts.find((k) => k.driver === id);
    const me = this.players.get(id);
    if (driven || !me) return driven ?? null;
    const away = (k: Kart) => Math.hypot(k.pos.x - me.pos.x, k.pos.z - me.pos.z);
    return this.karts.filter((k) => !k.driver).sort((a, b) => away(a) - away(b))[0] ?? null;
  }

  // Puts the camera, or with null hands it back to the player.
  camera(camera: Camera | null): void {
    this.stage.direct(camera && ((players) => (this.shot = shotOf(camera, players))));
  }

  // Holds the world in a `day` at an hour: night, full day, or `at` seconds into the clock's turn
  // (the shared package's HOURS: night first), from where it runs on.
  scenery(day: DayId, at: 'night' | 'day' | number, seed = 0): void {
    this.stage.stage(day, at, seed);
  }

  redraw(): void {
    this.stage.redraw();
  }

  get loaded(): boolean {
    return this.stage.loaded;
  }

  private log(event: Event): void {
    const ids = Object.entries(event).flatMap(([k, v]) =>
      ['id', 'shooter', 'victim'].includes(k) && typeof v === 'string' ? [v] : [],
    );
    const who: Heard['who'] = {};
    for (const id of ids) {
      const p = this.players.get(id);
      if (p) who[id] = { avatar: p.avatar, item: p.item?.id ?? null, pos: p.pos };
    }
    this.heard.push({ at: performance.now(), event, who, camera: this.shot?.from ?? null });
  }

  private actor(id: string): Actor {
    const actor = this.actors.get(id);
    if (!actor) throw new Error(`no actor ${id}`);
    return actor;
  }

  // Every actor's keys for this tick, the taps once.
  private act(): void {
    for (const actor of this.actors.values()) {
      const { keys, tap } = actor;
      const frame: InputFrame = {
        seq: ++actor.seq,
        mx: keys.mx,
        my: keys.my,
        yaw: keys.yaw,
        pitch: keys.pitch,
        jump: !!tap.jump,
        shortHop: !!tap.shortHop,
        reading: null,
        use: tap.use ?? null,
        actions: [...new Set([...keys.actions, ...(tap.actions ?? [])])],
        view: this.tick,
      };
      actor.tap = {};
      actor.seat.send({ t: 'input', f: frame });
    }
  }
}

// The shot, or null while an actor it's on hasn't been drawn yet.
function shotOf(camera: Camera, players: readonly RemotePlayer[]): Shot | null {
  const at = (mark: Mark): Vec3 | null => {
    if ('between' in mark) {
      const [a, b] = mark.between.map((id) => players.find((rp) => rp.id === id));
      return a && b ? lift(halfway(eyesOf(a), eyesOf(b)), mark.up ?? 0) : null;
    }
    if (!('actor' in mark)) return mark;
    const p = players.find((rp) => rp.id === mark.actor);
    return p ? lift(eyesOf(p), mark.up ?? 0) : null;
  };
  const fov = ((camera.fov ?? FOV) * Math.PI) / 180;
  const sight = camera.sight ?? SIGHT;
  if ('from' in camera) {
    const [from, to] = [at(camera.from), at(camera.at)];
    return from && to ? { from, to, fov, sight } : null;
  }
  const p = players.find((rp) => rp.id === camera.follow);
  const to = camera.at ? at(camera.at) : p && eyesOf(p);
  if (!p || !to) return null;
  const eyes = eyesOf(p);
  const right = camera.right ?? 0;
  const facing = camera.facing ?? p.facing;
  const [sin, cos] = [Math.sin(facing), Math.cos(facing)];
  const from = {
    x: eyes.x - sin * camera.back + cos * right,
    y: eyes.y + camera.up,
    z: eyes.z - cos * camera.back - sin * right,
  };
  return { from, to, fov, sight };
}

function eyesOf(p: RemotePlayer): Vec3 {
  return eyeOf({ pos: { x: p.x, y: p.y, z: p.z }, avatar: p.avatar });
}

function halfway(a: Vec3, b: Vec3): Vec3 {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2 };
}

function lift(spot: Vec3, up: number): Vec3 {
  return { ...spot, y: spot.y + up };
}
