// Where a sound is: the world's space as Web Audio takes it, and how loud a sound is from afar.
import type { Vec3 } from '@world/shared';

// Web Audio is right-handed and the world is left-handed (Babylon's default), so z flips on the way
// in; without it left and right would swap.
export function audioSpace(p: Vec3): [number, number, number] {
  return [p.x, p.y, -p.z];
}

// The share of a sound's volume left `d` metres away: nearly all of it close by, half at `half`,
// then falling with the square of the distance (a quarter as loud at twice as far), so a fight
// nearby is loud and one across the map is faint; and with a `reach`, tapering to nothing there.
export function falloff(d: number, spec: { half: number; reach?: number }): number {
  const taper = spec.reach === undefined ? 1 : Math.max(0, 1 - d / spec.reach);
  return taper / (1 + (d / spec.half) ** 2);
}

export function distance(a: Vec3, b: Vec3): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

export function place(panner: PannerNode, at: Vec3, t: number): void {
  const [x, y, z] = audioSpace(at);
  panner.positionX.setValueAtTime(x, t);
  panner.positionY.setValueAtTime(y, t);
  panner.positionZ.setValueAtTime(z, t);
}

export function glide(panner: PannerNode, to: Vec3, t: number): void {
  const [x, y, z] = audioSpace(to);
  panner.positionX.linearRampToValueAtTime(x, t);
  panner.positionY.linearRampToValueAtTime(y, t);
  panner.positionZ.linearRampToValueAtTime(z, t);
}
