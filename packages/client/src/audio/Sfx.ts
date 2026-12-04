// Sound effects: short recordings in public/assets/sounds, fetched in the background once the
// browser lets the page make sound (after the first click or key), or, for a big one (`lazy`), the
// first time it's wanted; one that hasn't arrived yet doesn't play. SOUNDS says what each one is,
// and ITEM_SOUNDS, GEAR_SOUNDS and DRAGON_VOICES which item, gear or dragon makes which, so a
// new weapon is a row in each (the Records make the compiler ask). Other players' sounds are placed
// where they are and fade with distance (falloff); the local player's own play flat. Everything
// goes through one limiter, so a pile of shots at once gets squashed rather than clipping. Music and
// everything else come through a channel each, so either can be muted on its own, and the device
// keeps the choice.
import {
  forwardSpeed,
  isDragonAvatar,
  KARTS,
  toKrustyKrab,
  toPineapple,
  toTower,
  type AvatarId,
  type AvatarsOf,
  type GearId,
  type ItemAction,
  type ItemId,
  type KartState,
  type Vec3,
  type Spark,
} from '@world/shared';

// Safari's Audio Session API (iOS 17 and on), not yet in TypeScript's DOM types.
declare global {
  interface Navigator {
    audioSession?: { type: 'auto' | 'playback' | 'transient' | 'transient-solo' | 'ambient' | 'play-and-record' };
  }
}

export type Channel = 'music' | 'effects';

export type SoundId =
  | 'gun'
  | 'sniper'
  | 'whiz-1'
  | 'whiz-2'
  | 'whiz-3'
  | 'flame'
  | 'ice'
  | 'jet'
  | 'step-1'
  | 'step-2'
  | 'step-3'
  | 'step-4'
  | 'crunch-1'
  | 'crunch-2'
  | 'crunch-3'
  | 'crunch-4'
  | 'squeak-1'
  | 'squeak-2'
  | 'squeak-3'
  | 'squeak-4'
  | 'scuttle'
  | 'slime'
  | 'suction-1'
  | 'suction-2'
  | 'suction-3'
  | 'suction-4'
  | 'jump'
  | 'mario-jump-1'
  | 'mario-jump-2'
  | 'mario-jump-3'
  | 'luigi-jump-2'
  | 'luigi-jump-3'
  | 'wario-jump-2'
  | 'wario-jump-3'
  | 'waluigi-jump-2'
  | 'waluigi-jump-3'
  | 'peach-jump-2'
  | 'peach-jump-3'
  | 'daisy-jump-2'
  | 'daisy-jump-3'
  | 'yoshi-jump-1'
  | 'yoshi-jump-2'
  | 'mario-leap-1'
  | 'mario-leap-2'
  | 'mario-leap-3'
  | 'luigi-leap-1'
  | 'luigi-leap-2'
  | 'wario-leap-1'
  | 'wario-leap-2'
  | 'waluigi-leap-1'
  | 'waluigi-leap-2'
  | 'peach-leap-1'
  | 'peach-leap-2'
  | 'daisy-leap-1'
  | 'daisy-leap-2'
  | 'mario-hurt-1'
  | 'mario-hurt-2'
  | 'mario-hurt-3'
  | 'luigi-hurt-1'
  | 'luigi-hurt-2'
  | 'wario-hurt-1'
  | 'waluigi-hurt-1'
  | 'waluigi-hurt-2'
  | 'peach-hurt-1'
  | 'daisy-hurt-1'
  | 'daisy-hurt-2'
  | 'yoshi-hurt-1'
  | 'yoshi-hurt-2'
  | 'spongebob-hurt'
  | 'patrick-hurt-1'
  | 'patrick-hurt-2'
  | 'krabs-hurt'
  | 'gary-hurt-1'
  | 'gary-hurt-2'
  | 'squidward-hurt-1'
  | 'squidward-hurt-2'
  | 'squidward-hurt-3'
  | 'plankton-hurt'
  | 'sandy-hurt-1'
  | 'puff-hurt-1'
  | 'puff-hurt-2'
  | 'puff-hurt-3'
  | 'larry-hurt-1'
  | 'larry-hurt-2'
  | 'mike-hurt'
  | 'luigi-kill-1'
  | 'luigi-kill-2'
  | 'wario-kill-1'
  | 'wario-kill-2'
  | 'waluigi-kill-1'
  | 'waluigi-kill-2'
  | 'waluigi-kill-3'
  | 'peach-kill-1'
  | 'peach-kill-2'
  | 'yoshi-kill-1'
  | 'daisy-kill-1'
  | 'daisy-kill-2'
  | 'spongebob-kill-1'
  | 'spongebob-kill-2'
  | 'patrick-kill-1'
  | 'patrick-kill-2'
  | 'krabs-kill-1'
  | 'krabs-kill-2'
  | 'krabs-kill-3'
  | 'gary-kill-1'
  | 'squidward-kill-1'
  | 'squidward-kill-2'
  | 'plankton-kill-1'
  | 'plankton-kill-2'
  | 'sandy-kill-1'
  | 'sandy-kill-2'
  | 'puff-kill-1'
  | 'puff-kill-2'
  | 'larry-kill-1'
  | 'larry-kill-2'
  | 'mario-kill-1'
  | 'mario-kill-2'
  | 'mario-enter'
  | 'mario-enter-2'
  | 'luigi-enter'
  | 'luigi-enter-2'
  | 'wario-enter'
  | 'wario-enter-2'
  | 'wario-enter-3'
  | 'waluigi-enter'
  | 'peach-enter'
  | 'peach-enter-2'
  | 'yoshi-enter'
  | 'daisy-enter'
  | 'patrick-enter'
  | 'squidward-enter-1'
  | 'squidward-enter-2'
  | 'plankton-enter'
  | 'sandy-enter'
  | 'sandy-enter-2'
  | 'puff-enter'
  | 'puff-enter-2'
  | 'larry-enter'
  | 'larry-enter-2'
  | 'spongebob-enter'
  | 'spongebob-enter-2'
  | 'krabs-enter'
  | 'krabs-enter-2'
  | 'gary-enter'
  | 'sahur-enter'
  | 'mario-death'
  | 'spongebob-death'
  | 'mike-death'
  | 'boat-horn'
  | 'kart-idle'
  | 'kart-engine'
  | 'kart-drift'
  | 'kart-boost'
  | 'kart-trick'
  | 'kart-spark'
  | 'kart-crash'
  | 'kart-boom'
  | 'land'
  | 'land-hard'
  | 'pound-twirl'
  | 'pound-twirl-heavy'
  | 'float-sparkle'
  | 'yoshi-flutter-1'
  | 'yoshi-flutter-2'
  | 'yoshi-boost-1'
  | 'yoshi-boost-2'
  | 'yoshi-boost-3'
  | 'yoshi-tongue'
  | 'yoshi-eat'
  | 'yoshi-swallow'
  | 'egg-struggle'
  | 'egg-break'
  | 'yoshi-ride'
  | 'hurt'
  | 'roar-1'
  | 'roar-2'
  | 'roar-3'
  | 'dragon-cry'
  | 'dragon-theme'
  | 'colgera-roar-1'
  | 'colgera-roar-2'
  | 'colgera-roar-3'
  | 'colgera-roar-far-1'
  | 'colgera-roar-far-2'
  | 'colgera-roar-far-3'
  | 'colgera-cry'
  | 'colgera-cry-far'
  | 'colgera-theme'
  | 'race-count'
  | 'race-go'
  | 'krusty-krab-theme'
  | 'spongebob-house-theme'
  | 'tower-theme'
  | 'elizabeth-theme';

interface SoundSpec {
  file: string; // in public/assets/sounds
  half: number; // metres from the listener where it's half as loud as up close (see falloff)
  reach?: number; // metres past which it's silent; only gunshots carry across the map
  volume: number; // up close
  loop?: boolean;
  intro?: string; // played once first, ending on the sample the loop starts on
  swell?: number; // seconds it takes to rise from silence to its volume (a loop FADE, a one-shot ATTACK)
  // Seconds a loop takes to go out once it's no longer wanted (FADE: music crosses over slowly), and
  // a one-shot takes to die away into its end (none unless given: for a recording cut off mid-sound).
  fade?: number;
  lazy?: boolean; // fetched the first time it's wanted, not up front: one few will hear, or that can wait a moment for itself
  music?: boolean; // on the music channel, not the effects'
}

