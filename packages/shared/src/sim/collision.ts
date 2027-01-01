// The sim's view of the structures (structures.ts) on the ground (ground.ts): where a player can
// stand, what stops them, what they bump their head on, and what a shot can't pass. Pure, so the Room and the client's
// prediction get identical answers. With no structures every query answers as the bare ground
// does: the floor's height inside the outline and the ground's past it, no ceiling, nothing in the
// way but the slab under the floor (ground.ts). A door's pieces (doors.ts) stand or not as the
// door is swung, frost (frost.ts) lies on faces or not as it's sprayed and melted, the day's ice
// (ice.ts) comes and goes with its light, a race's track narrows the floor karts are held to
// (vehicles/rescue.ts), and the cubes (cubes.ts) are where they've wandered to:
// those are what changes after building, so a Room keeps its own.
import { CUBE_SIZE, LADDER_GAP, LADDER_REACH, PLAYER_RADIUS, STEP_UP } from './constants';

// Metres between the spots `stepOff` tries.
const STEP_OFF = 0.25;
import { FLOOR, Frost, cellOf, faceCoords, type Face } from './frost';
import type { Ground } from './ground';
import { icedAt, type Ice } from './ice';
import type { Course } from './vehicles/rescue';
import { WORLD_GROUND } from './outline';
import {
  entersTerrain,
  isUnevenFloor,
  ladderRun,
  surfaceOf,
  validateStructure,
  type Ladder,
  type Structure,
  type Terrain,
} from './structures';
import { surfaceOfStructure, type SurfaceId } from './surfaces';
import type { Vec3 } from './types';

// Metres per spatial-grid cell, across and up: a query looks only in the cells of the height band
// it reaches, so pieces at other heights in the same column (a keep's upper floors, the house's
// shell band by band) cost it nothing.
const CELL = 8;
const RAY_STEP = 0.05; // metres between samples when a ray crosses a sloped top
// Where a body's footing is read for frost, and its room is checked at a ladder, as shares of its
// radius from its middle: the middle and the four sides.
const PROBES = [
  [0, 0],
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];
// The ways round a body its sides are read at where rock slopes (pushOutOfRock).
const AROUND = Array.from({ length: 12 }, (_, k) => {
  const a = (k / 12) * 2 * Math.PI;
  return [Math.cos(a), Math.sin(a)] as const;
});
const HANDS = 1; // metres above a walker's feet its hands take hold of a ladder's rungs
// Metres below a ladder's top a walker's feet can be and still back onto it over the top: a ladder
// topping out at a rail or a parapet stands that much over the floor beyond it.
const OVER_TOP = 1.2;
// Metres of a ray tried at a time: the pieces in the grid cells that stretch's box crosses, so a
// ray through empty cells costs next to nothing and a spray's rays try only what's in front of it.
const RAY_STRETCH = 4 * CELL;

// The part of a player that meets structures: a vertical cylinder from feet to head. Anything
// whose top is at or below `reach` (the feet plus a step, which can be over a small body's head) is
// ground, not a wall.
export interface Body {
  head: number;
  reach: number;
  radius: number;
}

interface Placed {
  x: number;
  z: number;
  cos: number;
  sin: number;
  hw: number;
  hd: number;
  base: number;
  height: number;
  top(lx: number, lz: number): number;
  under: ((lx: number, lz: number) => number) | null; // its underside over `base`, where it isn't flat at it
  rock: Terrain | null; // the piece itself, where it's a terrain
  mid: number; // height of the centre of its bounding sphere
  reach: number; // that sphere's radius
  on: boolean; // standing: always, but for a door's piece while the door is the other way
  door: { id: string; open: boolean } | null;
}

// What a ray lands on: how far along it, the piece (its index in the list, or FLOOR for the ground's
// slab), which of its faces (null from inside the piece, and the slab's but its top), and the spot.
// No ray meets a cube.
export interface Touch {
  t: number;
  piece: number;
  face: Face | null;
  point: Vec3;
}

// What's underfoot at a spot: the ground's height there, the piece it's the top of (null for the
// floor or a cube), what it's like to walk on (frost counted), and the rise of its top per metre along x
// and z (0 on the flat).
export interface Footing {
  y: number;
  piece: number | null;
  surface: SurfaceId;
  slope: { x: number; z: number };
}

// Where a cube is, and how it's turned about y.
export interface CubePose {
  id: string;
  x: number;
  y: number;
  z: number;
  ry: number;
}

// Who is stepped through these structures, where it meets other than everything else does (doors
// as they stand, no cubes): a body on foot meets the cubes too, and a ghost (types.ts) no door and
// no cube.
export type Stepped = 'walker' | 'ghost';

export class Structures {
  readonly top: number; // the highest point of any structure, 0 with none
  readonly doorIds: string[];
  readonly ladders: number[]; // the pieces that are ladders (structures.ts), by index
  readonly frost = new Frost(); // what's frosted over, by face and cell
  ice: Ice | null = null; // the ice the day has laid over the floor and the roads (ice.ts), as of now
  // The floor karts are held to where the room's game narrows the world's (a race's track,
  // vehicles/rescue.ts), as of now; null: the whole world's.
  course: Course | null = null;
  private readonly placed: Placed[];
  private readonly grid = new Map<string, number[]>();
  private readonly doors = new Map<string, number[]>(); // each door's pieces
  private readonly cubes = new Map<string, Placed>();
  private stepped: Stepped | null = null;
  private readonly lowBand: number; // the grid's lowest and highest height bands with anything in them
  private readonly highBand: number;

