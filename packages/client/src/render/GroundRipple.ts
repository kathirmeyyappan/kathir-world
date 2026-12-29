// The ground a dragon rises out of, rippling: a patch of whatever it comes up through (the floor,
// lying flat or risen as a road's bank, or the top of a structure, the terrace's deck or a keep's
// roof) bent into rings that run outward from the body and die away toward the rim, heaved up round
// the body where it breaks through. It is drawn as that surface (the floor's own shader, or the
// structure's own material and its tops' texture mapping), so where it isn't bent it paints the
// very pixels under it and only the bending shows. Built when it opens, over just the stretch of
// that one surface round the body, up and down its slopes (not past a deck's edge, up a step or a
// wall or onto another look), and dropped once it has settled shut.
import { Color3, Mesh, Vector3, VertexBuffer, VertexData, type ShaderMaterial } from '@babylonjs/core';
import { WORLD_GROUND, WORLD_STRUCTURES, isUnevenFloor, type Footing, type Structure } from '@world/shared';
import type { Rise } from './avatars/dragons';
import type { Engine } from './Engine';
import { environmentOf } from './Environment';
import { RELIEF_CREST, RELIEF_FALLOFF, RELIEF_LIGHT, RELIEF_POOL, RELIEF_SIDE, RELIEF_TILT } from './shaders';
import { lookOf, structureMaterial, topUv, type Look } from './Structures';

const RINGS = 48; // rings of vertices from the middle out to the rim
const SEGMENTS = 128; // vertices round each ring
const WAVELENGTH = 5; // metres between crests
const SPEED = 7; // m/s the crests run outward
const SHARPNESS = 2.5; // how narrow a crest is: the top of a cosine to this power
const HEAVE_WIDTH = 1.6; // metres out from the body's edge the heave spreads
// Metres the unbent patch stands over the surface, painting the same pixels: clear of whatever is
// drawn flat on it (a road's paint) and under what stands on it (a kerb, a boost pad).
const LIFT = 0.02;
// Metres: two spots whose slopes account for the rise between them to within this are on one
// surface. Under any step, and over what a surface's pieces stand proud of each other where they
// lap (a road's bank, the end of a climb).
const SAME = 0.1;
const STEP = 0.4; // metres over where a spot's slope leads that its neighbour's ground is read from

export interface RippleLook {
  across: number; // metres
  fade: number; // seconds to open or shut
  height: number; // metres a crest stands at the body's edge, at full strength
  heave: number; // metres the ground is heaved up round the body where it breaks through
  glow: Color3; // what it glows, added to the surface: in a pool brightest round the body, and on the crests
}

export class GroundRipple implements Rise {
  private open = 0; // 0 shut to 1 open
  private time = 0; // seconds since it opened, the waves' clock
  private patch: Patch | null = null;
  private tried = false; // a patch was asked for since it last shut (a surface it can't draw gets none)

  constructor(
    private readonly engine: Engine,
    private readonly name: string,
    private readonly hole: number, // metres across the middle the body comes up through, halved
    private readonly look: RippleLook,
  ) {}

  // `at` is over where the body comes out (its x and z), `ground` the surface there, and `open`
  // whether any of the body is still down in it.
  update(at: Vector3, ground: number, open: boolean, dt: number): void {
    this.open = Math.max(0, Math.min(1, this.open + ((open ? 1 : -1) * dt) / this.look.fade));
    if (open && !this.tried) {
      this.tried = true;
      this.time = 0;
      this.patch = Patch.make(this.engine, this.name, at.x, at.z, ground, this.look);
    }
    if (this.open === 0 && !open) {
      this.patch?.dispose();
      this.patch = null;
      this.tried = false;
      return;
    }
    this.time += dt;
    this.patch?.bend(this.time, this.open, this.hole, this.look.across / 2);
  }

  dispose(): void {
    this.patch?.dispose();
    this.patch = null;
  }
}

// What the ground at a spot is drawn as: the floor (flat or risen), a structure's look, or null for
// what can't be drawn here as it's drawn there (a model's hidden pieces).
const FLOOR = Symbol('floor');
type Drawn = typeof FLOOR | Look | null;