// Loops are MP3s cut on exact samples and encoded with LAME, whose header tells the browser's decoder
// how much padding to trim, so every repeat (and an intro's join into its loop) is gapless; each has to
// decode to its source's exact sample count, which LAME misses for some lengths (flame-start's, made
// whole by moving the loop's first 33 samples onto the end of the intro and rotating the loop to match).
// Loudest to quietest up close: sniper, gun, the whizzes, flamethrower, ice blower, jetpack, then the body's own
// sounds (landings, footsteps, the jump swoosh), and quietest of all Gary's slime. The jet recording is denser
// than the flame's, so it needs the lower volume to come out quieter.
const SOUNDS: Record<SoundId, SoundSpec> = {
  gun: { file: 'gun.mp3', half: 10, volume: 0.35 },
  sniper: { file: 'sniper.mp3', half: 10, volume: 0.32 },
  'whiz-1': { file: 'whiz-1.mp3', half: 4, reach: 20, volume: 0.3 },
  'whiz-2': { file: 'whiz-2.mp3', half: 4, reach: 20, volume: 0.3 },
  'whiz-3': { file: 'whiz-3.mp3', half: 4, reach: 20, volume: 0.3 },
  flame: { file: 'flame.mp3', intro: 'flame-start.mp3', half: 4, reach: 25, volume: 0.12, loop: true },
  ice: { file: 'ice.mp3', half: 4, reach: 25, volume: 0.1, loop: true },
  jet: { file: 'jet.mp3', half: 4, reach: 25, volume: 0.06, loop: true, swell: 0.8 },
  'step-1': { file: 'step-1.mp3', half: 6, reach: 30, volume: 0.08 },
  'step-2': { file: 'step-2.mp3', half: 6, reach: 30, volume: 0.08 },
  'step-3': { file: 'step-3.mp3', half: 6, reach: 30, volume: 0.08 },
  'step-4': { file: 'step-4.mp3', half: 6, reach: 30, volume: 0.08 },
  'crunch-1': { file: 'crunch-1.wav', half: 6, reach: 30, volume: 0.07 }, // a step on sand (sim/surfaces.ts)
  'crunch-2': { file: 'crunch-2.wav', half: 6, reach: 30, volume: 0.07 },
  'crunch-3': { file: 'crunch-3.wav', half: 6, reach: 30, volume: 0.07 },
  'crunch-4': { file: 'crunch-4.wav', half: 6, reach: 30, volume: 0.07 },
  'squeak-1': { file: 'squeak-1.mp3', half: 6, reach: 30, volume: 0.08 },
  'squeak-2': { file: 'squeak-2.mp3', half: 6, reach: 30, volume: 0.08 },
  'squeak-3': { file: 'squeak-3.mp3', half: 6, reach: 30, volume: 0.08 },
  'squeak-4': { file: 'squeak-4.mp3', half: 6, reach: 30, volume: 0.08 },
  scuttle: { file: 'scuttle.mp3', half: 6, reach: 30, volume: 0.07, loop: true },
  slime: { file: 'slime.mp3', half: 3, reach: 15, volume: 0.02, loop: true }, // Gary sliding: barely there
  'suction-1': { file: 'suction-1.mp3', half: 6, reach: 30, volume: 0.06 },
  'suction-2': { file: 'suction-2.mp3', half: 6, reach: 30, volume: 0.06 },
  'suction-3': { file: 'suction-3.mp3', half: 6, reach: 30, volume: 0.06 },
  'suction-4': { file: 'suction-4.mp3', half: 6, reach: 30, volume: 0.06 },
  jump: { file: 'jump.mp3', half: 6, reach: 30, volume: 0.05 },
  // A character's own voice (voices.ts). Every line but the jump is recorded at one loudness, so
  // the volumes here are how they compare: a hit's cry just under the hurt sound, a kill's and a
  // switch's a little under that, a long jump under those. The jump, heard at every hop, is kept
  // far quieter than any of them. Jumps, hurts and kills are lazy like the intros and deaths: each
  // look's are sent for when someone near first wears it (Game.ts `wantVoice`), so a client pays
  // for the looks it meets, not every look there is; a jump not here yet is the swoosh.
  'mario-jump-1': { file: 'mario-jump-1.mp3', half: 6, reach: 30, volume: 0.08, lazy: true },
  'mario-jump-2': { file: 'mario-jump-2.mp3', half: 6, reach: 30, volume: 0.08, lazy: true },
  'mario-jump-3': { file: 'mario-jump-3.mp3', half: 6, reach: 30, volume: 0.08, lazy: true },
  'luigi-jump-2': { file: 'luigi-jump-2.mp3', half: 6, reach: 30, volume: 0.08, lazy: true },
  'luigi-jump-3': { file: 'luigi-jump-3.mp3', half: 6, reach: 30, volume: 0.08, lazy: true },
  'wario-jump-2': { file: 'wario-jump-2.mp3', half: 6, reach: 30, volume: 0.08, lazy: true },
  'wario-jump-3': { file: 'wario-jump-3.mp3', half: 6, reach: 30, volume: 0.08, lazy: true },
  'waluigi-jump-2': { file: 'waluigi-jump-2.mp3', half: 6, reach: 30, volume: 0.08, lazy: true },
  'waluigi-jump-3': { file: 'waluigi-jump-3.mp3', half: 6, reach: 30, volume: 0.08, lazy: true },
  'peach-jump-2': { file: 'peach-jump-2.mp3', half: 6, reach: 30, volume: 0.08, lazy: true },
  'peach-jump-3': { file: 'peach-jump-3.mp3', half: 6, reach: 30, volume: 0.08, lazy: true },
  'daisy-jump-2': { file: 'daisy-jump-2.mp3', half: 6, reach: 30, volume: 0.08, lazy: true },
  'daisy-jump-3': { file: 'daisy-jump-3.mp3', half: 6, reach: 30, volume: 0.08, lazy: true },
  'yoshi-jump-1': { file: 'yoshi-jump-1.mp3', half: 6, reach: 30, volume: 0.08, lazy: true },
  'yoshi-jump-2': { file: 'yoshi-jump-2.mp3', half: 6, reach: 30, volume: 0.08, lazy: true },
  'mario-leap-1': { file: 'mario-leap-1.mp3', half: 6, reach: 30, volume: 0.12, lazy: true },
  'mario-leap-2': { file: 'mario-leap-2.mp3', half: 6, reach: 30, volume: 0.12, lazy: true },
  'mario-leap-3': { file: 'mario-leap-3.mp3', half: 6, reach: 30, volume: 0.12, lazy: true },
  'luigi-leap-1': { file: 'luigi-leap-1.mp3', half: 6, reach: 30, volume: 0.12, lazy: true },
  'luigi-leap-2': { file: 'luigi-leap-2.mp3', half: 6, reach: 30, volume: 0.12, lazy: true },
  'wario-leap-1': { file: 'wario-leap-1.mp3', half: 6, reach: 30, volume: 0.12, lazy: true },
  'wario-leap-2': { file: 'wario-leap-2.mp3', half: 6, reach: 30, volume: 0.12, lazy: true },
  'waluigi-leap-1': { file: 'waluigi-leap-1.mp3', half: 6, reach: 30, volume: 0.12, lazy: true },
  'waluigi-leap-2': { file: 'waluigi-leap-2.mp3', half: 6, reach: 30, volume: 0.12, lazy: true },
  'peach-leap-1': { file: 'peach-leap-1.mp3', half: 6, reach: 30, volume: 0.12, lazy: true },
  'peach-leap-2': { file: 'peach-leap-2.mp3', half: 6, reach: 30, volume: 0.12, lazy: true },
  'daisy-leap-1': { file: 'daisy-leap-1.mp3', half: 6, reach: 30, volume: 0.12, lazy: true },
  'daisy-leap-2': { file: 'daisy-leap-2.mp3', half: 6, reach: 30, volume: 0.12, lazy: true },
  'mario-hurt-1': { file: 'mario-hurt-1.mp3', half: 6, reach: 30, volume: 0.25, lazy: true },
  'mario-hurt-2': { file: 'mario-hurt-2.mp3', half: 6, reach: 30, volume: 0.25, lazy: true },
  'mario-hurt-3': { file: 'mario-hurt-3.mp3', half: 6, reach: 30, volume: 0.25, lazy: true },
  'luigi-hurt-1': { file: 'luigi-hurt-1.mp3', half: 6, reach: 30, volume: 0.25, lazy: true },
  'luigi-hurt-2': { file: 'luigi-hurt-2.mp3', half: 6, reach: 30, volume: 0.25, lazy: true },
  'wario-hurt-1': { file: 'wario-hurt-1.mp3', half: 6, reach: 30, volume: 0.25, lazy: true },
  'waluigi-hurt-1': { file: 'waluigi-hurt-1.mp3', half: 6, reach: 30, volume: 0.25, lazy: true },
  'waluigi-hurt-2': { file: 'waluigi-hurt-2.mp3', half: 6, reach: 30, volume: 0.25, lazy: true },
  'peach-hurt-1': { file: 'peach-hurt-1.mp3', half: 6, reach: 30, volume: 0.25, lazy: true },
  'daisy-hurt-1': { file: 'daisy-hurt-1.mp3', half: 6, reach: 30, volume: 0.25, lazy: true },
  'daisy-hurt-2': { file: 'daisy-hurt-2.mp3', half: 6, reach: 30, volume: 0.25, lazy: true },
  'yoshi-hurt-1': { file: 'yoshi-hurt-1.mp3', half: 6, reach: 30, volume: 0.25, lazy: true },
  'yoshi-hurt-2': { file: 'yoshi-hurt-2.mp3', half: 6, reach: 30, volume: 0.25, lazy: true },
  'spongebob-hurt': { file: 'spongebob-hurt.mp3', half: 6, reach: 30, volume: 0.25, lazy: true },
  'patrick-hurt-1': { file: 'patrick-hurt-1.mp3', half: 6, reach: 30, volume: 0.25, lazy: true },
  'patrick-hurt-2': { file: 'patrick-hurt-2.mp3', half: 6, reach: 30, volume: 0.25, lazy: true },
  'krabs-hurt': { file: 'krabs-hurt.mp3', half: 6, reach: 30, volume: 0.25, lazy: true },
  'gary-hurt-1': { file: 'gary-hurt-1.mp3', half: 6, reach: 30, volume: 0.25, lazy: true },
  'gary-hurt-2': { file: 'gary-hurt-2.mp3', half: 6, reach: 30, volume: 0.25, lazy: true },
  'squidward-hurt-1': { file: 'squidward-hurt-1.mp3', half: 6, reach: 30, volume: 0.25, lazy: true },
  'squidward-hurt-2': { file: 'squidward-hurt-2.mp3', half: 6, reach: 30, volume: 0.25, lazy: true },
  'squidward-hurt-3': { file: 'squidward-hurt-3.mp3', half: 6, reach: 30, volume: 0.25, lazy: true },
  'plankton-hurt': { file: 'plankton-hurt.mp3', half: 6, reach: 30, volume: 0.25, lazy: true },
  'sandy-hurt-1': { file: 'sandy-hurt-1.mp3', half: 6, reach: 30, volume: 0.25, lazy: true },
  'puff-hurt-1': { file: 'puff-hurt-1.mp3', half: 6, reach: 30, volume: 0.25, lazy: true },
  'puff-hurt-2': { file: 'puff-hurt-2.mp3', half: 6, reach: 30, volume: 0.25, lazy: true },
  'puff-hurt-3': { file: 'puff-hurt-3.mp3', half: 6, reach: 30, volume: 0.25, lazy: true },
  'larry-hurt-1': { file: 'larry-hurt-1.mp3', half: 6, reach: 30, volume: 0.25, lazy: true },
  'larry-hurt-2': { file: 'larry-hurt-2.mp3', half: 6, reach: 30, volume: 0.25, lazy: true },
  'mike-hurt': { file: 'mike-hurt.wav', half: 6, reach: 30, volume: 0.25, lazy: true },
  'mario-kill-1': { file: 'mario-kill-1.mp3', half: 6, reach: 30, volume: 0.2, lazy: true },
  'mario-kill-2': { file: 'mario-kill-2.mp3', half: 6, reach: 30, volume: 0.2, lazy: true },
  'mario-enter': { file: 'mario-enter.mp3', half: 6, reach: 30, volume: 0.2, lazy: true },
  'mario-enter-2': { file: 'mario-enter-2.mp3', half: 6, reach: 30, volume: 0.2, lazy: true },
  'luigi-kill-1': { file: 'luigi-kill-1.mp3', half: 6, reach: 30, volume: 0.2, lazy: true },
  'luigi-kill-2': { file: 'luigi-kill-2.mp3', half: 6, reach: 30, volume: 0.2, lazy: true },
  'wario-kill-1': { file: 'wario-kill-1.mp3', half: 6, reach: 30, volume: 0.2, lazy: true },
  'wario-kill-2': { file: 'wario-kill-2.mp3', half: 6, reach: 30, volume: 0.2, lazy: true },
  'waluigi-kill-1': { file: 'waluigi-kill-1.mp3', half: 6, reach: 30, volume: 0.2, lazy: true },
  'waluigi-kill-2': { file: 'waluigi-kill-2.mp3', half: 6, reach: 30, volume: 0.2, lazy: true },
  'waluigi-kill-3': { file: 'waluigi-kill-3.mp3', half: 6, reach: 30, volume: 0.2, lazy: true },
  'peach-kill-1': { file: 'peach-kill-1.mp3', half: 6, reach: 30, volume: 0.2, lazy: true },
  'peach-kill-2': { file: 'peach-kill-2.mp3', half: 6, reach: 30, volume: 0.2, lazy: true },
  'yoshi-kill-1': { file: 'yoshi-kill-1.mp3', half: 6, reach: 30, volume: 0.2, lazy: true },
  'daisy-kill-1': { file: 'daisy-kill-1.mp3', half: 6, reach: 30, volume: 0.2, lazy: true },
  'daisy-kill-2': { file: 'daisy-kill-2.mp3', half: 6, reach: 30, volume: 0.2, lazy: true },
  'spongebob-kill-1': { file: 'spongebob-kill-1.mp3', half: 6, reach: 30, volume: 0.2, lazy: true },
  'spongebob-kill-2': { file: 'spongebob-kill-2.mp3', half: 6, reach: 30, volume: 0.2, lazy: true },
  'patrick-kill-1': { file: 'patrick-kill-1.mp3', half: 6, reach: 30, volume: 0.2, lazy: true },
  'patrick-kill-2': { file: 'patrick-kill-2.mp3', half: 6, reach: 30, volume: 0.2, lazy: true },
  'krabs-kill-1': { file: 'krabs-kill-1.mp3', half: 6, reach: 30, volume: 0.2, lazy: true },
  'krabs-kill-2': { file: 'krabs-kill-2.mp3', half: 6, reach: 30, volume: 0.2, lazy: true },
  'krabs-kill-3': { file: 'krabs-kill-3.mp3', half: 6, reach: 30, volume: 0.2, lazy: true },
  'gary-kill-1': { file: 'gary-kill-1.mp3', half: 6, reach: 30, volume: 0.2, lazy: true },
  'squidward-kill-1': { file: 'squidward-kill-1.mp3', half: 6, reach: 30, volume: 0.2, lazy: true },
  'squidward-kill-2': { file: 'squidward-kill-2.mp3', half: 6, reach: 30, volume: 0.2, lazy: true },
  'plankton-kill-1': { file: 'plankton-kill-1.mp3', half: 6, reach: 30, volume: 0.2, lazy: true },
  'plankton-kill-2': { file: 'plankton-kill-2.mp3', half: 6, reach: 30, volume: 0.2, lazy: true },
  'sandy-kill-1': { file: 'sandy-kill-1.mp3', half: 6, reach: 30, volume: 0.2, lazy: true },
  'sandy-kill-2': { file: 'sandy-kill-2.mp3', half: 6, reach: 30, volume: 0.2, lazy: true },
  'puff-kill-1': { file: 'puff-kill-1.mp3', half: 6, reach: 30, volume: 0.2, lazy: true },
  'puff-kill-2': { file: 'puff-kill-2.mp3', half: 6, reach: 30, volume: 0.2, lazy: true },
  'larry-kill-1': { file: 'larry-kill-1.mp3', half: 6, reach: 30, volume: 0.2, lazy: true },
  'larry-kill-2': { file: 'larry-kill-2.mp3', half: 6, reach: 30, volume: 0.2, lazy: true },
  'luigi-enter': { file: 'luigi-enter.mp3', half: 6, reach: 30, volume: 0.2, lazy: true },
  'luigi-enter-2': { file: 'luigi-enter-2.mp3', half: 6, reach: 30, volume: 0.2, lazy: true },
  'wario-enter': { file: 'wario-enter.mp3', half: 6, reach: 30, volume: 0.2, lazy: true },
  'wario-enter-2': { file: 'wario-enter-2.mp3', half: 6, reach: 30, volume: 0.2, lazy: true },
  'wario-enter-3': { file: 'wario-enter-3.mp3', half: 6, reach: 30, volume: 0.2, lazy: true },
  'waluigi-enter': { file: 'waluigi-enter.mp3', half: 6, reach: 30, volume: 0.2, lazy: true },
  'peach-enter': { file: 'peach-enter.mp3', half: 6, reach: 30, volume: 0.2, lazy: true },
  'peach-enter-2': { file: 'peach-enter-2.mp3', half: 6, reach: 30, volume: 0.2, lazy: true },
  'yoshi-enter': { file: 'yoshi-enter.mp3', half: 6, reach: 30, volume: 0.2, lazy: true },
  'daisy-enter': { file: 'daisy-enter.mp3', half: 6, reach: 30, volume: 0.2, lazy: true },
  'patrick-enter': { file: 'patrick-enter.mp3', half: 6, reach: 30, volume: 0.2, lazy: true },
  'squidward-enter-1': { file: 'squidward-enter-1.mp3', half: 6, reach: 30, volume: 0.2, lazy: true },
  'squidward-enter-2': { file: 'squidward-enter-2.mp3', half: 6, reach: 30, volume: 0.2, lazy: true },
  'plankton-enter': { file: 'plankton-enter.mp3', half: 6, reach: 30, volume: 0.2, lazy: true },
  'sandy-enter': { file: 'sandy-enter.mp3', half: 6, reach: 30, volume: 0.2, lazy: true },
  'sandy-enter-2': { file: 'sandy-enter-2.mp3', half: 6, reach: 30, volume: 0.2, lazy: true },
  'puff-enter': { file: 'puff-enter.mp3', half: 6, reach: 30, volume: 0.2, lazy: true },
  'puff-enter-2': { file: 'puff-enter-2.mp3', half: 6, reach: 30, volume: 0.2, lazy: true },
  'larry-enter': { file: 'larry-enter.mp3', half: 6, reach: 30, volume: 0.2, lazy: true },
  'larry-enter-2': { file: 'larry-enter-2.mp3', half: 6, reach: 30, volume: 0.2, lazy: true },
  'spongebob-enter': { file: 'spongebob-enter.mp3', half: 6, reach: 30, volume: 0.2, lazy: true },
  'spongebob-enter-2': { file: 'spongebob-enter-2.mp3', half: 6, reach: 30, volume: 0.2, lazy: true },
  'krabs-enter': { file: 'krabs-enter.mp3', half: 6, reach: 30, volume: 0.2, lazy: true },
  'krabs-enter-2': { file: 'krabs-enter-2.mp3', half: 6, reach: 30, volume: 0.2, lazy: true },
  'gary-enter': { file: 'gary-enter.mp3', half: 6, reach: 30, volume: 0.2, lazy: true },
  'sahur-enter': { file: 'sahur-enter.mp3', half: 6, reach: 30, volume: 0.2, fade: 0.3, lazy: true }, // the whole chant, 17 s: it's the joke
  // A look's death (voices.ts): the sting and jingle, ten seconds of song, the death screen's
  // length, and Roz's line. Each is heard only by a player who dies as that look, so each is fetched
  // on demand. Each is a cut from something longer, so each swells and fades by how its cut begins
  // and ends: the song comes in mid-bar, and the jingle and the line stop short. The song has no
  // fade: it lasts the death screen out, and the respawn ends it.
  'mario-death': { file: 'mario-death.mp3', half: 6, reach: 30, volume: 0.25, fade: 0.4, lazy: true },
  'spongebob-death': { file: 'spongebob-death.mp3', half: 6, reach: 30, volume: 0.25, swell: 0.8, lazy: true },
  'mike-death': { file: 'mike-death.mp3', half: 6, reach: 30, volume: 0.25, swell: 0.15, fade: 0.15, lazy: true },
  'boat-horn': { file: 'boat-horn.mp3', half: 10, reach: 40, volume: 0.3, lazy: true }, // the foghorn alarm clock in SpongeBob's bedroom, set off (game/toys.ts)
  // A race's start (START_SOUNDS), sent for as Lakitu first comes with the starting lights: a beep
  // as each lamp lights and a longer one, an octave up, as they turn green, heard from where he
  // hangs them by the whole grid.
  'race-count': { file: 'race-count.mp3', half: 40, reach: 160, volume: 0.1, lazy: true },
  'race-go': { file: 'race-go.mp3', half: 40, reach: 160, volume: 0.1, lazy: true },
  // A kart's (KART_SOUNDS), sent for as the first kart is seen. Its engine is two loops crossed over
  // by its revs (kartLoops): the idle, all but unheard except from its seat, and the running, played
  // faster and slower by them. Its drift's skid is kept quiet, and a boost's rush dies away into its
  // end, the recording being cut from one that held on. Then a knock that costs it wrenches, and its
  // blowing up, which carries as far as a gunshot's whizz doesn't.
  'kart-idle': {
    file: 'kart-idle.mp3',
    half: 2,
    reach: 15,
    volume: 0.05,
    loop: true,
    swell: 0.3,
    fade: 0.3,
    lazy: true,
  },
  'kart-engine': {
    file: 'kart-engine.mp3',
    half: 6,
    reach: 60,
    volume: 0.1,
    loop: true,
    swell: 0.15,
    fade: 0.3,
    lazy: true,
  },
  'kart-drift': {
    file: 'kart-drift.mp3',
    intro: 'kart-drift-start.mp3',
    half: 5,
    reach: 30,
    volume: 0.07,
    loop: true,
    fade: 0.15,
    lazy: true,
  },
  'kart-boost': { file: 'kart-boost.mp3', half: 10, reach: 60, volume: 0.12, fade: 0.6, lazy: true },
  'kart-trick': { file: 'kart-trick.mp3', half: 10, reach: 60, volume: 0.15, lazy: true },
  'kart-spark': { file: 'kart-spark.mp3', half: 10, reach: 60, volume: 0.12, lazy: true },
  'kart-crash': { file: 'kart-crash.mp3', half: 10, reach: 60, volume: 0.3, lazy: true },
  'kart-boom': { file: 'kart-boom.mp3', half: 16, reach: 150, volume: 0.4, lazy: true },
  land: { file: 'land.mp3', half: 8, reach: 35, volume: 0.1 },
  'land-hard': { file: 'land-hard.mp3', half: 10, reach: 40, volume: 0.14 },
  'pound-twirl': { file: 'pound-twirl.mp3', half: 6, reach: 30, volume: 0.08 }, // a ground pound turning over (sim/avatars.ts `Pound`)
  'pound-twirl-heavy': { file: 'pound-twirl-heavy.mp3', half: 6, reach: 30, volume: 0.08 }, // the same whirl a fifth of its pitch lower, as long as it was: a heavy body's
  'float-sparkle': {
    file: 'float-sparkle.mp3',
    half: 4,
    reach: 20,
    volume: 0.03,
    loop: true,
    swell: 0.12,
    fade: 0.25,
    lazy: true,
  }, // a float's shimmer: glints over a hiss, faint, for as long as the float lasts
  // Yoshi's cry through a flutter (his float), and at a kart's boost (voices.ts `BOOST_CRY`).
  'yoshi-flutter-1': { file: 'yoshi-flutter-1.mp3', half: 6, reach: 30, volume: 0.12, lazy: true },
  'yoshi-flutter-2': { file: 'yoshi-flutter-2.mp3', half: 6, reach: 30, volume: 0.12, lazy: true },
  'yoshi-boost-1': { file: 'yoshi-boost-1.mp3', half: 6, reach: 30, volume: 0.16, lazy: true },
  'yoshi-boost-2': { file: 'yoshi-boost-2.mp3', half: 6, reach: 30, volume: 0.16, lazy: true },
  'yoshi-boost-3': { file: 'yoshi-boost-3.mp3', half: 6, reach: 30, volume: 0.16, lazy: true },
  // A tongue (voices.ts `TONGUE_SOUNDS`): stuck out, catching someone, swallowing them, and the
  // egg they're laid in worked at from inside and broken.
  'yoshi-tongue': { file: 'yoshi-tongue.mp3', half: 6, reach: 30, volume: 0.1, lazy: true },
  'yoshi-eat': { file: 'yoshi-eat.mp3', half: 6, reach: 30, volume: 0.12, lazy: true },
  'yoshi-swallow': { file: 'yoshi-swallow.mp3', half: 6, reach: 30, volume: 0.14, lazy: true },
  'egg-struggle': { file: 'egg-struggle.mp3', half: 6, reach: 30, volume: 0.1, lazy: true },
  'egg-break': { file: 'egg-break.mp3', half: 6, reach: 30, volume: 0.16, lazy: true },
  // Someone landing on a saddle (voices.ts `mountSound`).
  'yoshi-ride': { file: 'yoshi-ride.mp3', half: 6, reach: 30, volume: 0.14, lazy: true },
  hurt: { file: 'hurt.mp3', half: 6, reach: 30, volume: 0.3 }, // your own damage, and a corpse poofing
  // A dragon's (the light dragon's own cries): its roars carry across the whole world, faint from
  // the far side, as does the cry it rises out of the ground with; its theme plays from its head,
  // soft a way off and gone before the far side (nothing in the world is 300 m from anything).
  'roar-1': { file: 'roar-1.mp3', half: 60, volume: 0.35 },
  'roar-2': { file: 'roar-2.mp3', half: 60, volume: 0.35 },
  'roar-3': { file: 'roar-3.mp3', half: 60, volume: 0.35 },
  'dragon-cry': { file: 'dragon-cry.mp3', half: 60, volume: 0.35, swell: 0.3 },
  'dragon-theme': {
    file: 'dragon-theme.mp3',
    half: 25,
    reach: 300,
    volume: 0.22,
    loop: true,
    swell: 2.5,
    fade: 2.5,
    lazy: true,
    music: true,
  },
  // Colgera's, from the game's own rip, each call in two takes: one up close, carrying like the light
  // dragon's, and one recorded from a way off, dull with the distance, played past FAR metres instead
  // (as loud there as the close one would have been, then falling off slower, the distance being in
  // the take). Its theme (the battle theme's last movement, cut to loop on itself after its lead-in)
  // falls off like the light dragon's, a little louder, the music being the bigger of the two.
  'colgera-roar-1': { file: 'colgera-roar-1.mp3', half: 60, volume: 0.35 },
  'colgera-roar-2': { file: 'colgera-roar-2.mp3', half: 60, volume: 0.35 },
  'colgera-roar-3': { file: 'colgera-roar-3.mp3', half: 60, volume: 0.35 },
  'colgera-roar-far-1': { file: 'colgera-roar-far-1.mp3', half: 120, volume: 0.26 },
  'colgera-roar-far-2': { file: 'colgera-roar-far-2.mp3', half: 120, volume: 0.26 },
  'colgera-roar-far-3': { file: 'colgera-roar-far-3.mp3', half: 120, volume: 0.26 },
  'colgera-cry': { file: 'colgera-cry.mp3', half: 60, volume: 0.35, swell: 0.3 },
  'colgera-cry-far': { file: 'colgera-cry-far.mp3', half: 120, volume: 0.26, swell: 0.3 },
  'colgera-theme': {
    file: 'colgera-theme.mp3',
    intro: 'colgera-theme-start.mp3',
    half: 25,
    reach: 300,
    volume: 0.26,
    loop: true,
    swell: 2.5,
    fade: 2.5,
    lazy: true,
    music: true,
  },
  // A building's own theme (PLACE_THEMES), quieter than a dragon's: heard flat, at the share of its
  // volume left the metres from its walls, over its grounds and gone a little past them. The Krusty
  // Krab's and the house's are whole cues, each ending with a breath of silence before it comes round
  // again; the tower's is one pass of the game's own loop.
  'krusty-krab-theme': {
    file: 'krusty-krab-theme.mp3',
    half: 15,
    reach: 45,
    volume: 0.065,
    loop: true,
    swell: 2.5,
    fade: 2.5,
    lazy: true,
    music: true,
  },
  'spongebob-house-theme': {
    file: 'spongebob-house-theme.mp3',
    half: 15,
    reach: 45,
    volume: 0.05,
    loop: true,
    swell: 2.5,
    fade: 2.5,
    lazy: true,
    music: true,
  },
  'tower-theme': {
    file: 'tower-theme.mp3',
    half: 15,
    reach: 45,
    volume: 0.065,
    loop: true,
    swell: 2.5,
    fade: 2.5,
    lazy: true,
    music: true,
  },
  // A look's theme for its wearer alone (voices.ts `Theme`): never placed, heard flat at its volume,
  // as loud as a building's from inside it. Elizabeth's is Katsura's theme from Gintama, its lead-in
  // and then the song's first half, cut to loop back into itself. It starts from the top as the look
  // is put on, the intro's opening hit with nothing swelling over it, and fades out as it's taken off.
  'elizabeth-theme': {
    file: 'elizabeth-theme.mp3',
    intro: 'elizabeth-theme-start.mp3',
    half: 15,
    volume: 0.065,
    loop: true,
    fade: 2.5,
    lazy: true,
    music: true,
  },
};

