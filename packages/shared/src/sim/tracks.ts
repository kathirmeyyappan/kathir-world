// Race tracks (docs/game-modes.md): ways through the roads for a race to be run along. The roads
// are a graph, each one a leg between the two discs it's laid from and to (an island, a building's
// grounds, a crossroads), and a route is a run of legs from an island to somewhere the road ends:
// an island no other road leaves, or the floor the buildings stand on, which a track runs onto and
// never through. Every route there is is listed once, in an order that's the same wherever this
// runs, so a race names its track by its place in that list and nothing else of it is sent: the
// track itself (its middle, its lines, its grid) is worked out from the roads as they're laid.
import type { Disc } from './ground';
import { BUILDINGS_OUTLINE, ISLANDS, ROADS, ROAD_WIDTH, WORLD_OUTLINE, hubOf } from './outline';
import type { Road, Trace } from './roads';
import type { Vec3 } from './types';
import { STRAY, type Course } from './vehicles/rescue';

// Metres from a track's start line to its finish: a minute or two in a kart.
export const TRACK_LENGTH = { min: 1200, max: 2400 };
const SPACING = 4; // metres between the spots a track's middle is kept as
// The finish line stands this far short of the hub of the disc a track ends on, so what crosses it
// flat out has the rest of the road and the disc to stop in.
const FINISH_SHORT = 15;
// The grid: metres from the start line back to its first row, between rows, and between the karts
// of a row; and how many stand in a row, for a grid of up to `few` and for a bigger one.
const GRID = { back: 4, rows: 6, across: 5, few: 8, columns: [2, 3] };
const MEET = 2; // metres from a disc's middle that a road's end is at it
// Metres over or under the middle that a body is still on that stretch of road: a deck and the road
// under it are further apart.
export const LEVELS = 4;

// One of the discs the roads run between, and what a track can do there: start (an island), end (an
// island no other road leaves, or the buildings' floor), or only pass through (a crossroads).
interface Place {
  disc: Disc;
  island: boolean;
  floor: boolean;
}

// A road as a leg of the graph: the places it's laid from and to, and its length along its middle.
interface Leg {
  road: number; // its place in ROADS
  from: number;
  to: number;
  length: number;
}

// A way through the roads: the legs it takes in turn, each the way it was laid or against it, the
// places it starts and ends at, and how long it is from the first one's middle to the last's.
export interface Route {
  legs: { road: number; forward: boolean }[];
  start: Disc;
  end: Disc;
  length: number;
}

// A spot on a track's middle: the road's top there, how far along the track it is from where its
// roads begin, and the way the track runs there (a yaw, 0 facing +z).
export interface TrackSpot extends Vec3 {
  at: number;
  yaw: number;
}

export interface Track {
  route: Route;
  // Its middle, a spot every SPACING metres or so, in the order they're driven. Where a road splits
  // in two, one strand's spots and then the other's, each at its distance along.
  spots: TrackSpot[];
  gaps: { from: number; to: number }[]; // how far along each gap to be jumped begins and ends
  start: number; // how far along the start line is: the grid stands behind it
  finish: number; // and the finish line
}

// Where a body is against a track: how far along it (`at`), and how far off its middle across the
// road (`off`).
export interface OnTrack {
  at: number;
  off: number;
}

export const lengthOf = (t: Trace): number =>
  t.kind === 'bend' ? t.r * Math.abs(t.turn) : Math.hypot(t.bx - t.ax, t.bz - t.az);

// A point `share` of the way along a length of a road's middle, and the way the road runs there.
export function pointOn(t: Trace, share: number): Vec3 & { yaw: number } {
  if (t.kind === 'straight')
    return {
      x: t.ax + (t.bx - t.ax) * share,
      y: t.ay + (t.by - t.ay) * share,
      z: t.az + (t.bz - t.az) * share,
      yaw: Math.atan2(t.bx - t.ax, t.bz - t.az),
    };
  const a = t.start + t.turn * share;
  const way = a + Math.sign(t.turn) * (Math.PI / 2); // the bearing it runs along, from +x toward +z
  return {
    x: t.x + t.r * Math.cos(a),
    y: t.y,
    z: t.z + t.r * Math.sin(a),
    yaw: Math.atan2(Math.cos(way), Math.sin(way)),
  };
}

// The disc of its width round each end of a road that has floor of its own: a road ends round,
// in the world's paint and on the maps.
export function roadEnds(road: Road): Disc[] {
  const part = road.floor.find((p) => p.kind === 'bridge' || p.kind === 'bend');
  if (!part) return [];
  const ends = [pointOn(road.middle[0][0], 0), pointOn(road.middle.at(-1)!.at(-1)!, 1)];
  return ends.map(({ x, z }) => ({ kind: 'disc', x, z, r: part.halfWidth }));
}