function drawnAs(piece: Structure | null): Drawn {
  if (!piece || piece.floor) return FLOOR;
  return piece.hidden ? null : lookOf(piece);
}

// A vertex of the patch where it lies unbent: the ground there, and the piece that is (null the floor).
interface Lying {
  x: number;
  z: number;
  y: number;
  slope: Footing['slope'];
  piece: Structure | null;
}

function lyingAt(x: number, z: number, reach: number): Lying {
  const { y, slope, piece } = WORLD_STRUCTURES.footing(x, z, reach);
  return { x, z, y, slope, piece: piece === null ? null : WORLD_STRUCTURES.list[piece] };
}

// The rise from a spot to one (dx, dz) metres off if its slope ran on that far.
function riseTo({ slope }: Lying, dx: number, dz: number): number {
  return slope.x * dx + slope.z * dz;
}

// Whether two neighbours are on one surface: drawn alike, with no more between their heights than
// one's slope giving way to the other's, so a step, a wall or an edge is where a surface ends.
function joined(a: Lying | undefined, b: Lying | undefined): boolean {
  if (!a || !b || drawnAs(a.piece) !== drawnAs(b.piece)) return false;
  const [dx, dz] = [b.x - a.x, b.z - a.z];
  const [one, other] = [riseTo(a, dx, dz), riseTo(b, dx, dz)];
  const rise = b.y - a.y;
  return rise >= Math.min(one, other) - SAME && rise <= Math.max(one, other) + SAME;
}

// Metres at most that a straight edge between two neighbours cuts under the crest between their
// slopes: what the ground there would stand up through the patch by.
function sagBetween(a: Lying, b: Lying): number {
  const [dx, dz] = [b.x - a.x, b.z - a.z];
  return Math.abs(riseTo(a, dx, dz) - riseTo(b, dx, dz)) / 4;
}

// The patch's vertices on the surface at its middle, by number: followed out from there, neighbour
// to neighbour, for as far as it runs on.
function surfaceRound(middle: Lying, radius: number): (Lying | undefined)[] {
  const lying: (Lying | undefined)[] = new Array(1 + RINGS * SEGMENTS).fill(undefined);
  lying[0] = middle;
  const reached = [0];
  for (const k of reached) {
    const from = lying[k]!;
    for (const n of neighbours(k)) {
      if (lying[n]) continue;
      const [x, z] = spot(n, middle.x, middle.z, radius);
      const at = lyingAt(x, z, from.y + riseTo(from, x - from.x, z - from.z) + STEP);
      if (!joined(from, at)) continue;
      lying[n] = at;
      reached.push(n);
    }
  }
  return lying;
}

// The mesh: a disc of RINGS × SEGMENTS vertices round a middle one, with only the triangles over
// the surface kept, and each vertex's share of the bending and the glow (`weight`: none along the
// patch's ragged edge, so it meets the surface there unbent and unlit).
class Patch {
  private readonly positions: Float32Array;
  // Of the bending over whatever slope the surface's own look is shaded by (`tilt`), straight up with neither.
  private readonly normals: Float32Array;
  private readonly shares: Float32Array | null; // the floor's, for its shader: each vertex's share of a crest and its weight (a uv)
  private readonly colors: Float32Array | null; // a structure's: its shade and glow
  private readonly heights = new Float32Array(RINGS + 1); // per ring, this frame
  private readonly slopes = new Float32Array(RINGS + 1);

  private constructor(
    private readonly mesh: Mesh,
    private readonly ground: ShaderMaterial | null, // the floor's look, which glows by its own uniforms
    private readonly release: () => void,
    private readonly flat: Float32Array, // where each vertex lies unbent
    private readonly weight: Float32Array,
    private readonly tilt: Float32Array, // the slope of uneven ground under each vertex (x, z), which the floor's look shades
    private readonly look: RippleLook,
  ) {
    const n = weight.length;
    this.positions = new Float32Array(flat);
    this.normals = new Float32Array(n * 3);
    this.shares = ground ? new Float32Array(n * 2) : null;
    this.colors = ground ? null : new Float32Array(n * 4);
  }