// Metres from a call past which its far take, if it has one, is the one played.
export const FAR = 45;

// The share of a sound's volume left `metres` from it (falloff): what a loop played flat, with no
// place, is given as its `level` to sound as if from there.
export function heard(id: SoundId, metres: number): number {
  return falloff(metres, SOUNDS[id]);
}

// The `level` that plays a sound at `volume`, whatever its own: for a recording borrowed for another
// job than the one its volume is set for.
export function levelAt(id: SoundId, volume: number): number {
  return volume / SOUNDS[id].volume;
}

// What each item sounds like: a tap weapon's shot, one of `nearMiss` at random for a shot that
// passes within `within` metres of you without hitting (placed where it passed, so a far one is
// quieter), or a hold weapon's loop while it sprays.
export const ITEM_SOUNDS: Record<
  ItemId,
  { shot?: SoundId; nearMiss?: { within: number; sounds: SoundId[] }; firing?: SoundId }
> = {
  gun: { shot: 'gun' },
  sniper: { shot: 'sniper', nearMiss: { within: 20, sounds: ['whiz-1', 'whiz-2', 'whiz-3'] } },
  flamethrower: { firing: 'flame' },
  'ice-blower': { firing: 'ice' },
  firebreath: { firing: 'flame' },
  frostbreath: { firing: 'ice' },
};