  constructor(
    readonly list: readonly Structure[],
    readonly ground: Ground = WORLD_GROUND,
  ) {
    list.forEach((s, i) => validateStructure(s, String(i)));
    this.placed = list.map((s) => {
      const yaw = s.yaw ?? 0;
      const surface = surfaceOf(s);
      // A leaning ladder's footprint runs from its foot (its x, z) to under its top.
      const run = s.kind === 'ladder' ? ladderRun(s) : 0;
      return {
        x: s.x + (Math.sin(yaw) * run) / 2,
        z: s.z + (Math.cos(yaw) * run) / 2,
        cos: Math.cos(yaw),
        sin: Math.sin(yaw),
        hw: s.w / 2,
        hd: (s.d + run) / 2,
        base: s.y ?? 0,
        height: surface.height,
        top: surface.top,
        under: surface.under ?? null,
        rock: s.kind === 'terrain' ? s : null,
        mid: (s.y ?? 0) + surface.height / 2,
        reach: Math.hypot(s.w / 2, s.d / 2, surface.height / 2),
        on: !s.door || !s.door.open, // doors start shut
        door: s.door ?? null,
      };
    });
    this.placed.forEach((p, i) => {
      if (p.door) this.doors.set(p.door.id, [...(this.doors.get(p.door.id) ?? []), i]);
    });
    this.doorIds = [...this.doors.keys()];
    this.ladders = list.flatMap((s, i) => (s.kind === 'ladder' ? [i] : []));
    this.top = Math.max(0, ...this.placed.map((p) => p.base + p.height));
    this.lowBand = Math.min(0, ...this.placed.map((p) => band(p.base)));
    this.highBand = Math.max(0, ...this.placed.map((p) => band(p.base + p.height)));
    this.placed.forEach((p, i) => {
      const r = Math.hypot(p.hw, p.hd);
      for (const key of cells(p.x - r, p.z - r, p.x + r, p.z + r, p.base, p.base + p.height)) {
        const bucket = this.grid.get(key);
        if (bucket) bucket.push(i);
        else this.grid.set(key, [i]);
      }
    });
  }

  // Swings a door: its pieces for that state stand, the others don't.
  setDoor(id: string, open: boolean): void {
    for (const i of this.doors.get(id) ?? []) this.placed[i].on = this.placed[i].door!.open === open;
  }

  isOpen(id: string): boolean {
    return (this.doors.get(id) ?? []).some((i) => this.placed[i].door!.open && this.placed[i].on);
  }

  placeCubes(cubes: readonly CubePose[]): void {
    for (const c of cubes) this.cubes.set(c.id, cubePiece(c));
  }

  // Runs `step` with these structures as `who` meets them.
  as<T>(who: Stepped, step: () => T): T {
    const was = this.stepped;
    this.stepped = who;
    try {
      return step();
    } finally {
      this.stepped = was;
    }
  }

  // The door the ray (o, d) meets first within maxT, before anything else, or null.
  doorAt(o: Vec3, d: Vec3, maxT: number): string | null {
    const hit = this.cast(o, d, maxT);
    return hit && hit.piece !== FLOOR ? (this.placed[hit.piece].door?.id ?? null) : null;
  }

  // The highest surface under (x, z) that is no higher than `reach`, or the ground's (the floor's
  // at 0, or past the edge the ground's).
  groundAt(x: number, z: number, reach: number): number {
    return this.under(x, z, reach).y;
  }

  // The bare floor at (x, z), whatever stands on it: its height, as the floor is drawn, and the
  // piece that is where its ground is uneven there (content/islands.ts), else null; past the edge,
  // the ground there.
  floor(x: number, z: number): { y: number; piece: number | null } {
    const best = { y: this.ground.height(x, z), piece: null as number | null };
    for (const i of this.nearIndices(x, z, x, z, best.y, best.y)) {
      if (!isUnevenFloor(this.list[i])) continue;
      const p = this.placed[i];
      const [lx, lz] = local(p, x, z);
      const y = p.base + p.top(lx, lz);
      if (Math.abs(lx) <= p.hw && Math.abs(lz) <= p.hd && y > best.y) [best.y, best.piece] = [y, i];
    }
    return best;
  }

  // What's underfoot at (x, z) for feet that reach up to `reach`: the ground there (groundAt), the
  // piece it is, its surface and its slope. It's ice wherever the top is frosted (the floor's
  // included) under the spot or, with `radius`, under any of a body that wide round it: a foot on
  // ice slips, so a hole in the frost smaller than a body doesn't catch. And it's ice where the day
  // has iced the floor or a road under the spot.
  footing(x: number, z: number, reach: number, radius = 0): Footing {
    const { y, piece, lx, lz } = this.under(x, z, reach);
    const probes = radius > 0 ? PROBES.length : 1;
    let frosted = false;
    for (let k = 0; k < probes && !frosted; k++)
      frosted = this.frostedAt(x + PROBES[k][0] * radius, z + PROBES[k][1] * radius, y);
    const on = piece === null ? null : this.list[piece];
    const bare = on === null ? 'hard' : surfaceOfStructure(on);
    const iced = frosted || (this.ice !== null && bare === 'hard' && icedAt(this.ice, x, y, z, on));
    const surface = iced ? 'ice' : bare;
    if (piece === null) return { y, piece, surface, slope: { x: 0, z: 0 } };
    const p = this.placed[piece];
    // The top's rise per metre in the piece's own axes, then in the world's.
    const [wx, wz] = world(p, rise(p, lx, lz, 1, 0), rise(p, lx, lz, 0, 1));
    return { y, piece, surface, slope: { x: wx, z: wz } };
  }

