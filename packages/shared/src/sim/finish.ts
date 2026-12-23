// The sheet standing across the end of a track (tracks.ts `Track.finish`): seen through, driven or
// flown through, and passing it is finishing, on the road or off it. The Room asks it who has
// (modes/racing/referee.ts) and the client draws it (render/FinishLine.ts).
import { ROAD_WIDTH } from './outline';
import { follows, shareNearest, spotAt, type Track } from './tracks';
import type { Vec3 } from './types';

// Metres it reaches at most: out either side of the road's middle, and under and over its top
// there, so a kart thrown wide or falling off the road beside it still goes through it.
const SHEET = { wide: 25, under: 12, over: 18 };
const GAP = 3; // metres it stops short of the side of any other part of the track
const BELOW = 2; // metres a road's deck takes under its top
const ABOVE = 3; // metres a kart and its driver take over it
const STEP = 1; // metres between looks along it for another part of the track

export interface Finish {
  middle: Vec3; // of the road, on its top
  yaw: number; // the way the track runs there
  left: number; // metres right of the middle it reaches to, so less than 0
  right: number;
  low: number; // and the heights of its foot and its top
  high: number;
}

const stood = new WeakMap<Track, Finish>();

// The sheet across `track`'s finish, worked out once: as far as SHEET says, or short of any other
// part of the track it would cross (a deck over the finish, a road under it, a bend that comes
// back across the line), so nobody goes through it before they finish. A road at `y` takes the
// sheet's plane from BELOW under it to ABOVE over it.
export function finishOf(track: Track): Finish {
  const known = stood.get(track);
  if (known) return known;
  const { x, y, z, yaw } = spotAt(track, track.finish);
  const [rx, rz] = [Math.cos(yaw), -Math.sin(yaw)];
  const spots = track.spots;
  // The height of each part of the track whose road comes within GAP of `out` along the line.
  const crossing = function* (out: number) {
    const [px, pz] = [x + rx * out, z + rz * out];
    for (let i = 0; i + 1 < spots.length; i++) {
      if (!follows(track, i)) continue;
      const [a, b] = [spots[i], spots[i + 1]];
      const k = shareNearest(a, b, px, pz);
      const d = Math.hypot(px - (a.x + (b.x - a.x) * k), pz - (a.z + (b.z - a.z) * k));
      if (d < ROAD_WIDTH / 2 + GAP) yield a.y + (b.y - a.y) * k;
    }
  };
  const clear = ROAD_WIDTH / 2 + 2 * GAP;
  let [low, high] = [y - SHEET.under, y + SHEET.over];
  for (let out = -clear; out <= clear; out += STEP) {
    for (const other of crossing(out)) {
      if (other - BELOW >= y + ABOVE) high = Math.min(high, other - BELOW);
      else if (other + ABOVE <= y - BELOW) low = Math.max(low, other + ABOVE);
    }
  }
  const reach = (side: number) => {
    for (let out = clear; out <= SHEET.wide; out += STEP) {
      for (const other of crossing(side * out)) if (other - BELOW < high && other + ABOVE > low) return out - STEP;
    }
    return SHEET.wide;
  };
  const finish = { middle: { x, y, z }, yaw, left: -reach(-1), right: reach(1), low, high };
  stood.set(track, finish);
  return finish;
}

// Whether a body that went from `from` to `to` went through the sheet, the way the track runs.
export function passed({ middle, yaw, left, right, low, high }: Finish, from: Vec3, to: Vec3): boolean {
  const beyond = (p: Vec3) => (p.x - middle.x) * Math.sin(yaw) + (p.z - middle.z) * Math.cos(yaw);
  const [a, b] = [beyond(from), beyond(to)];
  if (a >= 0 || b < 0) return false;
  const share = a / (a - b);
  const through = (axis: 'x' | 'y' | 'z') => from[axis] + (to[axis] - from[axis]) * share;
  const out = (through('x') - middle.x) * Math.cos(yaw) - (through('z') - middle.z) * Math.sin(yaw);
  const y = through('y');
  return out >= left && out <= right && y >= low && y <= high;
}
