// A film's director (docs/filming.md): the page's side of a film script (film/film.ts), there in an
// offline room on a dev build as `window.__film`. It seats actors in the room, holds their keys for
// them a tick at a time, and puts the camera. Everything it's handed and gives back is plain data,
// since the script calls it from outside the page.
import {
  TICK_RATE,
  eyeOf,
  type InputFrame,
  type ItemAction,
  type Kart,
  type PlayerState,
  type Vec3,
} from '@world/shared';
import type { BotPlacement } from '@world/shared';
import type { LocalConnection, Seat } from '../net/Connection';
import type { RemotePlayer } from '../net/Interpolation';
import type { Direction, Shot } from './shot';

// A spot, or an actor's eyes (its look's own) with `up` metres more.
export type Mark = Vec3 | { actor: string; up?: number };

// Where the camera stands: at `from` looking at `at`, or `follow`ing an actor, `back` metres behind
// the way it faces, `up` over its eyes and `right` of it, looking at `at` (its eyes unless given).
// `fov` is the vertical field of view in degrees.
export type Camera =
  | { from: Mark; at: Mark; fov?: number }
  | { follow: string; back: number; up: number; right?: number; at?: Mark; fov?: number };

// What an actor holds down: the walk keys (`mx` right, `my` forward, each -1 to 1), its look in
// radians (yaw 0 facing +z, pitch down positive) and the actions held.
export interface Keys {
  mx: number;
  my: number;
  yaw: number;
  pitch: number;
  actions: ItemAction[];
}

// What an actor does for one tick only: a jump, a press of tap actions, a door or a kart used.
export interface Tap {
  jump?: boolean;
  actions?: ItemAction[];
  use?: string;
}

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
  redraw(): void;
  readonly loaded: boolean;
}

export class Director {
  private readonly actors = new Map<string, Actor>();
  private players = new Map<string, PlayerState>(); // everyone, as the room last sent them
  private karts: Kart[] = [];
  private tick = 0;

  constructor(
    private readonly room: LocalConnection,
    private readonly stage: Stage,
  ) {
    setInterval(() => this.act(), 1000 / TICK_RATE);
  }

  // Seats an actor, standing at `placement.spawn` (feet) in its look, and gives its id.
  cast(name: string, placement: BotPlacement, yaw = 0): string {
    const seat = this.room.seat(name, placement, (msg) => {
      if (msg.t !== 'snap') return;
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
    this.stage.direct(camera && ((players) => shotOf(camera, players)));
  }

  redraw(): void {
    this.stage.redraw();
  }

  get loaded(): boolean {
    return this.stage.loaded;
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
    if (!('actor' in mark)) return mark;
    const p = players.find((rp) => rp.id === mark.actor);
    return p ? lift(eyesOf(p), mark.up ?? 0) : null;
  };
  const fov = ((camera.fov ?? FOV) * Math.PI) / 180;
  if ('from' in camera) {
    const [from, to] = [at(camera.from), at(camera.at)];
    return from && to ? { from, to, fov } : null;
  }
  const p = players.find((rp) => rp.id === camera.follow);
  const to = camera.at ? at(camera.at) : p && eyesOf(p);
  if (!p || !to) return null;
  const eyes = eyesOf(p);
  const right = camera.right ?? 0;
  const [sin, cos] = [Math.sin(p.facing), Math.cos(p.facing)];
  const from = {
    x: eyes.x - sin * camera.back + cos * right,
    y: eyes.y + camera.up,
    z: eyes.z - cos * camera.back - sin * right,
  };
  return { from, to, fov };
}

function eyesOf(p: RemotePlayer): Vec3 {
  return eyeOf({ pos: { x: p.x, y: p.y, z: p.z }, avatar: p.avatar });
}

function lift(spot: Vec3, up: number): Vec3 {
  return { ...spot, y: spot.y + up };
}