  // Whether the ground at (x, z), whose height is `y`, is frosted there: the floor's cell, or that
  // of any piece whose top is at that height at the spot, since a spray lands on whichever of them a
  // ray meets first, so ice on any of them is underfoot.
  private frostedAt(x: number, z: number, y: number): boolean {
    if (this.frost.size === 0) return false;
    if (this.frost.has(FLOOR, 0, ...cellOf(x, z)) && Math.abs(y - this.ground.height(x, z)) < 1e-3) return true;
    return this.topsAt(x, z, y).some(({ piece, lx, lz }) =>
      this.frost.has(piece, 0, ...cellOf(...faceCoords(this.list[piece], 0, lx, 0, lz))),
    );
  }

  // Every piece whose top is at height `y` at (x, z), and where on it that is. Tops meet in one plane
  // wherever pieces overlap (the helpers' joints, a model's hidden floor over the dune's sand).
  topsAt(x: number, z: number, y: number): { piece: number; lx: number; lz: number }[] {
    return this.nearIndices(x, z, x, z, y, y).flatMap((piece) => {
      const p = this.placed[piece];
      const [lx, lz] = local(p, x, z);
      if (Math.abs(lx) > p.hw || Math.abs(lz) > p.hd || Math.abs(p.base + p.top(lx, lz) - y) > 1e-3) return [];
      return [{ piece, lx, lz }];
    });
  }

  // The highest top under (x, z) that is no higher than `reach`, which piece it is (null for the
  // ground) and where on it: down the height bands from the one `reach` is in, until the
  // bands left all lie under the best so far.
  private under(x: number, z: number, reach: number): { y: number; piece: number | null; lx: number; lz: number } {
    const best = { y: this.ground.height(x, z), piece: null as number | null, lx: 0, lz: 0 };
    for (let b = Math.min(band(reach), this.highBand); b >= this.lowBand; b--) {
      for (const i of this.nearIndices(x, z, x, z, b * CELL, b * CELL)) {
        const p = this.placed[i];
        const [lx, lz] = local(p, x, z);
        if (Math.abs(lx) > p.hw || Math.abs(lz) > p.hd) continue;
        const top = p.base + p.top(lx, lz);
        if (top <= reach && top > best.y && stands(p, lx, lz)) {
          best.y = top;
          best.piece = i;
          best.lx = lx;
          best.lz = lz;
        }
      }
      if (best.y >= b * CELL) break;
    }
    for (const p of this.cubesIn(x, z, x, z, -Infinity, reach)) {
      const [lx, lz] = local(p, x, z);
      const top = p.base + p.height;
      if (Math.abs(lx) > p.hw || Math.abs(lz) > p.hd || top > reach || top <= best.y) continue;
      best.y = top;
      best.piece = null;
    }
    return best;
  }

  // The lowest underside over (x, z) at or above `from`, or Infinity: up the height bands from the
  // one `from` is in, until the bands left all start above the best so far. A piece no higher than
  // `from` there (terrain where it meets the floor, a ramp's foot) is ground, over nobody.
  ceilingAt(x: number, z: number, from: number): number {
    let ceiling = Infinity;
    for (let b = Math.max(band(from), this.lowBand); b <= this.highBand; b++) {
      for (const p of this.near(x, z, x, z, b * CELL, b * CELL)) {
        const [lx, lz] = local(p, x, z);
        if (Math.abs(lx) > p.hw || Math.abs(lz) > p.hd) continue;
        const under = undersideOf(p, lx, lz);
        if (under >= from && under < ceiling && p.base + p.top(lx, lz) > Math.max(from, under)) ceiling = under;
      }
      if (ceiling <= (b + 1) * CELL) break;
    }
    return ceiling;
  }

  // Whether a body at (x, z), feet at `feet` and `height` tall, is clear of every structure, and
  // with `reach` (its radius) a body that wide, clear at every spot that far round it too:
  // anything there tops out at or below its feet (ground) or starts above its head.
  fits(x: number, z: number, feet: number, height: number, reach = 0): boolean {
    if (this.ground.edge(x, z, feet) < reach) return false; // in a slab
    const probes = reach > 0 ? PROBES.length : 1;
    for (let k = 0; k < probes; k++) {
      const px = x + PROBES[k][0] * reach;
      const pz = z + PROBES[k][1] * reach;
      const clear = this.near(px, pz, px, pz, feet, feet + height).every((p) => {
        const [lx, lz] = local(p, px, pz);
        if (Math.abs(lx) > p.hw || Math.abs(lz) > p.hd) return true;
        return undersideOf(p, lx, lz) >= feet + height || p.base + p.top(lx, lz) <= feet + 1e-6 || !stands(p, lx, lz);
      });
      if (!clear) return false;
    }
    return true;
  }

