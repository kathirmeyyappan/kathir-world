// How an eaten body is drawn (sim/eating.ts): on the tongue that caught it, drawn in toward its
// middle as it's carried to the mouth, and in the mouth not at all; laid, as an egg spotted in the
// colour it was laid in, popping out to its size and rocking as its player works at getting out;
// and out of it, as itself again, the shell flying apart where it stood.
import {
  Color3,
  Color4,
  DynamicTexture,
  MeshBuilder,
  ParticleSystem,
  StandardMaterial,
  Texture,
  Vector3,
} from '@babylonjs/core';
import type { Mesh } from '@babylonjs/core';
import { EGG } from '@world/shared';
import type { RemotePlayer } from '../../net/Interpolation';
import type { Engine } from '../Engine';
import { plusSprites } from '../Poof';
import { createShadowBlob, placeShadow } from './common';
import { smooth } from './motion';

const DRAWN_IN = 0.25; // seconds on a tongue until the body is drawn in to nothing
const POP = 0.18; // seconds an egg takes to swell to its size as it's laid
const SHELL = '#f6f1e2';
const TEXTURE = { width: 96, height: 64 }; // pixels round the egg and up it
// Its spots, in the picture's pixels: the middle of each and how far across.
const SPOTS: [number, number, number][] = [
  [12, 20, 15],
  [44, 14, 13],
  [78, 22, 16],
  [28, 42, 14],
  [62, 44, 15],
  [92, 46, 11],
  [8, 56, 9],
  [50, 2, 9],
];
const ROCK = 0.22; // radians it rocks either way while its player's keys are held
const ROCK_RATE = 17; // radians a second the rocking runs at
const ROCK_EASE = 0.12; // seconds the rocking takes to come on and die away
const RINGS = 9;
const SHARDS = 26;

// Half its width at each of RINGS + 1 heights from its foot to its top: blunt below, narrower above.
function profile(): Vector3[] {
  const points: Vector3[] = [];
  for (let i = 0; i <= RINGS; i++) {
    const a = (i / RINGS) * Math.PI;
    const up = (1 - Math.cos(a)) / 2;
    points.push(new Vector3((Math.sin(a) * (1 - 0.22 * up) * EGG.width) / 2, up * EGG.height, 0));
  }
  return points;
}

function paint(engine: Engine, colour: string): DynamicTexture {
  const tex = new DynamicTexture(`egg-${colour}`, TEXTURE, engine.scene, false, Texture.NEAREST_SAMPLINGMODE);
  const ctx = tex.getContext() as CanvasRenderingContext2D;
  ctx.fillStyle = SHELL;
  ctx.fillRect(0, 0, TEXTURE.width, TEXTURE.height);
  ctx.fillStyle = colour;
  // A spot over the picture's edge runs on from its other side, as the egg does.
  for (const [x, y, across] of SPOTS)
    for (const wrap of [-TEXTURE.width, 0, TEXTURE.width]) {
      ctx.beginPath();
      ctx.ellipse(x + wrap, y, across / 2, across / 2, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  tex.update(false);
  return tex;
}

export class Egg {
  private mesh: Mesh | null = null;
  private shadow: Mesh | null = null;
  private colour = '';
  private was: 'mouth' | 'egg' | 'out' | null = null;
  private mash = 0; // its player's seconds of keys held, as last drawn
  private rocking = 0; // how hard it rocks, 0 to 1
  private clock = 0;

  constructor(
    private readonly engine: Engine,
    private readonly id: string,
  ) {}

  // Draws whatever `p` is in, its feet at `feetY`, a frame `dt` seconds on from the last, and
  // returns the size its body is to be drawn at, about its middle: 1 as it is, 0 not at all.
  update(p: RemotePlayer, feetY: number, dt: number): number {
    const eaten = p.dead ? null : p.eaten;
    const stage = eaten?.in ?? null;
    if (this.was === 'egg' && stage !== 'egg') this.burst(new Vector3(p.x, feetY + EGG.height / 2, p.z));
    this.was = stage;
    if (eaten?.in !== 'egg') {
      this.hide();
      return eaten?.in === 'mouth' ? 1 - smooth(eaten.t / DRAWN_IN) : 1;
    }
    const mesh = this.shell(eaten.colour);
    const working = eaten.mash > this.mash;
    this.mash = eaten.mash;
    this.rocking += ((working ? 1 : 0) - this.rocking) * (1 - Math.exp(-dt / ROCK_EASE));
    this.clock += dt * ROCK_RATE;
    mesh.setEnabled(true);
    mesh.position.set(p.x, feetY, p.z);
    mesh.rotation.set(Math.sin(this.clock) * ROCK * this.rocking, 0, Math.sin(this.clock * 0.63) * ROCK * this.rocking);
    mesh.scaling.setAll(smooth(eaten.t / POP));
    const shadow = (this.shadow ??= createShadowBlob(this.engine, `egg-shadow-${this.id}`, EGG.width * 1.2));
    shadow.setEnabled(true);
    shadow.position.set(p.x, feetY, p.z);
    placeShadow(shadow, p, feetY);
    shadow.position.y += feetY;
    return 0;
  }

  hide(): void {
    this.mesh?.setEnabled(false);
    this.shadow?.setEnabled(false);
  }

  dispose(): void {
    this.mesh?.dispose(false, true);
    this.shadow?.dispose(false, true);
  }

  private shell(colour: string): Mesh {
    if (this.mesh && this.colour === colour) return this.mesh;
    this.mesh?.dispose(false, true);
    const scene = this.engine.scene;
    const mesh = MeshBuilder.CreateLathe(`egg-${this.id}`, { shape: profile(), tessellation: 14, closed: true }, scene);
    const material = new StandardMaterial(`egg-${this.id}`, scene);
    const picture = paint(this.engine, colour);
    material.diffuseTexture = picture;
    material.emissiveTexture = picture;
    material.emissiveColor = new Color3(0.35, 0.35, 0.35);
    material.specularColor = new Color3(0.06, 0.06, 0.06);
    material.backFaceCulling = false;
    mesh.material = material;
    mesh.isPickable = false;
    this.colour = colour;
    this.mash = 0;
    this.rocking = 0;
    return (this.mesh = mesh);
  }

  // The shell flying apart from `at`, its middle: bits of it thrown out and dropping, gone in a second.
  private burst(at: Vector3): void {
    const ps = new ParticleSystem('egg-shell', SHARDS, this.engine.scene);
    plusSprites(this.engine, ps, 1);
    ps.blendMode = ParticleSystem.BLENDMODE_STANDARD;
    ps.emitter = at;
    ps.createSphereEmitter(EGG.width / 2);
    ps.minSize = 0.2;
    ps.maxSize = 0.36;
    const spots = Color3.FromHexString(this.colour || SHELL);
    ps.color1 = Color4.FromHexString(`${SHELL}ff`);
    ps.color2 = new Color4(spots.r, spots.g, spots.b, 1);
    ps.colorDead = new Color4(1, 1, 1, 1);
    ps.minLifeTime = 0.45;
    ps.maxLifeTime = 0.9;
    ps.minEmitPower = 2.5;
    ps.maxEmitPower = 5;
    ps.minAngularSpeed = -8;
    ps.maxAngularSpeed = 8;
    ps.gravity = new Vector3(0, -12, 0);
    ps.manualEmitCount = SHARDS;
    ps.targetStopDuration = 1;
    ps.disposeOnStop = true;
    ps.start();
  }
}