  // A patch of the surface at (x, z), `y` up, or null where it can't be drawn as it is drawn (a
  // model's; or the floor in a scene with no floor shader).
  static make(engine: Engine, name: string, x: number, z: number, y: number, look: RippleLook): Patch | null {
    const scene = engine.scene;
    const middle = lyingAt(x, z, y + SAME);
    const drawn = drawnAs(middle.piece);
    const env = drawn === FLOOR ? environmentOf(scene) : null;
    if (drawn === null || (drawn === FLOOR && !env)) return null;
    const radius = look.across / 2;
    const count = 1 + RINGS * SEGMENTS;
    const lying = surfaceRound(middle, radius);
    const flat = new Float32Array(count * 3);
    const weight = new Float32Array(count);
    const tilt = new Float32Array(count * 2);
    let [low, high] = [middle.y, middle.y];
    for (let k = 0; k < count; k++) {
      const at = lying[k];
      const [px, pz] = spot(k, x, z, radius);
      flat.set([px, (at?.y ?? y) + LIFT, pz], k * 3);
      if (!at) continue;
      if (at.piece && isUnevenFloor(at.piece)) tilt.set([at.slope.x, at.slope.z], k * 2);
      const beside = neighbours(k);
      const on = beside.flatMap((n) => (joined(at, lying[n]) ? [lying[n]!] : []));
      weight[k] = on.length === beside.length ? 1 : 0;
      flat[k * 3 + 1] += Math.max(0, ...on.map((n) => sagBetween(at, n)));
      low = Math.min(low, at.y);
      high = Math.max(high, at.y);
    }
    const indices: number[] = [];
    const tri = (a: number, b: number, c: number) => {
      const [p, q, r] = [lying[a], lying[b], lying[c]];
      if (joined(p, q) && joined(q, r) && joined(r, p)) indices.push(a, b, c);
    };
    for (let j = 0; j < SEGMENTS; j++) tri(0, vertex(1, j), vertex(1, j + 1));
    for (let i = 1; i < RINGS; i++)
      for (let j = 0; j < SEGMENTS; j++) {
        const [a, b, c, d] = [vertex(i, j), vertex(i, j + 1), vertex(i + 1, j), vertex(i + 1, j + 1)];
        tri(a, c, b);
        tri(b, c, d);
      }
    if (indices.length === 0) return null;
    const mesh = new Mesh(name, scene);
    const data = new VertexData();
    data.positions = flat;
    data.normals = new Float32Array(count * 3).map((_, i) => (i % 3 === 1 ? 1 : 0));
    data.indices = indices;
    data.uvs = lying.flatMap((at) => (at?.piece && drawn !== FLOOR ? topUv(at.piece, at.x, at.z) : [0, 0]));
    if (drawn !== FLOOR) data.colors = new Float32Array(count * 4).fill(1);
    data.applyToMesh(mesh, true);
    mesh.isPickable = false;
    // Its bounds stand as tall as it ever bends, so it isn't culled while a crest is in view.
    mesh.buildBoundingInfo(
      new Vector3(x - radius, low, z - radius),
      new Vector3(x + radius, high + LIFT + look.heave + look.height, z + radius),
    );
    if (drawn === FLOOR) {
      const ground = env!.rippleGround(x, z, radius, look.glow, WORLD_GROUND.beyond({ x, y, z }));
      mesh.material = ground;
      return new Patch(mesh, ground, () => env!.releaseGround(ground), flat, weight, tilt, look);
    }
    mesh.material = structureMaterial(scene, drawn); // shared with the structures: never disposed here
    return new Patch(mesh, null, () => {}, flat, weight, tilt, look);
  }

