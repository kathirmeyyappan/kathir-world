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
import {
  ROAD_WIDTH,
  WORLD_STRUCTURES,
  follows,
  shareNearest,
  spotAt,
  type Track,
  type TrackSpot,
  type Vec3,
} from '@world/shared';
import { nudge } from './RoadPaint';

const SQUARE = 2; // metres across a square of the line
const ROWS = 2; // rows of squares along the road
const STEP = 1; // metres between the line's vertices along the road, each laid on the road's top
const LIFT = 0.03; // metres over the road it lies: a mesh laid in a surface flickers against it
// The screen standing across the finish, in metres: out either side of the road's middle at most,
// and under and over its top there. It's seen only within `NEAR` to `FAR` of the eye.
const SCREEN = { wide: 150, under: 40, over: 90 };
const GAP = 3; // metres the screen stops short of the side of any other part of the track
const BELOW = 2; // metres a road's deck takes under its top
const ABOVE = 3; // metres a kart and its driver take over it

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

// The screen's bounds, out right of the track's middle at its finish and up from it: as far as
// `SCREEN` says, or short of any other part of the track it would cross (a deck over the finish, a
// road under it, a bend that comes back across the line), so nobody drives through it before
// they finish. A road at `y` takes the screen's plane from `BELOW` under it to `ABOVE` over it.
function extent(track: Track, middle: Vec3, yaw: number): Extent {
  const [rx, rz] = [Math.cos(yaw), -Math.sin(yaw)];
  const spots = track.spots;
  // Each part of the track whose road comes within `GAP` of `out` along the line, and its height there.
  const crossing = function* (out: number) {
    const [x, z] = [middle.x + rx * out, middle.z + rz * out];
    for (let i = 0; i + 1 < spots.length; i++) {
      if (!follows(track, i)) continue;
      const [a, b] = [spots[i], spots[i + 1]];
      const k = shareNearest(a, b, x, z);
      const d = Math.hypot(x - (a.x + (b.x - a.x) * k), z - (a.z + (b.z - a.z) * k));
      if (d < ROAD_WIDTH / 2 + GAP) yield a.y + (b.y - a.y) * k;
    }
  };
  const clear = ROAD_WIDTH / 2 + 2 * GAP;
  let [low, high] = [middle.y - SCREEN.under, middle.y + SCREEN.over];
  for (let out = -clear; out <= clear; out += STEP) {
    for (const y of crossing(out)) {
      if (y - BELOW >= middle.y + ABOVE) high = Math.min(high, y - BELOW);
      else if (y + ABOVE <= middle.y - BELOW) low = Math.max(low, y + ABOVE);
    }
  }
  const reach = (side: number) => {
    for (let out = clear; out <= SCREEN.wide; out += STEP) {
      for (const y of crossing(side * out)) if (y - BELOW < high && y + ABOVE > low) return out - STEP;
    }
    return SCREEN.wide;
  };
  return { left: -reach(-1), right: reach(1), low, high };
}

interface Extent {
  left: number; // metres right of the middle, so less than 0
  right: number;
  low: number; // and the heights of its foot and its top
  high: number;
}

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
    const { left, right, low, high } = extent(track, middle, near.yaw);
    const [rx, rz] = [Math.cos(near.yaw), -Math.sin(near.yaw)];
    const screen = new VertexData();
    screen.positions = [
      middle.x + rx * left,
      low,
      middle.z + rz * left,
      middle.x + rx * right,
      low,
      middle.z + rz * right,
      middle.x + rx * left,
      high,
      middle.z + rz * left,
      middle.x + rx * right,
      high,
      middle.z + rz * right,
    ];
    const [under, over] = [low - middle.y, high - middle.y];
    screen.uvs = [left, under, right, under, left, over, right, over];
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
