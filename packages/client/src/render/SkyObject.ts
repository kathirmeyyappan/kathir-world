// A picture in the night sky for one SkyContent entry: set in the dome as a star is, in a direction
// of its own that's the same from anywhere in the world, small, and there only by night. Placement,
// size and glow are uniform here; the content file only knows the image and the line it says.
import { Color3, Mesh, MeshBuilder, StandardMaterial, Texture, Vector3 } from '@babylonjs/core';
import type { Rng, SkyContent } from '@world/shared';
import type { Engine } from './Engine';

const RADIANS = Math.PI / 180;
const ACROSS = 6.5 * RADIANS; // the angle its longer side takes up
const FAR = 3000; // metres from the eye it's drawn at: past all that's kept of the world (Skyline.ts)
const SIZE = 2 * FAR * Math.tan(ACROSS / 2);
const SPACING = 26 * RADIANS; // between any two, at the least
const LOW = 14 * RADIANS; // how far over the horizon they're set: clear of its haze,
const HIGH = 48 * RADIANS; // and no higher than a look up from the ground finds

export class SkyObject {
  readonly mesh: Mesh;
  private readonly material: StandardMaterial;
  private readonly above = new Vector3();
  private reach = ACROSS / 2; // the angle from its middle a look is on it within

  // `toward`: the direction it's seen in, a unit vector.
  constructor(
    engine: Engine,
    readonly content: SkyContent,
    private readonly toward: Vector3,
  ) {
    const scene = engine.scene;
    this.mesh = MeshBuilder.CreatePlane(`sky-${content.id}`, { size: SIZE }, scene);
    this.mesh.billboardMode = Mesh.BILLBOARDMODE_ALL;
    this.mesh.applyFog = false;
    this.mesh.isPickable = false;

    const mat = new StandardMaterial(`sky-mat-${content.id}`, scene);
    const tex = new Texture(content.image, scene, false, true, Texture.NEAREST_NEAREST_MIPLINEAR);
    tex.hasAlpha = true;
    tex.onLoadObservable.addOnce(() => {
      const internal = tex.getInternalTexture();
      if (!internal) return;
      const aspect = internal.width / internal.height;
      this.mesh.scaling.set(aspect >= 1 ? 1 : aspect, aspect >= 1 ? 1 / aspect : 1, 1);
      this.reach = (ACROSS / 2) * Math.min(aspect, 1 / aspect);
    });
    mat.diffuseTexture = tex;
    mat.emissiveTexture = tex;
    mat.emissiveColor = new Color3(0.7, 0.7, 0.7);
    mat.useAlphaFromDiffuseTexture = true;
    mat.backFaceCulling = false;
    mat.disableLighting = true;
    this.mesh.material = this.material = mat;
  }

  // Sets it in the sky as it's seen from `eye`, as much there as the night is (`night`, 1 by
  // night down to none by day).
  update(eye: Vector3, night: number): void {
    this.toward.scaleToRef(FAR, this.mesh.position).addInPlace(eye);
    this.above.copyFrom(this.mesh.position).y += SIZE * 0.55;
    this.material.alpha = night;
    this.mesh.isVisible = night > 0.02;
  }

  // Whether a look along `look` (a unit vector) is on it.
  under(look: Vector3): boolean {
    return this.mesh.isVisible && Vector3.Dot(look, this.toward) > Math.cos(this.reach);
  }

  setHovered(hovered: boolean): void {
    const v = hovered ? 1 : 0.7;
    this.material.emissiveColor.set(v, v, v);
  }

  // Where a speech bubble should point: just above the object, wherever the eye has got to.
  anchor(): Vector3 {
    return this.above;
  }
}

// Spreads the objects round the sky, well apart. Driven by a seeded rng so everyone in a room sees
// the same sky.
export function placeSkyObjects(engine: Engine, contents: SkyContent[], rng: Rng): SkyObject[] {
  const placed: Vector3[] = [];
  return contents.map((content) => {
    let toward = Vector3.Up();
    for (let attempt = 0; attempt < 200; attempt++) {
      const [round, up] = [rng() * 2 * Math.PI, LOW + rng() * (HIGH - LOW)];
      toward = new Vector3(Math.sin(round) * Math.cos(up), Math.sin(up), Math.cos(round) * Math.cos(up));
      if (placed.every((p) => Vector3.Dot(p, toward) <= Math.cos(SPACING))) break;
    }
    placed.push(toward);
    return new SkyObject(engine, content, toward);
  });
}