  // The rings `time` seconds after opening, at `strength` (0 to 1) of their full height, round a
  // body `hole` metres in radius, dying away to nothing at `radius`.
  bend(time: number, strength: number, hole: number, radius: number): void {
    const height = (r: number) => {
      const d = Math.max(0, r - hole); // metres out from the body's edge
      const heave = this.look.heave * Math.exp(-((d / HEAVE_WIDTH) ** 2));
      const crest = (0.5 + 0.5 * Math.cos((2 * Math.PI * (d - SPEED * time)) / WAVELENGTH)) ** SHARPNESS;
      const reached = Math.max(0, Math.min(1, (SPEED * time - d) / WAVELENGTH)); // the front grows in
      const fade = Math.max(0, 1 - d / Math.max(1e-6, radius - hole));
      return strength * (heave + this.look.height * fade * reached * crest);
    };
    const step = radius / RINGS / 2;
    for (let i = 0; i <= RINGS; i++) {
      const r = (radius * i) / RINGS;
      this.heights[i] = height(r);
      this.slopes[i] = i === 0 ? 0 : (height(r + step) - height(r - step)) / (2 * step);
    }
    this.ground?.setFloat('reliefStrength', strength);
    const n = this.weight.length;
    const normal = new Vector3();
    for (let k = 0; k < n; k++) {
      const [i, j] = ringOf(k);
      const w = this.weight[k];
      const a = (2 * Math.PI * j) / SEGMENTS;
      const [cos, sin] = [Math.cos(a), Math.sin(a)];
      const r = (radius * i) / RINGS;
      const h = w * this.heights[i];
      const crest = Math.min(1, h / this.look.height);
      this.positions[k * 3 + 1] = this.flat[k * 3 + 1] + h;
      const s = w * this.slopes[i];
      normal.set(-s * cos - this.tilt[k * 2], 1, -s * sin - this.tilt[k * 2 + 1]).normalize();
      this.normals.set([normal.x, normal.y, normal.z], k * 3);
      this.shares?.set([crest, w], k * 2);
      if (this.colors) {
        const shade = reliefShade(normal);
        const lit = w * reliefLight(r / radius, crest, strength);
        this.colors.set(
          [shade + this.look.glow.r * lit, shade + this.look.glow.g * lit, shade + this.look.glow.b * lit, 1],
          k * 4,
        );
      }
    }
    this.mesh.updateVerticesData(VertexBuffer.PositionKind, this.positions);
    this.mesh.updateVerticesData(VertexBuffer.NormalKind, this.normals);
    if (this.shares) this.mesh.updateVerticesData(VertexBuffer.UVKind, this.shares);
    if (this.colors) this.mesh.updateVerticesData(VertexBuffer.ColorKind, this.colors);
  }

  dispose(): void {
    this.mesh.dispose(false, false);
    this.release();
  }
}

// The floor shader's reliefLight and reliefShade (shaders.ts), for a structure's top, lit by its vertices.
function reliefLight(out: number, crest: number, strength: number): number {
  return strength * RELIEF_POOL * Math.max(0, 1 - out) ** RELIEF_FALLOFF + RELIEF_CREST * crest;
}

function reliefShade(n: Vector3): number {
  return Math.max(0, 1 - RELIEF_TILT * (1 - n.y) + RELIEF_SIDE * (n.x * RELIEF_LIGHT.x + n.z * RELIEF_LIGHT.z));
}

// Vertex k's ring (0 the middle) and its place round it.
function ringOf(k: number): [number, number] {
  return k === 0 ? [0, 0] : [1 + Math.floor((k - 1) / SEGMENTS), (k - 1) % SEGMENTS];
}

function vertex(ring: number, segment: number): number {
  return 1 + (ring - 1) * SEGMENTS + (((segment % SEGMENTS) + SEGMENTS) % SEGMENTS);
}

function spot(k: number, x: number, z: number, radius: number): [number, number] {
  const [i, j] = ringOf(k);
  const r = (radius * i) / RINGS;
  const a = (2 * Math.PI * j) / SEGMENTS;
  return [x + Math.cos(a) * r, z + Math.sin(a) * r];
}

// The vertices joined to k: the next and last round its ring, and its fellows on the rings either side.
function neighbours(k: number): number[] {
  const [i, j] = ringOf(k);
  if (i === 0) return Array.from({ length: SEGMENTS }, (_, s) => vertex(1, s));
  const out = [vertex(i, j - 1), vertex(i, j + 1), i === 1 ? 0 : vertex(i - 1, j)];
  if (i < RINGS) out.push(vertex(i + 1, j));
  return out;
}
