// What each toy (the shared sim/toys.ts) is to the client: what its prompt says a click does, the
// sound it makes set off, heard from where it stands, and what it shows there.
import { Vector3 } from '@babylonjs/core';
import { PINEAPPLE_HORN_MOUTH, type ToyId } from '@world/shared';
import type { SoundId } from '../audio/Sfx';
import { bubbles } from '../render/Bubbles';
import type { Engine } from '../render/Engine';

interface ToyPlay {
  click: string; // after "click to"
  sound: SoundId;
  show(engine: Engine): void;
}

// Metres from a toy within which what it shows is drawn: small things, seen only from close by, and
// nearer than an interior is always there from (NEAR), so never drawn into a room that isn't.
export const TOY_SHOWN = 20;

const HORN_BLOWS = 1.8; // seconds the foghorn's recording sounds at full

const vector = (v: { x: number; y: number; z: number }) => new Vector3(v.x, v.y, v.z);

export const TOY_PLAYS: Record<ToyId, ToyPlay> = {
  foghorn: {
    click: 'sound the horn',
    sound: 'boat-horn',
    show: (engine) => {
      const { at, way, across } = PINEAPPLE_HORN_MOUTH;
      bubbles(engine, vector(at), vector(way), across, HORN_BLOWS);
    },
  },
};
