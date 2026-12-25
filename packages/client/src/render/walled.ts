// Whether what a jet sprays has run into something solid, a shut door among them (WORLD_STRUCTURES).
import { Vector3, type Matrix } from '@babylonjs/core';
import { WORLD_STRUCTURES } from '@world/shared';

const BACK = 1; // metres behind the nozzle it's traced from, since a nozzle can poke through a wall

const from = new Vector3();

// `nozzle` is the world matrix of the jet's parent, `at` a spot in the world.
export function walled(nozzle: Matrix, at: Vector3): boolean {
  Vector3.TransformCoordinatesFromFloatsToRef(0, 0, -BACK, nozzle, from);
  return !WORLD_STRUCTURES.clear(from, at);
}
