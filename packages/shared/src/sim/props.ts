// A day's props: what it stands in the world for as long as it lasts, each with a place and a
// hitbox of its own, and none of them a structure. An icy day (modes/scenery.ts ICY) hangs
// icicles from the eaves (eaves.ts) while it's light: they grow as its ice forms at dawn and are
// gone with it by dusk, anyone who touches one breaks it off, which costs a body on foot a
// heart, and one broken grows back. Which props a day has is worked out, never sent: from the
// room's scenery (`growthAt`) and the eaves, alike by the Room and every client, each prop
// known by its place in that list. All that's kept, and sent, is which are broken and since when.
import { dayAt, daylightAt, ICY, turnAt, type Scenery } from '../modes/scenery';
import { classOf, type HitShape } from './classes';
import type { Structures } from './collision';
import { touches } from './combat';
import { TICK_RATE } from './constants';
import { captive } from './eating';
import { findEaves, type Eave, type Eaved } from './eaves';
import { capsuleFeetY } from './health';
import { ICE } from './ice';
import { createRng } from './rng';
import type { PlayerState, Vec3 } from './types';

export type PropKind = 'icicle';

export interface PropSpec {
  hurts: number; // hearts touching one costs a body on foot
}
export const PROPS: Record<PropKind, PropSpec> = { icicle: { hurts: 1 } };

// An icicle: where it hangs from, and how far down it reaches full grown.
export interface Prop {
  kind: PropKind;
  x: number;
  y: number;
  z: number;
  length: number;
}

export const ICICLE = {
  length: { least: 0.6, most: 2.4 }, // metres, most of them nearer the least
  gap: { least: 0.3, most: 1.3 }, // metres from one to the next along an eave
  bare: 0.2, // the share of eaves with none
  inset: 0.12, // metres in from the eave's edge one hangs
  girth: { least: 0.05, more: 0.07 }, // its radius where it hangs: metres, and more by its length
  gone: 45, // seconds one broken off is gone
  regrows: 20, // seconds it takes to grow back
} as const;

// An icicle's radius where it hangs, `length` metres long full grown.
export function girthOf(length: number): number {
  return ICICLE.girth.least + ICICLE.girth.more * length;
}

// The middle of the part of `shape` nearest `c`, where a touch of `c` is judged from: a capsule's
// axis at that height, or the nearest sphere's middle.
function coreOf(shape: HitShape, c: Vec3): Vec3 {
  if (shape.kind === 'capsule') {
    const feet = capsuleFeetY(shape.eye.y);
    return { x: shape.eye.x, y: Math.max(feet, Math.min(feet + shape.box.top, c.y)), z: shape.eye.z };
  }
  const off = (s: Vec3 & { r: number }) => Math.hypot(s.x - c.x, s.y - c.y, s.z - c.z) - s.r;
  return shape.spheres.reduce((near, s) => (off(s) < off(near) ? s : near));
}

// The props a room's day has: which set of them (one seed, one set), and how far grown, 0 to 1.
export interface Growth {
  seed: number;
  grown: number;
}

// What the day `scenery` is in has standing at `tick`, or null for a day with none: an icy day's
// icicles, a new set each turn of its clock, grown as its ice is whole and none by night.
export function growthAt(scenery: Scenery, tick: number): Growth | null {
  if (!ICY[dayAt(scenery, tick)]) return null;
  const light = daylightAt(scenery, tick).light;
  return {
    seed: scenery.seed + turnAt(scenery.time, tick),
    grown: Math.max(0, Math.min(1, (light - ICE.forms) / (ICE.whole - ICE.forms))),
  };
}

const CELL = 4; // metres to a square of the index of where they are
const SPAN = 4096; // squares the index is across, more than the world is
const FIND_MS = 2; // milliseconds a call spends finding the eaves, until they're found
const STEP = 0.25; // metres down an icicle between the spots a touch is tried at
const LEAST = 0.1; // metres long one has to be to be touched

const cellOf = (x: number, z: number) => (Math.floor(z / CELL) + SPAN / 2) * SPAN + Math.floor(x / CELL) + SPAN / 2;

// A room's props as they stand: the Room's, and each client's copy of them.
export class Props {
  grown = 0;
  private seed: number | null = null;
  private eaves: Eave[] | null = null;
  private laid: Prop[] | null = null;
  private readonly finding: Generator<void, Eave[]>;
  private readonly cells = new Map<number, number[]>();
  private readonly broke = new Map<number, number>(); // the tick each broken one broke at

  constructor(
    private readonly structures: Structures,
    private readonly eaved: Eaved,
  ) {
    this.finding = findEaves(structures, eaved);
  }

