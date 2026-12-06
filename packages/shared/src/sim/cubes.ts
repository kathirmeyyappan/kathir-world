// Floating info cubes. Simulated on the server only; clients interpolate the broadcast positions.
// They wander a ring round the middle of the world, out on the open floor between the buildings, so
// the middle stays clear: each new target a short way round the ring from where the cube is, with
// floor and nothing standing all the way there, and away from the other cubes' targets.
import { CUBE_BASE_Y, CUBE_FLOAT_AMPLITUDE, CUBE_SIZE } from './constants';
import { HOME_GROUND } from './outline';
import { nextPointInRegion, randomPointInRegion, type Region } from './regions';
import type { Rng } from './rng';
import type { CubeState } from './types';
import { WORLD_STRUCTURES } from './world';

const AREA: Region = { kind: 'ring', x: 0, z: 0, inner: 34, r: 70, y: 0 };
const EDGE = 8; // metres a cube keeps inside the floor's edge
// The space a cube sweeps as it bobs, tilts and turns: its half-diagonal round, and a bit over its
// size above and below its bob.
const REACH = CUBE_SIZE * Math.SQRT1_2;
const LOW = CUBE_BASE_Y - CUBE_FLOAT_AMPLITUDE - CUBE_SIZE * 0.6;
const TALL = 2 * (CUBE_FLOAT_AMPLITUDE + CUBE_SIZE * 0.6);
const MIN_TARGET_TRAVEL = 15;
const MIN_TARGET_SPACING = 12;

type Spot = { x: number; z: number };

export function createCubes(ids: string[], rng: Rng): CubeState[] {
  const cubes: CubeState[] = [];
  for (const id of ids) {
    const p = pickTarget(null, cubes, rng);
    cubes.push({
      id,
      pos: { x: p.x, y: CUBE_BASE_Y, z: p.z },
      rot: { x: 0, y: rng() * Math.PI * 2 },
      target: p,
      time: rng() * Math.PI * 2,
      wanderSpeed: 0.3 + rng() * 0.5,
      floatFrequency: 1.2 + rng() * 0.6,
      rotationSpeed: 0.2 + rng() * 0.3,
    });
  }
  for (const c of cubes) c.target = pickTarget(c, cubes, rng);
  return cubes;
}

export function stepCubes(cubes: CubeState[], dt: number, rng: Rng): void {
  for (const c of cubes) {
    c.time += dt;
    c.pos.y = CUBE_BASE_Y + Math.sin(c.time * c.floatFrequency) * CUBE_FLOAT_AMPLITUDE;
    c.rot.y += c.rotationSpeed * dt;
    c.rot.x = Math.sin(c.time * 0.5) * 0.1;

    const dx = c.target.x - c.pos.x;
    const dz = c.target.z - c.pos.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.5) {
      c.target = pickTarget(c, cubes, rng);
    } else {
      const speed = c.wanderSpeed * Math.min(dist / 5, 1);
      c.pos.x += (dx / dist) * speed * dt;
      c.pos.z += (dz / dist) * speed * dt;
    }
  }
}

// Somewhere in the area for the cube to head for (or, with no cube, to start one at), spacing from
// the other cubes' targets given up after enough tries. With nothing found it stays put and tries
// again next tick, so it can never stall.
function pickTarget(c: CubeState | null, cubes: CubeState[], rng: Rng): Spot {
  const from = c?.pos;
  for (let i = 0; i < 80; i++) {
    const p = from ? nextPointInRegion(AREA, 0, from, rng) : randomPointInRegion(AREA, 0, rng);
    if (from && Math.hypot(p.x - from.x, p.z - from.z) < MIN_TARGET_TRAVEL) continue;
    if (!clear(from ?? p, p)) continue;
    if (i < 40 && cubes.some((o) => o !== c && Math.hypot(p.x - o.target.x, p.z - o.target.z) < MIN_TARGET_SPACING))
      continue;
    return { x: p.x, z: p.z };
  }
  const stay = from ?? AREA;
  return { x: stay.x, z: stay.z };
}

function clear(a: Spot, b: Spot): boolean {
  const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z)));
  for (let i = 0; i <= steps; i++) {
    const x = a.x + ((b.x - a.x) * i) / steps;
    const z = a.z + ((b.z - a.z) * i) / steps;
    if (HOME_GROUND.edge(x, z) > -EDGE || !WORLD_STRUCTURES.fits(x, z, LOW, TALL, REACH)) return false;
  }
  return true;
}