export const GEAR_SOUNDS: Record<GearId, { thrusting?: SoundId }> = {
  jetpack: { thrusting: 'jet' },
};

// What's heard of a kart: its engine idling and running, its drift and the zap of each spark the
// drift reaches, a boost beginning, a trick, a knock that costs it wrenches (a wall, another kart,
// a shot), and its blowing up.
// What's heard of a race's start (render/lakitu/Starter.ts).
export const START_SOUNDS = { lamp: 'race-count', go: 'race-go' } satisfies Record<string, SoundId>;

export const KART_SOUNDS = {
  idle: 'kart-idle',
  running: 'kart-engine',
  drift: 'kart-drift',
  spark: 'kart-spark',
  boost: 'kart-boost',
  trick: 'kart-trick',
  knock: 'kart-crash',
  boom: 'kart-boom',
} satisfies Record<string, SoundId>;

// How fast a spark's zap is played, blue, yellow and purple: each a minor third up on the last.
export const SPARK_RATE: Record<Spark, number> = { 1: 1, 2: 1.19, 3: 1.41 };

// A kart's engine. Its revs are its speed's share of its top speed (past 1 through a boost), and no
// less than `pedal` of how far the pedal is down, so the gas is heard the moment it's pressed, before
// the kart has got anywhere. Up to `running` revs the idle crosses over into the running loop, which
// from there is at least `low` of its volume, rising to all of it flat out, and is played from
// `slow` times its recorded pace at no revs to `fast` times it at 1, and on in step past that.
const ENGINE = { pedal: 0.25, running: 0.3, low: 0.55, slow: 0.85, fast: 1.5 };

