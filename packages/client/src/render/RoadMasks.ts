// Roads as the floor's shader reads them (shaders.ts): a picture of the world from above, a texel to
// every CELL metres round the roads' middles, each saying how far from the nearest middle that spot
// is, at the height the road runs at there, for up to two levels of it (a deck and the road it goes
// over). The shader blends the four texels round a pixel, each read at the pixel's own height, so a
// road's edge comes out a clean line however coarse the picture. Two are made: the track in play
// (what's on the track is the sim's to say, sim/tracks.ts `onTrack`, which a kart's rescue goes by;
// this draws the same strip, from the same stretches of its middle, and all of the disc the track
// ends on reads as on it, its rim the edge), and every road there is, for whatever paints a road
// its own way (a day's asphalt), which also says where the dashes of the line down its middle fall.
import {
  LEVELS,
  ROAD_WIDTH,
  follows,
  hubOf,
  lengthOf,
  pointOn,
  runsOf,
  shareNearest,
  type Disc,
  type Road,
  type Track,
  type Vec3,
} from '@world/shared';

export const CELL = 4; // metres to a texel
export const TRACK_HALF = ROAD_WIDTH / 2; // a texel's reading at a road's edge: less is on it
// What a texel's bytes are worth: a reading from 0 (the middle) to EDGE_FAR and beyond (nowhere
// near it), and the height the road runs at.
export const EDGE_STEP = 0.1;
export const HEIGHT_STEP = 0.2;
const EDGE_FAR = 255 * EDGE_STEP;
// Metres from the middle that texels read it: past the edge by more than the shader blends across.
const REACH = TRACK_HALF + 3 * CELL;
// The line down a road's middle: metres from one dash's start to the next's, and the share of that
// a dash is.
export const DASHES = { every: 16, share: 0.375 };
const STEP = 2; // metres of a middle to one straight stretch of it, at the most

// A straight stretch of a middle; with `along`, the metres along its road at each end, for a road
// whose middle is lined.
interface Stretch {
  a: Vec3;
  b: Vec3;
  along?: [number, number];
}

export interface RoadMask {
  data: Uint8Array; // four bytes a texel: the nearest level's reading and height, then the other's
  // The line down each level's middle, for a mask whose stretches say: a picture twice as deep, the
  // nearest level's texels and then the other's, three bytes of each texel's four. Where along a
  // dash's turn the middle is there, as the turn's cosine and sine about 128 (a dash is the turn
  // within half `DASHES.share` of its start), both 128 where the middle has no line; and which side
  // of the middle the texel is, as its reading about 128, less to the left: blended, that crosses
  // 128 on the middle itself, which a reading, never under 0, can't find.
  dashes: Uint8Array | null;
  width: number; // texels across (x) and deep (z)
  depth: number;
  x: number; // the world's x and z at its corner
  z: number;
}

export type LinedMask = RoadMask & { dashes: Uint8Array };

export function trackMask(track: Track): RoadMask {
  const stretches: Stretch[] = [];
  for (let i = 0; i + 1 < track.spots.length; i++)
    if (follows(track, i)) stretches.push({ a: track.spots[i], b: track.spots[i + 1] });
  return mask(stretches, { disc: track.route.end, y: track.spots[track.spots.length - 1].y });
}

// Every road's middle in short straight stretches, with no road where it's a gap, and a line down
// it wherever the road is on floor of its own: off the hubs of the `places` roads meet on.
export function roadsMask(roads: readonly Road[], places: readonly Disc[]): LinedMask {
  const stretches: Stretch[] = [];
  const lined = (a: Vec3, b: Vec3) =>
    !places.some((disc) => Math.hypot((a.x + b.x) / 2 - disc.x, (a.z + b.z) / 2 - disc.z) < hubOf(disc));
  for (const road of roads) {
    const runs = runsOf(road.middle);
    let from = 0;
    for (const run of runs) {
      for (const strand of run.strands) {
        let at = from;
        for (const trace of strand) {
          const length = lengthOf(trace);
          const steps = Math.max(1, Math.ceil(length / STEP));
          for (let k = 0; k < steps && !(trace.kind === 'straight' && trace.gap); k++) {
            const [a, b] = [pointOn(trace, k / steps), pointOn(trace, (k + 1) / steps)];
            const along: [number, number] = [at + (length * k) / steps, at + (length * (k + 1)) / steps];
            stretches.push({ a, b, along: lined(a, b) ? along : undefined });
          }
          at += length;
        }
      }
      from += run.length;
    }
  }
  return mask(stretches, null, true);
}

