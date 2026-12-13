// What a day's wind rolls along the ground (days.ts, an Air's `tumblers`: the desert's dust
// bunnies): big, airy balls of tangled strands, a few of them round the camera, each tumbled
// downwind in gusts over whatever ground is under it, bouncing as it goes, off a ledge and down it, and stopped by
// whatever stands in its way, where it dwindles to nothing and another starts somewhere else.
// They're only drawn, each client's own: nothing of them is the sim's, kept or sent, and nothing
// meets one. All of them are instances of one mesh.
import {
  type Color3,
  DynamicTexture,
  Matrix,
  Mesh,
  MeshBuilder,
  Quaternion,
  StandardMaterial,
  Texture,
  Vector3,
  VertexBuffer,
  type Scene,
} from '@babylonjs/core';
import type { Structures } from '@world/shared';
import { css } from './colours';
import type { Tumblers } from './days';

const RANGE = { from: 8, to: 60 }; // metres from the camera one starts within, and is kept within
const SKY = 25; // metres over one that have to be clear: none rolls about indoors
const LOOK_EVERY = 0.6; // seconds between one's looks up for a roof
const GROWS = 0.5; // seconds one takes to come and to go
const LASTS = [14, 32] as const; // seconds one rolls before it goes
const GRAVITY = 7; // m/s², a third of a body's: it's all but air
const STEP = 0.3; // metres of ledge one rolls up onto
const BOUNCE = 0.55; // the share of a landing's speed it comes back up with
const HOP = { every: 0.9, up: [1.6, 3.4] } as const; // seconds between hops in a gust, and m/s up
const TUMBLE = 1.1; // radians a second it turns over sideways, at the most
const GUST = { seconds: [3, 7], lull: 0.15 } as const; // a gust's length, and the share of its speed between two
const VEER = 0.35; // radians either side of downwind one wanders
const LUMPS = [0.72, 1.08] as const; // a ball's surface, in radii from its middle
const PICTURE = 32; // texels across its picture
const STRANDS = 30; // drawn across it, each a texel wide, the rest of it gaps

type Tumbler = {
  at: Vector3; // its middle
  turn: Quaternion;
  radius: number;
  size: number; // 0 gone to 1 whole
  going: boolean; // dwindling, to start again somewhere else
  rise: number; // m/s up
  pace: number; // m/s at the height of a gust
  gust: number; // where in its gusts it is, in radians
  gusts: number; // radians a second
  veer: number; // where in its wander it is
  left: number; // seconds it has left to roll
  looked: number; // seconds since it last looked up
};

export class TumblerField {
  private readonly mesh: Mesh;
  private readonly material: StandardMaterial;
  private readonly tumblers: Tumbler[];
  private readonly matrices: Float32Array;
  private readonly downwind: number;
  private readonly matrix = new Matrix();
  private readonly scale = new Vector3();
  private readonly axis = new Vector3();
  private readonly roll = new Quaternion();

  constructor(
    name: string,
    private readonly spec: Tumblers,
    wind: readonly [x: number, z: number],
    scene: Scene,
    private readonly structures: Structures,
  ) {
    this.downwind = Math.atan2(wind[1], wind[0]);
    this.material = strands(name, spec, scene);
    this.mesh = ball(name, scene);
    this.mesh.material = this.material;
    this.matrices = new Float32Array(16 * spec.count);
    this.mesh.thinInstanceSetBuffer('matrix', this.matrices, 16, false);
    this.tumblers = Array.from({ length: spec.count }, () => ({
      at: new Vector3(),
      turn: Quaternion.Identity(),
      radius: 0,
      size: 0,
      going: true,
      rise: 0,
      pace: 0,
      gust: 0,
      gusts: 0,
      veer: 0,
      left: 0,
      looked: 0,
    }));
    this.mesh.setEnabled(false);
  }

  // Once a frame: `shown` of them are drawn (0: none, their day isn't the one drawn), round `eye`,
  // lit by `light` as the ground is.
  update(dt: number, shown: number, eye: Vector3, light: Color3): void {
    this.mesh.setEnabled(shown > 0);
    if (shown <= 0) return;
    this.material.emissiveColor.copyFrom(light);
    let started = false;
    this.tumblers.forEach((t, i) => {
      if (t.going && t.size <= 0) {
        // One start a frame at the most: each asks the world where there's ground and sky.
        if (!started) this.start(t, eye);
        started = true;
      } else this.blow(t, dt, eye);
      const size = t.radius * t.size * shown;
      Matrix.ComposeToRef(this.scale.setAll(size), t.turn, t.at, this.matrix);
      this.matrix.copyToArray(this.matrices, 16 * i);
    });
    this.mesh.thinInstanceBufferUpdated('matrix');
  }

  // Sets one down somewhere round `eye` on open ground under the sky, or leaves it for the next frame.
  private start(t: Tumbler, eye: Vector3): void {
    const { radius, speed } = this.spec;
    const [bearing, far] = [Math.random() * 2 * Math.PI, between([RANGE.from, RANGE.to])];
    const [x, z] = [eye.x + Math.cos(bearing) * far, eye.z + Math.sin(bearing) * far];
    const y = this.structures.groundAt(x, z, eye.y);
    t.radius = between(radius);
    if (!this.structures.fits(x, z, y, 2 * t.radius, t.radius) || !this.open(x, y, z)) return;
    t.at.set(x, y + t.radius, z);
    t.going = false;
    t.rise = 0;
    t.pace = between(speed);
    t.gust = Math.random() * 2 * Math.PI;
    t.gusts = (2 * Math.PI) / between(GUST.seconds);
    t.veer = Math.random() * 2 * Math.PI;
    t.left = between(LASTS);
    t.looked = Math.random() * LOOK_EVERY;
  }