// A loop a kart is making: which, how much of its volume, and how fast it plays.
export interface KartLoop {
  id: SoundId;
  level: number;
  rate: number;
}

// The loops a kart is making this frame: its engine by its revs, and its drift's skid on the ground.
export function kartLoops(k: KartState): KartLoop[] {
  const revs = Math.max(Math.abs(forwardSpeed(k)) / KARTS[k.kart].speed, ENGINE.pedal * Math.abs(k.gas));
  const running = Math.min(1, revs / ENGINE.running);
  const loops: KartLoop[] = [
    { id: KART_SOUNDS.idle, level: 1 - running, rate: 1 },
    {
      id: KART_SOUNDS.running,
      level: running * (ENGINE.low + (1 - ENGINE.low) * Math.min(1, revs)),
      rate: ENGINE.slow + (ENGINE.fast - ENGINE.slow) * revs,
    },
  ];
  if (k.drift && k.grounded) loops.push({ id: KART_SOUNDS.drift, level: 1, rate: 1 });
  return loops.filter((loop) => loop.level > 0);
}

// A call: the take heard up close and, where there is one, the take heard from FAR metres off.
export interface Call {
  near: SoundId;
  far?: SoundId;
}

// What a dragon skin's calls sound like (render/avatars/dragons.ts lists the skins): its roars by
// action and the cry it rises out of the ground with; null for a skin with no voice yet. Its theme
// is its look's (voices.ts `Theme`), like any look's.
export interface DragonVoice {
  roars: Partial<Record<ItemAction, Call>>;
  cry: Call;
}
export const DRAGON_VOICES: Record<AvatarsOf<'asian-dragon'>, DragonVoice | null> = {
  'light-dragon': {
    roars: { 'roar-1': { near: 'roar-1' }, 'roar-2': { near: 'roar-2' }, 'roar-3': { near: 'roar-3' } },
    cry: { near: 'dragon-cry' },
  },
  colgera: {
    roars: {
      'roar-1': { near: 'colgera-roar-1', far: 'colgera-roar-far-1' },
      'roar-2': { near: 'colgera-roar-2', far: 'colgera-roar-far-2' },
      'roar-3': { near: 'colgera-roar-3', far: 'colgera-roar-far-3' },
    },
    cry: { near: 'colgera-cry', far: 'colgera-cry-far' },
  },
};

