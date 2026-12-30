// The frost on the world's surfaces (sim/frost.ts), drawn as a crust over each frosted cell: a
// quad a hair off its face (frostQuad), translucent white with the faintest blue so the surface
// still shows through, pixel crystals flecked over it, a sheen that moves with the view as on
// anything shiny, and a few crystals twinkling. Cells are merged by REGION like the structures
// (render/Structures.ts), by where each cell lies, since one piece can run right across the YAML
// Mines. The shader does its own fog, the scene's, since a shader material gets none.
import { BoundingInfo, Effect, ShaderMaterial, Vector3, type Mesh } from '@babylonjs/core';
import { FLOOR, frostQuad, type FrostCell, type Ground, type Structure, type Vec3 } from '@world/shared';
import type { Engine } from './Engine';
import { PER_QUAD, quadMesh, send } from './liveQuads';

const REGION = 48; // metres: cells in the same REGION × REGION square share a mesh
const FEWEST = 256; // the cells a region has room for to begin with, doubled each time it's full
const TEXELS_PER_METRE = 16; // crystals are drawn this fine, as the sand's grains are
// The sheen's light: where the scene's key light comes from (render/Engine.ts), as the frost sees it.
const LIGHT = new Vector3(0.4, 1, -0.6).normalize();

const VERTEX = `
precision highp float;
attribute vec3 position;
attribute vec3 normal;
attribute vec2 uv;
uniform mat4 worldViewProjection;
varying vec3 vPos;
varying vec3 vNormal;
varying vec2 vUv;
void main() {
  vPos = position;
  vNormal = normal;
  vUv = uv;
  gl_Position = worldViewProjection * vec4(position, 1.0);
}
`;

// A glaze thicker in patches a few texels wide and mottled texel by texel, with a few crystals
// catching the light, half of them twinkling on their own clocks, and others glinting only from
// one angle, so they come and go as the eye moves. It's more opaque at a glancing view, as ice
// is, and brightest where the light reflects off it toward the eye.
const FRAGMENT = `
precision highp float;
uniform vec3 cameraPos;
uniform vec3 fogColor;
uniform float fogDensity;
uniform float time;
uniform vec3 lightDir;
varying vec3 vPos;
varying vec3 vNormal;
varying vec2 vUv;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

void main() {
  vec2 texel = floor(vUv * ${TEXELS_PER_METRE.toFixed(1)});
  float fine = hash(texel);
  float clump = hash(floor(texel / 3.0) + 0.5);
  float crust = 0.35 + 0.25 * clump + 0.15 * fine;
  float fleck = step(0.93, fine);
  float blink = fleck * step(0.5, hash(texel + floor(time * 2.0 + fine * 9.0) * 0.37));
  vec3 view = normalize(cameraPos - vPos);
  float glint = step(0.96, hash(texel + floor(dot(view, vec3(5.0, 9.0, 7.0)) * 40.0)));
  vec3 n = normalize(vNormal);
  if (dot(n, view) < 0.0) n = -n;
  float grazing = pow(1.0 - max(dot(n, view), 0.0), 2.0);
  float mirror = max(dot(reflect(-view, n), lightDir), 0.0);
  float sheen = pow(mirror, 20.0);
  float gloss = pow(mirror, 4.0);
  vec3 color = mix(vec3(0.92, 0.96, 1.0), vec3(1.0), fleck * 0.5 + blink * 0.5 + glint) + sheen * 0.4 + gloss * 0.15;
  float alpha =
    crust * 0.72 + 0.25 * fleck + 0.25 * blink + 0.3 * glint + 0.25 * grazing + 0.4 * sheen + 0.1 * gloss;
  float dist = length(cameraPos - vPos);
  float fog = exp(-dist * dist * fogDensity * fogDensity);
  gl_FragColor = vec4(mix(fogColor, color, fog), clamp(alpha, 0.0, 0.92));
}
`;

const BUFFERS = ['positions', 'normals', 'uvs'] as const;
type Buffers = Record<(typeof BUFFERS)[number], Float32Array>;
const roomFor = (cells: number): Buffers => ({
  positions: new Float32Array(cells * PER_QUAD.positions),
  normals: new Float32Array(cells * PER_QUAD.normals),
  uvs: new Float32Array(cells * PER_QUAD.uvs),
});

type Quad = NonNullable<ReturnType<typeof frostQuad>>;

// A square's crusts: a mesh with a slot to each cell.
class Region {
  private room = FEWEST; // slots there are
  private buffers = roomFor(FEWEST);
  private mesh: Mesh | null = null; // none until it's next sent, and again once it has outgrown the last
  private used = 0; // slots given out, from the first
  private readonly free: number[] = []; // those of them melted since
  private readonly changed = { from: Infinity, to: 0 }; // the slots written since the mesh was last sent any
  private readonly low = new Vector3(Infinity, Infinity, Infinity);
  private readonly high = new Vector3(-Infinity, -Infinity, -Infinity);

