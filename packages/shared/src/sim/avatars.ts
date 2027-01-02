// Avatar types: how a player looks, how big a target they make, and which class (classes.ts) moves
// its wearer; the hit capsule and the eyes follow the body. Its chat command switches for good, and a
// person can join in any look that has one. A bot can also ask for any avatar whose class takes bots
// when it joins (BotPlacement), including one with no command. Adding
// one means a row here, a builder in the client's render/avatars/, and `npm run bot-map` (bots aim
// with these hitboxes).
import type { LifeSpec } from './classes';
import { say, type Control, type Device } from './controls';
import {
  CLIMB_SHARE,
  EYE_HEIGHT,
  GRAVITY,
  JUMP_RISE,
  MOVE_SPEED,
  NAMED_COLORS,
  PLAYER_RADIUS,
  colorName,
} from './constants';
import type { DragonShape } from './dragon';
import { CAPSULE_TOP } from './health';
import type { ItemId } from './items';
import { standardMods, type StandardMod } from './standardMods';
import type { Vec3 } from './types';

export type AvatarId =
  | 'standard'
  | StandardMod
  | 'mario'
  | 'luigi'
  | 'wario'
  | 'waluigi'
  | 'peach'
  | 'daisy'
  | 'yoshi'
  | 'spongebob'
  | 'patrick'
  | 'krabs'
  | 'squidward'
  | 'gary'
  | 'plankton'
  | 'sandy'
  | 'puff'
  | 'larry'
  | 'sahur'
  | 'mike'
  | 'sulley'
  | 'elizabeth'
  | 'light-dragon'
  | 'colgera';

// How a player appears: the look they wear and the colour they wear it in, which is the one they
// go by (the standard body is drawn in it) unless it's one of those the look comes in.
// What's made out in their name (a kart they drop) keeps it as it was then.
export interface Appearance {
  avatar: AvatarId;
  color: string;
}

// What shots at a walker test against (sim/combat.ts): a vertical capsule from the feet up to `top`
// metres, `radius` round its axis, whose top `head` metres count as the head. Sized to the drawn
// body, with the radius a little wider than it so a shot that grazes the silhouette still lands.
// What of a walker the structures stop is no bigger than this (buildOf).
// Another class has its own hit shape; its rows describe it here for the Python bots, which aim with
// these.
export interface Hitbox {
  top: number;
  radius: number;
  head: number;
}

// Where a look comes from, which the commands menu groups skins by.
export type Family = 'standard' | 'mario' | 'spongebob' | 'dragon' | 'other';

interface Look {
  id: AvatarId;
  family: Family;
  blurb: string; // one plain line for the commands menu
  command: string | null; // the chat command that switches a person to it (the menu lists it); null: bots only
  hidden?: boolean; // the menu leaves its command out: a look you have to know about
  // The colours it comes in, by name, its own first: whoever wears it has one of them as theirs
  // (`colourOf`), and each but its own has a command, "<colour>-<command>".
  colours?: Readonly<Record<string, string>>;
  // Metres from the feet to its eyes: where its wearer looks from, and where their shots leave. The
  // body everyone moves with has its eyes at EYE_HEIGHT, and `pos` stays that point.
  eye: number;
  hitbox: Hitbox;
  item: ItemId | null; // held for good while it's worn, in place of anything else (a dragon's breath)
  regen: boolean; // hearts back steadily at REGEN_RATE (health.ts)
  life?: LifeSpec; // a life of its own, in place of its class's (classes.ts `lifeOf`)
}

// What a look on foot moves with (walker.ts): its walk, m/s, and its jump power, 1 being a jump
// that rises JUMP_RISE and the rise going with the power. It climbs ladders at CLIMB_SHARE of its walk.
interface Moves {
  walk: number;
  jump: number;
  leap?: Leap;
  pound?: Pound;
  chain?: Chain;
  crouch?: Crouch;
  strike?: Strike;
  float?: Float;
  tongue?: Tongue;
  saddle?: Saddle;
}

// A strike: what the strike action is, for a look that carries something to hit with in its free
// hand (walker.ts, the Room). It's swung whatever else the body is doing, a weapon in its other
// hand or none, and lands once, `windup` after the press, on everyone in front of the body.
export interface Strike {
  damage: number; // hearts it takes off everyone it lands on
  reach: number; // metres from the middle of the body it lands within
  arc: number; // radians either side of the way the body faces it sweeps
  windup: number; // seconds from the press to the blow
  recover: number; // seconds from the blow until it can be swung again
  // The throw it gives a walker it lands on (walker.ts `throwWalker`): away from the body at
  // `speed` m/s and up at `lift`, with `grip` m/s² of the keys left to them until they land.
  knock: { speed: number; lift: number; grip: number };
}