// A building with a theme of its own, heard by anyone without a theme of their own (Game.ts
// `music`): one more for the nearest to win, at its distance from the walls (`walls`, metres from
// a point to them, 0 inside), and the only one heard from inside them.
export interface PlaceTheme {
  theme: SoundId;
  walls: (p: Vec3) => number;
}
export const PLACE_THEMES: PlaceTheme[] = [
  { theme: 'krusty-krab-theme', walls: toKrustyKrab },
  { theme: 'spongebob-house-theme', walls: toPineapple },
  { theme: 'tower-theme', walls: toTower },
];

// The voice of whoever wears `avatar`, if it has one.
export function voiceOf(avatar: AvatarId): DragonVoice | null {
  return isDragonAvatar(avatar) ? DRAGON_VOICES[avatar] : null;
}

// The loops a player is making this frame: their hold weapon spraying, their gear thrusting.
export function loopsOf(p: {
  item: ItemId | null;
  firing: boolean;
  gear: GearId | null;
  thrusting: boolean;
  dead: boolean;
}): SoundId[] {
  if (p.dead) return [];
  const firing = p.item && p.firing ? ITEM_SOUNDS[p.item].firing : undefined;
  const thrusting = p.gear && p.thrusting ? GEAR_SOUNDS[p.gear].thrusting : undefined;
  return [firing, thrusting].filter((s): s is SoundId => s !== undefined);
}

const FADE = 0.04; // seconds a loop takes to come in or go out, so it doesn't click
// Seconds a one-shot takes to come in: enough for the limiter to catch a loud one's first wave
// rather than letting it through hot, too short to hear as a fade.
const ATTACK = 0.005;
// Seconds a loop keeps going once it's no longer wanted. Another player's firing and thrusting
// drop out for a tick whenever their input arrives late, which would otherwise cut the loop and
// restart it (and the flamethrower's ignition) every time.
const LINGER = 0.25;
const LATE_MS = 1500; // how long after it was wanted a sound still on its way is worth playing (soon)
const SILENT = 0.002; // a one-shot falling off below this share of its volume isn't played
const SWEEP = 8; // metres either side of its nearest point that a whiz travels while it plays
const MUTED_KEY = 'world.muted'; // localStorage: the channels muted on this device, as a JSON list

interface Voice {
  gain: GainNode; // its volume, and its fades in and out
  near: GainNode; // how close it is (falloff), and for a loop how much of its volume it's at (its level)
  pace: AudioParam | null; // a loop's: how fast it plays
  panner: PannerNode | null;
  stop: () => void;
  wanted: number; // when it was last asked for, in the audio clock
  fade: number; // seconds it takes to go out
  channel: Channel;
}

// Takes a loop's voice out over `seconds` from `t` (the audio clock), then stops it.
function release(voice: Voice, t: number, seconds: number): void {
  voice.gain.gain.cancelScheduledValues(t);
  voice.gain.gain.setValueAtTime(voice.gain.gain.value, t);
  voice.gain.gain.linearRampToValueAtTime(0, t + seconds);
  setTimeout(voice.stop, seconds * 1000 + 100);
}

export class Sfx {
  private ctx: AudioContext | null = null;
  // Each into the limiter in front of the speakers; silent while muted.
  private channels: Record<Channel, GainNode> | null = null;
  private readonly muted = loadMuted();
  private heard: Vec3 = { x: 0, y: 0, z: 0 }; // the listener
  private readonly buffers = new Map<string, AudioBuffer>();
  // The one-shot each speaker is saying (play's `by`), and how many times each has been hushed:
  // a line still on its way when its speaker is hushed is never said.
  private readonly lines = new Map<string, { gain: AudioParam; src: AudioBufferSourceNode }>();
  private readonly hushes = new Map<string, number>();
  private readonly arriving = new Map<string, Promise<void>>(); // every file sent for, settled once it's here or has failed
  private readonly wanted = new Set<SoundId>(); // sounds asked for ahead of time (want)
  private readonly loops = new Map<string, Voice>();