  // Where a body `height` tall and `radius` wide stands getting off something whose feet are at
  // `at`, facing `yaw`: the first spot it fits on ground within a step of `at`, tried from `from`
  // metres along the way it faces (behind it, negative) on toward `to`; or null where none does. A
  // rise beside it that it could step up onto is ground, as it is to a body walking.
  stepOff(at: Vec3, yaw: number, from: number, to: number, height: number, radius: number): Vec3 | null {
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    for (let d = from; d <= to + 1e-6; d += STEP_OFF) {
      const x = at.x + fx * d;
      const z = at.z + fz * d;
      const y = this.groundAt(x, z, at.y + STEP_UP);
      if (Math.abs(y - at.y) > STEP_UP || !this.fits(x, z, y, height)) continue;
      if (!this.touches(x, z, { head: y + height, reach: y + STEP_UP, radius })) return { x, y, z };
    }
    return null;
  }

  // Where a body `height` tall and `radius` wide, put down with its feet at `feet`, comes to rest:
  // on whatever is within a step under them, or in the air there to fall from; or, where it doesn't
  // fit (buried in a slope, inside a wall), the shorter move of up onto the top of what it's in and
  // out beside it.
  settle(feet: Vec3, height: number, radius: number): Vec3 {
    const at = { ...feet, y: Math.max(feet.y, this.groundAt(feet.x, feet.z, feet.y + STEP_UP)) };
    return this.fits(at.x, at.z, at.y, height)
      ? at
      : nearest(at, [this.clearAbove(at, height), this.clearBeside(at, height, radius)]);
  }

  // Where a body `height` tall and `radius` wide goes when sent to `feet`, whatever is there: just
  // there if it fits, in the air or not; and where it doesn't, the shortest move out of what it's in,
  // straight up, straight down (never under the floor) or out beside it.
  clearOf(feet: Vec3, height: number, radius: number): Vec3 {
    const at = { ...feet, y: Math.max(feet.y, this.ground.height(feet.x, feet.z)) };
    if (this.fits(at.x, at.z, at.y, height)) return at;
    const [up, down] = [this.clearAbove(at, height), this.clearBelow(at, height)];
    return nearest(at, [up, down, this.clearBeside(at, height, radius)]);
  }

  // The lowest a body fits at or over `at`, on top of whatever it's in there.
  private clearAbove(at: Vec3, height: number): Vec3 {
    let y = at.y;
    while (!this.fits(at.x, at.z, y, height)) {
      const { top } = this.whatsIn(at.x, at.z, y, height);
      if (top <= y) break;
      y = top;
    }
    return { ...at, y };
  }

  // The highest a body fits at or under `at`, its head against whatever it's in there, or null with
  // no room for it over the floor.
  private clearBelow(at: Vec3, height: number): Vec3 | null {
    let y = at.y;
    while (!this.fits(at.x, at.z, y, height)) {
      y = this.whatsIn(at.x, at.z, y, height).base - height - 1e-6;
      if (!(y >= this.ground.height(at.x, at.z))) return null;
    }
    return { ...at, y };
  }

  // Where a body at `at` stands pushed out of the side of whatever it's in, or null where it doesn't
  // fit there either.
  private clearBeside(at: Vec3, height: number, radius: number): Vec3 | null {
    const side = { ...at };
    this.move(side, 0, 0, { head: at.y + height, reach: at.y + STEP_UP, radius });
    side.y = Math.max(at.y, this.groundAt(side.x, side.z, at.y + STEP_UP));
    return this.fits(side.x, side.z, side.y, height) ? side : null;
  }

  // The lowest underside and the highest top at (x, z) of everything a body there, feet at `feet` and
  // `height` tall, is in.
  private whatsIn(x: number, z: number, feet: number, height: number): { base: number; top: number } {
    const all = { base: Infinity, top: feet };
    for (const p of this.near(x, z, x, z, feet, feet + height)) {
      const [lx, lz] = local(p, x, z);
      if (Math.abs(lx) > p.hw || Math.abs(lz) > p.hd || !stands(p, lx, lz)) continue;
      const base = undersideOf(p, lx, lz);
      const top = p.base + p.top(lx, lz);
      if (base >= feet + height || top <= feet + 1e-6) continue;
      all.base = Math.min(all.base, base);
      all.top = Math.max(all.top, top);
    }
    return all;
  }

  // The ladder a walker at (x, z) with its feet at `feet`, looking along `yaw`, can take hold of:
  // one it stands within LADDER_REACH of a face of (where the face is at its feet's height, on a
  // leaning one), between the rails, no higher than its top and with its hands no lower than its
  // foot, looking toward it (within a quarter turn), and the face: the side (±1 along the
  // ladder's local z) the body is on. `backing` is a walker backing onto a ladder over its top: its
  // feet within OVER_TOP below the top, looking away from it.
  ladderAt(x: number, z: number, feet: number, yaw: number, backing = false): { piece: number; side: 1 | -1 } | null {
    for (const i of this.ladders) {
      const p = this.placed[i];
      const s = this.ladder(i);
      const [lx, lz] = local(p, x, z);
      const line = this.ladderOut(i, feet) - ladderRun(s) / 2; // the rails' middle, from the footprint's
      const side: 1 | -1 = lz >= line ? 1 : -1;
      const off = side * (lz - line) - s.d / 2;
      if (Math.abs(lx) > p.hw || off < 0 || off > LADDER_REACH) continue;
      if (feet > p.base + p.height + 1e-6 || feet + HANDS < p.base) continue;
      if (backing && feet < p.base + p.height - OVER_TOP) continue;
      // The way out of that face, in the world: a look along it is a look away from the ladder.
      const away = Math.sin(yaw) * p.sin * side + Math.cos(yaw) * p.cos * side > 0;
      if (away !== backing) continue;
      return { piece: i, side };
    }
    return null;
  }