function mask(stretches: readonly Stretch[], end: null, lined: true): LinedMask;
function mask(stretches: readonly Stretch[], end: { disc: Disc; y: number }): RoadMask;
function mask(stretches: readonly Stretch[], end: { disc: Disc; y: number } | null, lined = false): RoadMask {
  const xs = stretches.flatMap((s) => [s.a.x, s.b.x]);
  const zs = stretches.flatMap((s) => [s.a.z, s.b.z]);
  if (end) {
    xs.push(end.disc.x - end.disc.r, end.disc.x + end.disc.r);
    zs.push(end.disc.z - end.disc.r, end.disc.z + end.disc.r);
  }
  const least = (vs: number[]) => vs.reduce((m, v) => Math.min(m, v), Infinity);
  const most = (vs: number[]) => vs.reduce((m, v) => Math.max(m, v), -Infinity);
  const x = least(xs) - REACH - CELL;
  const z = least(zs) - REACH - CELL;
  const width = Math.ceil((most(xs) + REACH + CELL - x) / CELL);
  const depth = Math.ceil((most(zs) + REACH + CELL - z) / CELL);
  // Each texel's nearest point of a middle, and its nearest on another level than that one: how
  // far off it is, the road's height there, and how far along its road.
  const off = [new Float32Array(width * depth).fill(Infinity), new Float32Array(width * depth).fill(Infinity)];
  const height = [new Float32Array(width * depth), new Float32Array(width * depth)];
  const along = [new Float32Array(width * depth).fill(NaN), new Float32Array(width * depth).fill(NaN)];
  const left = [new Uint8Array(width * depth), new Uint8Array(width * depth)];
  for (const level of [0, 1])
    for (const stretch of stretches) {
      const { a, b } = stretch;
      const [i0, i1] = [Math.min(a.x, b.x) - REACH, Math.max(a.x, b.x) + REACH].map((v) => Math.floor((v - x) / CELL));
      const [j0, j1] = [Math.min(a.z, b.z) - REACH, Math.max(a.z, b.z) + REACH].map((v) => Math.floor((v - z) / CELL));
      for (let tj = j0; tj <= j1; tj++)
        for (let ti = i0; ti <= i1; ti++) {
          const texel = tj * width + ti;
          const cx = x + (ti + 0.5) * CELL;
          const cz = z + (tj + 0.5) * CELL;
          const k = shareNearest(a, b, cx, cz);
          const dx = cx - (a.x + (b.x - a.x) * k);
          const dz = cz - (a.z + (b.z - a.z) * k);
          const d = Math.sqrt(dx * dx + dz * dz);
          if (d > REACH || d >= off[level][texel]) continue;
          const y = a.y + (b.y - a.y) * k;
          if (level === 1 && Math.abs(y - height[0][texel]) <= LEVELS) continue;
          off[level][texel] = d;
          height[level][texel] = y;
          along[level][texel] = stretch.along ? stretch.along[0] + (stretch.along[1] - stretch.along[0]) * k : NaN;
          left[level][texel] = (b.x - a.x) * (cz - a.z) - (b.z - a.z) * (cx - a.x) > 0 ? 1 : 0;
        }
    }
  // The disc it ends on, on the level it comes in at: the edge's reading at its rim, less inside.
  if (end) {
    const { disc, y: floor } = end;
    const round = disc.r + REACH - TRACK_HALF;
    for (let tj = Math.floor((disc.z - round - z) / CELL); tj <= Math.floor((disc.z + round - z) / CELL); tj++)
      for (let ti = Math.floor((disc.x - round - x) / CELL); ti <= Math.floor((disc.x + round - x) / CELL); ti++) {
        const texel = tj * width + ti;
        const d = Math.max(
          0,
          TRACK_HALF + Math.hypot(x + (ti + 0.5) * CELL - disc.x, z + (tj + 0.5) * CELL - disc.z) - disc.r,
        );
        const level = [0, 1].find((l) => off[l][texel] === Infinity || Math.abs(height[l][texel] - floor) <= LEVELS);
        if (level === undefined || d > REACH || d >= off[level][texel]) continue;
        off[level][texel] = d;
        height[level][texel] = floor;
      }
  }
  // Where roads part, the floor between them comes to a point finer than a texel, which blended
  // reads as specks: every road's mask is smoothed, so nothing in it is finer than it shows.
  const read = lined ? smoothed(off, height, width, depth) : off;
  const data = new Uint8Array(width * depth * 4);
  const dashes = lined ? new Uint8Array(width * depth * 8).fill(128) : null;
  for (let texel = 0; texel < width * depth; texel++)
    for (const level of [0, 1]) {
      // A texel with one level reads it for both, and one with none reads as nowhere near.
      const from = off[level][texel] < Infinity ? level : 0;
      data[texel * 4 + level * 2] = Math.round(Math.min(EDGE_FAR, read[from][texel]) / EDGE_STEP);
      data[texel * 4 + level * 2 + 1] = Math.round(height[from][texel] / HEIGHT_STEP);
      if (!dashes) continue;
      const line = (level * width * depth + texel) * 4;
      const side = Math.min(127, off[from][texel] / EDGE_STEP) * (left[from][texel] ? -1 : 1);
      dashes[line + 2] = Math.round(128 + side);
      const at = along[from][texel];
      if (Number.isNaN(at)) continue;
      const turn = (2 * Math.PI * at) / DASHES.every;
      dashes[line] = Math.round(128 + 127 * Math.cos(turn));
      dashes[line + 1] = Math.round(128 + 127 * Math.sin(turn));
    }
  return { data, dashes, width, depth, x, z };
}

// Each level's readings, each averaged with the eight round it at its own height (one with no road
// at that height counting as far off), the nearer weighing more: a straight side reads as it did,
// and a point or a crease is rounded to what four texels blended can show.
function smoothed(off: Float32Array[], height: Float32Array[], width: number, depth: number): Float32Array[] {
  return off.map((readings, level) =>
    readings.map((reading, texel) => {
      if (reading === Infinity) return reading;
      const [i, j] = [texel % width, Math.floor(texel / width)];
      let [sum, weights] = [0, 0];
      for (let v = Math.max(0, j - 1); v <= Math.min(depth - 1, j + 1); v++)
        for (let u = Math.max(0, i - 1); u <= Math.min(width - 1, i + 1); u++) {
          const near = v * width + u;
          const same = [0, 1].find(
            (l) => off[l][near] < Infinity && Math.abs(height[l][near] - height[level][texel]) <= LEVELS,
          );
          const weight = (u === i ? 2 : 1) * (v === j ? 2 : 1);
          sum += weight * (same === undefined ? EDGE_FAR : Math.min(EDGE_FAR, off[same][near]));
          weights += weight;
        }
      return sum / weights;
    }),
  );
}