// A tongue: what the tongue action is, for a look with one to stick out (walker.ts). It shoots out
// of the mouth the way the look goes whatever else the body is doing, and comes back, with the
// nearest body on foot its tip touches, who is swallowed and laid in an egg (eating.ts).
export interface Tongue {
  mouth: number; // metres under the eyes its mouth is
  lips: number; // metres out of there, the way the look goes, its lips are
  reach: number; // metres past the lips its tip gets
  radius: number; // metres round its tip it catches within
  out: number; // seconds from the press to its full length
  back: number; // seconds from there until it's in again, and can be stuck out again
  swallow: number; // seconds from catching someone until they're laid
}

// A saddle: a look with one is ridden by whoever on foot comes down on its back (mounts.ts), who
// sits there and moves it as their own body until either of them gets the other off.
export interface Saddle {
  walk: number; // m/s it walks ridden, in its own walk's place
  up: number; // metres over its feet its rider sits
  back: number; // metres behind its middle
  reach: number; // metres across the floor from there that feet coming down land on it
}

// A float: what holding the float action coming down is, for a look that has one (walker.ts). Its
// fall is held to a speed of its own, a slow sink (Peach's) or a climb (Yoshi's flutter), for as
// long as the action is held and it has float left: it has `seconds` of it between one landing and
// the next, counted from when its fall has come round to that speed. A long jump and a ground pound
// don't float.
export interface Float {
  seconds: number;
  speed: number; // m/s it's held to: sinking under 0, climbing over it
  pull?: number; // m/s² its fall is turned toward that at, at the least: at once unless given
  brake?: number; // m/s² more for each m/s its fall is off that speed, where that's more than the pull
}

// A crouch: what holding the crouch action on the ground is, for a look that has one (walker.ts).
// It crawls, and a jump out of it is a backflip, higher than its jump, or crawling, its long jump.
export interface Crouch {
  crawl: number; // the share of its walk it crawls at
  flip: number; // how many times its jump's height the backflip, a jump out of it held still, rises
}

// A long jump: what a jump taken at a run is, for a look that has one (walker.ts). It goes low and
// far, and floats: half the rise comes from gravity pulling on it less until it lands.
export interface Leap {
  rise: number; // the share of its jump's height it rises
  speed: number; // the share of its run it flies at
  float: number; // the share of gravity that pulls on it in the air
  grip: number; // m/s² the keys have on its flight
}

// A chain of jumps, for a look that has one (walker.ts): a jump taken within `gap` seconds of
// landing the last is the next of the chain, rising `rise` times as high as the one before, up to
// `jumps` of them; the jump after the last, or after a longer wait on the ground, is the first again.
export interface Chain {
  jumps: number;
  gap: number;
  rise: number;
}

// A ground pound: what the pound action does in the air, for a look that has one (walker.ts). The
// body stops where it is and turns over, drops straight down, and hurts everyone else on foot near
// where it lands, knocking them back off their feet (the Room), its own feet planted a moment after. The keys and a jetpack do nothing
// from its start until it's back on its feet.
export interface Pound {
  damage: number; // hearts it takes off everyone it lands near, from a short drop (`poundPower`)
  reach: number; // metres across the floor from where it lands that it hurts, from a short drop
  twirl: number; // seconds it hangs turning over before it drops
  speed: number; // m/s it starts down at, gravity adding to it as to any fall
  recover: number; // seconds its feet stay planted once it's down
  // The throw it gives everyone it hurts (walker.ts `throwWalker`): away from where it landed at
  // `speed` m/s and up at `lift`, with `grip` m/s² of the keys left to them until they land.
  knock: { speed: number; lift: number; grip: number };
}

// A look is of a class (classes.ts), and brings what its class's sim needs of it: a walker how it
// moves, a dragon its body.
export type AvatarSpec = (Look & { class: 'walker' } & Moves) | (Look & { class: 'asian-dragon'; dragon: DragonShape });

// How many times its model's size each dragon is (sim/dragon.ts DragonShape.size).
const LIGHT_DRAGON_SIZE = 1.15;
const COLGERA_SIZE = 1.15;

