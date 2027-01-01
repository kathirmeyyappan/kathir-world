// How each avatar walks: the metres between its footfalls, which pace both its step sounds
// (audio/Footsteps.ts) and its limbs (Gait in common.ts, a footfall at each end of the legs'
// swing), so what you hear lands with what you see; what a footfall sounds like; and how the
// sound is pitched, a heavy body lower and slower. Every avatar has a row, null for one that never
// walks, so a new one has to choose each of these.
import { standardMods, type AvatarId } from '@world/shared';
import type { SoundId } from '../../audio/Sfx';

export interface GaitSpec {
  stride: number; // metres between footfalls, at any speed: a slow walk steps slowly
  // Past `past` m/s, the share of its speed over that which goes into longer steps and the rest
  // into quicker ones: a body whose stride, played much faster, stops reading as steps.
  lengthens?: { past: number; share: number };
  // A footfall: one of the thuds, a different one each time; a bar of the avatar's own sounds,
  // played round in order; or a loop that runs for as long as it moves along the ground.
  steps: 'thuds' | { bar: SoundId[] } | { loop: SoundId };
  pitch: number; // the step and landing sounds' rate: 1 as recorded, less is lower and longer
  crawl?: number; // metres between its hands coming down at a crawl (sim/avatars.ts `Crouch`), for a look with one
}

const STANDARD: GaitSpec = { stride: 2.6, steps: 'thuds', pitch: 1 };

export const GAITS: Record<AvatarId, GaitSpec | null> = {
  standard: STANDARD,
  ...standardMods(() => STANDARD),
  // As Super Mario 64 paces his run: the stride the same at any speed, the legs only quicker.
  mario: { stride: 1.8, steps: 'thuds', pitch: 1.05, crawl: 0.75 },
  luigi: { stride: 2, steps: 'thuds', pitch: 1, crawl: 0.8 },
  wario: { stride: 1.7, steps: 'thuds', pitch: 0.85, crawl: 0.65 }, // short legs under a heavy body
  peach: { stride: 2.8, steps: 'thuds', pitch: 1.25, crawl: 1.1 }, // her walk about as fast as its clip was drawn: unhurried, light on her feet
  daisy: { stride: 2.7, steps: 'thuds', pitch: 1.25, crawl: 1.05 }, // Peach's walk on legs a little shorter
  // Short legs going quickly: seven steps a second at his walk, as Odyssey has him run, and little
  // quicker at a run or carrying a rider.
  yoshi: { stride: 1.2, steps: 'thuds', pitch: 1.05, lengthens: { past: 8, share: 0.85 } },
  waluigi: { stride: 2.8, steps: 'thuds', pitch: 0.95, crawl: 2.1 }, // legs twice Mario's: long steps
  spongebob: { stride: 2.3, steps: { bar: ['squeak-1', 'squeak-2', 'squeak-3', 'squeak-4'] }, pitch: 1.05 }, // high, low, high, low
  patrick: { stride: 2.6, steps: 'thuds', pitch: 0.9 },
  krabs: { stride: 0.52, steps: { loop: 'scuttle' }, pitch: 1 }, // the scuttle: tiny quick steps under one loop
  // A side's two tentacles plop down together, a lighter higher plop then a heavier lower one, 1.7
  // times a second at his full 6 m/s walk: an unhurried amble.
  squidward: { stride: 3.5, steps: { bar: ['suction-1', 'suction-2', 'suction-3', 'suction-4'] }, pitch: 1 },
  gary: { stride: 1.5, steps: { loop: 'slime' }, pitch: 1 }, // a snail: no footsteps, a faint slide
  plankton: { stride: 0.8, steps: 'thuds', pitch: 1.6 }, // a tiny, quick patter
  sandy: { stride: 2.8, steps: 'thuds', pitch: 1.1 },
  puff: { stride: 1.6, steps: 'thuds', pitch: 0.9 }, // short legs under a heavy body
  larry: { stride: 3.5, steps: 'thuds', pitch: 0.8 }, // long, heavy strides
  sahur: { stride: 4.1, steps: 'thuds', pitch: 0.8 }, // plods
  mike: { stride: 1.5, steps: 'thuds', pitch: 1.25 }, // patters
  sulley: { stride: 4.4, steps: 'thuds', pitch: 0.85 }, // long, slow strides
  elizabeth: { stride: 2.6, steps: 'thuds', pitch: 1 },
  'light-dragon': null,
  colgera: null,
};

// The metres between `gait`'s footfalls at `speed` m/s.
export function strideOf(gait: GaitSpec, speed: number): number {
  const { stride, lengthens } = gait;
  if (!lengthens || speed <= lengthens.past) return stride;
  return stride * (1 + lengthens.share * (speed / lengthens.past - 1));
}
