// Floating info cubes. Simulated on the server only; clients interpolate the broadcast positions.
// They wander a ring round the middle of the world, out on the open floor between the buildings, so
// the middle stays clear: each new target a short way round the ring from where the cube is, with
// floor all the way there, and away from the other cubes' targets. To bodies on foot a cube is a
// solid box (collision.ts), which never moves into one: it holds still, bob, wander and turn, while
// anyone touches it.
import { buildOf } from './avatars';
import { CUBE_BASE_Y, CUBE_FLOAT_AMPLITUDE, CUBE_SIZE, EYE_HEIGHT } from './constants';
import { HOME_GROUND } from './outline';
import { nextPointInRegion, randomPointInRegion, type Region } from './regions';
import type { Rng } from './rng';
import type { CubeState, PlayerState, Vec3 } from './types';

const AREA: Region = { kind: 'ring', x: 0, z: 0, inner: 34, r: 70, y: 0 };
const EDGE = 8; // metres a cube keeps inside the floor's edge
const MIN_TARGET_TRAVEL = 15;
const MIN_TARGET_SPACING = 12;
const TOUCH = 0.05; // metres between a cube and a body within which it holds still for them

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

// `bodies` are those the cubes meet (player.ts `meetsCubes`).
export function stepCubes(cubes: CubeState[], dt: number, rng: Rng, bodies: readonly PlayerState[]): void {
  for (const c of cubes) {
    const time = c.time + dt;
    const dx = c.target.x - c.pos.x;
    const dz = c.target.z - c.pos.z;
    const dist = Math.hypot(dx, dz);
    const arrived = dist < 0.5;
    const along = arrived ? 0 : (c.wanderSpeed * Math.min(dist / 5, 1) * dt) / dist;
    const pos = {
      x: c.pos.x + dx * along,
      y: CUBE_BASE_Y + Math.sin(time * c.floatFrequency) * CUBE_FLOAT_AMPLITUDE,
      z: c.pos.z + dz * along,
    };
    const ry = c.rot.y + c.rotationSpeed * dt;
    if (bodies.some((p) => touching(pos, ry, p))) continue;
    c.time = time;
    c.pos = pos;
    c.rot = { x: Math.sin(time * 0.5) * 0.1, y: ry };
    if (arrived) c.target = pickTarget(c, cubes, rng);
  }
}

// Whether a cube at `pos` turned `ry` would be within TOUCH of `p`'s body as structures meet it.
function touching(pos: Vec3, ry: number, p: PlayerState): boolean {
  const half = CUBE_SIZE / 2;
  const feet = p.pos.y - EYE_HEIGHT;
  const { height, radius } = buildOf(p.avatar);
  if (feet > pos.y + half + TOUCH || feet + height < pos.y - half - TOUCH) return false;
  const dx = p.pos.x - pos.x;
  const dz = p.pos.z - pos.z;
  const lx = dx * Math.cos(ry) - dz * Math.sin(ry);
  const lz = dx * Math.sin(ry) + dz * Math.cos(ry);
  const ex = Math.max(0, Math.abs(lx) - half);
  const ez = Math.max(0, Math.abs(lz) - half);
  return Math.hypot(ex, ez) < radius + TOUCH;
}

// Somewhere in the area for the cube to head for (or, with no cube, to start one at), spacing from
// the other cubes' targets given up after enough tries. With nothing found it stays put and tries
// again next tick, so it can never stall.
function pickTarget(c: CubeState | null, cubes: CubeState[], rng: Rng): Spot {
  const from = c?.pos;
  for (let i = 0; i < 80; i++) {
    const p = from ? nextPointInRegion(AREA, 0, from, rng) : randomPointInRegion(AREA, 0, rng);
    if (from && Math.hypot(p.x - from.x, p.z - from.z) < MIN_TARGET_TRAVEL) continue;
    if (!onFloor(from ?? p, p)) continue;
    if (i < 40 && cubes.some((o) => o !== c && Math.hypot(p.x - o.target.x, p.z - o.target.z) < MIN_TARGET_SPACING))
      continue;
    return { x: p.x, z: p.z };
  }
  const stay = from ?? AREA;
  return { x: stay.x, z: stay.z };
}

function onFloor(a: Spot, b: Spot): boolean {
  const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 2));
  for (let i = 0; i <= steps; i++)
    if (HOME_GROUND.edge(a.x + ((b.x - a.x) * i) / steps, a.z + ((b.z - a.z) * i) / steps) > -EDGE) return false;
  return true;
}