  // Where a body climbing ladder `piece` on `side` with its feet at `feet` stands: its middle, off
  // the face there by its radius and LADDER_GAP, between the rails.
  ladderSpot(piece: number, side: 1 | -1, feet: number): { x: number; z: number } {
    return this.alongLadder(
      piece,
      this.ladderOut(piece, feet) + side * (this.ladder(piece).d / 2 + PLAYER_RADIUS + LADDER_GAP),
    );
  }

  // The middle of ladder `piece`'s rails at height `feet`: what a body swings round.
  ladderLine(piece: number, feet: number): { x: number; z: number } {
    return this.alongLadder(piece, this.ladderOut(piece, feet));
  }

  // Radians ladder `piece` leans from upright, toward its local +z.
  ladderLean(piece: number): number {
    return this.ladder(piece).lean ?? 0;
  }

  // The look (a yaw) straight at ladder `piece` from `side`.
  ladderFacing(piece: number, side: 1 | -1): number {
    const p = this.placed[piece];
    return Math.atan2(-side * p.sin, -side * p.cos);
  }

  // A ladder's foot and top, as heights.
  ladderSpan(piece: number): { base: number; top: number } {
    const p = this.placed[piece];
    return { base: p.base, top: p.base + p.height };
  }

  private ladder(piece: number): Ladder {
    const s = this.list[piece];
    if (s.kind !== 'ladder') throw new Error(`piece ${piece} is a ${s.kind}, not a ladder`);
    return s;
  }

  // How far along ladder `piece`'s local +z its rails' middle is at height `feet`, from its foot.
  private ladderOut(piece: number, feet: number): number {
    return (feet - this.placed[piece].base) * Math.tan(this.ladderLean(piece));
  }

  // The spot `out` metres along ladder `piece`'s local +z from its foot, in the world.
  private alongLadder(piece: number, out: number): { x: number; z: number } {
    const p = this.placed[piece];
    const s = this.ladder(piece);
    return { x: s.x + p.sin * out, z: s.z + p.cos * out };
  }

