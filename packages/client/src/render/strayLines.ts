// Where a kart has strayed far enough off a race's track to be fished back (sim/vehicles/rescue.ts
// STRAY), as runs of spots on the floor for a Barrier to stand along: STRAY past its road's sides,
// round its ends and round the disc it ends on, wherever there's floor at the track's level to
// stray onto. Every spot is held to `pastTrack`, the sim's own reading, so the line is where the
// Room counts a kart off.
import {
  LEVELS,
  ROAD_WIDTH,
  STRAY,
  WORLD_GROUND,
  WORLD_STRUCTURES,
  follows,
  pastTrack,
  type Track,
  type TrackSpot,
  type Vec3,
} from '@world/shared';

const STEP = 2; // metres between the spots a line is sampled at
const SLACK = 0.5; // metres inside STRAY a spot may read, where a chord cuts in round a bend
const BREAK = { across: 3 * STEP, rise: 1 }; // metres between two spots that part a run

// The lines round `track`.
export function strayLines(track: Track): Vec3[][] {
  const reach = ROAD_WIDTH / 2 + STRAY;
  const lines: Vec3[][] = [];
  // Each stretch of its middle that follows on (a split's strands apart) is ringed whole.
  let from = 0;
  for (let i = 0; i < track.spots.length; i++) {
    if (follows(track, i)) continue;
    lines.push(...kept(track, ring(track.spots.slice(from, i + 1), reach)));
    from = i + 1;
  }
  const { end } = track.route;
  const floor = track.spots[track.spots.length - 1].y;
  const r = end.r + STRAY;
  const n = Math.ceil((2 * Math.PI * r) / STEP);
  const disc = Array.from({ length: n }, (_, k) => {
    const a = (k / n) * 2 * Math.PI;
    return { x: end.x + r * Math.cos(a), y: floor, z: end.z + r * Math.sin(a) };
  });
  lines.push(...kept(track, disc));
  return lines;
}

// A closed loop `reach` out from a run of a middle's spots: up its right side, round its far end,
// back down its left and round its near end.
function ring(spots: TrackSpot[], reach: number): Vec3[] {
  const at = (s: Pick<TrackSpot, 'x' | 'y' | 'z'>, yaw: number): Vec3 => ({
    x: s.x + Math.sin(yaw) * reach,
    y: s.y,
    z: s.z + Math.cos(yaw) * reach,
  });
  const right = (yaw: number) => yaw + Math.PI / 2;
  const side = (sense: 1 | -1, list: TrackSpot[]): Vec3[] => {
    const out: Vec3[] = [];
    list.forEach((b, i) => {
      if (i === 0) return;
      const a = list[i - 1];
      const turn = Math.atan2(Math.sin(b.yaw - a.yaw), Math.cos(b.yaw - a.yaw));
      const across = Math.hypot(b.x - a.x, b.z - a.z) + Math.abs(turn) * reach;
      const n = Math.max(1, Math.ceil(across / STEP));
      for (let k = i === 1 ? 0 : 1; k <= n; k++) {
        const u = k / n;
        const s = { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u, z: a.z + (b.z - a.z) * u };
        out.push(at(s, right(a.yaw + turn * u) + (sense < 0 ? Math.PI : 0)));
      }
    });
    return out;
  };
  // Half a turn round a spot, from its right side or its left.
  const cap = (s: TrackSpot, from: number): Vec3[] => {
    const n = Math.ceil((Math.PI * reach) / STEP);
    return Array.from({ length: n - 1 }, (_, k) => at(s, from - ((k + 1) / n) * Math.PI));
  };
  const [first, last] = [spots[0], spots[spots.length - 1]];
  return [
    ...side(1, spots),
    ...cap(last, right(last.yaw)),
    ...side(-1, [...spots].reverse()),
    ...cap(first, right(first.yaw) + Math.PI),
  ];
}

// The runs of a closed loop of spots at the track's level that stand on floor there and are no
// nearer the track than STRAY, each spot set on that floor.
function kept(track: Track, loop: Vec3[]): Vec3[][] {
  const on = loop.map((p): Vec3 | null => {
    const y = WORLD_STRUCTURES.groundAt(p.x, p.z, p.y + LEVELS);
    const spot = { x: p.x, y, z: p.z };
    if (Math.abs(y - p.y) > LEVELS || WORLD_GROUND.beyond(spot)) return null;
    return pastTrack(track, spot) >= STRAY - SLACK ? spot : null;
  });
  // From a spot that's dropped, so no run is cut where the loop closes.
  const start = on.indexOf(null);
  const order = start < 0 ? [...on, on[0]] : [...on.slice(start), ...on.slice(0, start)];
  const runs: Vec3[][] = [];
  let run: Vec3[] = [];
  for (const p of order) {
    const last = run[run.length - 1];
    if (
      !p ||
      (last && (Math.hypot(p.x - last.x, p.z - last.z) > BREAK.across || Math.abs(p.y - last.y) > BREAK.rise))
    ) {
      if (run.length > 1) runs.push(run);
      run = [];
    }
    if (p) run.push(p);
  }
  if (run.length > 1) runs.push(run);
  return runs;
}
