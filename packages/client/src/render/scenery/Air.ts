// What a day's air carries (days.ts, a Day's `air`: tundra's snow), only drawn and each client's
// own: nothing of it is the sim's, kept or sent, and no two players see the same fleck. Flecks
// fall all round the camera, one mesh whose vertex shader wraps them into a box that goes where
// the camera does, so nothing of them is moved from here, in spells everyone in the room sees
// begin and end together; now and then a whisk of it is blown along the ground somewhere near,
// sometimes past the camera, each a burst of a particle system of its own; and balls of it are
// rolled along the ground (Tumblers.ts). Flecks and whisks aren't drawn while the camera is under a
// roof.
import {
  Color3,
  DynamicTexture,
  Effect,
  Mesh,
  ParticleSystem,
  ShaderMaterial,
  Texture,
  Vector3,
  VertexData,
  type Scene,
} from '@babylonjs/core';
import { spellAt, type Scenery, type Structures } from '@world/shared';
import type { Air } from './days';
import { TumblerField } from './Tumblers';

// The box round the camera the flecks fall in, in metres: the camera is in its middle.
const BOX = { across: 36, high: 24 };
const SWAY = 0.35; // metres a fleck wanders either side of its fall
const NEAR = { none: 0.6, whole: 2 }; // metres from the camera a fleck fades in over
const FAINT = 0.5; // how solid a fleck at the box's edge is, of one up close
const WRAP = 3600; // seconds the flecks' clock runs before it starts again
export const SKY = 25; // metres up a roof shelters what's under it: one higher lets it blow in
const LOOK_EVERY = 0.25; // seconds between looks up for a roof
const EASE = 2; // a second, of the way in or out from under a roof
const SPELL_EASE = 12; // seconds a spell of it takes to come on, and to clear

// A whisk: the nearest to the camera one starts, how far upwind one blown past the camera does and
// how often one is, how much room over the ground it needs, and its flecks.
const WHISK = {
  nearest: 6,
  upwind: 11,
  past: 0.25,
  room: 6,
  rate: 110, // flecks a second while it blows
  life: [0.5, 1.2], // seconds a fleck lasts
  across: 0.3, // metres either side of its middle they start
  curl: 0.5, // radians a second its heading may turn
} as const;

Effect.ShadersStore['worldAirVertexShader'] = `
precision highp float;
attribute vec3 position; // where in the box it starts, 0 to 1 each way
attribute vec2 uv; // its corner, -1 to 1
uniform mat4 view;
uniform mat4 projection;
uniform vec3 eye;
uniform vec3 box;
uniform vec3 drift; // m/s
uniform float time;
uniform float size; // metres across
uniform float pixel; // metres a pixel covers a metre off
uniform float amount;
uniform float share; // of the flecks, how many are in the air
varying float solid;
void main() {
  solid = 0.0;
  if (fract(position.y * 61.0 + position.z * 17.0) >= share) {
    gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
    return;
  }
  float own = fract(position.x * 37.0 + position.z * 91.0);
  vec3 p = position * box + drift * time * (0.75 + 0.5 * own);
  p.x += ${SWAY.toFixed(2)} * sin(time * (0.6 + own) + position.y * 40.0);
  p.z += ${SWAY.toFixed(2)} * cos(time * (0.5 + own) + position.x * 40.0);
  p = mod(p - eye + 0.5 * box, box) - 0.5 * box;
  vec4 v = view * vec4(p + eye, 1.0);
  // Never under a pixel across, or it would flicker in and out as it fell.
  v.xy += uv * max(0.5 * size * (0.6 + 0.8 * own), 0.5 * pixel * v.z);
  gl_Position = projection * v;
  vec3 off = abs(p) / (0.5 * box);
  float edge = max(off.x, max(off.y, off.z));
  solid = amount * (1.0 - smoothstep(0.7, 1.0, edge)) * mix(1.0, ${FAINT.toFixed(2)}, edge)
    * smoothstep(${NEAR.none.toFixed(1)}, ${NEAR.whole.toFixed(1)}, length(p));
}`;
Effect.ShadersStore['worldAirFragmentShader'] = `
precision highp float;
uniform vec3 colour;
varying float solid;
void main() {
  gl_FragColor = vec4(colour, solid);
}`;

// How a day's air is falling: how much of it, 0 to 1, and whether hard.
export interface Falling {
  amount: number;
  hard: boolean;
}

export const STILL: Falling = { amount: 0, hard: false };

// How a day's air is falling at `tick`: all of it, or what the spell it's in has come to.
export function fallingAt(air: Air, scenery: Scenery, tick: number): Falling {
  const spells = air.falling?.spells;
  if (!spells) return { amount: 1, hard: false };
  const spell = spellAt(spells, scenery, tick);
  if (!spell) return STILL;
  return { amount: Math.min(1, spell.run / SPELL_EASE, spell.left / SPELL_EASE), hard: spell.hard };
}