  // Moves a body's centre by (dx, dz), pushing it out of anything too tall to step onto and
  // stopping short of anything it would end up inside (steep terrain), the slab's side included
  // for a body below the floor. Moves in substeps no longer than the radius so a fast body can't
  // pass through a thin wall.
  move(pos: Vec3, dx: number, dz: number, body: Body): void {
    const r = body.radius;
    const slab = this.ground.edge(pos.x + dx / 2, pos.z + dz / 2, body.reach) < r + Math.hypot(dx, dz);
    const g = girth(body);
    const near = this.near(
      Math.min(pos.x, pos.x + dx) - g,
      Math.min(pos.z, pos.z + dz) - g,
      Math.max(pos.x, pos.x + dx) + g,
      Math.max(pos.z, pos.z + dz) + g,
      Math.min(body.reach, body.head),
      body.head,
    );
    if (near.length === 0 && !slab) {
      pos.x += dx;
      pos.z += dz;
      return;
    }
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / r));
    for (let i = 0; i < steps; i++) {
      const fromX = pos.x;
      const fromZ = pos.z;
      pos.x += dx / steps;
      pos.z += dz / steps;
      for (const p of near) pushOut(p, pos, body);
      if (slab) this.ground.pushOut(pos, r, body.reach);
      if (near.some((p) => inside(p, pos.x, pos.z, body))) {
        pos.x = fromX;
        pos.z = fromZ;
        return;
      }
    }
  }

  // Whether any structure that is a wall to `body` comes within its radius of (x, z).
  touches(x: number, z: number, body: Body): boolean {
    const r = body.radius;
    const g = girth(body);
    if (this.ground.edge(x, z, body.reach) < r - 1e-6) return true; // a slab's side
    for (const p of this.near(x - g, z - g, x + g, z + g, Math.min(body.reach, body.head), body.head)) {
      const [lx, lz] = local(p, x, z);
      if (p.rock) {
        if (rockBeside(p, lx, lz, body, g * (1 - GRAZE))) return true;
        continue;
      }
      const qx = Math.max(-p.hw, Math.min(p.hw, lx));
      const qz = Math.max(-p.hd, Math.min(p.hd, lz));
      if (Math.hypot(lx - qx, lz - qz) < r - 1e-6 && blocks(p, qx, qz, body)) return true;
    }
    return false;
  }

  // Distance along the unit ray (o, d) to the first structure it enters within maxT, else Infinity.
  raycast(o: Vec3, d: Vec3, maxT: number): number {
    return this.cast(o, d, maxT)?.t ?? Infinity;
  }

  // What the unit ray (o, d) lands on first within maxT, or null for nothing.
  touch(o: Vec3, d: Vec3, maxT: number): Touch | null {
    return this.cast(o, d, maxT);
  }

  // A stretch of the ray at a time (maxT must be finite); the nearest hit is in hand once the
  // stretch it lies in has been tried, since every piece it could be on has a cell in that stretch's box.
  private cast(o: Vec3, d: Vec3, maxT: number): Touch | null {
    // The slab first (its top the floor's face 0, the floor's frost lying there), then any piece nearer.
    const slab = this.ground.meets(o, d, maxT);
    let best: Touch | null = slab && {
      t: slab.t,
      piece: FLOOR,
      face: slab.top ? 0 : null,
      point: { x: o.x + d.x * slab.t, y: o.y + d.y * slab.t, z: o.z + d.z * slab.t },
    };
    for (let from = 0; from < maxT && !(best && best.t <= from); from += RAY_STRETCH) {
      const to = Math.min(maxT, from + RAY_STRETCH);
      const [ax, ay, az] = [o.x + d.x * from, o.y + d.y * from, o.z + d.z * from];
      const [bx, by, bz] = [o.x + d.x * to, o.y + d.y * to, o.z + d.z * to];
      const stretch = this.nearIndices(
        Math.min(ax, bx),
        Math.min(az, bz),
        Math.max(ax, bx),
        Math.max(az, bz),
        Math.min(ay, by),
        Math.max(ay, by),
      );
      for (const i of stretch) best = this.hit(o, d, maxT, i, best);
    }
    return best;
  }

  // Where the ray (o, d) first enters piece `i` within maxT, if that's nearer than `best`.
  private hit(o: Vec3, d: Vec3, maxT: number, i: number, best: Touch | null): Touch | null {
    const p = this.placed[i];
    const limit = best ? best.t : maxT;
    // Cheap rejection first: skip anything whose bounding sphere the ray misses.
    const cx = p.x - o.x;
    const cy = p.mid - o.y;
    const cz = p.z - o.z;
    const along = cx * d.x + cy * d.y + cz * d.z;
    if (along < -p.reach || along > limit + p.reach) return best;
    if (cx * cx + cy * cy + cz * cz - along * along > p.reach * p.reach) return best;
    const [ox, oz] = local(p, o.x, o.z);
    const dx = d.x * p.cos - d.z * p.sin;
    const dz = d.x * p.sin + d.z * p.cos;
    let t0 = 0;
    let t1 = limit;
    let entry = -1; // the slab (local x, z, then y) the ray enters the footprint's prism through, if any
    const slabs: [number, number, number, number][] = [
      [ox, dx, -p.hw, p.hw],
      [oz, dz, -p.hd, p.hd],
      [o.y, d.y, p.base, p.base + p.height],
    ];
    for (let k = 0; k < slabs.length; k++) {
      const [v, dv, lo, hi] = slabs[k];
      if (Math.abs(dv) < 1e-12) {
        if (v < lo || v > hi) t0 = Infinity;
        continue;
      }
      const a = (lo - v) / dv;
      const b = (hi - v) / dv;
      if (Math.min(a, b) > t0) {
        t0 = Math.min(a, b);
        entry = k;
      }
      t1 = Math.min(t1, Math.max(a, b));
    }
    if (p.rock) {
      if (t0 > t1) return best;
      const entered = entersTerrain(p.rock, [ox, o.y - p.base, oz], [dx, d.y, dz], t0, t1);
      if (!entered) return best;
      const { t, through } = entered;
      const face = through === 'top' ? 0 : through === 'under' ? 1 : entry < 0 ? null : entrySide(entry, dx, d.y, dz);
      return { t, piece: i, face, point: { x: o.x + d.x * t, y: o.y + d.y * t, z: o.z + d.z * t } };
    }
    // Inside the footprint's bounding prism: find where the ray first dips below the top.
    const under = (t: number) => {
      const lx = Math.max(-p.hw, Math.min(p.hw, ox + dx * t));
      const lz = Math.max(-p.hd, Math.min(p.hd, oz + dz * t));
      return o.y + d.y * t <= p.base + p.top(lx, lz) + 1e-9;
    };
    let above = t0; // the last sample over the top
    for (let t = t0; t <= t1;) {
      if (!under(t)) {
        above = t;
        // What the ray has landed on already may lie under this top by less than a step: try there too.
        t = best && t < t1 && t + RAY_STEP > t1 ? t1 : t + RAY_STEP;
        continue;
      }
      let face: Face | null;
      if (t > t0) {
        // Under a sloped top from above: narrow the crossing down between this sample and the last.
        for (let k = 0; k < 12; k++) {
          const mid = (above + t) / 2;
          if (under(mid)) t = mid;
          else above = mid;
        }
        face = 0;
      } else face = entry < 0 ? null : entrySide(entry, dx, d.y, dz);
      return { t, piece: i, face, point: { x: o.x + d.x * t, y: o.y + d.y * t, z: o.z + d.z * t } };
    }
    return best;
  }

  // Whether nothing stands between a and b.
  clear(a: Vec3, b: Vec3): boolean {
    if (this.placed.length === 0) return true;
    const len = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
    if (len < 1e-9) return true;
    const d = { x: (b.x - a.x) / len, y: (b.y - a.y) / len, z: (b.z - a.z) / len };
    return this.raycast(a, d, len) === Infinity;
  }

  // Structures whose grid cells touch the box, standing (a door's piece only while the door is
  // its way, and none of one to a ghost), and to a body on foot the cubes in its height bands.
  // Anything wholly above or below the box's height is left out; a height past every band with
  // anything in it (an infinite reach) looks no further than those.
  private near(minX: number, minZ: number, maxX: number, maxZ: number, minY: number, maxY: number): Placed[] {
    const pieces = this.nearIndices(minX, minZ, maxX, maxZ, minY, maxY).map((i) => this.placed[i]);
    return [...pieces, ...this.cubesIn(minX, minZ, maxX, maxZ, minY, maxY)];
  }

  private cubesIn(minX: number, minZ: number, maxX: number, maxZ: number, minY: number, maxY: number): Placed[] {
    if (this.stepped !== 'walker') return [];
    return [...this.cubes.values()].filter(
      (p) =>
        p.x + p.reach >= minX &&
        p.x - p.reach <= maxX &&
        p.z + p.reach >= minZ &&
        p.z - p.reach <= maxZ &&
        band(p.base + p.height) >= band(minY) &&
        band(p.base) <= band(maxY),
    );
  }

  private nearIndices(minX: number, minZ: number, maxX: number, maxZ: number, minY: number, maxY: number): number[] {
    if (this.placed.length === 0) return [];
    const found = new Set<number>();
    const low = Math.max(minY, this.lowBand * CELL);
    const high = Math.min(maxY, this.highBand * CELL);
    for (const key of cells(minX, minZ, maxX, maxZ, low, high)) for (const i of this.grid.get(key) ?? []) found.add(i);
    return [...found].filter((i) => this.placed[i].on && (this.stepped !== 'ghost' || !this.placed[i].door));
  }
}