// The moves Super Mario 64's Mario has, which every look of his family starts from: a row spreads
// these, sets its own over them (Wario's and Waluigi's heavier pound) and adds what is its alone (Peach's float).
const SM64_MOVES = {
  leap: { rise: 0.5, speed: 1.25, float: 0.5, grip: 6 }, // at twice its walk, a quarter over its run, and half its jump's height
  // The twirl as long as its clip (Jointed.ts); the knock a hop back, a third of a second off the ground.
  pound: { damage: 1.5, reach: 3, twirl: 1 / 3, speed: 20, recover: 0.35, knock: { speed: 4, lift: 3, grip: 6 } },
  chain: { jumps: 3, gap: 0.3, rise: 1.2 }, // a jump, a double and a triple
  crouch: { crawl: 0.3, flip: 1.5 },
} satisfies Partial<Moves>;

// The colours Yoshi comes in, Mario Kart 8's nine, each the colour of the spots on its egg there
// (scripts/kart-model.py prints them), but his own green, the lime that game paints his kart.
const YOSHI_COLOURS = {
  green: '#8ca800',
  red: '#ff1000',
  blue: '#4432a2',
  'light-blue': '#55c0ff',
  yellow: '#ffc406',
  pink: '#ff518a',
  black: '#303130',
  white: '#bac4c4',
  orange: '#ff6a00',
};

// Wario's and Waluigi's pound: heavier than the brothers', it lands harder and wider.
const HEAVY_POUND: Pound = { ...SM64_MOVES.pound, damage: 2.5, reach: 4 };

const STANDARD = {
  id: 'standard',
  family: 'standard',
  class: 'walker',
  item: null,
  regen: false,
  blurb: 'back to your normal self.',
  command: 'standard',
  eye: EYE_HEIGHT,
  hitbox: { top: 2.0, radius: 0.55, head: 0.5 },
  walk: 8,
  jump: 1,
} satisfies AvatarSpec;

