// Marks left in what's soft underfoot (a foot's in snow or sand, Prints.ts, and a tire's,
// TireTracks.ts): flat strips a hair over it in its own colour, each fading out as it ages, the newest
// of them kept, all one mesh.
// They're only drawn, each client's own: nothing of them is kept by the Room or sent.
import {
  DynamicTexture,
  Mesh,
  StandardMaterial,
  Texture,
  VertexBuffer,
  VertexData,
  type Color3,
} from '@babylonjs/core';
import type { Vec3 } from '@world/shared';
import type { Engine } from './Engine';
import type { Soft } from './scenery/days';

const SECONDS = 25; // a mark lasts
const FADE = 8; // the last of those it fades out over
const AGED = 0.1; // seconds between one look at how far they've faded and the next
const LIFT = 0.025; // metres over what it lies on

// A mark's pixels: `#` pressed, `o` pressed deeper and `.` not at all.
const INK = { '#': '#fff', o: '#d6d6d6' } as const; // shares of the soft ground's colour

// A spot something soft is underfoot: what it is, where its top is as it's drawn, and that top's
// rise per metre.
export interface Bed {
  soft: Soft;
  at: Vec3;
  slope: { x: number; z: number };
}

// One end of a mark: its corners to the left and the right of the way it runs.
export type End = readonly [left: Vec3, right: Vec3];

// The end `width` across at a bed, square to the way (x, z), a unit one.
export function endAt({ at, slope }: Bed, way: { x: number; z: number }, width: number): End {
  const corner = (side: number): Vec3 => {
    const [dx, dz] = [way.z * side, -way.x * side];
    return { x: at.x + dx, y: at.y + slope.x * dx + slope.z * dz, z: at.z + dz };
  };
  return [corner(-width / 2), corner(width / 2)];
}

export class Marks {
  private readonly mesh: Mesh;
  private readonly positions: Float32Array;
  private readonly uvs: Float32Array;
  private readonly colors: Float32Array;
  private readonly softs: (Soft | null)[]; // what each was left in
  private readonly born: Float64Array;
  private left = 0; // how many have been left in all
  private clock = 0; // seconds it has run
  private aged = -Infinity; // when they were last looked at for fading
  private last = -Infinity; // when the newest was left

  // `most` marks at once, each a `picture` in rows from its far end to its near one, or with
  // `repeats` as many of it end to end as the mark says; and each lit by what `lit` has its ground
  // lit by (null: that ground isn't there now, and nor is the mark).
  constructor(
    engine: Engine,
    name: string,
    private readonly most: number,
    picture: readonly string[],
    private readonly lit: (soft: Soft) => Color3 | null,
    repeats = false,
  ) {
    const scene = engine.scene;
    const size = { width: picture[0].length, height: picture.length };
    // A picture that repeats has no clear pixels for the smaller sizes of it to blend in as dark.
    const sampling = repeats ? Texture.NEAREST_LINEAR_MIPLINEAR : Texture.NEAREST_SAMPLINGMODE;
    const texture = new DynamicTexture(name, size, scene, repeats, sampling);
    texture.wrapU = Texture.CLAMP_ADDRESSMODE;
    texture.wrapV = repeats ? Texture.WRAP_ADDRESSMODE : Texture.CLAMP_ADDRESSMODE;
    const ctx = texture.getContext();
    picture.forEach((row, j) =>
      [...row].forEach((pixel, i) => {
        if (pixel === '.') return;
        ctx.fillStyle = INK[pixel as keyof typeof INK];
        ctx.fillRect(i, j, 1, 1);
      }),
    );
    texture.hasAlpha = true;
    texture.update();
    const material = new StandardMaterial(name, scene);
    material.diffuseTexture = texture;
    material.useAlphaFromDiffuseTexture = true;
    material.disableLighting = true;
    material.emissiveColor.set(1, 1, 1);
    material.backFaceCulling = false;
    material.zOffset = -2;
    material.zOffsetUnits = -2;

    this.positions = new Float32Array(most * 12);
    this.uvs = new Float32Array(most * 8);
    this.colors = new Float32Array(most * 16);
    this.softs = new Array<Soft | null>(most).fill(null);
    this.born = new Float64Array(most);
    const indices: number[] = [];
    for (let k = 0; k < most; k++) indices.push(k * 4, k * 4 + 1, k * 4 + 2, k * 4, k * 4 + 2, k * 4 + 3);
    this.mesh = new Mesh(name, scene);
    const data = Object.assign(new VertexData(), { positions: this.positions, indices, uvs: this.uvs });
    data.applyToMesh(this.mesh, true);
    this.mesh.setVerticesData(VertexBuffer.ColorKind, this.colors, true, 4);
    this.mesh.hasVertexAlpha = true;
    this.mesh.isPickable = false;
    this.mesh.alwaysSelectAsActiveMesh = true;
    this.mesh.material = material;
    this.mesh.setEnabled(false);
  }