let graph: { places: Place[]; legs: Leg[] } | null = null;

// The roads as a graph, worked out once. A road whose end is at no disc (one that meets another
// part-way along it) is no leg of it.
function roadGraph(): { places: Place[]; legs: Leg[] } {
  if (graph) return graph;
  const discs = WORLD_OUTLINE.filter((part): part is Disc => part.kind === 'disc');
  const places: Place[] = [];
  const placeAt = (p: { x: number; z: number }): number | null => {
    const disc = discs.find((d) => Math.hypot(d.x - p.x, d.z - p.z) < MEET);
    if (!disc) return null;
    const known = places.findIndex((place) => place.disc === disc);
    if (known >= 0) return known;
    places.push({ disc, island: ISLANDS.includes(disc), floor: BUILDINGS_OUTLINE.includes(disc) });
    return places.length - 1;
  };
  const legs: Leg[] = [];
  ROADS.forEach((road, i) => {
    const runs = road.middle;
    const [first, last] = [runs[0][0], runs[runs.length - 1].at(-1)!];
    const [from, to] = [placeAt(pointOn(first, 0)), placeAt(pointOn(last, 1))];
    if (from === null || to === null) return;
    legs.push({ road: i, from, to, length: runsOf(runs).reduce((sum, run) => sum + run.length, 0) });
  });
  return (graph = { places, legs });
}

// A road's middle as the runs a kart drives one after another, each with its length: the road end
// to end, or for one that splits in two, the run up to the fork, the split (its two strands side
// by side, as long as the first), and the run on from where they come together.
export function runsOf(runs: Trace[][]): { strands: Trace[][]; length: number }[] {
  const measured = (strands: Trace[][]) => ({
    strands,
    length: strands[0].reduce((sum, t) => sum + lengthOf(t), 0),
  });
  return runs.length === 4
    ? [measured([runs[0]]), measured([runs[1], runs[2]]), measured([runs[3]])]
    : runs.map((run) => measured([run]));
}

let listed: Route[] | null = null;

// Every route there is, worked out once: from each island, every way along the roads that takes
// no road and passes no place twice, and comes to an end between TRACK_LENGTH's bounds.
export function routes(): Route[] {
  if (listed) return listed;
  const { places, legs } = roadGraph();
  const leaving = places.map((_, place) => legs.filter((leg) => leg.from === place || leg.to === place));
  const ends = (place: number) => places[place].floor || (places[place].island && leaving[place].length === 1);
  const found: Route[] = [];
  const walk = (at: number, taken: Route['legs'], seen: number[], length: number) => {
    if (taken.length > 0 && ends(at)) {
      if (length >= TRACK_LENGTH.min && length <= TRACK_LENGTH.max)
        found.push({ legs: taken, start: places[seen[0]].disc, end: places[at].disc, length });
      return;
    }
    if (length > TRACK_LENGTH.max) return;
    for (const leg of leaving[at]) {
      const next = leg.from === at ? leg.to : leg.from;
      if (seen.includes(next)) continue;
      walk(next, [...taken, { road: leg.road, forward: leg.from === at }], [...seen, next], length + leg.length);
    }
  };
  places.forEach((place, i) => place.island && walk(i, [], [i], 0));
  return (listed = found);
}

// The track along a route.
export function layTrack(route: Route): Track {
  const spots: TrackSpot[] = [];
  const gaps: Track['gaps'] = [];
  let along = 0;
  for (const { road, forward } of route.legs) {
    const runs = runsOf(ROADS[road].middle);
    for (const run of forward ? runs : [...runs].reverse()) {
      for (const strand of run.strands) {
        // Each strand of a split is spread over the run's length, so both come to the same spot.
        const stretch = run.length / strand.reduce((sum, t) => sum + lengthOf(t), 0);
        let from = along;
        for (const trace of forward ? strand : [...strand].reverse()) {
          const length = lengthOf(trace);
          if (trace.kind === 'straight' && trace.gap) gaps.push({ from, to: from + length * stretch });
          const steps = Math.max(1, Math.ceil(length / SPACING));
          for (let k = 0; k <= steps; k++) {
            const share = k / steps;
            const p = pointOn(trace, forward ? share : 1 - share);
            spots.push({
              x: p.x,
              y: p.y,
              z: p.z,
              at: from + length * share * stretch,
              yaw: forward ? p.yaw : p.yaw + Math.PI,
            });
          }
          from += length * stretch;
        }
      }
      along += run.length;
    }
  }
  return { route, spots, gaps, start: hubOf(route.start), finish: route.length - hubOf(route.end) - FINISH_SHORT };
}