const LOOKS = {
  standard: STANDARD,
  ...standardMods((id, { hidden, blurb, scale }) => {
    const { top, radius, head } = STANDARD.hitbox;
    return {
      ...STANDARD,
      id,
      command: id,
      hidden,
      blurb,
      eye: STANDARD.eye * scale,
      hitbox: { top: top * scale, radius: radius * scale, head: head * scale },
    };
  }),
  mario: {
    id: 'mario',
    family: 'mario',
    class: 'walker',
    item: null,
    regen: false,
    blurb: 'become mario.',
    command: 'mario',
    eye: 1.56,
    hitbox: { top: 2.0, radius: 0.5, head: 0.85 }, // as tall as the standard body; the head, cap and all, is 0.8 m across and everything over the shoulders
    walk: 8.5,
    jump: 1.45,
    ...SM64_MOVES,
  },
  luigi: {
    id: 'luigi',
    family: 'mario',
    class: 'walker',
    item: null,
    regen: false,
    blurb: 'become luigi.',
    command: 'luigi',
    eye: 1.74,
    hitbox: { top: 2.2, radius: 0.45, head: 0.9 }, // a tenth taller than Mario, as their models stand, and narrower: a head 0.66 m across
    walk: 8.5,
    jump: 1.6,
    ...SM64_MOVES,
  },
  wario: {
    id: 'wario',
    family: 'mario',
    class: 'walker',
    item: null,
    regen: false,
    blurb: 'become wario.',
    command: 'wario',
    eye: 1.72,
    hitbox: { top: 2.2, radius: 0.7, head: 0.85 }, // as tall as Luigi and 1.26 m across the belly; the head everything over the shoulders
    walk: 6.5,
    jump: 1.3,
    ...SM64_MOVES,
    pound: HEAVY_POUND,
  },
  waluigi: {
    id: 'waluigi',
    family: 'mario',
    class: 'walker',
    item: null,
    regen: false,
    blurb: 'become waluigi.',
    command: 'waluigi',
    eye: 2.6,
    hitbox: { top: 3.1, radius: 0.45, head: 0.8 }, // half again as tall as Mario, as their models stand, on legs 1.4 m long; a body 0.46 m across under a head 0.82 m across
    walk: 8,
    jump: 1.5,
    ...SM64_MOVES,
    pound: HEAVY_POUND,
  },
  peach: {
    id: 'peach',
    family: 'mario',
    class: 'walker',
    item: null,
    regen: false,
    blurb: 'become peach.',
    command: 'peach',
    eye: 2.1,
    hitbox: { top: 2.5, radius: 0.5, head: 0.65 },
    walk: 7,
    jump: 1.3,
    ...SM64_MOVES,
    float: { seconds: 3, speed: -0.4 },
  },
  daisy: {
    id: 'daisy',
    family: 'mario',
    class: 'walker',
    item: null,
    regen: false,
    blurb: 'become daisy.',
    command: 'daisy',
    eye: 2.0,
    hitbox: { top: 2.4, radius: 0.5, head: 0.6 }, // a tenth shorter than Peach, as their models stand
    walk: 7,
    jump: 1.3,
    ...SM64_MOVES,
    float: { seconds: 3, speed: -0.4 },
  },
  yoshi: {
    id: 'yoshi',
    family: 'mario',
    class: 'walker',
    item: null,
    regen: false,
    blurb: 'become yoshi.',
    command: 'yoshi',
    eye: 1.68,
    hitbox: { top: 1.9, radius: 0.5, head: 0.75 }, // a little under Mario, as their models stand; the head everything over the shoulders
    colours: YOSHI_COLOURS,
    walk: 8,
    jump: 1.5,
    // His flutter: kicked up out of a fall, 2 m over the top of his jump held from there.
    float: { seconds: 1, speed: 2, pull: 15, brake: 8 },
    tongue: { mouth: 0.7, lips: 0.45, reach: 4.5, radius: 1, out: 0.12, back: 0.3, swallow: 0.8 },
    saddle: { walk: 10, up: 0.95, back: 0.2, reach: 2 },
  },
  spongebob: {
    id: 'spongebob',
    family: 'spongebob',
    class: 'walker',
    item: null,
    regen: false,
    blurb: 'become spongebob squarepants.',
    command: 'spongebob',
    eye: 1.48,
    hitbox: { top: 1.9, radius: 0.55, head: 0.75 }, // a 0.95 m square that is all head: the eyes are 1.5 m up
    walk: 8,
    jump: 1,
  },
  patrick: {
    id: 'patrick',
    family: 'spongebob',
    class: 'walker',
    item: null,
    regen: false,
    blurb: 'become patrick star.',
    command: 'patrick',
    eye: 2.0,
    hitbox: { top: 2.85, radius: 0.7, head: 1.0 }, // a cone that is all head: the eyes are 2 m up
    walk: 8,
    jump: 1,
  },
  krabs: {
    id: 'krabs',
    family: 'spongebob',
    class: 'walker',
    item: null,
    regen: false,
    blurb: 'become mr. krabs.',
    command: 'krabs',
    eye: 1.95, // the pupils, near the top of the eyestalks
    hitbox: { top: 2.4, radius: 0.7, head: 1.3 }, // a 1.35 m shell with the face on it, eyestalks on top: the head is everything from the mouth up
    walk: 7,
    jump: 0.9,
  },
  squidward: {
    id: 'squidward',
    family: 'spongebob',
    class: 'walker',
    item: null,
    regen: false,
    blurb: 'become squidward tentacles.',
    command: 'squidward',
    eye: 2.74,
    hitbox: { top: 3.2, radius: 0.6, head: 1.25 }, // a 0.95 m head on a 0.75 m shirt, the collar 1.95 m up: the head is everything above it
    walk: 6,
    jump: 0.8,
  },
  gary: {
    id: 'gary',
    family: 'spongebob',
    class: 'walker',
    item: null,
    regen: false,
    blurb: 'become gary the snail.',
    command: 'gary',
    eye: 0.5, // his eyes, on stalks at the front of his body
    hitbox: { top: 0.65, radius: 0.4, head: 0.2 }, // a 0.63 m snail, 0.75 m from shell to eyes, with the eyes as the head
    walk: 5,
    jump: 0.2,
    life: { hearts: 5, row: 5, sprite: 'heart' }, // half a walker's: a snail's a small target
  },
  plankton: {
    id: 'plankton',
    family: 'spongebob',
    class: 'walker',
    item: null,
    regen: false,
    blurb: 'become plankton.',
    command: 'plankton',
    eye: 0.135, // his one eye, in the middle of his face
    hitbox: { top: 0.28, radius: 0.06, head: 0.19 }, // 0.28 m to his antennae's tips, 0.07 m across: the head is everything from the mouth up
    walk: 3.5,
    jump: 1,
    life: { hearts: 3, row: 5, sprite: 'heart' }, // under a third of a walker's: he's the smallest target there is
  },
  sandy: {
    id: 'sandy',
    family: 'spongebob',
    class: 'walker',
    item: null,
    regen: false,
    blurb: 'become sandy cheeks.',
    command: 'sandy',
    eye: 2.16,
    hitbox: { top: 2.85, radius: 0.65, head: 1.2 }, // as tall as Patrick, to the flower on her helmet, which is 1.3 m across: the head is the helmet
    walk: 8,
    jump: 1.2, // a squirrel
  },
  puff: {
    id: 'puff',
    family: 'spongebob',
    class: 'walker',
    item: null,
    regen: false,
    blurb: 'become mrs. puff.',
    command: 'puff',
    eye: 1.96,
    hitbox: { top: 2.55, radius: 0.9, head: 1.0 }, // to the top of her hat; 1.55 m across the body and 2 m across the skirt: the head is everything from the mouth up
    walk: 6,
    jump: 0.8,
  },
  larry: {
    id: 'larry',
    family: 'spongebob',
    class: 'walker',
    item: null,
    regen: false,
    blurb: 'become larry the lobster.',
    command: 'larry',
    eye: 2.86,
    hitbox: { top: 2.95, radius: 0.75, head: 0.6 }, // to the top of his eyestalks, the antennae 3.65 m up; 1.6 m across the chest: the head is everything over the shoulders
    walk: 9,
    jump: 1.2,
  },
  sahur: {
    id: 'sahur',
    family: 'other',
    class: 'walker',
    item: null,
    regen: false,
    blurb: 'become tung tung tung sahur.',
    command: 'tung',
    eye: 2.67,
    hitbox: { top: 3.2, radius: 0.55, head: 0.95 }, // a 0.7 m log; the head is the face, chin up
    walk: 6,
    jump: 1,
    strike: {
      damage: 2,
      reach: 2.5,
      arc: Math.PI / 3,
      windup: 0.2,
      recover: 0.35,
      knock: { speed: 5, lift: 3, grip: 6 },
    }, // its bat
  },
  mike: {
    id: 'mike',
    family: 'other',
    class: 'walker',
    item: null,
    regen: false,
    blurb: 'become mike wazowski from monsters, inc.',
    command: 'mike',
    eye: 1.08,
    hitbox: { top: 1.4, radius: 0.5, head: 0.5 }, // a 0.9 m ball that is all head: the eye is 1.07 m up
    walk: 8,
    jump: 1,
  },
  sulley: {
    id: 'sulley',
    family: 'other',
    class: 'walker',
    item: null,
    regen: false,
    blurb: 'become sulley from monsters, inc.',
    command: 'sulley',
    eye: 2.35,
    hitbox: { top: 2.6, radius: 0.72, head: 0.75 }, // the torso is 1.25 m across; the head sits on the shoulders, chin at 1.6 m
    walk: 8,
    jump: 1.2,
  },
  elizabeth: {
    id: 'elizabeth',
    family: 'other',
    class: 'walker',
    item: null,
    regen: false,
    blurb: 'become elizabeth from gintama.',
    command: 'elizabeth',
    eye: 1.62,
    hitbox: { top: 2.0, radius: 0.75, head: 0.55 }, // the egg is 1.24 m across, flippers out past that
    walk: 8,
    jump: 1,
  },
  'light-dragon': {
    id: 'light-dragon',
    family: 'dragon',
    class: 'asian-dragon',
    item: 'firebreath',
    regen: true,
    blurb: 'become the light dragon.',
    command: 'light-dragon',
    eye: EYE_HEIGHT, // the head is `pos` itself (sim/dragon.ts)
    // The head's 2 m sphere, all of it head, at the body's size; shots test the body too.
    hitbox: { top: 3.7 * LIGHT_DRAGON_SIZE, radius: 2 * LIGHT_DRAGON_SIZE, head: 3.7 * LIGHT_DRAGON_SIZE },
    dragon: {
      size: LIGHT_DRAGON_SIZE,
      links: Array.from({ length: 20 }, () => 1.875), // 37.5 m of body behind the eyes
      headRadius: 2.5,
      bodyRadius: 1.5,
      // The chin is 1.05 m under the eyes; the body lies on its belly, its legs in the ground.
      underside: { head: 1.05, body: 1.5 },
      cruise: 12.5,
      turnRadius: 10,
      heartsEvery: 5,
      weak: [],
      rising: null,
    },
  },
  // Colgera, the Tears of the Kingdom boss: a segmented ice wyrm (scripts/colgera-model.py, which
  // prints these numbers), its three ring segments each a rigid link of the spine, the thin spine
  // between them telescoped as the game carries it.
  colgera: {
    id: 'colgera',
    family: 'dragon',
    class: 'asian-dragon',
    item: 'frostbreath',
    regen: false,
    life: { hearts: 3, row: 3, sprite: 'crystal' }, // a crystal heart per ring segment
    blurb: 'become colgera from tears of the kingdom.',
    command: 'colgera',
    eye: EYE_HEIGHT, // the head is `pos` itself (sim/dragon.ts)
    // The head's 2.25 m sphere, all of it head, at the body's size; shots test the body too.
    hitbox: { top: 4.5 * COLGERA_SIZE, radius: 2.25 * COLGERA_SIZE, head: 4.5 * COLGERA_SIZE },
    dragon: {
      size: COLGERA_SIZE,
      links: [
        0.78, 4.26, 0.82, 0.74, 0.68, 0.43, 4.45, 0.74, 0.71, 0.71, 0.71, 0.71, 0.69, 0.71, 0.52, 0.35, 4.35, 0.51,
        0.74, 0.6, 0.63, 0.73,
      ], // 25.6 m of body behind the eyes: the rig's joints, a ring segment 4.3 to 4.5 m long
      headRadius: 2.25,
      bodyRadius: 2, // the spine is 3.7 m across, the rings 6.5 m
      underside: { head: 1.35, body: 0.95 }, // the jaw under the eyes; the rings' undersides, flat things
      cruise: 12.5,
      turnRadius: 14,
      heartsEvery: 5,
      // The crystal in the hollow of each ring's underside: the rings are links 1, 6 and 16.
      weak: [
        { link: 1, below: 0.2, r: 1.6 },
        { link: 6, below: 0.2, r: 1.6 },
        { link: 16, below: 0.2, r: 1.6 },
      ],
      // It comes up through a storm: ice under the pool, and a gale that throws the bystanders.
      rising: { ice: 12, blast: { reach: 20, speed: 9, lift: 5, damage: 2, grip: 6 } },
    },
  },
} satisfies Record<AvatarId, AvatarSpec>;

