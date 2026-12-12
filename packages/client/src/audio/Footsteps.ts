// The sounds a body makes moving about: a step every stride its feet walk on the ground (so a
// boosted runner steps faster, a scoped one slower, and one scrabbling on ice at the pace of the
// keys, PlayerState.walk), a swoosh on leaving the ground going up (or what its voice says there,
// voices.ts), and on touching down a landing
// as hard as the fall was fast. Worked out from each player's walk, position and whether they're
// grounded, frame to frame, so it's the same for everyone. Each avatar's gait
// (render/avatars/gaits.ts) sets its stride, what its steps are and how heavy it sounds, and paces
// its limbs too (phase); a gait of thuds takes them from whatever is underfoot (sim/surfaces.ts),
// or from what the day has laid over it (a day's cover: snow has recordings of its own).
import {
  chainOf,
  EYE_HEIGHT,
  GRAVITY,
  STEP_UP,
  SURFACES,
  type AvatarId,
  type Footfall,
  type Structures,
  type Vec3,
} from '@world/shared';
import { GAITS, strideOf } from '../render/avatars/gaits';
import type { Sfx, SoundId } from './Sfx';
import { shimmerOf, take, VOICES } from './voices';

// What a step on each kind of surface sounds like: a different one each step.
const FOOTFALLS: Record<Footfall, SoundId[]> = {
  thud: ['step-1', 'step-2', 'step-3', 'step-4'],
  crunch: ['crunch-1', 'crunch-2', 'crunch-3', 'crunch-4'],
  snow: ['snow-1', 'snow-2', 'snow-3', 'snow-4'],
};
// A hand coming down at a crawl: a scuff, quieter and lower than a step.
const SHUFFLES: SoundId[] = ['crunch-1', 'crunch-2', 'crunch-3', 'crunch-4'];
const SHUFFLE_LEVEL = 0.5;
const SHUFFLE_RATE = 0.75;
const TURNED = 0.01; // metres moved in one frame that say which way a body is going
const JUMPED = 3; // metres moved in one frame that can only be a respawn or a correction
// Your own movement plays at this share of its volume, under other people's, so theirs stand out.
const SELF = 0.6;
const RISE = 0.05; // metres up since leaving the ground that make it a jump, not a step off a ledge
// The landing for the fastest the player fell while airborne, in m/s, slowest first. A jump from
// flat ground lands at 8, a 10 m drop at 20; falls hurt from about 24.5.
const LANDINGS: { from: number; sound: SoundId }[] = [
  { from: 4, sound: 'land' },
  { from: 20, sound: 'land-hard' },
];

// A float's shimmer (float-sparkle) is taken up somewhere in its first seconds, a different place each
// float, with a whole float's length of it still to run, so no two floats sound alike and none comes
// round to its start.
const SHIMMER_FROM = 3;
// Who says a float's cry (Voice.flutter), for the player `id`: its own speaker, so the float's end
// stops that cry and no other line of theirs.
const fluttering = (id: string) => `${id}:flutter`;

// A footfall: whose, where their eyes were, the way they were going and which foot came down.
export interface Tread {
  id: string;
  avatar: AvatarId;
  at: Vec3;
  heading: number;
  foot: 0 | 1;
}

interface Walker {
  at: Vec3;
  heading: number; // the way they last moved across the ground
  grounded: boolean;
  stride: number; // metres between their steps, for the body they wear
  walked: number; // metres since the last step
  step: number; // the last step played, so the next differs
  footfalls: number; // steps taken since they last landed: which foot is down
  liftedFrom: number | null; // height their feet left the ground at, until it's called a jump or not
  climbing: boolean; // on a ladder when last seen
  peak: number; // highest they've been this time in the air
  falling: number; // fastest downward speed this time in the air, m/s, when it's known
  shimmer: number | null; // seconds into its shimmer a float took it up at; null out of a float
  floating: boolean; // in a float when last seen
}

export class Footsteps {
  private readonly walkers = new Map<string, Walker>();

