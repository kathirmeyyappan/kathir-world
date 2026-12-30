// What a scene (film/scenes/) is handed: the page, stepped a frame at a time on its stopped clock,
// with its actors and its camera (src/film/Director.ts), and a camera shutter that waits for the
// world round the camera to be there whole.
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Page, Request } from 'playwright';
import {
  EYE_HEIGHT,
  TICK_RATE,
  WORLD_STRUCTURES,
  atMines,
  walkSpeedOf,
  type AvatarId,
  type DayId,
  type ItemAction,
  type Kart,
  type PlayerState,
  type Vec3,
} from '@world/shared';
import { timeline, type FilmCue } from './timeline';
import type { Camera, Director, Heard, Keys, Tap } from '../src/film/Director';

// A stretch of a roll (`<roll>.mp4` in the scene's folder), from `from` to `to` seconds into it.
export interface Clip {
  roll: string;
  from?: number;
  to?: number;
  quiet?: boolean; // its game's sounds left out
  kill?: number; // how loud a killer's line is in it, a share of full volume before distance (0.2 by default)
}

// A piece of music (a row of src/audio/cuts.json) played into the cut at `at` seconds, from `from`
// seconds into it, until `until` (the cut's end unless given), in over `swell` and out over `fade`,
// `level` dB as heard.
export interface Music {
  music: string;
  at: number;
  from?: number;
  until?: number;
  swell?: number;
  fade?: number;
  level?: number;
}

// A sound (a file in public/assets/sounds) at `at` seconds into the cut, `volume` loud.
export interface Cue {
  file: string;
  at: number;
  volume?: number;
  until?: number; // seconds into the cut it has faded out by, over its last `fade` (half a second)
  fade?: number;
}

export interface Edit {
  out: string;
  clips: Clip[];
  music?: Music[];
  cues?: Cue[];
  near?: number; // how much nearer than they are the game's sounds are heard: a film's are close
}

declare global {
  interface Window {
    __film?: Director;
    __clock?: { step: (ms: number) => void };
  }
}

const STEP = 1000 / 30; // ms of the world a frame drawn between shots, where nothing is kept
const QUIET_FRAMES = 20; // frames the world has to stand loaded, with nothing fetched, before a shot

// A spot's yaw from another: 0 facing +z, as the sim has it.
export function yawTo(from: Vec3, to: Vec3): number {
  return Math.atan2(to.x - from.x, to.z - from.z);
}

// The spot on the ground at (x, z), on top of the highest thing standing there under `under`
// metres (inside, under the roof), or `up` metres over it.
export function on(x: number, z: number, up = 0, under = 1000): Vec3 {
  return { x, y: WORLD_STRUCTURES.groundAt(x, z, under) + up, z };
}

// The spot `metres` from `from` the way `yaw` points, and `right` metres to its right.
export function ahead(from: Vec3, yaw: number, metres: number, right = 0): Vec3 {
  const [sin, cos] = [Math.sin(yaw), Math.cos(yaw)];
  return { x: from.x + sin * metres + cos * right, y: from.y, z: from.z + cos * metres - sin * right };
}

// A spot on the YAML Mines' plan (content/yamlMines.ts), at a height.
export const mines = (u: number, v: number, y: number): Vec3 => ({ ...atMines(u, v), y });

export class Take {
  private readonly fetching = new Set<Request>(); // what the page has sent for and not yet had

  constructor(
    readonly page: Page,
    private readonly out: string,
    private readonly url: string,
    private readonly style: string,
  ) {
    page.on('request', (r) => this.fetching.add(r));
    const done = (r: Request) => this.fetching.delete(r);
    page.on('requestfinished', done);
    page.on('requestfailed', done);
  }

  // Opens the world in a room of its own with nobody in it. Again, it starts afresh, letting go of
  // all the page has built, which a long film runs out of memory for.
  async open(): Promise<void> {
    await this.page.goto(this.url);
    await this.page.addStyleTag({ content: this.style });
    while (!(await this.page.evaluate(() => !!window.__film))) await this.step(1000 / 30);
    if (this.held) await this.scenery(...this.held);
  }

  // Seats an actor in `look`, its feet at `at`, facing `facing` (radians, or toward a spot).
  async cast(name: string, look: { avatar?: AvatarId; color?: string }, at: Vec3, facing: number | Vec3 = 0) {
    const yaw = typeof facing === 'number' ? facing : yawTo(at, facing);
    // Put in a tick's walk back, to step forward into its place: a body turns only the way it walks.
    const spawn = ahead(at, yaw, -walkSpeedOf(look.avatar ?? 'standard') / TICK_RATE);
    const actor = await this.place(name, look, spawn, yaw);
    await this.wait(0.5);
    await actor.face(yaw);
    return actor;
  }