export const AVATARS: Record<AvatarId, AvatarSpec> = LOOKS;

// The looks of a class: a table over them makes the compiler ask for a new look's row.
export type AvatarsOf<C extends AvatarSpec['class']> = {
  [K in AvatarId]: (typeof LOOKS)[K]['class'] extends C ? K : never;
}[AvatarId];

export const AVATAR_IDS = Object.keys(AVATARS) as AvatarId[];

export function isDragonAvatar(id: AvatarId): id is AvatarsOf<'asian-dragon'> {
  return AVATARS[id].class === 'asian-dragon';
}

export function isAvatarId(v: unknown): v is AvatarId {
  return typeof v === 'string' && Object.hasOwn(AVATARS, v);
}

// Where a player's avatar has its eyes, from `pos` (the body's eye point).
export function eyeOf(p: { pos: Vec3; avatar: AvatarId }): Vec3 {
  return { x: p.pos.x, y: p.pos.y + AVATARS[p.avatar].eye - EYE_HEIGHT, z: p.pos.z };
}

// How big an avatar is beside the standard one, by where its eyes are: Mike 0.64, SpongeBob 0.87,
// Patrick 1.18, Tung Tung Tung 1.57. The client scales what makes a wearer feel their size by it
// (how wide they see, how often and how heavily they step, how far their head bobs); the sim does
// not: how a look moves is its own numbers (walkSpeedOf, jumpVelocityOf).
export function statureOf(avatar: AvatarId): number {
  return AVATARS[avatar].eye / EYE_HEIGHT;
}

