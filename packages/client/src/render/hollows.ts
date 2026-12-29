// What's dug out of the ground (the shared package's sim/ground.ts, `Hollow`) left out of whatever
// flat surface is drawn over it.
import type { Hollow } from '@world/shared';

type Spot = readonly [x: number, z: number];
export type Flat = readonly Spot[]; // a convex piece of a level surface

// The part of a piece to one side of the line from a to b: its left (`side` 1, inside a hollow
// whose edge that is) or its right (-1).
function beside(piece: Flat, a: Spot, b: Spot, side: 1 | -1): Flat {
  const off = ([x, z]: Spot) => side * ((b[0] - a[0]) * (z - a[1]) - (b[1] - a[1]) * (x - a[0]));
  const kept: Spot[] = [];
  piece.forEach((p, k) => {
    const q = piece[(k + 1) % piece.length];
    const [from, to] = [off(p), off(q)];
    if (from >= 0) kept.push(p);
    if (from >= 0 !== to >= 0) {
      const t = from / (from - to);
      kept.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
    }
  });
  return kept.length >= 3 ? kept : [];
}

// A piece as what's left of it round the hollows, in convex pieces.
export function dugOut(piece: Flat, hollows: readonly Hollow[]): Flat[] {
  let left = [piece];
  for (const { corners } of hollows)
    left = left.flatMap((whole) => {
      const round: Flat[] = [];
      let rest = whole;
      corners.forEach((a, k) => {
        const b = corners[(k + 1) % corners.length];
        const past = beside(rest, a, b, -1);
        if (past.length > 0) round.push(past);
        rest = beside(rest, a, b, 1);
      });
      return rest.length > 0 ? round : [whole];
    });
  return left;
}