// Whether the spot after `i` of a track's middle follows it along the track, the two the ends of
// one stretch of it. A split's second strand is listed after its first and begins back where that
// did: no stretch joins the end of one to the start of the other.
export function follows(track: Track, i: number): boolean {
  return i + 1 < track.spots.length && track.spots[i + 1].at >= track.spots[i].at;
}

// How far along the stretch of a middle from `a` to `b` its point nearest (x, z) is: 0 at `a`, 1
// at `b`.
export function shareNearest(a: Vec3, b: Vec3, x: number, z: number): number {
  const ux = b.x - a.x;
  const uz = b.z - a.z;
  const length2 = ux * ux + uz * uz;
  return length2 === 0 ? 0 : Math.max(0, Math.min(1, ((x - a.x) * ux + (z - a.z) * uz) / length2));
}

// Where `pos` is against `track`, by the point of its middle nearest it on the road `pos` is on (a
// deck and the road under it are told apart by their heights): how far along the track that is, and
// how far off its middle, which round a corner is how far from the corner. Somewhere on no level of
// it (in the air over it, in Lakitu's hands) is as far off as can be, and as far along as the point
// nearest it of them all.
export function onTrack(track: Track, pos: Vec3): OnTrack {
  const spots = track.spots;
  let off = Infinity;
  let at = 0;
  let straight = Infinity; // to the nearest point of every level, and how far along that is
  let nearest = 0;
  for (let i = 0; i + 1 < spots.length; i++) {
    if (!follows(track, i)) continue;
    const a = spots[i];
    const b = spots[i + 1];
    const k = shareNearest(a, b, pos.x, pos.z);
    const d = Math.hypot(pos.x - (a.x + (b.x - a.x) * k), pos.z - (a.z + (b.z - a.z) * k));
    const rise = pos.y - (a.y + (b.y - a.y) * k);
    const through = Math.hypot(d, rise);
    if (through < straight) {
      straight = through;
      nearest = a.at + (b.at - a.at) * k;
    }
    if (Math.abs(rise) <= LEVELS && d < off) {
      off = d;
      at = a.at + (b.at - a.at) * k;
    }
  }
  return off === Infinity ? { at: nearest, off } : { at, off };
}

// Whether somewhere `off` the middle of a track is still on it: within the road's width.
export function withinTrack(on: OnTrack): boolean {
  return on.off <= ROAD_WIDTH / 2;
}

// A track's middle `at` metres along it (on a split, on its first strand): between the two spots
// of it that lies between, or its last spot past its end.
export function spotAt(track: Track, at: number): TrackSpot {
  const next = track.spots.findIndex((s) => s.at >= at);
  if (next < 0) return track.spots[track.spots.length - 1];
  const [a, b] = [track.spots[Math.max(0, next - 1)], track.spots[next]];
  if (a.at >= at || b.at <= a.at) return b;
  const k = (at - a.at) / (b.at - a.at);
  const turn = Math.atan2(Math.sin(b.yaw - a.yaw), Math.cos(b.yaw - a.yaw));
  return {
    x: a.x + (b.x - a.x) * k,
    y: a.y + (b.y - a.y) * k,
    z: a.z + (b.z - a.z) * k,
    at,
    yaw: a.yaw + turn * k,
  };
}

// Where `count` karts stand on a track's grid: in rows behind its start line, the first of them
// nearest it, each a spot on the road with the way it faces.
export function gridOf(track: Track, count: number): (Vec3 & { yaw: number })[] {
  const columns = GRID.columns[count <= GRID.few ? 0 : 1];
  return Array.from({ length: count }, (_, k) => {
    const [row, column] = [Math.floor(k / columns), k % columns];
    const s = spotAt(track, Math.max(1, track.start - GRID.back - row * GRID.rows));
    const across = (column - (columns - 1) / 2) * GRID.across;
    // To the right of the way the track runs, for a positive `across`.
    return { x: s.x + Math.cos(s.yaw) * across, y: s.y, z: s.z - Math.sin(s.yaw) * across, yaw: s.yaw };
  });
}

// Metres `pos` is past the edge of the floor a track has in play, on a level of it: 0 on its road,
// or anywhere on the disc it ends on, where a kart that's over the line has all the room there is
// to stop in. Every kart driving asks it every tick, so it looks only at the stretches of the
// middle near enough to be within STRAY of the road there: past that it's only more than STRAY, or
// Infinity.
export function pastTrack(track: Track, pos: Vec3): number {
  const { end } = track.route;
  const floor = track.spots[track.spots.length - 1].y;
  let past =
    Math.abs(pos.y - floor) <= LEVELS ? Math.max(0, Math.hypot(pos.x - end.x, pos.z - end.z) - end.r) : Infinity;
  const spots = track.spots;
  for (const i of nearOf(track).get(cellKey(pos.x, pos.z)) ?? []) {
    if (past === 0) break;
    const [a, b] = [spots[i], spots[i + 1]];
    const k = shareNearest(a, b, pos.x, pos.z);
    if (Math.abs(pos.y - (a.y + (b.y - a.y) * k)) > LEVELS) continue;
    const off = Math.hypot(pos.x - (a.x + (b.x - a.x) * k), pos.z - (a.z + (b.z - a.z) * k));
    past = Math.min(past, Math.max(0, off - ROAD_WIDTH / 2));
  }
  return past;
}