// How tall and how wide round a look on foot is to the structures (walker.ts): its own size where
// that's smaller than the standard body's, and the standard body's where it's bigger, so every look
// fits through whatever the world is built to let a player through.
export interface Build {
  height: number;
  radius: number;
}

// Metres round the smallest look: any nearer a wall and the corners of its wearer's view, 101° tall
// on Plankton, reach through it.
const LEAST_RADIUS = 0.1;

export function buildOf(avatar: AvatarId): Build {
  const { top, radius } = AVATARS[avatar].hitbox;
  return {
    height: Math.min(EYE_HEIGHT + CAPSULE_TOP, top),
    radius: Math.min(PLAYER_RADIUS, Math.max(LEAST_RADIUS, radius)),
  };
}

// How fast a look walks at full keys, m/s: its own on foot, the standard body's for any other class.
export function walkSpeedOf(avatar: AvatarId): number {
  const look = AVATARS[avatar];
  return look.class === 'walker' ? look.walk : MOVE_SPEED;
}

// How fast a look leaves the ground on a jump, m/s: what rises its jump power times JUMP_RISE.
export function jumpVelocityOf(avatar: AvatarId): number {
  const look = AVATARS[avatar];
  return Math.sqrt(2 * GRAVITY * JUMP_RISE * (look.class === 'walker' ? look.jump : 1));
}