  // Place a cast together without advancing the clock between actors.
  async place(name: string, look: { avatar?: AvatarId; color?: string }, spawn: Vec3, yaw = 0) {
    const id = await this.page.evaluate(([name, placement, yaw]) => window.__film!.cast(name, placement, yaw), [
      name,
      { ...look, spawn },
      yaw,
    ] as const);
    return new Actor(this, id);
  }

  async camera(camera: Camera | null): Promise<void> {
    await this.page.evaluate((camera) => window.__film!.camera(camera), camera);
  }

  // The scenery last asked for, which a world opened afresh is put back in.
  private held: [DayId, 'night' | 'day' | number, number] | null = null;

  // Holds the world in a `day` at an hour (night, full day, or seconds into the clock's turn, night
  // first: HOURS in the shared package), from the next frame, and in every world opened after.
  async scenery(day: DayId, at: 'night' | 'day' | number, seed = 0): Promise<void> {
    this.held = [day, at, seed];
    await this.page.evaluate((args) => window.__film!.scenery(...args), this.held);
  }

  // Draws a sniper's scope over the view, or takes it away.
  async scope(on: boolean): Promise<void> {
    await this.page.evaluate((on) => document.body.toggleAttribute('data-scoped', on), on);
  }

  // Cuts the view to black, or back.
  async black(on: boolean): Promise<void> {
    await this.page.evaluate((on) => document.body.toggleAttribute('data-black', on), on);
  }

  // Changes the picture's size, in pixels of the page, from the next frame: a shot of another
  // shape (upright, a strip) in the middle of a scene.
  async size(width: number, height: number): Promise<void> {
    await this.page.setViewportSize({ width, height });
    await this.redraw();
  }

  // Vertical lens that keeps a given horizontal angle across viewport changes.
  horizontalFov(degrees: number): number {
    const { width, height } = this.page.viewportSize()!;
    return (360 / Math.PI) * Math.atan((Math.tan((degrees * Math.PI) / 360) * height) / width);
  }

  // Runs the world on `seconds`, a frame drawn every STEP.
  async wait(seconds: number): Promise<void> {
    for (let ms = seconds * 1000; ms > 0; ms -= STEP) await this.step(Math.min(STEP, ms));
  }

  // Runs on until everything round the camera has been built and fetched and stood still a while;
  // `still`, drawing frames with the clock held, so nothing in the world moves meanwhile.
  async settle({ still = false } = {}): Promise<void> {
    let quiet = 0;
    while (quiet < QUIET_FRAMES) {
      if (still) await this.redraw();
      else await this.step(STEP);
      const loaded = await this.page.evaluate(() => window.__film!.loaded);
      quiet = loaded && this.fetching.size === 0 ? quiet + 1 : 0;
    }
  }

  // The frame, written to `<name>.png` in the scene's folder, once the world round the camera has
  // settled. Settling runs the world on, so to catch a moment of motion (a stride, a jump), settle
  // first, set it going, wait to the moment and shoot it `now`.
  async shoot(name: string, { now = false } = {}): Promise<string> {
    if (!now) await this.settle();
    const path = join(this.out, `${name}.png`);
    writeFileSync(path, await this.page.screenshot());
    console.log(`shot ${path}`);
    return path;
  }

  // A panorama, written to `<name>.png`: `shots` level frames from one spot, `apart` degrees of yaw
  // from each to the next and centred on `at`, taken on the held clock and laid round a cylinder
  // (film/panorama.py), `shots * apart` degrees across.
  async pan(name: string, camera: { from: Vec3; at: Vec3; fov: number }, { shots = 5, apart = 40 } = {}) {
    const centre = yawTo(camera.from, camera.at);
    const frames: string[] = [];
    for (let i = 0; i < shots; i++) {
      const yaw = centre + ((i - (shots - 1) / 2) * apart * Math.PI) / 180;
      const at = ahead(camera.from, yaw, 10);
      // Exactly level, the floor's slab is drawn over everything below the horizon.
      await this.camera({ from: camera.from, at: { ...at, y: at.y - 0.01 }, fov: camera.fov });
      await this.settle({ still: true });
      frames.push(await this.shoot(`${name}-${i}`, { now: true }));
    }
    const path = join(this.out, `${name}.png`);
    const script = join(dirname(fileURLToPath(import.meta.url)), 'panorama.py');
    execFileSync('python3', [script, path, String(camera.fov), String(apart), ...frames], { stdio: 'inherit' });
    console.log(`shot ${path}`);
    return path;
  }

