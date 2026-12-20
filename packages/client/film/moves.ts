import type { Vec3 } from '@world/shared';
import type { Mark } from '../src/film/Director';
import { ahead } from './take';
import type { Move } from './timeline';

type Curve = number | [number, number] | ((u: number) => number);
type Lens = { fov?: Curve; sight?: number };
const value = (v: Curve, u: number) =>
  typeof v === 'function' ? v(u) : typeof v === 'number' ? v : v[0] + (v[1] - v[0]) * u;
const lens = ({ fov, sight }: Lens, u: number) => ({ fov: fov === undefined ? undefined : value(fov, u), sight });

export const smooth = (u: number) => u * u * (3 - 2 * u);

export function track({
  follow,
  facing,
  at,
  back,
  right = 0,
  up = 0,
  ...options
}: Lens & {
  follow: string;
  facing?: number;
  at?: Mark;
  back: Curve;
  right?: Curve;
  up?: Curve;
}): Move {
  return (u) => ({
    follow,
    facing,
    at,
    back: value(back, u),
    right: value(right, u),
    up: value(up, u),
    ...lens(options, u),
  });
}

export function orbit({
  centre,
  yaw,
  radius,
  up = 0,
  at = centre,
  ...options
}: Lens & {
  centre: Vec3;
  yaw: Curve;
  radius: Curve;
  up?: Curve;
  at?: Mark;
}): Move {
  return (u) => ({
    from: ahead({ ...centre, y: centre.y + value(up, u) }, value(yaw, u), value(radius, u)),
    at,
    ...lens(options, u),
  });
}

export function dolly({ from, to, at, ...options }: Lens & { from: Vec3; to: Vec3; at: Mark }): Move {
  return (u) => ({
    from: { x: from.x + (to.x - from.x) * u, y: from.y + (to.y - from.y) * u, z: from.z + (to.z - from.z) * u },
    at,
    ...lens(options, u),
  });
}

export function crane({ from, rise, ...options }: Lens & { from: Vec3; rise: number; at: Mark }): Move {
  return dolly({ from, to: { ...from, y: from.y + rise }, ...options });
}

export function whipPan({
  from,
  yaw,
  pitch = 0,
  ...options
}: Lens & { from: Vec3; yaw: [number, number]; pitch?: number }): Move {
  return (u) => ({
    from,
    at: ahead({ ...from, y: from.y - Math.tan(pitch) }, value(yaw, smooth(u)), 1),
    ...lens(options, u),
  });
}

// Each row is a frame number followed by the camera parameters at that frame.
export function spline(path: number[][], n: number) {
  if (path.length < 2) throw new Error('A spline needs at least two keyframes');
  n = Math.max(path[0][0], Math.min(n, path[path.length - 1][0]));
  let i = 0;
  while (i < path.length - 2 && path[i + 1][0] < n) i++;
  const a = path[Math.max(0, i - 1)],
    b = path[i],
    c = path[i + 1],
    d = path[Math.min(path.length - 1, i + 2)];
  const span = c[0] - b[0],
    u = (n - b[0]) / span;
  return b
    .map(
      (v, j) =>
        v +
        (c[j] - v) * u * u * (3 - 2 * u) +
        span * u * (1 - u) * (((1 - u) * (c[j] - a[j])) / (c[0] - a[0]) - (u * (d[j] - v)) / (d[0] - b[0])),
    )
    .slice(1);
}
