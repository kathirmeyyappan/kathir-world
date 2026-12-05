// "/yoshi-party": dumb bots in YOSHI_PARTY_SIZE (or --count) of the colours Yoshi comes in, picked at random,
// stood evenly round whoever asked on a circle YOSHI_PARTY_RADIUS out, each as far toward its place on
// it as it could walk there from them.
import { AVATARS } from './avatars';
import type { Structures } from './collision';
import type { Vec3 } from './types';
import { walkToward } from './walker';

export const YOSHI_PARTY_SIZE = 5;
export const YOSHI_PARTY_RADIUS = 10; // metres
export const YOSHI_COLOUR_COUNT = Object.keys(AVATARS.yoshi.colours ?? {}).length;

export interface PartyGuest {
  colour: string; // the name of one of Yoshi's colours
  spawn: Vec3; // feet
}

// `count` guests round `feet`, each a different colour.
export function yoshiParty(feet: Vec3, count: number, rng: () => number, structures: Structures): PartyGuest[] {
  const colours = Object.keys(AVATARS.yoshi.colours ?? {});
  const turn = rng() * 2 * Math.PI;
  return Array.from({ length: count }, (_, i) => {
    const [colour] = colours.splice(Math.floor(rng() * colours.length), 1);
    const a = turn + (i / count) * 2 * Math.PI;
    const x = feet.x + YOSHI_PARTY_RADIUS * Math.sin(a);
    const z = feet.z + YOSHI_PARTY_RADIUS * Math.cos(a);
    return { colour, spawn: walkToward(feet, x, z, structures) };
  });
}