  constructor() {
    const unlock = () => {
      if (!this.ctx) {
        // iOS otherwise files a page's sound with alerts, silenced by the ring switch; the game's
        // sound is media, like a video's, which plays whatever the switch says.
        if (navigator.audioSession) navigator.audioSession.type = 'playback';
        const ctx = new AudioContext();
        this.ctx = ctx;
        const limiter = new DynamicsCompressorNode(ctx, {
          threshold: -12,
          knee: 6,
          ratio: 12,
          attack: 0.002,
          release: 0.15,
        });
        limiter.connect(ctx.destination);
        const channel = (c: Channel) => {
          const node = new GainNode(ctx, { gain: this.muted.has(c) ? 0 : 1 });
          node.connect(limiter);
          return node;
        };
        this.channels = { music: channel('music'), effects: channel('effects') };
        this.load(ctx);
      }
      void this.ctx.resume();
    };
    // A finger going down isn't a gesture the browser lets start sound on a touchscreen; the end of
    // a tap is. Captured, so a handler that stops one from bubbling can't keep it from here.
    for (const event of ['pointerdown', 'pointerup', 'touchend', 'keydown'])
      window.addEventListener(event, unlock, { capture: true });
  }

  isMuted(channel: Channel): boolean {
    return this.muted.has(channel);
  }

  setMuted(channel: Channel, muted: boolean): void {
    if (muted) this.muted.add(channel);
    else this.muted.delete(channel);
    try {
      localStorage.setItem(MUTED_KEY, JSON.stringify([...this.muted]));
    } catch {
      // Storage blocked: muted for this page only.
    }
    const node = this.channels?.[channel];
    if (!node || !this.ctx) return;
    const t = this.ctx.currentTime;
    node.gain.cancelScheduledValues(t);
    node.gain.setValueAtTime(node.gain.value, t);
    node.gain.linearRampToValueAtTime(muted ? 0 : 1, t + FADE);
  }

  // Where the listener is and which way they face (yaw 0 faces +z, like everything else).
  listen(pos: Vec3, yaw: number): void {
    if (!this.ctx) return;
    this.heard = pos;
    const l = this.ctx.listener;
    const t = this.ctx.currentTime;
    const [x, y, z] = audioSpace(pos);
    const [fx, , fz] = audioSpace({ x: Math.sin(yaw), y: 0, z: Math.cos(yaw) });
    // Firefox's listener has only the older setters, not these AudioParams.
    if (l.positionX === undefined) {
      l.setPosition(x, y, z);
      l.setOrientation(fx, 0, fz, 0, 1, 0);
      return;
    }
    l.positionX.setValueAtTime(x, t);
    l.positionY.setValueAtTime(y, t);
    l.positionZ.setValueAtTime(z, t);
    l.forwardX.setValueAtTime(fx, t);
    l.forwardY.setValueAtTime(0, t);
    l.forwardZ.setValueAtTime(fz, t);
  }

  // A one-shot, at a spot in the world, or with no spot, the local player's own. `delay` holds it
  // back (seconds); `along`, a direction, sweeps it past `at` that way while it plays; `level`
  // scales its volume; `rate` its speed and pitch together (2 is an octave up and half as long);
  // `by` names who says it, whose last line said this way stops as this one starts (`hush`).
  // False if it couldn't play yet: no sound until the page is clicked, or the recording still on
  // its way.
  play(
    id: SoundId,
    at: Vec3 | null = null,
    o: { delay?: number; along?: Vec3; level?: number; rate?: number; by?: string } = {},
  ): boolean {
    if (!this.ctx) return false;
    // A line out of earshot is still said, and cuts its speaker's last; one not here yet isn't.
    const far = at !== null && falloff(distance(at, this.heard), SOUNDS[id]) < SILENT;
    const buffer = far ? null : this.buffer(id);
    if (!far && !buffer) return false;
    if (o.by !== undefined) this.hush(o.by, o.delay);
    if (!buffer) return true;
    const t = this.ctx.currentTime + (o.delay ?? 0);
    const spec = SOUNDS[id];
    const voice = this.voice(id, at, 0);
    voice.gain.gain.setValueAtTime(0, t);
    voice.gain.gain.linearRampToValueAtTime(spec.volume * (o.level ?? 1), t + (spec.swell ?? ATTACK));
    const src = new AudioBufferSourceNode(this.ctx, { buffer, playbackRate: o.rate ?? 1 });
    src.connect(voice.gain);
    src.start(t);
    const end = t + buffer.duration / (o.rate ?? 1);
    if (spec.fade) {
      const level = spec.volume * (o.level ?? 1);
      voice.gain.gain.setValueAtTime(level, Math.max(end - spec.fade, t + (spec.swell ?? ATTACK)));
      voice.gain.gain.linearRampToValueAtTime(0, end);
    }
    if (voice.panner && at && o.along) {
      const d = o.along;
      const from = { x: at.x - d.x * SWEEP, y: at.y - d.y * SWEEP, z: at.z - d.z * SWEEP };
      const to = { x: at.x + d.x * SWEEP, y: at.y + d.y * SWEEP, z: at.z + d.z * SWEEP };
      place(voice.panner, from, t);
      glide(voice.panner, to, end);
    }
    const by = o.by;
    if (by !== undefined) {
      this.lines.set(by, { gain: voice.gain.gain, src });
      src.addEventListener('ended', () => {
        if (this.lines.get(by)?.src === src) this.lines.delete(by);
      });
    }
    return true;
  }

  // Stops what `by` is saying (a one-shot played with `by`), `delay` seconds from now, quickly
  // enough not to click, and lets go of any line of theirs still on its way (`soon`).
  hush(by: string, delay = 0): void {
    this.hushes.set(by, (this.hushes.get(by) ?? 0) + 1);
    const line = this.lines.get(by);
    if (!line || !this.ctx) return;
    this.lines.delete(by);
    const t = this.ctx.currentTime + delay;
    line.gain.cancelScheduledValues(t);
    line.gain.setValueAtTime(line.gain.value, t);
    line.gain.linearRampToValueAtTime(0, t + FADE);
    line.src.stop(t + FADE);
  }

  // How long a sound's recording runs, in seconds; 0 until it has arrived.
  seconds(id: SoundId): number {
    return this.buffers.get(SOUNDS[id].file)?.duration ?? 0;
  }

  // Whether a sound's recording, and its intro if it has one, has arrived: a loop asked for now
  // would start at once.
  ready(id: SoundId): boolean {
    const spec = SOUNDS[id];
    return this.buffers.has(spec.file) && (!spec.intro || this.buffers.has(spec.intro));
  }

  // A one-shot that may not be here yet (a lazy one first asked for now): played at once if it is,
  // else as it arrives, unless that takes longer than `late` ms, when it's let go as too late to
  // mean anything, or its speaker `by` is hushed first. One out of earshot is never sent for.
  soon(id: SoundId, at: Vec3 | null = null, late = LATE_MS, by?: string): void {
    if (this.play(id, at, { by })) return;
    const asked = performance.now();
    const hushed = by === undefined ? 0 : this.hushes.get(by);
    void this.arriving.get(SOUNDS[id].file)?.then(() => {
      if (performance.now() - asked >= late) return;
      if (by === undefined || this.hushes.get(by) === hushed) this.play(id, at, { by });
    });
  }

  // A call from `at`: its far take, when it has one and `at` is past FAR metres off, else its near.
  call(call: Call, at: Vec3, o: { delay?: number; level?: number } = {}): boolean {
    const far = call.far !== undefined && distance(at, this.heard) > FAR;
    return this.play(far ? call.far! : call.near, at, o);
  }

