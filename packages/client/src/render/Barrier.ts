// A bound drawn as a wall of red hexagons standing along lines on the ground: seen through,
// driven through, and only near the spot it's shown to (`update`), so it comes into view as
// whoever's there comes up to it.
import { Effect, Mesh, ShaderMaterial, Vector3, VertexData, type Scene } from '@babylonjs/core';
import type { Vec3 } from '@world/shared';

const HEIGHT = 6; // metres it stands over the ground
const UNDER = 1; // and reaches under it, so it meets the ground wherever that dips between two spots
const HEX = 1.2; // metres across a hexagon, flat side to flat side
// Metres from the spot it's shown to within which it's wholly seen, and past which it's gone.
const NEAR = 3;
const FAR = 11;

Effect.ShadersStore['barrierVertexShader'] = `
precision highp float;
attribute vec3 position;
attribute vec2 uv;
uniform mat4 worldViewProjection;
varying vec3 vPos;
varying vec2 vAt;
void main() {
  vPos = position;
  vAt = uv;
  gl_Position = worldViewProjection * vec4(position, 1.0);
}
`;

Effect.ShadersStore['barrierFragmentShader'] = `
precision highp float;
uniform vec3 focus;
uniform float time;
varying vec3 vPos;
varying vec2 vAt;
const vec2 S = vec2(1.0, 1.7320508);
const float HEIGHT = ${HEIGHT.toFixed(1)};

// The point's offset from the middle of the hexagon it's in, and that hexagon's middle.
vec4 hexOf(vec2 p) {
  vec4 c = floor(vec4(p, p - vec2(0.5, 1.0)) / S.xyxy) + 0.5;
  vec4 h = vec4(p - c.xy * S, p - (c.zw + 0.5) * S);
  return dot(h.xy, h.xy) < dot(h.zw, h.zw) ? vec4(h.xy, c.xy) : vec4(h.zw, c.zw + 0.5);
}

void main() {
  float d = distance(vPos, focus);
  float shown = (1.0 - smoothstep(${NEAR.toFixed(1)}, ${FAR.toFixed(1)}, d)) * (1.0 - smoothstep(0.5 * HEIGHT, HEIGHT, vAt.y));
  if (shown <= 0.0) discard;
  vec4 h = hexOf(vAt.yx / ${HEX.toFixed(2)});
  vec2 q = abs(h.xy);
  float edge = smoothstep(0.42, 0.48, max(dot(q, S * 0.5), q.x));
  float beat = fract(sin(dot(h.zw, vec2(12.9898, 78.233))) * 43758.5453);
  float glow = 0.75 + 0.25 * sin(time * 2.5 + beat * 6.2832);
  vec3 colour = mix(vec3(0.85, 0.08, 0.06), vec3(1.0, 0.25, 0.2), edge);
  gl_FragColor = vec4(colour, shown * mix(0.14 * glow, 0.85, edge));
}
`;

export class Barrier {
  private mesh: Mesh | null = null;
  private material: ShaderMaterial | null = null; // made with the first lines
  private readonly focus = new Vector3();

  constructor(
    private readonly scene: Scene,
    private readonly name: string,
  ) {}

  // Stands it along `lines`, each a run of spots on the ground; null: nowhere.
  set(lines: Vec3[][] | null): void {
    this.mesh?.dispose();
    this.mesh = null;
    if (!lines?.length) return;
    const [positions, uvs, indices] = [[] as number[], [] as number[], [] as number[]];
    for (const line of lines) {
      let along = 0;
      line.forEach((p, i) => {
        if (i > 0) along += Math.hypot(p.x - line[i - 1].x, p.z - line[i - 1].z);
        const base = positions.length / 3;
        positions.push(p.x, p.y - UNDER, p.z, p.x, p.y + HEIGHT, p.z);
        uvs.push(along, -UNDER, along, HEIGHT);
        if (i > 0) indices.push(base - 2, base - 1, base, base, base - 1, base + 1);
      });
    }
    const data = new VertexData();
    Object.assign(data, { positions, uvs, indices });
    const mesh = (this.mesh = new Mesh(this.name, this.scene));
    data.applyToMesh(mesh);
    mesh.material = this.material ??= this.made();
    mesh.isPickable = false;
  }

  // Shown about `focus`, `time` seconds into its glow.
  update(focus: Vec3, time: number): void {
    if (!this.mesh || !this.material) return;
    this.material.setVector3('focus', this.focus.set(focus.x, focus.y, focus.z));
    this.material.setFloat('time', time);
  }

  private made(): ShaderMaterial {
    const material = new ShaderMaterial(this.name, this.scene, 'barrier', {
      attributes: ['position', 'uv'],
      uniforms: ['worldViewProjection', 'focus', 'time'],
      needAlphaBlending: true,
    });
    material.backFaceCulling = false;
    material.disableDepthWrite = true;
    return material;
  }
}