export class AirField {
  private readonly flecks: { mesh: Mesh; material: ShaderMaterial; count: number } | null = null;
  private readonly whisks: Whisk[];
  private readonly tumblers: TumblerField | null;
  private readonly drift = new Vector3();
  private readonly lit = new Color3();
  private time = 0;
  private open = 1; // 0 under a roof to 1 under the sky
  private sky = true;
  private looked = 0; // seconds since the last look up

  constructor(
    name: string,
    private readonly air: Air,
    private readonly scene: Scene,
    private readonly structures: Structures,
  ) {
    const { falling, whisks, tumblers } = air;
    if (falling) {
      const material = fleckMaterial(name, falling.size, scene);
      const count = Math.max(falling.flecks, falling.hard?.flecks ?? 0);
      const mesh = fleckMesh(name, count, scene);
      mesh.material = material;
      this.flecks = { mesh, material, count };
    }
    this.whisks = Array.from(
      { length: whisks.count },
      (_, i) => new Whisk(`${name}-whisk-${i}`, air, scene, structures),
    );
    this.tumblers = tumblers ? new TumblerField(`${name}-tumblers`, tumblers, air.wind, scene, structures) : null;
  }

  // Once a frame: `shown` of it is drawn (0: none, its day isn't the one drawn), in `light`,
  // its flecks `falling`.
  update(dt: number, shown: number, light: Color3, falling: Falling): void {
    const camera = this.scene.activeCamera;
    if (!camera) return;
    const eye = camera.globalPosition;
    this.looked += dt;
    if (shown > 0 && this.looked >= LOOK_EVERY) {
      this.looked = 0;
      this.sky = this.structures.clear(eye, { x: eye.x, y: eye.y + SKY, z: eye.z });
    }
    this.open = Math.max(0, Math.min(1, this.open + (this.sky ? dt : -dt) * EASE));
    const amount = shown * this.open;
    const [r, g, b] = this.air.colour;
    this.lit.set(r * light.r, g * light.g, b * light.b);

    const fall = amount * falling.amount;
    this.flecks?.mesh.setEnabled(fall > 0);
    const spec = this.air.falling;
    if (this.flecks && spec && fall > 0) {
      const { mesh, material, count } = this.flecks;
      const hard = falling.hard ? spec.hard : undefined;
      const { flecks, speed } = hard ?? spec;
      const gale = hard?.gale ?? 1;
      this.drift.set(this.air.wind[0] * gale, -speed, this.air.wind[1] * gale);
      material.setFloat('share', flecks / count);
      this.time = (this.time + dt) % WRAP;
      // At the camera, so of everything seen through it's sorted as the nearest and drawn last.
      mesh.position.copyFrom(eye);
      material.setVector3('eye', eye);
      material.setVector3('drift', this.drift);
      material.setFloat('time', this.time);
      material.setFloat('pixel', (2 * Math.tan(camera.fov / 2)) / this.scene.getEngine().getRenderHeight());
      material.setFloat('amount', fall);
      material.setColor3('colour', this.lit);
    }
    for (const whisk of this.whisks) whisk.update(dt, amount >= 1, eye, this.lit, light);
    this.tumblers?.update(dt, shown, eye, light);
  }
}

// One whisk of a day's air: a burst of flecks blown along the ground from somewhere near the
// camera, then nothing until its next.
class Whisk {
  private readonly flecks: ParticleSystem;
  private readonly at = new Vector3(); // where it's blowing from
  private readonly pale = new Color3();
  private wait: number; // seconds until it next blows
  private blowing = 0; // seconds it has left
  private heading = 0;
  private curl = 0;

  constructor(
    name: string,
    private readonly air: Air,
    scene: Scene,
    private readonly structures: Structures,
  ) {
    this.flecks = whiskSystem(name, air.whisks.size, scene);
    this.wait = Math.random() * air.whisks.every[1];
  }