  // A video, written to `<name>.mp4`: `seconds` of the world, at the chosen frame rate, with cues or
  // a callback before each frame to move the actors and the camera. What was heard
  // meanwhile goes in `<name>.json`, each at its seconds in, for the edit's sound. At a `speed`
  // (1 unless given, or a function of the seconds in, for a ramp) each frame is that share of a frame
  // of the world, so half is slow motion at twice the frames, every one of them drawn whole; a
  // roll's sounds are at the world's seconds, whatever its speed, each with the frame it's in.
  async roll(
    name: string,
    seconds: number,
    script: ((t: number) => Promise<void>) | readonly FilmCue[],
    { speed = 1, fps = 30 }: { speed?: number | ((t: number) => number); fps?: number } = {},
  ): Promise<string> {
    if (!Number.isFinite(fps) || fps <= 0) throw new Error('A roll needs a positive frame rate');
    const dir = join(this.out, `${name}-frames`);
    mkdirSync(dir, { recursive: true });
    const start = await this.heard();
    const frame = typeof script === 'function' ? script : timeline(script, (shot) => this.camera(shot));
    const listen = typeof script !== 'function' && script.some((cue) => 'on' in cue);
    const log: Heard[] = [];
    const pace = typeof speed === 'number' ? () => speed : speed;
    const began: number[] = []; // the world's seconds each frame began at
    for (let ms = 0; ms < seconds * 1000 - 0.001;) {
      const events = listen ? (await this.heard(start.at)).events : [];
      log.push(...events);
      await frame(ms / 1000, events);
      const step = (1000 / fps) * Math.max(0.01, pace(ms / 1000));
      await this.step(step);
      writeFileSync(join(dir, `${String(began.length).padStart(5, '0')}.png`), await this.page.screenshot());
      began.push(ms / 1000);
      ms += step;
    }
    const path = join(this.out, `${name}.mp4`);
    const input = ['-framerate', String(fps), '-i', join(dir, '%05d.png')];
    const output = [
      '-frames:v',
      String(began.length),
      '-c:v',
      'libx264',
      '-preset',
      'slow',
      '-crf',
      '16',
      '-pix_fmt',
      'yuv420p',
      path,
    ];
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...input, ...output], { stdio: 'inherit' });
    rmSync(dir, { recursive: true });
    // Each with the frame it fell in, which at another speed than 1 isn't its seconds times fps.
    log.push(...(await this.heard(start.at)).events);
    const heard = log
      .filter((h) => h.at <= seconds)
      .map((h) => ({ ...h, frame: Math.max(0, began.filter((at) => at <= h.at).length - 1) }));
    writeFileSync(join(this.out, `${name}.json`), JSON.stringify(heard));
    console.log(`rolled ${path}`);
    return path;
  }

  // The rolls cut together, written to `<name>.mp4`: each clip's stretch of its roll in turn, with
  // its game's sounds, the music and any other sounds over them, all at seconds into the cut
  // (film/mix.py).
  edit(name: string, cut: Omit<Edit, 'out' | 'clips'> & { clips: Clip[] }): string {
    const path = join(this.out, `${name}.mp4`);
    const clips = cut.clips.map((c) => ({ ...c, roll: join(this.out, c.roll) }));
    const edit = join(this.out, `${name}.edit.json`);
    writeFileSync(edit, JSON.stringify({ ...cut, clips, out: path }, null, 1));
    execFileSync('python3', [join(dirname(fileURLToPath(import.meta.url)), 'mix.py'), edit], { stdio: 'inherit' });
    console.log(`cut ${path}`);
    return path;
  }

  // Everything heard since last asked, its seconds after `since` (ms on the page's clock).
  private async heard(since = 0): Promise<{ at: number; events: Heard[] }> {
    const [at, heard] = await this.page.evaluate(() => [performance.now(), window.__film!.events()] as const);
    return { at, events: heard.map((h) => ({ ...h, at: (h.at - since) / 1000 })) };
  }

  async step(ms: number): Promise<void> {
    await this.page.evaluate((ms) => window.__clock!.step(ms), ms);
    await this.pause();
  }

  private async redraw(): Promise<void> {
    await this.page.evaluate(() => window.__film!.redraw());
    await this.pause();
  }

  private async pause(): Promise<void> {
    // Lets the page's own work (a fetch answered, a decode) in between frames, as real time does.
    await new Promise((resolve) => setTimeout(resolve, 1));
  }
}