function cubePiece(c: CubePose): Placed {
  const half = CUBE_SIZE / 2;
  return {
    x: c.x,
    z: c.z,
    cos: Math.cos(c.ry),
    sin: Math.sin(c.ry),
    hw: half,
    hd: half,
    base: c.y - half,
    height: CUBE_SIZE,
    top: () => CUBE_SIZE,
    under: null,
    rock: null,
    mid: c.y,
    reach: Math.hypot(half, half, half),
    on: true,
    door: null,
  };
}

function band(y: number): number {
  return Math.floor(y / CELL);
}

function cells(minX: number, minZ: number, maxX: number, maxZ: number, minY: number, maxY: number): string[] {
  const keys: string[] = [];
  for (let cx = Math.floor(minX / CELL); cx <= Math.floor(maxX / CELL); cx++)
    for (let cz = Math.floor(minZ / CELL); cz <= Math.floor(maxZ / CELL); cz++)
      for (let cy = band(minY); cy <= band(maxY); cy++) keys.push(`${cx},${cz},${cy}`);
  return keys;
}

// How much a structure's top (or another `surface` over its footprint) rises per metre from a local
// point along the local direction (ax, az), measured over a hand's width either side of it, kept
// within the footprint.
function rise(p: Placed, lx: number, lz: number, ax: number, az: number, surface = p.top): number {
  const HAND = 0.05;
  const clampX = (v: number) => Math.max(-p.hw, Math.min(p.hw, v));
  const clampZ = (v: number) => Math.max(-p.hd, Math.min(p.hd, v));
  const [x0, z0] = [clampX(lx - ax * HAND), clampZ(lz - az * HAND)];
  const [x1, z1] = [clampX(lx + ax * HAND), clampZ(lz + az * HAND)];
  const span = Math.hypot(x1 - x0, z1 - z0);
  return span > 1e-9 ? (surface(x1, z1) - surface(x0, z0)) / span : 0;
}

// The nearest of `spots` to `at`, each straight up or down from it or out beside it (where a step up
// counts for nothing), the earliest of any as near.
function nearest(at: Vec3, spots: (Vec3 | null)[]): Vec3 {
  const off = (p: Vec3) => Math.hypot(p.x - at.x, p.z - at.z) || Math.abs(p.y - at.y);
  return spots.filter((p) => p !== null).reduce((best, p) => (off(p) < off(best) ? p : best));
}

// World (x, z) in a structure's local frame.
function local(p: Placed, x: number, z: number): [number, number] {
  const dx = x - p.x;
  const dz = z - p.z;
  return [dx * p.cos - dz * p.sin, dx * p.sin + dz * p.cos];
}

// A local offset back in world axes.
function world(p: Placed, lx: number, lz: number): [number, number] {
  return [lx * p.cos + lz * p.sin, -lx * p.sin + lz * p.cos];
}

// How high a structure's underside is at a local point.
function undersideOf(p: Placed, lx: number, lz: number): number {
  return p.under ? p.base + p.under(lx, lz) : p.base;
}

// Whether there's any of a structure at a local point of its footprint: a terrain comes to nothing
// where its top is down at its underside.
function stands(p: Placed, lx: number, lz: number): boolean {
  return !p.rock || p.top(lx, lz) > (p.under?.(lx, lz) ?? 0);
}

// Whether the structure is a wall to this body at a local point: it reaches the body's height
// band there and is too tall to step onto.
function blocks(p: Placed, lx: number, lz: number, body: Body): boolean {
  if (p.base >= body.head) return false;
  return p.base + p.top(lx, lz) > body.reach && undersideOf(p, lx, lz) < body.head && stands(p, lx, lz);
}

// The side of a piece's box a ray going (dx, dy, dz) in its frame comes in by, through the pair of
// them square to its local x, z or y.
function entrySide(axis: number, dx: number, dy: number, dz: number): Face {
  if (axis === 0) return dx < 0 ? 2 : 3;
  if (axis === 1) return dz < 0 ? 4 : 5;
  return dy < 0 ? 0 : 1;
}

function inside(p: Placed, x: number, z: number, body: Body): boolean {
  const [lx, lz] = local(p, x, z);
  return Math.abs(lx) <= p.hw && Math.abs(lz) <= p.hd && blocks(p, lx, lz, body);
}