  // Once a frame: one may start only while `free`, lit `lit` in the air's colour and `light` bare.
  update(dt: number, free: boolean, eye: Vector3, lit: Color3, light: Color3): void {
    const { whisks, wind } = this.air;
    if (this.blowing > 0) {
      this.blowing -= dt;
      this.heading += this.curl * dt;
      this.at.x += Math.cos(this.heading) * whisks.speed * dt;
      this.at.z += Math.sin(this.heading) * whisks.speed * dt;
      if (this.blowing <= 0) this.flecks.stop();
      return;
    }
    if (!free || (this.wait -= dt) > 0) return;
    this.wait = between(whisks.every);
    const downwind = Math.atan2(wind[1], wind[0]);
    const past = Math.random() < WHISK.past;
    const bearing = past ? downwind + Math.PI + (Math.random() - 0.5) * 0.4 : Math.random() * 2 * Math.PI;
    const far = past ? WHISK.upwind : between([WHISK.nearest, whisks.reach]);
    const [x, z] = [eye.x + Math.cos(bearing) * far, eye.z + Math.sin(bearing) * far];
    const y = this.structures.groundAt(x, z, eye.y);
    const clear = this.structures.clear({ x, y: y + 0.3, z }, { x, y: y + SKY, z });
    if (eye.y - y > WHISK.room || !clear) return;
    this.at.set(x, y + 0.1, z);
    this.heading = downwind + (Math.random() - 0.5) * 0.5;
    this.curl = (Math.random() - 0.5) * 2 * WHISK.curl;
    this.blowing = between(whisks.seconds);
    const [dx, dz] = [Math.cos(this.heading), Math.sin(this.heading)];
    this.flecks.direction1.set(dx - dz * 0.25, 0.02, dz + dx * 0.25);
    this.flecks.direction2.set(dx + dz * 0.25, 0.3, dz - dx * 0.25);
    // Slower than the whisk itself, so they trail out behind it.
    this.flecks.minEmitPower = whisks.speed * 0.15;
    this.flecks.maxEmitPower = whisks.speed * 0.6;
    // Each fleck somewhere between the air's colour and the whisk's palest, so it glints.
    // A particle's colour is taken as the eye sees it, a shader's own as light.
    const [r, g, b] = whisks.pale;
    const shade = lit.toGammaSpace();
    const bright = this.pale.set(r * light.r, g * light.g, b * light.b).toGammaSpace();
    this.flecks.color1.set(shade.r, shade.g, shade.b, whisks.solid);
    this.flecks.color2.set(bright.r, bright.g, bright.b, whisks.solid);
    this.flecks.colorDead.set(shade.r, shade.g, shade.b, 0);
    this.flecks.emitter = this.at;
    this.flecks.emitRate = WHISK.rate;
    this.flecks.start();
  }
}

function between([least, most]: readonly [number, number]): number {
  return least + Math.random() * (most - least);
}

function fleckMaterial(name: string, size: number, scene: Scene): ShaderMaterial {
  const material = new ShaderMaterial(`${name}-flecks`, scene, 'worldAir', {
    attributes: ['position', 'uv'],
    uniforms: ['view', 'projection', 'eye', 'box', 'drift', 'time', 'size', 'pixel', 'amount', 'share', 'colour'],
    needAlphaBlending: true,
  });
  material.backFaceCulling = false;
  material.disableDepthWrite = true;
  material.setVector3('box', new Vector3(BOX.across, BOX.high, BOX.across));
  material.setFloat('size', size);
  return material;
}

// `count` flecks, each four corners at one spot of the box: the shader puts them and spreads them.
function fleckMesh(name: string, count: number, scene: Scene): Mesh {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i < count; i++) {
    const [x, y, z] = [Math.random(), Math.random(), Math.random()];
    for (const [u, v] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ]) {
      positions.push(x, y, z);
      uvs.push(u, v);
    }
    indices.push(4 * i, 4 * i + 1, 4 * i + 2, 4 * i, 4 * i + 2, 4 * i + 3);
  }
  const data = new VertexData();
  data.positions = positions;
  data.uvs = uvs;
  data.indices = indices;
  const mesh = new Mesh(`${name}-flecks`, scene);
  data.applyToMesh(mesh);
  mesh.isPickable = false;
  mesh.alwaysSelectAsActiveMesh = true;
  return mesh;
}

// A whisk's flecks: square, `size` metres across, blown the way the whisk is set to as it starts.
function whiskSystem(name: string, size: readonly [number, number], scene: Scene): ParticleSystem {
  const ps = new ParticleSystem(name, 200, scene);
  const fleck = new DynamicTexture(`${name}-fleck`, 2, scene, false, Texture.NEAREST_SAMPLINGMODE);
  const ctx = fleck.getContext();
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, 2, 2);
  fleck.update();
  ps.particleTexture = fleck;
  ps.blendMode = ParticleSystem.BLENDMODE_STANDARD;
  ps.updateSpeed = 1 / 60; // so lifetimes are seconds and powers metres per second
  ps.minEmitBox.set(-WHISK.across, 0, -WHISK.across);
  ps.maxEmitBox.set(WHISK.across, 0.2, WHISK.across);
  [ps.minLifeTime, ps.maxLifeTime] = WHISK.life;
  [ps.minSize, ps.maxSize] = size;
  ps.gravity.set(0, -0.5, 0);
  ps.emitRate = 0;
  return ps;
}
