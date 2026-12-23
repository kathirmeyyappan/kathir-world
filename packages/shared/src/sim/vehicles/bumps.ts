// Karts meeting karts: each is two circles, at its nose and its tail, as it meets walls (chassis.ts).
// Two that overlap are parted, the lighter the more, and where they were closing, sent apart by
// their weights. The Room bumps its karts once a tick, and every client bumps the karts it predicts
// the same way, so a bump is seen where the two meet on its screen.
import { bodyOf, noseOf } from './chassis';
import type { KartState } from './kart';
import { KARTS } from './karts';

const BUMP = 0.3; // of the speed two karts closed at that they part at

// Two karts that bumped, and how fast they were closing on each other, square to where they touched.
export interface Bump<K extends KartState> {
  a: K;
  b: K;
  closing: number;
}

// Every pair of `karts` bumped, in order, and those that were closing as they met.
export function bumpKarts<K extends KartState>(karts: readonly K[]): Bump<K>[] {
  const bumps: Bump<K>[] = [];
  for (let i = 0; i < karts.length; i++)
    for (let j = i + 1; j < karts.length; j++) {
      const closing = bump(karts[i], karts[j]);
      if (closing > 0) bumps.push({ a: karts[i], b: karts[j], closing });
    }
  return bumps;
}

// Parts `a` and `b` where they overlap and sends them apart where they were closing; returns how
// fast that was, 0 where they didn't meet or weren't closing.
function bump(a: KartState, b: KartState): number {
  const sa = KARTS[a.kart];
  const sb = KARTS[b.kart];
  const ba = bodyOf(a);
  const bb = bodyOf(b);
  if (Math.abs(a.pos.y - b.pos.y) > Math.max(ba.height, bb.height)) return 0;
  if (Math.hypot(a.pos.x - b.pos.x, a.pos.z - b.pos.z) > (ba.length + bb.length) / 2) return 0;
  let best: { n: { x: number; z: number }; overlap: number } | null = null;
  for (const ca of circles(a))
    for (const cb of circles(b)) {
      const dx = cb.x - ca.x;
      const dz = cb.z - ca.z;
      const dist = Math.hypot(dx, dz);
      const overlap = ca.r + cb.r - dist;
      if (overlap > 0 && (!best || overlap > best.overlap))
        best = { n: dist > 1e-6 ? { x: dx / dist, z: dz / dist } : { x: 1, z: 0 }, overlap };
    }
  if (!best) return 0;
  const { n, overlap } = best;
  const share = sb.weight / (sa.weight + sb.weight); // of the parting that's a's
  a.pos.x -= n.x * overlap * share;
  a.pos.z -= n.z * overlap * share;
  b.pos.x += n.x * overlap * (1 - share);
  b.pos.z += n.z * overlap * (1 - share);
  const closing = (a.vel.x - b.vel.x) * n.x + (a.vel.z - b.vel.z) * n.z;
  if (closing <= 0) return 0;
  const j = ((1 + BUMP) * closing) / (1 / sa.weight + 1 / sb.weight);
  a.vel.x -= (n.x * j) / sa.weight;
  a.vel.z -= (n.z * j) / sa.weight;
  b.vel.x += (n.x * j) / sb.weight;
  b.vel.z += (n.z * j) / sb.weight;
  return closing;
}

function circles(k: KartState): { x: number; z: number; r: number }[] {
  const { width, length } = bodyOf(k);
  const f = noseOf(k.yaw);
  const half = (length - width) / 2;
  return [1, -1].map((s) => ({ x: k.pos.x + f.x * half * s, z: k.pos.z + f.z * half * s, r: width / 2 }));
}