  constructor(
    private readonly name: string,
    private readonly engine: Engine,
    private readonly material: ShaderMaterial,
  ) {}

  // Lays a crust. Returns its slot, to `melt` it by.
  lay({ corners, normal, uv: [u0, v0, u1, v1] }: Quad, seedU: number, seedV: number): number {
    const slot = this.free.pop() ?? this.used++;
    if (slot === this.room) this.grow();
    const { positions, normals, uvs } = this.buffers;
    corners.forEach(({ x, y, z }, c) => {
      const at = slot * 12 + c * 3;
      positions.set([x, y, z], at);
      normals.set([normal.x, normal.y, normal.z], at);
      this.low.minimizeInPlaceFromFloats(x, y, z);
      this.high.maximizeInPlaceFromFloats(x, y, z);
    });
    uvs.set(
      [u0, v0, u1, v0, u1, v1, u0, v1].map((at, k) => at + (k % 2 ? seedV : seedU)),
      slot * PER_QUAD.uvs,
    );
    this.touch(slot);
    return slot;
  }

  melt(slot: number): void {
    this.buffers.positions.fill(0, slot * PER_QUAD.positions, (slot + 1) * PER_QUAD.positions);
    this.free.push(slot);
    this.touch(slot);
  }

  // Sends what has changed, if anything has.
  update(): void {
    const { from, to } = this.changed;
    if (from >= to) return;
    if (this.mesh) for (const of of BUFFERS) send(this.mesh, this.buffers, of, from, to - from);
    else {
      this.mesh = quadMesh(this.name, this.buffers, this.engine.scene);
      this.mesh.material = this.material;
      this.mesh.freezeWorldMatrix();
    }
    this.mesh.setBoundingInfo(new BoundingInfo(this.low, this.high));
    this.mesh.setEnabled(this.used > this.free.length);
    this.changed.from = Infinity;
    this.changed.to = 0;
  }

  private touch(slot: number): void {
    this.changed.from = Math.min(this.changed.from, slot);
    this.changed.to = Math.max(this.changed.to, slot + 1);
  }

  private grow(): void {
    const was = this.buffers;
    this.buffers = roomFor((this.room *= 2));
    for (const of of BUFFERS) this.buffers[of].set(was[of]);
    this.mesh?.dispose();
    this.mesh = null;
  }
}

export class FrostLayer {
  private readonly regions = new Map<string, Region>();
  private readonly laid = new Map<string, { region: Region; slot: number }>(); // each frosted cell's crust
  private readonly material: ShaderMaterial;
  private time = 0;

  constructor(
    private readonly engine: Engine,
    private readonly structures: readonly Structure[],
    private readonly ground: Ground,
  ) {
    const scene = engine.scene;
    Effect.ShadersStore['frostVertexShader'] = VERTEX;
    Effect.ShadersStore['frostFragmentShader'] = FRAGMENT;
    this.material = new ShaderMaterial('frost', scene, 'frost', {
      attributes: ['position', 'normal', 'uv'],
      uniforms: ['worldViewProjection', 'cameraPos', 'fogColor', 'fogDensity', 'time', 'lightDir'],
      needAlphaBlending: true,
    });
    this.material.backFaceCulling = false;
    // Pulled toward the eye in depth: FROST_LIFT off a face is centimetres, and a far-off face's
    // depth, interpolated across a big triangle, wobbles by more than that, so a crust left at its
    // lift alone sinks into the floor in patches as the camera moves.
    this.material.zOffset = -2;
    this.material.zOffsetUnits = -2;
    this.material.setVector3('lightDir', LIGHT);
  }

  // Freezes or melts one cell, seen from the next update.
  set(cell: FrostCell, on: boolean): void {
    const id = cell.join(':');
    const crust = this.laid.get(id);
    if (on === (crust !== undefined)) return;
    if (crust) {
      crust.region.melt(crust.slot);
      this.laid.delete(id);
      return;
    }
    const [piece, face] = cell;
    const quad = frostQuad(piece === FLOOR ? null : this.structures[piece], cell, this.ground);
    if (!quad) return;
    // Each face's crystals are laid out from its own corner; a step between faces keeps two that
    // meet from sharing a pattern.
    const region = this.regionAt(quad.corners[0]);
    this.laid.set(id, { region, slot: region.lay(quad, ((piece + 1) % 97) * 11, face * 13) });
  }

  update(dt: number, cameraPos: Vector3): void {
    this.time += dt;
    this.material.setFloat('time', this.time);
    this.material.setVector3('cameraPos', cameraPos);
    this.material.setColor3('fogColor', this.engine.scene.fogColor);
    this.material.setFloat('fogDensity', this.engine.scene.fogDensity);
    for (const region of this.regions.values()) region.update();
  }

  private regionAt({ x, z }: Vec3): Region {
    const key = `${Math.floor(x / REGION)},${Math.floor(z / REGION)}`;
    const region = this.regions.get(key) ?? new Region(`frost-${key}`, this.engine, this.material);
    this.regions.set(key, region);
    return region;
  }
}