  // The day's props, each known by its place here; none until the eaves are found.
  get list(): readonly Prop[] {
    return this.laid ?? [];
  }

  // Every broken one, with the tick it broke at.
  get broken(): [number, number][] {
    return [...this.broke];
  }

  // Follows the room's day at `tick`. The eaves are found a little each call from the first day
  // that hangs anything, so no tick and no frame waits on the whole world's.
  follow(growth: Growth | null, tick: number): void {
    this.grown = growth?.grown ?? 0;
    if (!growth) return;
    if (growth.seed !== this.seed) {
      if (this.seed !== null) this.broke.clear();
      this.seed = growth.seed;
      this.laid = null;
    }
    for (const [id, at] of this.broke)
      if ((tick - at) / TICK_RATE >= ICICLE.gone + ICICLE.regrows) this.broke.delete(id);
    if (!this.eaves) this.find();
    if (!this.laid && this.eaves) this.lay(this.eaves, growth.seed);
  }

  // How far down prop `id` reaches at `tick`: none of its length broken off, and all of it only
  // once the day's are grown and it has grown back.
  reach(id: number, tick: number): number {
    const at = this.broke.get(id);
    const back = at === undefined ? 1 : ((tick - at) / TICK_RATE - ICICLE.gone) / ICICLE.regrows;
    return this.list[id].length * Math.max(0, Math.min(this.grown, back));
  }

  // Breaks `ids` off at `tick`.
  shatter(ids: readonly number[], tick: number): void {
    for (const id of ids) this.broke.set(id, tick);
  }

  // Breaks off every prop one of `bodies` touches at `tick`, and says who touched which: anyone
  // alive and out in the world, by any of their hit shape with nothing standing between.
  touch(bodies: Iterable<PlayerState>, tick: number): { body: PlayerState; prop: number }[] {
    const touched: { body: PlayerState; prop: number }[] = [];
    if (this.grown <= 0 || !this.laid) return touched;
    for (const body of bodies) {
      if (body.dead || captive(body)) continue;
      const shape = classOf(body.avatar).hitShape(body);
      const spots = shape.kind === 'capsule' ? [{ ...shape.eye, r: shape.box.radius }] : shape.spheres;
      const near = new Set<number>();
      for (const { x, z, r } of spots)
        for (let i = Math.floor((x - r - 1) / CELL); i <= Math.floor((x + r + 1) / CELL); i++)
          for (let j = Math.floor((z - r - 1) / CELL); j <= Math.floor((z + r + 1) / CELL); j++)
            for (const id of this.cells.get(cellOf(i * CELL, j * CELL)) ?? []) near.add(id);
      for (const id of near) {
        const prop = this.laid[id];
        const reach = this.reach(id, tick);
        if (reach < LEAST) continue;
        const girth = (girthOf(prop.length) * reach) / prop.length;
        const steps = Math.ceil(reach / STEP);
        for (let k = 0; k <= steps; k++) {
          const down = k / steps;
          const at = { x: prop.x, y: prop.y - reach * down, z: prop.z };
          if (!touches(shape, at, girth * (1 - down))) continue;
          if (!this.structures.clear(coreOf(shape, at), at)) continue;
          this.broke.set(id, tick);
          touched.push({ body, prop: id });
          break;
        }
      }
    }
    return touched;
  }

  private find(): void {
    const until = Date.now() + FIND_MS;
    while (Date.now() < until) {
      const step = this.finding.next();
      if (!step.done) continue;
      this.eaves = [...step.value, ...this.eaved.more];
      return;
    }
  }

  // Hangs the day's icicles along the eaves, by the dice of its seed.
  private lay(eaves: readonly Eave[], seed: number): void {
    const rng = createRng(seed);
    const { length, gap } = ICICLE;
    this.laid = [];
    this.cells.clear();
    for (const { a, b, y, out } of eaves) {
      const run = Math.hypot(b.x - a.x, b.z - a.z);
      if (rng() < ICICLE.bare) continue;
      for (let at = rng() * gap.most; at < run; at += gap.least + rng() * (gap.most - gap.least)) {
        const x = a.x + ((b.x - a.x) * at) / run - out.x * ICICLE.inset;
        const z = a.z + ((b.z - a.z) * at) / run - out.z * ICICLE.inset;
        const cell = cellOf(x, z);
        this.cells.set(cell, [...(this.cells.get(cell) ?? []), this.laid.length]);
        this.laid.push({ kind: 'icicle', x, y, z, length: length.least + (length.most - length.least) * rng() ** 2 });
      }
    }
  }
}
