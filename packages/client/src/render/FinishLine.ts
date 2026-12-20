// The line a track ends at (sim/tracks.ts `Track.finish`): squares of black and white across the
// road, lying a hair over it wherever it rises and falls, under a checkered banner on two posts.
import {
  Color3,
  MeshBuilder,
  RawTexture,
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
const CLEAR = 6; // metres from the road up to the banner's foot: over a kart flying off a bump
const FLAG = 1.25; // metres across a square of the banner, two rows of them
const POST = 0.5; // metres across a post

interface Materials {
  line: StandardMaterial;
  banner: StandardMaterial;
  post: StandardMaterial;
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
    const { line: lineLook, banner: bannerLook, post } = (this.materials ??= this.made());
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

    const [left, right] = [onRoad(near, -across), onRoad(near, across)];
    const foot = Math.max(left.y, right.y, onRoad(near, 0).y) + CLEAR;
    const banner = new VertexData();
    const top = foot + 2 * FLAG;
    banner.positions = [left.x, foot, left.z, right.x, foot, right.z, left.x, top, left.z, right.x, top, right.z];
    banner.indices = [0, 2, 1, 1, 2, 3];
    const flags = ROAD_WIDTH / FLAG / 2;
    banner.uvs = [0, 0, flags, 0, 0, 1, flags, 1];
    banner.normals = [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1];
    const bannerMesh = new Mesh('finish-banner', this.scene);
    banner.applyToMesh(bannerMesh);
    bannerMesh.material = bannerLook;

    const posts = [left, right].map((p) => {
      const height = top - p.y;
      const mesh = MeshBuilder.CreateBox('finish-post', { width: POST, depth: POST, height }, this.scene);
      mesh.position.set(p.x, p.y + height / 2, p.z);
      mesh.rotation.y = near.yaw;
      mesh.material = post;
      return mesh;
    });
    for (const mesh of [lineMesh, bannerMesh, ...posts]) {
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
    const post = new StandardMaterial('finish-post', this.scene);
    post.emissiveColor = new Color3(0.22, 0.22, 0.25);
    post.disableLighting = true;
    return { line, banner: checkers('finish-banner'), post };
  }
}