// A look's long jump, if it has one.
export function leapOf(avatar: AvatarId): Leap | null {
  const look: AvatarSpec = AVATARS[avatar];
  return (look.class === 'walker' && look.leap) || null;
}

// A look's chain of jumps, if it has one.
export function chainOf(avatar: AvatarId): Chain | null {
  const look: AvatarSpec = AVATARS[avatar];
  return (look.class === 'walker' && look.chain) || null;
}

// A look's crouch, if it has one.
export function crouchOf(avatar: AvatarId): Crouch | null {
  const look: AvatarSpec = AVATARS[avatar];
  return (look.class === 'walker' && look.crouch) || null;
}

// A look's strike, if it has one.
export function strikeOf(avatar: AvatarId): Strike | null {
  const look: AvatarSpec = AVATARS[avatar];
  return (look.class === 'walker' && look.strike) || null;
}

// A look's tongue, if it has one.
export function tongueOf(avatar: AvatarId): Tongue | null {
  const look: AvatarSpec = AVATARS[avatar];
  return (look.class === 'walker' && look.tongue) || null;
}

// A look's saddle, if it has one.
export function saddleOf(avatar: AvatarId): Saddle | null {
  const look: AvatarSpec = AVATARS[avatar];
  return (look.class === 'walker' && look.saddle) || null;
}

// A look's float, if it has one.
export function floatOf(avatar: AvatarId): Float | null {
  const look: AvatarSpec = AVATARS[avatar];
  return (look.class === 'walker' && look.float) || null;
}

// A look's ground pound, if it has one.
export function poundOf(avatar: AvatarId): Pound | null {
  const look: AvatarSpec = AVATARS[avatar];
  return (look.class === 'walker' && look.pound) || null;
}

// A ground pound's damage and reach landing `height` metres under where it began: its own up to
// the first POUND_DAMAGE_STEP, then half a heart more for every POUND_DAMAGE_STEP metres it fell
// and a metre further for every POUND_REACH_STEP.
const POUND_DAMAGE_STEP = 5;
const POUND_REACH_STEP = 10;
export function poundPower(pound: Pound, height: number): { damage: number; reach: number } {
  const h = Math.max(0, height);
  return {
    damage: pound.damage + 0.5 * Math.floor(h / POUND_DAMAGE_STEP),
    reach: pound.reach + Math.floor(h / POUND_REACH_STEP),
  };
}

// How each move only some looks have is done, for the hint bar, and for one on a control of its
// own, that control and what it does, for the key legend. A new move on `Moves` needs its row here
// before it compiles, so no look gets one nobody is told of; null is a move left for players to
// find (a chain of jumps comes of jumping again as it lands).
interface MoveHelp {
  help: string; // as `say` reads it
  legend?: MoveControl;
}
export interface MoveControl {
  control: Control;
  does: string;
  climbing: boolean; // whether it works on a ladder, where the legend shows only those that do
}
const MOVE_HELP: Record<Exclude<keyof Moves, 'walk' | 'jump'>, MoveHelp | null> = {
  leap: { help: '{run} + {jump} to long jump' },
  pound: { help: '{pound} in the air to ground pound' },
  chain: null,
  crouch: {
    help: '{hold crouch} to crouch, and {jump} from it to backflip',
    legend: { control: 'crouch', does: 'crouch', climbing: false },
  },
  strike: {
    help: '{strike} to swing the bat',
    legend: { control: 'strike', does: 'swing the bat', climbing: true },
  },
  float: { help: '{hold float} in the air to float' },
  tongue: {
    help: '{tongue} to stick out your tongue and eat whoever it touches',
    legend: { control: 'tongue', does: 'eat', climbing: true },
  },
  saddle: null,
};