  private open(x: number, y: number, z: number): boolean {
    return this.structures.clear({ x, y: y + 0.3, z }, { x, y: y + SKY, z });
  }

  private blow(t: Tumbler, dt: number, eye: Vector3): void {
    t.size = Math.max(0, Math.min(1, t.size + (t.going ? -dt : dt) / GROWS));
    t.left -= dt;
    t.looked += dt;
    t.gust += t.gusts * dt;
    t.veer += 0.7 * dt;
    const blown = GUST.lull + (1 - GUST.lull) * Math.max(0, Math.sin(t.gust)) ** 2;
    const heading = this.downwind + VEER * Math.sin(t.veer);
    const step = t.pace * blown * dt;
    const [dx, dz] = [Math.cos(heading), Math.sin(heading)];
    const to = { x: t.at.x + dx * (step + t.radius), y: t.at.y, z: t.at.z + dz * (step + t.radius) };
    if (this.structures.clear(t.at, to)) {
      t.at.x += dx * step;
      t.at.z += dz * step;
      // Rolled as far round as it went along.
      Quaternion.RotationAxisToRef(this.axis.set(dz, 0, -dx), step / t.radius, this.roll);
      this.roll.multiplyToRef(t.turn, t.turn);
      Quaternion.RotationAxisToRef(this.axis.set(dx, 0, dz), TUMBLE * Math.cos(t.veer) * blown * dt, this.roll);
      this.roll.multiplyToRef(t.turn, t.turn);
    } else t.going = true;

    const feet = t.at.y - t.radius;
    const ground = this.structures.groundAt(t.at.x, t.at.z, feet + STEP);
    if (feet > ground || t.rise > 0) {
      t.rise -= GRAVITY * dt;
      t.at.y += t.rise * dt;
      if (t.at.y - t.radius <= ground) {
        t.at.y = ground + t.radius;
        t.rise = t.rise < -2 ? -t.rise * BOUNCE : 0;
      }
    } else {
      t.at.y = ground + t.radius;
      if (Math.random() < (blown * dt) / HOP.every) t.rise = between(HOP.up);
    }

    if (t.looked >= LOOK_EVERY) {
      t.looked = 0;
      const away = Math.hypot(t.at.x - eye.x, t.at.z - eye.z);
      if (t.left <= 0 || away > RANGE.to || !this.open(t.at.x, ground, t.at.z)) t.going = true;
    }
  }
}

function between([least, most]: readonly [number, number]): number {
  return least + Math.random() * (most - least);
}

// A lumpy ball a metre in radius.
function ball(name: string, scene: Scene): Mesh {
  const mesh = MeshBuilder.CreateIcoSphere(name, { radius: 1, subdivisions: 2, flat: false, updatable: true }, scene);
  const positions = mesh.getVerticesData(VertexBuffer.PositionKind) ?? [];
  // Vertices at one spot are one lump: the sphere has a few of them along its seams.
  const lump = new Map<string, number>();
  for (let i = 0; i < positions.length; i += 3) {
    const key = [0, 1, 2].map((k) => positions[i + k].toFixed(3)).join(',');
    const out = lump.get(key) ?? between(LUMPS);
    lump.set(key, out);
    for (let k = 0; k < 3; k++) positions[i + k] *= out;
  }
  mesh.setVerticesData(VertexBuffer.PositionKind, positions);
  mesh.isPickable = false;
  mesh.alwaysSelectAsActiveMesh = true;
  return mesh;
}

// What a ball is drawn in: a tangle of thin strands, most of it gaps to see through to its far side.
function strands(name: string, { strands }: Tumblers, scene: Scene): StandardMaterial {
  const picture = new DynamicTexture(`${name}-strands`, PICTURE, scene, false, Texture.NEAREST_SAMPLINGMODE);
  const ctx = picture.getContext();
  for (let k = 0; k < STRANDS; k++) {
    ctx.fillStyle = css(strands[Math.floor(Math.random() ** 1.5 * strands.length)]);
    // A strand runs on a way and bends as it goes, wrapping round the picture's edges.
    let [x, y] = [Math.random() * PICTURE, Math.random() * PICTURE];
    let heading = Math.random() * 2 * Math.PI;
    const bend = (Math.random() - 0.5) * 0.3;
    for (let n = between([8, 26]); n > 0; n--) {
      ctx.fillRect(Math.floor(x), Math.floor(y), 1, 1);
      heading += bend;
      x = (x + Math.cos(heading) + PICTURE) % PICTURE;
      y = (y + Math.sin(heading) + PICTURE) % PICTURE;
    }
  }
  picture.hasAlpha = true;
  picture.update();
  const material = new StandardMaterial(name, scene);
  material.diffuseTexture = picture;
  material.disableLighting = true;
  material.backFaceCulling = false;
  return material;
}
