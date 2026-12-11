// Client-side prediction for the local player and every kart. Inputs are applied immediately with
// the shared sim and kept until the server acknowledges them; on each snapshot we rewind to the
// server's state and replay what it hasn't seen yet. A driver's frames drive their kart
// (sim/vehicles/kart.ts `ride`), and a rider's the body they ride (sim/mounts.ts `stepPaired`),
// predicted the same way, the body they move kept out of everyone else's (sim/crowd.ts), each run on
// from where it was last sent as it was going. Every other kart is run on alongside on the keys it
// last held, and the karts are bumped (sim/vehicles/bumps.ts) and worn as the Room bumps and wears
// them, so every kart is where the Room will have it as the player's next frame meets it, and a bump
// is seen where two karts meet on screen. The Room steps a frame a tick, so one it hasn't answered
// yet is taken to be stepped as many ticks on from the last tick heard as there are frames ahead of
// it: what a kart held by the room's game is let go by.
import {
  IDLE,
  TICK_DT,
  bumpKarts,
  clonePlayer,
  crowdOf,
  forwardSpeed,
  paired,
  ride,
  stepKart,
  stepInCrowd,
  stepPaired,
  wear,
  wearOf,
  type InputFrame,
  type Kart,
  type PlayerState,
  type Structures,
  type Vec3,
} from '@world/shared';

// How a kart is going: m/s along its nose, and the m/s² that's changing by.
export interface KartPace {
  speed: number;
  accel: number;
}

// How far a reconcile moved what was predicted: the player, and each kart that was there before.
export interface Corrected {
  me: Vec3;
  karts: Map<string, Vec3>;
}

export class Prediction {
  state: PlayerState;
  karts: Kart[] = []; // every kart, as predicted
  steed: PlayerState | null = null; // the body they ride (sim/mounts.ts), as predicted
  private sent: PlayerState[] = []; // everyone, as last sent
  private pending: InputFrame[] = [];
  private seq = 0;
  private tick = 0; // the Room's tick as of the snapshot last reconciled with

  constructor(
    initial: PlayerState,
    private readonly structures: Structures,
    // Whether the room's game holds the kart `driver` drives where it stands at `tick` of the Room's
    // clock (the shared package's `Rules.held`): its keys do nothing then, as in the Room.
    private readonly held: (driver: string, tick: number) => boolean,
  ) {
    this.state = clonePlayer(initial);
  }

  nextSeq(): number {
    return ++this.seq;
  }

  // The Room's tick as their next frame will meet it, as near as can be told.
  get nextTick(): number {
    return this.tick + this.pending.length;
  }

  // The kart they drive, as predicted.
  get kart(): Kart | null {
    return this.state.riding ? (this.karts.find((k) => k.id === this.state.riding) ?? null) : null;
  }

  // Applies a local frame.
  apply(frame: InputFrame): void {
    this.step(this.state, this.karts, this.steed, frame, this.nextTick);
    this.pending.push(frame);
  }

  // Every kart `into` seconds into the tick to come, on the keys each last held and bumped: where
  // they're drawn between one tick and the next, so they move and turn on every frame the screen
  // draws rather than thirty times a second, and never into each other. Only where each is and how
  // it's turned run on: what it's doing (a hop, a drift, a trick, a boost, its wrenches) changes on
  // its tick.
  kartsBetween(into: number): Kart[] {
    const on = this.karts.map((k) => this.runOn(k, into));
    bumpKarts(on);
    return this.karts.map((k, i) => ({ ...k, pos: on[i].pos, yaw: on[i].yaw, wheel: on[i].wheel }));
  }

  // How the kart they drive is going: its speed as of its last tick, and how fast the keys of their
  // last frame are changing it, by a tick taken ahead on them.
  kartPace(): KartPace | null {
    const kart = this.kart;
    if (!kart) return null;
    const speed = forwardSpeed(kart);
    return { speed, accel: (forwardSpeed(this.runOn(kart, TICK_DT)) - speed) / TICK_DT };
  }

  // Kart `k` `seconds` on from its last tick, on the keys it last held.
  private runOn(k: Kart, seconds: number): Kart {
    const on = cloneKart(k);
    stepKart(on, this.keysOf(k, this.nextTick), seconds, this.structures);
    return on;
  }

  // The keys kart `k` is taken to hold at `tick`, where nothing says otherwise: none where the
  // room's game holds it.
  private keysOf(k: Kart, tick: number) {
    return k.driver !== null && this.held(k.driver, tick) ? IDLE : k.keys;
  }

  // Rewinds to the server's word, `players` and `karts` as of the Room's `tick`, and replays every
  // frame it hasn't seen yet. Returns how far that moved them and each kart, so the caller can
  // smooth the pop, or null if they aren't among `players`.
  reconcile(players: PlayerState[], karts: Kart[], tick: number): Corrected | null {
    const server = players.find((p) => p.id === this.state.id);
    if (!server) return null;
    this.pending = this.pending.filter((f) => f.seq > server.lastSeq);
    this.tick = tick;
    const next = clonePlayer(server);
    const fleet = karts.map(cloneKart);
    const steed = server.mounted?.as === 'rider' ? players.find((p) => p.id === server.mounted?.with) : undefined;
    const ridden = steed ? clonePlayer(steed) : null;
    this.sent = players;
    this.pending.forEach((f, i) => this.step(next, fleet, ridden, f, tick + i));
    const was = new Map(this.karts.map((k) => [k.id, k.pos]));
    const moved = new Map<string, Vec3>();
    for (const k of fleet) {
      const at = was.get(k.id);
      if (at) moved.set(k.id, minus(at, k.pos));
    }
    const me = minus(this.state.pos, next.pos);
    this.state = next;
    this.karts = fleet;
    this.steed = ridden;
    return { me, karts: moved };
  }

  // One frame's step, taken as the Room will take it at `tick`: their own by the frame and kept out
  // of the crowd, every other kart on its keys, and then the karts bumped, each worn by what it ran
  // into.
  private step(p: PlayerState, karts: Kart[], steed: PlayerState | null, frame: InputFrame, tick: number): void {
    const driven = p.riding ? karts.find((k) => k.id === p.riding) : undefined;
    const crowd = crowdOf(this.sent, (tick - this.tick) * TICK_DT);
    if (driven) wear(driven, wearOf(ride(p, driven, frame, TICK_DT, this.structures, this.held(p.id, tick))));
    else if (paired(p)) stepPaired(p, steed, frame, TICK_DT, this.structures, crowd);
    else stepInCrowd(p, frame, TICK_DT, this.structures, crowd);
    for (const k of karts)
      if (k !== driven) wear(k, wearOf(stepKart(k, this.keysOf(k, tick), TICK_DT, this.structures)));
    for (const { a, b, closing } of bumpKarts(karts)) {
      const worn = wearOf({ impact: closing, landing: 0 });
      wear(a, worn);
      wear(b, worn);
    }
  }
}

function minus(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

function cloneKart(k: Kart): Kart {
  return {
    ...k,
    pos: { ...k.pos },
    vel: { ...k.vel },
    hop: k.hop && { ...k.hop },
    drift: k.drift && { ...k.drift },
    trick: k.trick && { ...k.trick },
    turbo: k.turbo && { ...k.turbo },
  };
}