  // Leaves a mark in `soft` from its `near` end to its `far` one, its picture run from `from` to
  // `to` pictures along. Returns its number, to `stretch` it by.
  leave(soft: Soft, near: End, far: End, from = 0, to = 1): number {
    const k = this.left % this.most;
    [near[0], near[1], far[1], far[0]].forEach((corner, c) => this.place(k * 4 + c, corner));
    this.uvs.set([0, from, 1, from, 1, to, 0, to], k * 8);
    this.softs[k] = soft;
    this.born[k] = this.last = this.clock;
    this.tint(k);
    this.send(VertexBuffer.ColorKind, this.colors, k * 16, 16);
    this.lay(k);
    return this.left++;
  }

  // Moves the far end of the mark numbered `mark`, `to` pictures along: false once it's gone.
  stretch(mark: number, far: End, to: number): boolean {
    if (this.left - mark > this.most) return false;
    const k = mark % this.most;
    this.place(k * 4 + 2, far[1]);
    this.place(k * 4 + 3, far[0]);
    this.uvs[k * 8 + 5] = this.uvs[k * 8 + 7] = to;
    this.lay(k);
    return true;
  }

  // Once a frame: ages them.
  update(dt: number): void {
    this.clock += dt;
    const live = this.clock - this.last < SECONDS;
    this.mesh.setEnabled(live);
    if (!live || this.clock - this.aged < AGED) return;
    this.aged = this.clock;
    const kept = Math.min(this.left, this.most);
    for (let k = 0; k < kept; k++) this.tint(k);
    this.send(VertexBuffer.ColorKind, this.colors, 0, kept * 16);
  }

  // A mark's colour as its ground is lit now, and how much of it is left.
  private tint(k: number): void {
    const soft = this.softs[k];
    const light = soft && this.lit(soft);
    const alpha = light ? Math.min(1, Math.max(0, (SECONDS - (this.clock - this.born[k])) / FADE)) : 0;
    for (let c = k * 16; c < (k + 1) * 16; c += 4) {
      if (soft && light) {
        this.colors[c] = soft.print[0] * light.r;
        this.colors[c + 1] = soft.print[1] * light.g;
        this.colors[c + 2] = soft.print[2] * light.b;
      }
      this.colors[c + 3] = alpha;
    }
  }

  private place(vertex: number, { x, y, z }: Vec3): void {
    this.positions.set([x, y + LIFT, z], vertex * 3);
  }

  // Hands the GPU where mark `k` lies.
  private lay(k: number): void {
    this.send(VertexBuffer.PositionKind, this.positions, k * 12, 12);
    this.send(VertexBuffer.UVKind, this.uvs, k * 8, 8);
  }

  private send(kind: string, data: Float32Array, from: number, count: number): void {
    this.mesh.getVertexBuffer(kind)?.updateDirectly(data.subarray(from, from + count), from);
  }
}
