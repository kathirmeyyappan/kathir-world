// Prints left in what the day has laid on the floor (a foot's in snow or sand, Environment.tread):
// flat marks a hair over it in its cover's colour, each fading out as it ages, the newest PRINTS of
// them kept, all one mesh.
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
import { AVATARS, EYE_HEIGHT, type AvatarId, type Vec3 } from '@world/shared';
import type { Engine } from './Engine';
import type { Rgb } from './scenery/colours';

const PRINTS = 384;
const SECONDS = 25; // a print lasts
const FADE = 8; // the last of those it fades out over
const LIFT = 0.025; // metres over what it lies on
const SLIM = 0.42; // a print's width, as a share of its length
// A body's print, in its hitbox's radii: how long it is, and how far out from its middle a foot comes down.
const LONG = 0.75;
const APART = 0.4;

// A boot's print from above, toe at the top: `#` its rim, `o` the tread pressed deeper.
const SOLE = [
  '.####.',
  '#oooo#',
  '#oooo#',
  '#oooo#',
  '#oooo#',
  '#oooo#',
  '.####.',
  '......',
  '.####.',
  '#oooo#',
  '.####.',
];
const INK = { '#': '#fff', o: '#d6d6d6' } as const; // shares of its cover's colour

// The print a body leaves as a foot comes down, its eyes at `at` and going the way `heading` goes:
// where the foot is and how long its print.
export function footprintOf(avatar: AvatarId, at: Vec3, heading: number, foot: 0 | 1): { feet: Vec3; length: number } {
  const radius = AVATARS[avatar].hitbox.radius;
  const out = (foot ? 1 : -1) * radius * APART;
  const feet = { x: at.x + Math.cos(heading) * out, y: at.y - EYE_HEIGHT, z: at.z - Math.sin(heading) * out };
  return { feet, length: radius * LONG };
}

export class Prints {
  private readonly mesh: Mesh;
  private readonly material: StandardMaterial;
  private readonly positions = new Float32Array(PRINTS * 12);
  private readonly colors = new Float32Array(PRINTS * 16).fill(1);
  private readonly born = new Float64Array(PRINTS).fill(-Infinity);
  private next = 0;
  private clock = 0; // seconds it has run
  private last = -Infinity; // when the newest print was left

  constructor(engine: Engine) {
    const scene = engine.scene;
    const picture = new DynamicTexture(
      'print',
      { width: SOLE[0].length, height: SOLE.length },
      scene,
      false,
      Texture.NEAREST_SAMPLINGMODE,
    );
    const ctx = picture.getContext();
    SOLE.forEach((row, j) =>
      [...row].forEach((mark, i) => {
        if (mark === '.') return;
        ctx.fillStyle = INK[mark as keyof typeof INK];
        ctx.fillRect(i, j, 1, 1);
      }),
    );
    picture.hasAlpha = true;
    picture.update();
    this.material = new StandardMaterial('prints', scene);
    this.material.diffuseTexture = picture;
    this.material.useAlphaFromDiffuseTexture = true;
    this.material.disableLighting = true;
    this.material.backFaceCulling = false;
    this.material.zOffset = -2;
    this.material.zOffsetUnits = -2;

    const uvs: number[] = [];
    const indices: number[] = [];
    for (let k = 0; k < PRINTS; k++) {
      uvs.push(0, 0, 1, 0, 1, 1, 0, 1);
      indices.push(k * 4, k * 4 + 1, k * 4 + 2, k * 4, k * 4 + 2, k * 4 + 3);
    }
    this.mesh = new Mesh('prints', scene);
    Object.assign(new VertexData(), { positions: this.positions, indices, uvs }).applyToMesh(this.mesh, true);
    this.mesh.setVerticesData(VertexBuffer.ColorKind, this.colors, true, 4);
    this.mesh.hasVertexAlpha = true;
    this.mesh.isPickable = false;
    this.mesh.alwaysSelectAsActiveMesh = true;
    this.mesh.material = this.material;
    this.mesh.setEnabled(false);
  }

  // Leaves a print `length` long at (x, z), `y` up, its toe the way `heading` goes.
  stamp(x: number, y: number, z: number, heading: number, length: number): void {
    const [fx, fz] = [(Math.sin(heading) * length) / 2, (Math.cos(heading) * length) / 2];
    const [rx, rz] = [fz * SLIM, -fx * SLIM];
    const corners = [
      [-rx - fx, -rz - fz],
      [rx - fx, rz - fz],
      [rx + fx, rz + fz],
      [-rx + fx, -rz + fz],
    ];
    corners.forEach(([dx, dz], c) => this.positions.set([x + dx, y + LIFT, z + dz], this.next * 12 + c * 3));
    this.mesh.updateVerticesData(VertexBuffer.PositionKind, this.positions);
    this.born[this.next] = this.last = this.clock;
    this.next = (this.next + 1) % PRINTS;
  }

  // Once a frame: ages the prints, in `colour` (none: there's nothing to be trodden, and none is
  // drawn) lit by `light` as the ground is.
  update(dt: number, colour: Rgb | undefined, light: Color3): void {
    this.clock += dt;
    const live = colour !== undefined && this.clock - this.last < SECONDS;
    this.mesh.setEnabled(live);
    if (!live) return;
    this.material.emissiveColor.set(colour[0] * light.r, colour[1] * light.g, colour[2] * light.b);
    for (let k = 0; k < PRINTS; k++) {
      const left = SECONDS - (this.clock - this.born[k]);
      const alpha = Math.min(1, Math.max(0, left / FADE));
      for (let c = 0; c < 4; c++) this.colors[k * 16 + c * 4 + 3] = alpha;
    }
    this.mesh.updateVerticesData(VertexBuffer.ColorKind, this.colors);
  }
}
