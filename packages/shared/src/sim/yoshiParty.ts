// "/yoshi-party": dumb bots in YOSHI_PARTY_SIZE of the colours Yoshi comes in, picked at random,
// stood evenly round whoever asked on a circle YOSHI_PARTY_RADIUS out.
import { AVATARS } from './avatars';
import type { Vec3 } from './types';

export const YOSHI_PARTY_SIZE = 5;
export const YOSHI_PARTY_RADIUS = 15; // metres

export interface PartyGuest {
  colour: string; // the name of one of Yoshi's colours
  spawn: Vec3; // feet
}

// The guests round `feet`, each a different colour.
export function yoshiParty(feet: Vec3, rng: () => number): PartyGuest[] {
  const colours = Object.keys(AVATARS.yoshi.colours ?? {});
  const count = Math.min(YOSHI_PARTY_SIZE, colours.length);
  const turn = rng() * 2 * Math.PI;
  return Array.from({ length: count }, (_, i) => {
    const [colour] = colours.splice(Math.floor(rng() * colours.length), 1);
    const a = turn + (i / count) * 2 * Math.PI;
    const spawn = {
      x: feet.x + YOSHI_PARTY_RADIUS * Math.sin(a),
      y: feet.y,
      z: feet.z + YOSHI_PARTY_RADIUS * Math.cos(a),
    };
    return { colour, spawn };
  });
}