  // The loops that should be sounding this frame, each keyed by who's making it, and where (null
  // for one played flat), at `level` of its volume and `rate` times its recorded pace (an engine's
  // revs; a loop with an intro keeps to 1, or the two wouldn't join), all followed from frame to
  // frame. A loop that hasn't been listed for LINGER fades out, over its `fade`. `elapsed` is how
  // far into it a loop already is when it starts: a theme that has been running since it began,
  // heard again from where it has got to rather than from the top.
  setLoops(
    wanted: { key: string; id: SoundId; at: Vec3 | null; elapsed?: number; level?: number; rate?: number }[],
  ): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    for (const w of wanted) {
      const key = `${w.key}:${w.id}`;
      const level = w.level ?? 1;
      const rate = w.rate ?? 1;
      const voice = this.loops.get(key);
      if (voice) {
        voice.wanted = t;
        if (voice.panner && w.at) place(voice.panner, w.at, t);
        const near = voice.panner && w.at ? falloff(distance(w.at, this.heard), SOUNDS[w.id]) : 1;
        voice.near.gain.setTargetAtTime(near * level, t, 0.05);
        voice.pace?.setTargetAtTime(rate, t, 0.05);
        continue;
      }
      const started = this.startLoop(w.id, w.at, w.elapsed ?? 0, level, rate);
      if (started) this.loops.set(key, started);
    }
    for (const [key, voice] of this.loops) {
      if (t - voice.wanted < LINGER) continue;
      release(voice, t, voice.fade);
      this.loops.delete(key);
    }
  }

  // Fades every loop on `channel` out over `seconds`, sooner than its own fade, for a sound that
  // has to be heard alone (a death's song over the music).
  endLoops(channel: Channel, seconds: number): void {
    if (!this.ctx) return;
    for (const [key, voice] of this.loops) {
      if (voice.channel !== channel) continue;
      release(voice, this.ctx.currentTime, seconds);
      this.loops.delete(key);
    }
  }

  // A loop fading in to `level` of its volume at `rate` times its pace, `elapsed` seconds along: in
  // its intro, if it has one, or round its body as many times as that takes; null until its files
  // have arrived.
  private startLoop(id: SoundId, at: Vec3 | null, elapsed: number, level: number, rate: number): Voice | null {
    const ctx = this.ctx!;
    const spec = SOUNDS[id];
    const buffer = this.buffer(id);
    if (!buffer || !this.ready(id)) return null;
    const intro = spec.intro ? this.buffers.get(spec.intro) : undefined;
    const t = ctx.currentTime;
    const voice = this.voice(id, at, 0);
    voice.near.gain.value *= level;
    voice.gain.gain.linearRampToValueAtTime(spec.volume, t + (spec.swell ?? FADE));
    const sources: AudioBufferSourceNode[] = [];
    const loop = new AudioBufferSourceNode(ctx, { buffer, loop: true, playbackRate: rate });
    voice.pace = loop.playbackRate;
    const lead = intro?.duration ?? 0;
    if (intro && elapsed < lead) {
      const lead = new AudioBufferSourceNode(ctx, { buffer: intro });
      lead.connect(voice.gain);
      lead.start(t, elapsed);
      sources.push(lead);
    }
    loop.connect(voice.gain);
    if (elapsed < lead) loop.start(t + lead - elapsed);
    else loop.start(t, (elapsed - lead) % buffer.duration);
    sources.push(loop);
    voice.stop = () => sources.forEach((src) => src.stop());
    return voice;
  }

  // A sound's gain (its volume, times `level`), then how near it is, then, when it has a place, a
  // panner that only sets left and right (falloff does the distance), into its channel. Its
  // sources connect to the gain.
  private voice(id: SoundId, at: Vec3 | null, level: number): Voice {
    const ctx = this.ctx!;
    const spec = SOUNDS[id];
    const gain = new GainNode(ctx, { gain: spec.volume * level });
    const near = new GainNode(ctx, { gain: at ? falloff(distance(at, this.heard), spec) : 1 });
    gain.connect(near);
    const on: Channel = spec.music ? 'music' : 'effects';
    const channel = this.channels![on];
    let panner: PannerNode | null = null;
    if (at) {
      panner = new PannerNode(ctx, { panningModel: 'equalpower', rolloffFactor: 0 });
      place(panner, at, ctx.currentTime);
      near.connect(panner).connect(channel);
    } else {
      near.connect(channel);
    }
    return {
      gain,
      near,
      pace: null,
      panner,
      stop: () => {},
      wanted: ctx.currentTime,
      fade: spec.fade ?? FADE,
      channel: on,
    };
  }

  // A sound's recording, if it has arrived; a lazy one (and its intro) is sent for the first time
  // it's asked for.
  private buffer(id: SoundId): AudioBuffer | undefined {
    const spec = SOUNDS[id];
    if (spec.lazy && this.ctx) {
      this.fetch(this.ctx, spec.file);
      if (spec.intro) this.fetch(this.ctx, spec.intro);
    }
    return this.buffers.get(spec.file);
  }

  // Every file but the lazy ones, fetched and decoded in the background, and any lazy one already
  // asked for.
  private load(ctx: AudioContext): void {
    for (const spec of Object.values(SOUNDS)) {
      if (spec.lazy) continue;
      this.fetch(ctx, spec.file);
      if (spec.intro) this.fetch(ctx, spec.intro);
    }
    for (const id of this.wanted) this.buffer(id);
  }

  // Sends for a sound ahead of its being played, as soon as there's sound to fetch it with. A lazy
  // one that has to play the moment it's wanted (a death's) is asked for here first: `play` sends
  // for one too, but has nothing to play until it arrives.
  want(id: SoundId): void {
    this.wanted.add(id);
    this.buffer(id);
  }

  private fetch(ctx: AudioContext, file: string): void {
    if (this.arriving.has(file)) return;
    this.arriving.set(
      file,
      fetch(`/assets/sounds/${file}`)
        .then((r) => r.arrayBuffer())
        .then((data) => ctx.decodeAudioData(data))
        .then((buffer) => void this.buffers.set(file, buffer))
        .catch(() => {}),
    );
  }
}

let auditioned: HTMLAudioElement | null = null; // the sound last played off the game, stopped for the next

// A sound by itself, where there's no game to play it in (the home screen): fetched as it's played,
// at its own volume and at `rate` (speed and pitch together, as `play` takes it), in place of the
// last one played this way (null only stops that one), and not at all with effects muted. It starts on a person's own click, which is what lets a page make sound.
export function audition(id: SoundId | null, rate = 1): void {
  auditioned?.pause();
  auditioned = null;
  if (!id || loadMuted().has('effects')) return;
  const spec = SOUNDS[id];
  auditioned = Object.assign(new Audio(`/assets/sounds/${spec.file}`), {
    volume: spec.volume,
    playbackRate: rate,
    preservesPitch: false,
  });
  void auditioned.play().catch(() => {});
}

function loadMuted(): Set<Channel> {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(MUTED_KEY) ?? '[]');
    const channels: Channel[] = ['music', 'effects'];
    return new Set(Array.isArray(saved) ? channels.filter((c) => saved.includes(c)) : []);
  } catch {
    return new Set();
  }
}

// Web Audio is right-handed and the world is left-handed (Babylon's default), so z flips on the way
// in; without it left and right would swap.
function audioSpace(p: Vec3): [number, number, number] {
  return [p.x, p.y, -p.z];
}

// The share of a sound's volume left `d` metres away: nearly all of it close by, half at `half`,
// then falling with the square of the distance (a quarter as loud at twice as far), so a fight
// nearby is loud and one across the map is faint; and with a `reach`, tapering to nothing there.
function falloff(d: number, spec: SoundSpec): number {
  const taper = spec.reach === undefined ? 1 : Math.max(0, 1 - d / spec.reach);
  return taper / (1 + (d / spec.half) ** 2);
}

function distance(a: Vec3, b: Vec3): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

function place(panner: PannerNode, at: Vec3, t: number): void {
  const [x, y, z] = audioSpace(at);
  panner.positionX.setValueAtTime(x, t);
  panner.positionY.setValueAtTime(y, t);
  panner.positionZ.setValueAtTime(z, t);
}

function glide(panner: PannerNode, to: Vec3, t: number): void {
  const [x, y, z] = audioSpace(to);
  panner.positionX.linearRampToValueAtTime(x, t);
  panner.positionY.linearRampToValueAtTime(y, t);
  panner.positionZ.linearRampToValueAtTime(z, t);
}
