// How an eaten body is drawn (sim/eating.ts): on the tongue that caught it, drawn in toward its
// middle as it's carried to the mouth, and in the mouth not at all; laid, as an egg spotted in the
// colour it was laid in, popping out to its size and rocking as its player works at getting out;
// and out of it, as itself again, the shell flying apart where it stood.
import {
  Color3,
  Color4,
  DynamicTexture,
  Mesh,
  ParticleSystem,
  StandardMaterial,
  Texture,
  Vector3,
  VertexData,
} from '@babylonjs/core';
import { AVATARS, type AvatarId } from '@world/shared';
import type { RemotePlayer } from '../../net/Interpolation';
import type { Engine } from '../Engine';
import { begin, type Fetch } from '../fetchOnce';
import { plusSprites } from '../Poof';
import { createShadowBlob, placeShadow } from './common';
import type { EGG_MODEL } from './eggModel';
import { smooth } from './motion';
import { bytes } from './skinned';

const DRAWN_IN = 0.25; // seconds on a tongue until the body is drawn in to nothing
const POP = 0.18; // seconds an egg takes to swell to its size as it's laid
const ROOM = 0.95; // how many times as tall as the body in it an egg stands
const LEAST = 1.5; // metres the smallest egg stands, whatever is in it
const SHELL = '#ffffff';
const PICTURE = 256; // pixels across the shell's picture
const ROCK = 0.22; // radians it rocks either way while its player's keys are held
const ROCK_RATE = 17; // radians a second the rocking runs at
const ROCK_EASE = 0.12; // seconds the rocking takes to come on and die away
const SHARDS = 26;

type EggModel = typeof EGG_MODEL;
const MODELS = new Map<'egg', Fetch<EggModel>>();

// The egg's model (8 KB, a chunk of its own), sent for by the first call and undefined until it's here.
function eggModel(): EggModel | undefined {
  return begin(MODELS, 'egg', async () => (await import('./eggModel')).EGG_MODEL).value;
}

// How tall the egg a body is laid in stands, in metres: room for the body, and never a small egg.
function heightFor(avatar: AvatarId): number {
  return Math.max(LEAST, AVATARS[avatar].hitbox.top * ROOM);
}

// The model's egg, 1 tall standing on its foot.
function shape(engine: Engine, name: string, model: EggModel): Mesh {
  const mesh = new Mesh(name, engine.scene);
  const data = new VertexData();
  data.positions = Array.from(new Int16Array(bytes(model.positions).buffer), (p) => p / 10000);
  data.normals = Array.from(new Int8Array(bytes(model.normals).buffer), (n) => n / 127);
  data.uvs = Array.from(new Int16Array(bytes(model.uvs).buffer), (u) => u / 1024);
  data.indices = Array.from(new Uint16Array(bytes(model.indices).buffer));
  data.applyToMesh(mesh);
  return mesh;
}

// The shell's picture: the model's disc in the spots' colour, which each spot's patch of shell lies over.
function paint(engine: Engine, colour: string, [middle, radius]: EggModel['disc']): DynamicTexture {
  const tex = new DynamicTexture(`egg-${colour}`, PICTURE, engine.scene, true, Texture.TRILINEAR_SAMPLINGMODE);
  tex.wrapU = tex.wrapV = Texture.CLAMP_ADDRESSMODE;
  const ctx = tex.getContext() as CanvasRenderingContext2D;
  ctx.fillStyle = SHELL;
  ctx.fillRect(0, 0, PICTURE, PICTURE);
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.arc(middle * PICTURE, middle * PICTURE, radius * PICTURE, 0, 2 * Math.PI);
  ctx.fill();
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
    const tall = heightFor(p.avatar);
    if (this.was === 'egg' && stage !== 'egg') this.burst(new Vector3(p.x, feetY + tall / 2, p.z), tall);
    this.was = stage;
    const model = eaten ? eggModel() : undefined;
    if (eaten?.in !== 'egg') {
      this.hide();
      return eaten?.in === 'mouth' ? 1 - smooth(eaten.t / DRAWN_IN) : 1;
    }
    if (!model) return 0;
    const mesh = this.shell(eaten.colour, model);
    const working = eaten.mash > this.mash;
    this.mash = eaten.mash;
    this.rocking += ((working ? 1 : 0) - this.rocking) * (1 - Math.exp(-dt / ROCK_EASE));
    this.clock += dt * ROCK_RATE;
    mesh.setEnabled(true);
    mesh.position.set(p.x, feetY, p.z);
    mesh.rotation.set(Math.sin(this.clock) * ROCK * this.rocking, 0, Math.sin(this.clock * 0.63) * ROCK * this.rocking);
    mesh.scaling.setAll(tall * smooth(eaten.t / POP));
    const shadow = (this.shadow ??= createShadowBlob(this.engine, `egg-shadow-${this.id}`, 1));
    shadow.setEnabled(true);
    shadow.position.set(p.x, feetY, p.z);
    placeShadow(shadow, p, feetY);
    shadow.scaling.scaleInPlace(tall * model.width * 1.2);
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

  private shell(colour: string, model: EggModel): Mesh {
    if (this.mesh && this.colour === colour) return this.mesh;
    this.mesh?.dispose(false, true);
    const scene = this.engine.scene;
    const mesh = shape(this.engine, `egg-${this.id}`, model);
    const material = new StandardMaterial(`egg-${this.id}`, scene);
    const picture = paint(this.engine, colour, model.disc);
    material.diffuseTexture = picture;
    material.emissiveTexture = picture;
    material.emissiveColor = new Color3(0.35, 0.35, 0.35);
    material.specularColor = new Color3(0.06, 0.06, 0.06);
    mesh.material = material;
    mesh.isPickable = false;
    this.colour = colour;
    this.mash = 0;
    this.rocking = 0;
    return (this.mesh = mesh);
  }

  // The shell of an egg `tall` flying apart from `at`, its middle: bits of it thrown out and
  // dropping, gone in a second.
  private burst(at: Vector3, tall: number): void {
    const ps = new ParticleSystem('egg-shell', SHARDS, this.engine.scene);
    plusSprites(this.engine, ps, 1);
    ps.blendMode = ParticleSystem.BLENDMODE_STANDARD;
    ps.emitter = at;
    ps.createSphereEmitter(tall * 0.4);
    ps.minSize = 0.13 * tall;
    ps.maxSize = 0.24 * tall;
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
