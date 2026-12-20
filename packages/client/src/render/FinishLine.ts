// The line a track ends at (sim/tracks.ts `Track.finish`): squares of black and white across the
// road, lying a hair over it wherever it rises and falls, and a vast screen of them standing
// across it, seen through, driven through, and only near the eye.
import {
  Effect,
  RawTexture,
  ShaderMaterial,
  StandardMaterial,
  Texture,
  TransformNode,
  VertexData,
  Mesh,
  type Scene,
} from '@babylonjs/core';
import { ROAD_WIDTH, WORLD_STRUCTURES, spotAt, type Track, type TrackSpot } from '@world/shared';
import { nudge } from './RoadPaint';

const SQUARE = 2; // metres across a square of the line
const ROWS = 2; // rows of squares along the road
const STEP = 1; // metres between the line's vertices along the road, each laid on the road's top
const LIFT = 0.03; // metres over the road it lies: a mesh laid in a surface flickers against it
// The screen standing across the finish, in metres: out either side of the road's middle, and
// under and over its top there. It's seen only within `NEAR` to `FAR` of the eye.
const SCREEN = { wide: 150, under: 40, over: 90 };

Effect.ShadersStore['finishScreenVertexShader'] = `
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

Effect.ShadersStore['finishScreenFragmentShader'] = `
precision highp float;
uniform vec3 cameraPosition;
varying vec3 vPos;
varying vec2 vAt;
const float SQUARE = ${SQUARE.toFixed(1)};
const float NEAR = 8.0;
const float FAR = 30.0;
const float OPACITY = 0.5;
void main() {
  float shown = 1.0 - smoothstep(NEAR, FAR, distance(vPos, cameraPosition));
  if (shown <= 0.0) discard;
  vec2 cell = floor(vAt / SQUARE);
  float dark = mod(cell.x + cell.y, 2.0);
  vec2 edge = abs(fract(vAt / SQUARE) - 0.5);
  float rule = smoothstep(0.44, 0.5, max(edge.x, edge.y));
  vec3 colour = mix(vec3(0.96), vec3(0.05), dark);
  gl_FragColor = vec4(mix(colour, vec3(1.0), rule * 0.6), OPACITY * shown * (0.7 + 0.3 * rule));
}
`;

interface Materials {
  line: StandardMaterial;
  screen: ShaderMaterial;
}

export class FinishLine {
  private root: TransformNode | null = null;
  private materials: Materials | null = null; // made at the first line

  constructor(private readonly scene: Scene) {}

  // The line across `track`'s finish; null: none.
  set(track: Track | null): void {
    this.root?.dispose();
    this.root = null;
    if (!track) return;
    const { line: lineLook, screen: screenLook } = (this.materials ??= this.made());
    const root = (this.root = new TransformNode('finish', this.scene));
    const across = ROAD_WIDTH / 2;
    const near = spotAt(track, track.finish);
    // A spot `side` metres right of the track's middle at `s`, on the road's top there.
    const onRoad = (s: TrackSpot, side: number) => {
      const x = s.x + Math.cos(s.yaw) * side;
      const z = s.z - Math.sin(s.yaw) * side;
      return { x, y: WORLD_STRUCTURES.groundAt(x, z, s.y + 1), z };
    };

    const line = new VertexData();
    const [positions, uvs, indices] = [[] as number[], [] as number[], [] as number[]];
    const columns = ROAD_WIDTH / SQUARE;
    for (let row = 0; row <= (ROWS * SQUARE) / STEP; row++) {
      const s = spotAt(track, track.finish + row * STEP);
      for (let col = 0; col <= columns; col++) {
        const p = onRoad(s, -across + col * SQUARE);
        positions.push(p.x, p.y + LIFT, p.z);
        uvs.push(col / 2, (row * STEP) / SQUARE / 2); // the picture is two squares each way
        if (row > 0 && col > 0) {
          const [a, b] = [(row - 1) * (columns + 1) + col, row * (columns + 1) + col];
          indices.push(a - 1, b - 1, a, a, b - 1, b);
        }
      }
    }
    Object.assign(line, { positions, uvs, indices });
    line.normals = [];
    VertexData.ComputeNormals(positions, indices, line.normals);
    const lineMesh = new Mesh('finish-line', this.scene);
    line.applyToMesh(lineMesh);
    lineMesh.material = lineLook;

    const middle = onRoad(near, 0);
    const [ax, az] = [Math.cos(near.yaw) * SCREEN.wide, -Math.sin(near.yaw) * SCREEN.wide];
    const [low, high] = [middle.y - SCREEN.under, middle.y + SCREEN.over];
    const screen = new VertexData();
    screen.positions = [
      middle.x - ax,
      low,
      middle.z - az,
      middle.x + ax,
      low,
      middle.z + az,
      middle.x - ax,
      high,
      middle.z - az,
      middle.x + ax,
      high,
      middle.z + az,
    ];
    screen.uvs = [
      -SCREEN.wide,
      -SCREEN.under,
      SCREEN.wide,
      -SCREEN.under,
      -SCREEN.wide,
      SCREEN.over,
      SCREEN.wide,
      SCREEN.over,
    ];
    screen.indices = [0, 2, 1, 1, 2, 3];
    const screenMesh = new Mesh('finish-screen', this.scene);
    screen.applyToMesh(screenMesh);
    screenMesh.material = screenLook;
    screenMesh.alwaysSelectAsActiveMesh = true;

    for (const mesh of [lineMesh, screenMesh]) {
      mesh.isPickable = false;
      mesh.parent = root;
    }
  }

  private made(): Materials {
    const [white, black] = [
      [245, 245, 245, 255],
      [14, 14, 16, 255],
    ];
    const picture = RawTexture.CreateRGBATexture(
      new Uint8Array([...white, ...black, ...black, ...white]),
      2,
      2,
      this.scene,
      false,
      false,
      Texture.NEAREST_SAMPLINGMODE,
    );
    picture.wrapU = picture.wrapV = Texture.WRAP_ADDRESSMODE;
    const checkers = (name: string) => {
      const material = new StandardMaterial(name, this.scene);
      material.emissiveTexture = picture;
      material.disableLighting = true;
      material.backFaceCulling = false;
      return material;
    };
    const line = checkers('finish-line');
    nudge(line, true);
    const screen = new ShaderMaterial('finish-screen', this.scene, 'finishScreen', {
      attributes: ['position', 'uv'],
      uniforms: ['worldViewProjection', 'cameraPosition'],
      needAlphaBlending: true,
    });
    screen.backFaceCulling = false;
    screen.disableDepthWrite = true;
    return { line, screen };
  }
}