  // `lying` is what a step sounds like in whatever lies on the floor where feet come down (a day's
  // cover, Environment.trodden), null where nothing does.
  constructor(
    private readonly sfx: Sfx,
    private readonly structures: Structures,
    private readonly lying: (feet: Vec3) => Footfall | null = () => null,
  ) {}

  // Sends for `footfall`'s recordings, ahead of the first step that sounds as it.
  expect(footfall: Footfall): void {
    for (const id of FOOTFALLS[footfall]) this.sfx.want(id);
  }

  // Where a player is in their stride: 0 at a footfall of one foot, 1 at the other's, and back to
  // 0 at the first's again, so it runs 0 to 2 over a full swing of the legs.
  phase(id: string): number {
    const w = this.walkers.get(id);
    return w ? (w.footfalls % 2) + w.walked / w.stride : 0;
  }

  // Everyone this frame (`dt` seconds since the last): where they are, how fast their feet walk,
  // what they look like, whether they're on the ground, whether they're in a long jump, how fast
  // they're falling if that's known
  // (the local player's own sim), and `self` for the local player, whose sounds play flat. Without
  // a speed, a landing is judged by the drop from their highest point, which takes no account of a
  // jetpack braking the fall. Returns the step loops wanted this frame, for the Sfx's loops, and the
  // footfalls of feet that came down in it.
  update(
    players: {
      id: string;
      pos: Vec3;
      walk: number;
      avatar: AvatarId;
      grounded: boolean;
      leap: boolean;
      hop: number; // which jump of a chain of them it's on (sim/avatars.ts `Chain`), from 1; 0 with none
      backflip: boolean; // in the jump out of a crouch (sim/avatars.ts `Crouch`), which sounds as a chain's third
      crouch: boolean; // crouched: its walk is a crawl, paced by its hands and sounding as a shuffle
      climbing: boolean; // on a ladder (sim/types.ts `climb`): off the ground, and neither jumping nor falling
      pound: boolean; // in a ground pound (sim/avatars.ts `Pound`): it lands as hard as a landing gets
      floating: boolean; // holding a fall (sim/avatars.ts `Float`): it shimmers
      falling?: number;
      self: boolean;
    }[],
    dt: number,
  ): { loops: { key: string; id: SoundId; at: Vec3 | null; elapsed?: number }[]; treads: Tread[] } {
    const seen = new Set<string>();
    const loops: { key: string; id: SoundId; at: Vec3 | null; elapsed?: number }[] = [];
    const treads: Tread[] = [];
    for (const p of players) {
      seen.add(p.id);
      const gait = GAITS[p.avatar];
      if (!gait) continue;
      const w = this.walkers.get(p.id);
      if (!w) {
        this.walkers.set(p.id, {
          at: { ...p.pos },
          heading: 0,
          grounded: p.grounded,
          stride: gait.stride,
          walked: 0,
          step: -1,
          footfalls: 0,
          liftedFrom: null,
          climbing: p.climbing,
          peak: p.pos.y,
          falling: 0,
          shimmer: null,
          floating: p.floating,
        });
        continue;
      }
      const at = p.self ? null : p.pos;
      const level = p.self ? SELF : 1;
      const rate = gait.pitch;
      // A crawl has a stride of its own, and a gait's can lengthen with its speed; a change of
      // stride keeps how far through it the body is.
      const crawl = p.crouch ? (gait.crawl ?? null) : null;
      const stride = crawl ?? strideOf(gait, p.walk);
      w.walked *= stride / w.stride;
      w.stride = stride;
      const across = Math.hypot(p.pos.x - w.at.x, p.pos.z - w.at.z);
      if (across > TURNED) w.heading = Math.atan2(p.pos.x - w.at.x, p.pos.z - w.at.z);
      const down = w.at.y - p.pos.y;
      const wasGrounded = w.grounded;
      const wasClimbing = w.climbing;
      w.climbing = p.climbing;
      w.at = { ...p.pos };
      w.grounded = p.grounded;
      if (across > JUMPED || Math.abs(down) > JUMPED) continue;
      // A float shimmers for as long as it lasts.
      const shimmer = p.floating ? shimmerOf(p.avatar) : null;
      w.shimmer = shimmer ? (w.shimmer ?? Math.random() * SHIMMER_FROM) : null;
      if (shimmer && w.shimmer !== null) loops.push({ key: p.id, id: shimmer, at, elapsed: w.shimmer });
      // And is cried through, by a look with a cry for it, from its start to its end.
      if (p.floating !== w.floating) {
        w.floating = p.floating;
        const cry = take(VOICES[p.avatar].flutter);
        if (cry && p.floating) this.sfx.play(cry, at, { level, by: fluttering(p.id) });
        else if (cry) this.sfx.hush(fluttering(p.id));
      }

      if (!p.grounded) {
        if (wasGrounded) {
          w.liftedFrom = p.pos.y + down;
          w.peak = w.liftedFrom;
          w.falling = 0;
        }
        // A ladder is climbed, not jumped up or fallen down: only a jump off it is a jump, from
        // where it left the rungs.
        if (p.climbing || wasClimbing) {
          w.liftedFrom = p.climbing ? null : p.pos.y + down;
          w.peak = p.pos.y;
          w.falling = 0;
          if (p.climbing) continue;
        }
        w.peak = Math.max(w.peak, p.pos.y);
        w.falling = Math.max(w.falling, p.falling ?? 0);
        if (w.liftedFrom !== null && p.pos.y - w.liftedFrom > RISE) {
          // The look's own (lazy, sent for as it's first seen worn) or, until it's here, the swoosh.
          const voice = VOICES[p.avatar];
          const own =
            (p.leap ? take(voice.leap) : undefined) ??
            (chainOf(p.avatar)
              ? voice.jump?.[Math.min(voice.jump.length, p.backflip ? 3 : Math.max(1, p.hop)) - 1]
              : take(voice.jump));
          if (!own || !this.sfx.play(own, at, { level, by: p.id })) this.sfx.play('jump', at, { level });
          w.liftedFrom = null;
        } else if (down > 0) w.liftedFrom = null; // going down first: they stepped off something
        continue;
      }
      if (!wasGrounded) {
        const speed = p.falling === undefined ? Math.sqrt(2 * GRAVITY * Math.max(0, w.peak - p.pos.y)) : w.falling;
        const landing = p.pound ? LANDINGS[LANDINGS.length - 1] : LANDINGS.filter((l) => speed >= l.from).pop();
        if (landing) this.sfx.play(landing.sound, at, { level, rate });
        w.walked = 0;
        w.footfalls = 0;
      }
      const steps = gait.steps;
      const loop = typeof steps === 'object' && 'loop' in steps ? steps.loop : null;
      if (loop && p.walk > 0) loops.push({ key: p.id, id: loop, at });
      w.walked += p.walk * dt;
      if (w.walked < w.stride) continue;
      // A slow frame can cover more than one stride: every footfall counts, one sound plays.
      const falls = Math.floor(w.walked / w.stride);
      w.walked -= falls * w.stride;
      w.footfalls += falls;
      if (loop) continue;
      if (!crawl)
        treads.push({ id: p.id, avatar: p.avatar, at: p.pos, heading: w.heading, foot: w.footfalls % 2 ? 1 : 0 });
      const bar = typeof steps === 'object' && 'bar' in steps ? steps.bar : null;
      const feet = { x: p.pos.x, y: p.pos.y - EYE_HEIGHT, z: p.pos.z };
      const thuds =
        FOOTFALLS[
          this.lying(feet) ?? SURFACES[this.structures.footing(feet.x, feet.z, feet.y + STEP_UP).surface].footfall
        ];
      const falling = crawl ? SHUFFLES : thuds;
      w.step =
        bar && !crawl
          ? (w.step + 1) % bar.length
          : (w.step + 1 + Math.floor(Math.random() * (falling.length - 1))) % falling.length;
      if (crawl) this.sfx.play(falling[w.step], at, { level: level * SHUFFLE_LEVEL, rate: rate * SHUFFLE_RATE });
      else this.sfx.play(bar ? bar[w.step] : thuds[w.step], at, { level, rate });
    }
    for (const id of this.walkers.keys()) if (!seen.has(id)) this.walkers.delete(id);
    return { loops, treads };
  }
}