// Pushes the body's circle out of the footprint where the structure is a wall: away from the
// nearest point of the rectangle, or out through the nearest side if the centre is inside.
function pushOut(p: Placed, pos: Vec3, body: Body): void {
  if (p.rock) return pushOutOfRock(p, pos, body);
  const [lx, lz] = local(p, pos.x, pos.z);
  const qx = Math.max(-p.hw, Math.min(p.hw, lx));
  const qz = Math.max(-p.hd, Math.min(p.hd, lz));
  if (!blocks(p, qx, qz, body)) return;
  let ex = lx - qx;
  let ez = lz - qz;
  const dist = Math.hypot(ex, ez);
  if (dist >= body.radius) return;
  if (dist > 1e-9) {
    const k = (body.radius - dist) / dist;
    ex *= k;
    ez *= k;
  } else if (p.hw - Math.abs(lx) < p.hd - Math.abs(lz)) {
    ex = Math.sign(lx || 1) * (p.hw - Math.abs(lx) + body.radius);
    ez = 0;
  } else {
    ex = 0;
    ez = Math.sign(lz || 1) * (p.hd - Math.abs(lz) + body.radius);
  }
  const [wx, wz] = world(p, ex, ez);
  pos.x += wx;
  pos.z += wz;
}

// How far round a body rock is a wall to it, metres. A slope is a wall by how much it rises across
// that, so a body thinner than a player's is no better at climbing one.
function girth(body: Body): number {
  return Math.max(PLAYER_RADIUS, body.radius);
}

const GRAZE = 0.05; // of a body's girth it can be into rock's slopes and still count as clear of them
const PASSES = 3; // times a body is pushed out of rock: one for each side of a corner, and one over

// Pushes the body's circle out of terrain where it's a wall to it, which it is by how it slopes and
// not by its footprint: off the nearest of it, square to the slope there, so a body running into
// the side of a cave slides along it.
function pushOutOfRock(p: Placed, pos: Vec3, body: Body): void {
  if (p.base >= body.head || p.base + p.height <= body.reach) return;
  for (let pass = 0; pass < PASSES; pass++) {
    const [lx, lz] = local(p, pos.x, pos.z);
    const beside = rockBeside(p, lx, lz, body, girth(body));
    if (!beside) return;
    const [wx, wz] = world(p, beside.out[0] * beside.by, beside.out[1] * beside.by);
    pos.x += wx;
    pos.z += wz;
  }
}

// The nearest of terrain that's a wall to a body at a local point, within `r` of it: the way out
// of it, level and square to its slope, and how many metres that way the body's side is clear of
// it. Null with none.
function rockBeside(
  p: Placed,
  lx: number,
  lz: number,
  body: Body,
  r: number,
): { out: readonly [number, number]; by: number } | null {
  const at = (dx: number, dz: number) =>
    Math.abs(lx + dx) <= p.hw && Math.abs(lz + dz) <= p.hd && blocks(p, lx + dx, lz + dz, body);
  if (at(0, 0)) {
    // Its middle is in it: out down whichever slope is the shorter way.
    const ways = [
      { slope: slopeAt(p, p.top, lx, lz), deep: p.base + p.top(lx, lz) - body.reach },
      ...(p.under
        ? [{ slope: slopeAt(p, (x, z) => -p.under!(x, z), lx, lz), deep: body.head - undersideOf(p, lx, lz) }]
        : []),
    ].map(({ slope: [sx, sz], deep }) => {
      const steep = Math.max(1e-6, Math.hypot(sx, sz));
      return { out: [-sx / steep, -sz / steep] as const, by: deep / steep + r };
    });
    return ways.reduce((a, b) => (b.by < a.by ? b : a));
  }
  let near: { t: number; dir: readonly [number, number] } | null = null;
  for (const dir of AROUND) {
    if (!at(dir[0] * r, dir[1] * r)) continue;
    let [clear, t] = [0, r];
    for (let k = 0; k < 6; k++) {
      const mid = (clear + t) / 2;
      if (at(dir[0] * mid, dir[1] * mid)) t = mid;
      else clear = mid;
    }
    if (!near || t < near.t) near = { t, dir };
  }
  if (!near) return null;
  const { t, dir } = near;
  const [qx, qz] = [lx + dir[0] * t, lz + dir[1] * t];
  // It's the top rising past the feet's reach that's in the way, or the underside coming down past
  // the head: whichever hadn't, a hair nearer.
  const back = Math.max(0, t - r / 32);
  const rises = p.base + p.top(lx + dir[0] * back, lz + dir[1] * back) <= body.reach || !p.under;
  const [sx, sz] = rises ? slopeAt(p, p.top, qx, qz) : slopeAt(p, (x, z) => -p.under!(x, z), qx, qz);
  const steep = Math.hypot(sx, sz);
  const facing = steep > 1e-6 ? (sx * dir[0] + sz * dir[1]) / steep : 0;
  if (facing <= 0) return { out: [-dir[0], -dir[1]], by: r - t };
  return { out: [-sx / steep, -sz / steep], by: r - t * facing };
}

// How much a surface over a structure's footprint rises per metre along local x and z.
function slopeAt(p: Placed, surface: (lx: number, lz: number) => number, lx: number, lz: number): [number, number] {
  return [rise(p, lx, lz, 1, 0, surface), rise(p, lx, lz, 0, 1, surface)];
}