const CELL = 16; // metres to a side of a square of a track's index
const cellKey = (x: number, z: number) => `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`;
const indexes = new WeakMap<Track, Map<string, number[]>>();

// A track's index: for each CELL square, the stretches of its middle (by their first spot) that
// come within the road's half width and STRAY of it, made the first time it's asked for.
function nearOf(track: Track): Map<string, number[]> {
  let index = indexes.get(track);
  if (index) return index;
  indexes.set(track, (index = new Map()));
  const reach = ROAD_WIDTH / 2 + STRAY;
  const { spots } = track;
  for (let i = 0; i + 1 < spots.length; i++) {
    if (!follows(track, i)) continue;
    const [a, b] = [spots[i], spots[i + 1]];
    for (
      let cx = Math.floor((Math.min(a.x, b.x) - reach) / CELL);
      cx <= Math.floor((Math.max(a.x, b.x) + reach) / CELL);
      cx++
    )
      for (
        let cz = Math.floor((Math.min(a.z, b.z) - reach) / CELL);
        cz <= Math.floor((Math.max(a.z, b.z) + reach) / CELL);
        cz++
      ) {
        const key = `${cx},${cz}`;
        const list = index.get(key);
        if (list) list.push(i);
        else index.set(key, [i]);
      }
  }
  return index;
}

// The point of a track's middle nearest `pos` across the floor, of those from `from` to `to` metres
// along it, on either strand of a split, facing its middle a little further along: at a corner
// where two of its roads meet that's the road out, not the one it came in by.
function nearestAlong(track: Track, pos: Vec3, from: number, to: number): TrackSpot {
  const { spots } = track;
  let best = spotAt(track, from);
  let least = Infinity;
  for (let i = 0; i + 1 < spots.length; i++) {
    const [a, b] = [spots[i], spots[i + 1]];
    if (b.at <= a.at || b.at < from || a.at > to) continue;
    const share = (at: number) => (at - a.at) / (b.at - a.at);
    const k = Math.min(share(to), Math.max(share(from), shareNearest(a, b, pos.x, pos.z)));
    const [x, z] = [a.x + (b.x - a.x) * k, a.z + (b.z - a.z) * k];
    const d = Math.hypot(pos.x - x, pos.z - z);
    if (d >= least) continue;
    least = d;
    const at = a.at + (b.at - a.at) * k;
    let ahead = i + 1;
    while (follows(track, ahead) && spots[ahead].at < at + SPACING) ahead++;
    const on = spots[ahead];
    const yaw = Math.hypot(on.x - x, on.z - z) < 1e-6 ? on.yaw : Math.atan2(on.x - x, on.z - z);
    best = { x, y: a.y + (b.y - a.y) * k, z, at, yaw };
  }
  return best;
}

const LIP = 4; // metres either side of a gap where a kart set down has no run at it, or half of it over the edge

// A track as the course its karts are held to (vehicles/rescue.ts): one fished back is set down on
// its middle at the nearest point to where it was picked up, nose the way the track runs. That's
// never behind where it left, and never further on than it went from there, so what it flew counts
// and flying off is never a shortcut to a later stretch that runs close by. At a gap it's set down
// past it.
export function courseOf(track: Track): Course {
  const end = track.spots[track.spots.length - 1].at;
  return {
    past: (pos) => pastTrack(track, pos),
    back(safe, from) {
      const left = onTrack(track, safe).at;
      const furthest = Math.min(end, left + Math.hypot(from.x - safe.x, from.z - safe.z));
      let spot = nearestAlong(track, from, left, furthest);
      const gap = track.gaps.find((g) => spot.at > g.from - LIP && spot.at < g.to + LIP);
      if (gap) spot = nearestAlong(track, from, gap.to + LIP, gap.to + LIP);
      return { to: { x: spot.x, y: spot.y, z: spot.z }, yaw: spot.yaw };
    },
  };
}

const laid = new Map<number, Track>();

// The track along the route at `index` of `routes()`, laid once.
export function trackOf(index: number): Track {
  let track = laid.get(index);
  if (!track) laid.set(index, (track = layTrack(routes()[index])));
  return track;
}
