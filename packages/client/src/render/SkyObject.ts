// A picture in the sky for one SkyContent entry: set in the dome as a star is, in a direction that's
// the same from anywhere in the world. Low in the sky it's lost in the horizon's haze, pixel by
// pixel, so one that rises comes up out of it, and the day's clouds pass in front of it. Placement and size are uniform here; the content file only knows the
// image and the line it says.
import { Effect, Mesh, MeshBuilder, ShaderMaterial, Texture, Vector3 } from '@babylonjs/core';
import type { Rng, SkyContent } from '@world/shared';
import type { Engine } from './Engine';
import { CLOUDS, NOISE } from './shaders';

const RADIANS = Math.PI / 180;
const ACROSS = 9.1 * RADIANS; // the angle the longer side of one among the stars takes up
export const MOON_ACROSS = 9.6 * RADIANS; // and the moon's: the biggest thing in the sky
const FAR = 3000; // metres from the eye it's drawn at: past all that's kept of the world (Skyline.ts)
const SPACING = 26 * RADIANS; // between any two, at the least
const LOW = 14 * RADIANS; // how far over the horizon they're set: clear of its haze,
const HIGH = 48 * RADIANS; // and no higher than a look up from the ground finds
const HAZE = 0.16; // how high the horizon's haze reaches, as a direction's y
const SHOWN = 0.7; // how bright a picture is drawn, of its own colours: all of them under a look

Effect.ShadersStore['skyPictureVertexShader'] = `
precision highp float;
attribute vec3 position;
attribute vec2 uv;
uniform mat4 world;
uniform mat4 viewProjection;
varying vec2 vUv;
varying vec3 vWorld;
void main() {
  vec4 at = world * vec4(position, 1.0);
  vWorld = at.xyz;
  vUv = uv;
  gl_Position = viewProjection * at;
}
`;
Effect.ShadersStore['skyPictureFragmentShader'] = `
precision highp float;
varying vec2 vUv;
varying vec3 vWorld;
uniform sampler2D picture;
uniform vec3 eye;
uniform float there;
uniform float level;
uniform float time;
uniform float clouds;
${NOISE}
${CLOUDS}
void main() {
  vec4 c = texture2D(picture, vUv);
  vec3 dir = normalize(vWorld - eye);
  float clear = smoothstep(0.0, ${HAZE.toFixed(2)}, dir.y);
  // The sky's own cloud shows where one is over it.
  float open = clouds > 0.0 ? 1.0 - cloudOver(dir, vec2(0.0)) * clouds : 1.0;
  gl_FragColor = vec4(c.rgb * level, c.a * there * clear * open);
}
`;

export class SkyObject {
  readonly mesh: Mesh;
  private readonly material: ShaderMaterial;
  private readonly above = new Vector3();
  private readonly size: number; // metres across, out where it's drawn
  private reach: number; // the angle from its middle a look is on it within

  // `toward`: the direction it's seen in, a unit vector, followed wherever it's turned to.
  // `across`: the angle its longer side takes up. `there`: how much of it shows, 0 to 1.
  constructor(
    engine: Engine,
    readonly content: SkyContent,
    private readonly toward: Vector3,
    private readonly across: number,
    private readonly there: () => number,
  ) {
    const scene = engine.scene;
    this.size = 2 * FAR * Math.tan(across / 2);
    this.reach = across / 2;
    this.mesh = MeshBuilder.CreatePlane(`sky-${content.id}`, { size: this.size }, scene);
    this.mesh.billboardMode = Mesh.BILLBOARDMODE_ALL;
    this.mesh.applyFog = false;
    this.mesh.isPickable = false;

    const mat = new ShaderMaterial(`sky-mat-${content.id}`, scene, 'skyPicture', {
      attributes: ['position', 'uv'],
      uniforms: ['world', 'viewProjection', 'eye', 'there', 'level', 'time', 'clouds'],
      samplers: ['picture'],
      needAlphaBlending: true,
    });
    const tex = new Texture(content.image, scene, false, true, Texture.NEAREST_NEAREST_MIPLINEAR);
    tex.onLoadObservable.addOnce(() => {
      const internal = tex.getInternalTexture();
      if (!internal) return;
      const aspect = internal.width / internal.height;
      this.mesh.scaling.set(aspect >= 1 ? 1 : aspect, aspect >= 1 ? 1 / aspect : 1, 1);
      this.reach = (this.across / 2) * Math.min(aspect, 1 / aspect);
    });
    mat.setTexture('picture', tex);
    mat.setFloat('level', SHOWN);
    mat.backFaceCulling = false;
    this.mesh.material = this.material = mat;
  }

  // Sets it in the sky as it's seen from `eye`, behind `clouds` of the day's clouds at `time` on
  // the sky's clock.
  update(eye: Vector3, clouds: number, time: number): void {
    this.toward.scaleToRef(FAR, this.mesh.position).addInPlace(eye);
    this.above.copyFrom(this.mesh.position).y += this.size * 0.55;
    const there = this.there();
    this.material.setFloat('there', there);
    this.material.setVector3('eye', eye);
    this.material.setFloat('clouds', clouds);
    this.material.setFloat('time', time);
    this.mesh.isVisible = there > 0.02 && this.toward.y > -Math.sin(this.across / 2);
  }

  // Whether a look along `look` (a unit vector) is on it.
  under(look: Vector3): boolean {
    return this.mesh.isVisible && Vector3.Dot(look, this.toward) > Math.cos(this.reach);
  }

  setHovered(hovered: boolean): void {
    this.material.setFloat('level', hovered ? 1 : SHOWN);
  }

  // Where a speech bubble should point: just above the object, wherever the eye has got to.
  anchor(): Vector3 {
    return this.above;
  }
}

// Spreads the objects round the sky, well apart and clear of `road` (directions along the moon's
// way over), each showing as much as `there` says. Driven by a seeded rng so everyone in a room
// sees the same sky.
export function placeSkyObjects(
  engine: Engine,
  contents: SkyContent[],
  rng: Rng,
  road: readonly Vector3[],
  there: () => number,
): SkyObject[] {
  const placed: Vector3[] = [];
  const clear = Math.cos((MOON_ACROSS + ACROSS) / 2 + 2 * RADIANS);
  const free = (toward: Vector3): boolean =>
    placed.every((p) => Vector3.Dot(p, toward) <= Math.cos(SPACING)) &&
    road.every((p) => Vector3.Dot(p, toward) <= clear);
  return contents.map((content) => {
    let toward = Vector3.Up();
    for (let attempt = 0; attempt < 200; attempt++) {
      const [round, up] = [rng() * 2 * Math.PI, LOW + rng() * (HIGH - LOW)];
      toward = new Vector3(Math.sin(round) * Math.cos(up), Math.sin(up), Math.cos(round) * Math.cos(up));
      if (free(toward)) break;
    }
    placed.push(toward);
    return new SkyObject(engine, content, toward, ACROSS, there);
  });
}