export class Actor {
  constructor(
    private readonly take: Take,
    readonly id: string,
  ) {}

  private get film() {
    return this.take.page;
  }

  async hold(keys: Partial<Keys>): Promise<void> {
    await this.film.evaluate(([id, keys]) => window.__film!.hold(id, keys), [this.id, keys] as const);
  }

  async tap(tap: Tap): Promise<void> {
    await this.film.evaluate(([id, tap]) => window.__film!.tap(id, tap), [this.id, tap] as const);
  }

  // Turns to `toward` (a yaw in radians, or a spot) and looks `pitch` down. A body empty-handed
  // turns only the way it walks, so it walks a tick that way.
  async face(toward: number | Vec3, pitch = 0): Promise<void> {
    const yaw = typeof toward === 'number' ? toward : yawTo(feetOf(await this.where()), toward);
    await this.hold({ yaw, pitch, my: 1, mx: 0 });
    await this.take.step(1000 / TICK_RATE);
    await this.hold({ my: 0 });
    // The room takes a frame a few ticks after it's sent.
    for (let t = 0; t < TICK_RATE; t++) {
      const state = await this.where();
      if (Math.abs(turn(state.facing - yaw)) < 0.15) return;
      await this.take.step(1000 / TICK_RATE);
    }
    console.warn(`${(await this.where()).name} couldn't turn: something's in the way of its step`);
  }

  // Walks the way it faces, `forward` and `right` each -1 to 1, until told to stop.
  async walk(forward = 1, right = 0): Promise<void> {
    await this.hold({ my: forward, mx: right });
  }

  async stop(): Promise<void> {
    await this.hold({ my: 0, mx: 0 });
  }

  // Walks (or runs) to `to`, steering for it every frame, and stops there.
  async walkTo(to: Vec3, { run = false, within = 0.4, seconds = 30 } = {}): Promise<void> {
    const actions: ItemAction[] = run ? ['run'] : [];
    for (let left = seconds; left > 0; left -= STEP / 1000) {
      const feet = feetOf(await this.where());
      if (Math.hypot(to.x - feet.x, to.z - feet.z) < within) break;
      await this.hold({ yaw: yawTo(feet, to), my: 1, mx: 0, actions });
      await this.take.step(STEP);
    }
    await this.hold({ my: 0, actions: [] });
  }

  // A jump, or with `short` a short hop: the key tapped, let go within the tick it was pressed in.
  async jump(short = false): Promise<void> {
    await this.tap({ jump: true, shortHop: short });
  }

  // Says `text` in the chat, or runs it as a command if it starts with a slash.
  async say(text: string): Promise<void> {
    await this.film.evaluate(([id, text]) => window.__film!.say(id, text), [this.id, text] as const);
  }

  // Drops a kart in front of it, walks up to it and gets in.
  async board(): Promise<void> {
    await this.say('/kart');
    for (let t = 0; t < TICK_RATE * 5; t++) {
      await this.take.step(1000 / TICK_RATE);
      const kart = await this.kart();
      if (kart?.driver === this.id) return void (await this.stop());
      if (kart?.grounded) {
        await this.walk();
        await this.tap({ use: kart.id });
      }
    }
    throw new Error(`${(await this.where()).name} couldn't get into a kart`);
  }

  // The kart it drives, or else the empty one nearest it.
  async kart(): Promise<Kart | null> {
    return this.film.evaluate((id) => window.__film!.kart(id), this.id);
  }

  // Leaves the room, a corpse going in a poof.
  async leave(): Promise<void> {
    await this.film.evaluate((id) => window.__film!.dismiss(id), this.id);
  }

  // Sets its hearts, so the next hit kills it or doesn't.
  async hearts(hearts: number): Promise<void> {
    await this.film.evaluate(([id, hearts]) => window.__film!.hearts(id, hearts), [this.id, hearts] as const);
  }

  async where(): Promise<PlayerState> {
    const state = await this.film.evaluate((id) => window.__film!.where(id), this.id);
    if (!state) throw new Error(`${this.id} isn't in the room`);
    return state;
  }
}

// Where a body's feet are: its pos is its eye point.
function feetOf(state: PlayerState): Vec3 {
  return { x: state.pos.x, y: state.pos.y - EYE_HEIGHT, z: state.pos.z };
}

// An angle brought round into -π to π.
function turn(a: number): number {
  return Math.atan2(Math.sin(a), Math.cos(a));
}