// The help of each move a look has, in the order they're listed.
function movesOf(avatar: AvatarId): MoveHelp[] {
  const look: AvatarSpec = AVATARS[avatar];
  if (look.class !== 'walker') return [];
  return (Object.keys(MOVE_HELP) as (keyof typeof MOVE_HELP)[]).flatMap((move) => {
    const help = MOVE_HELP[move];
    return look[move] && help ? [help] : [];
  });
}

// What a look can do that the rest can't, each with how it's done; none for most.
export function movesHelp(avatar: AvatarId, device: Device): string[] {
  return movesOf(avatar).map(({ help }) => say(help, device));
}

// The controls a look's own moves add to everyone's, each with what it does.
export function moveControls(avatar: AvatarId): MoveControl[] {
  return movesOf(avatar).flatMap(({ legend }) => (legend ? [legend] : []));
}

// How fast a look climbs a ladder, m/s, along the rails.
export function climbSpeedOf(avatar: AvatarId): number {
  return walkSpeedOf(avatar) * CLIMB_SHARE;
}

// The avatar a chat command word ("tung") switches a person to, if any.
export function avatarForCommand(word: string): AvatarId | null {
  return AVATAR_IDS.find((id) => AVATARS[id].command === word) ?? null;
}

// A look's own colour, of those it comes in: null for a look that comes in none.
export function ownColour(avatar: AvatarId): string | null {
  return Object.values(AVATARS[avatar].colours ?? {})[0] ?? null;
}

// The colour a look is worn in by whoever asks for the one called `name`: that one of those it
// comes in, or its own where it comes in none called that; null for a look that comes in none.
export function colourCalled(avatar: AvatarId, name: string | null | undefined): string | null {
  const colours = AVATARS[avatar].colours ?? {};
  return name && Object.hasOwn(colours, name) ? colours[name] : ownColour(avatar);
}

// The look a chat command word switches a person to, if any, and the colour the word asks for: a
// look's own command ("yoshi") its own colour, and "<colour>-<command>" ("red-yoshi") that one of
// a look that comes in colours; null for a look that comes in none, which leaves its wearer's.
export function lookForCommand(word: string): { avatar: AvatarId; color: string | null } | null {
  const look = lookCalled(word);
  return look && { avatar: look.avatar, color: colourCalled(look.avatar, look.colour) };
}

// A look and the name of the colour it's asked for in (null: its own), by its command ("yoshi",
// "red-yoshi"), as a bot's skin is asked for.
export function lookCalled(word: string): Worn | null {
  return lookIn(word, avatarForCommand);
}

// A look by its id ("yoshi", "red-yoshi"), as a bot's join names it (`lookName`); the standard body
// by one of NAMED_COLORS ("red-standard"), as a game's bots come in it.
export function lookNamed(word: string): Worn | null {
  const named = Object.keys(NAMED_COLORS).find((colour) => word === lookName('standard', colour));
  return named ? { avatar: 'standard', colour: named } : lookIn(word, (w) => (isAvatarId(w) ? w : null));
}

// "red-yoshi": a look's id, with the colour it's worn in before it where one is asked for.
export function lookName(avatar: AvatarId, colour: string | null | undefined): string {
  return colour ? `${colour}-${avatar}` : avatar;
}

export interface Worn {
  avatar: AvatarId;
  colour: string | null; // the name of one of the colours it comes in; the standard body's, of one of NAMED_COLORS
}

// The look `base` names a word as, or as "<colour>-<word>" one of the colours it comes in.
function lookIn(word: string, base: (word: string) => AvatarId | null): Worn | null {
  const avatar = base(word);
  if (avatar) return { avatar, colour: null };
  for (const id of AVATAR_IDS) {
    for (const colour of Object.keys(AVATARS[id].colours ?? {}))
      if (word.startsWith(`${colour}-`) && base(word.slice(colour.length + 1)) === id) return { avatar: id, colour };
  }
  return null;
}

// The look someone is in, and the colour it's in by name: the standard body's, where it's one of
// NAMED_COLORS.
export function wornBy(who: Appearance): Worn {
  return { avatar: who.avatar, colour: who.avatar === 'standard' ? colorName(who.color) : colourOf(who) };
}

// The name of the colour someone's look is drawn in, where it's another of those the look comes in
// than its own. Null in its own, and for a look that comes in none.
export function colourOf(who: Appearance): string | null {
  const colours = AVATARS[who.avatar].colours ?? {};
  return Object.keys(colours).find((name, i) => i > 0 && colours[name] === who.color) ?? null;
}
