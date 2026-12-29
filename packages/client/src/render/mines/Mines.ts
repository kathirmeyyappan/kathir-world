// The YAML Mines drawn (the shared package's content/yamlMines.ts). From the rest of the world
// they're a hill of about a thousand triangles, one draw; within NEAR they're the hill and the
// cave's mouth as they stand; and the cave past the planes across its ways in is an interior
// (Interiors.ts), built as someone comes to one of them, drawn only from inside or through one, and
// let go again. Where it isn't drawn each way in is a dark hole.
import { Mesh, VertexData, type Scene, type ShaderMaterial } from '@babylonjs/core';
import { MINES_INSIDE, YAML_MINES_INTERIORS, type Vec3 } from '@world/shared';
import type { Engine } from '../Engine';
import type { Environment } from '../Environment';
import type { Interiors } from '../Interiors';
import type { Loader } from '../Loader';
import { SKYLINE_REACH } from '../Skyline';
import { minesRock } from './rock';

// Metres from the hill's middle, past its own reach, within which it's drawn whole: past FOGGED, so
// it's fog where one gives way to the other.
const NEAR = 160;
const FAR_STEP = 3; // samples of the plan to each of the far hill's
const PLUG_BACK = 0.6; // metres in past a way in's plane that the dark across it stands

export class Mines {
  private readonly scene: Scene;
  private readonly material: ShaderMaterial;
  private far: Mesh | null = null;
  private near: Mesh | null = null;
  private inside: Mesh | null = null;
  private readonly plugs: Mesh;

  constructor(engine: Engine, environment: Environment, loader: Loader, interiors: Interiors) {
    this.scene = engine.scene;
    this.material = environment.hillGround();
    this.plugs = this.made('mines-plugs', plugsOf());
    const { x, z, r } = YAML_MINES_INTERIORS;
    const hill = (step: number, got: (mesh: Mesh | null) => void) => {
      const build = function* (this: Mines) {
        got(this.made(`mines-hill-${step}`, yield* minesRock('outside', step)));
      };
      return { x, z, r, load: () => build.call(this), unload: () => got(null) };
    };
    loader.add({
      ...hill(FAR_STEP, (mesh) => {
        this.far?.dispose();
        this.far = mesh;
        if (mesh) engine.keepFromGlow(mesh);
        this.far?.setEnabled(!this.near);
      }),
      reach: SKYLINE_REACH,
    });
    loader.add({
      ...hill(1, (mesh) => {
        this.near?.dispose();
        this.near = mesh;
        this.far?.setEnabled(!mesh);
      }),
      reach: NEAR,
    });
    const cave = function* (this: Mines) {
      this.inside = this.made('mines-inside', yield* minesRock('inside', 1));
    };
    interiors.add(MINES_INSIDE, {
      load: () => loader.once({ x, z, r }, () => cave.call(this)),
      unload: () => {
        this.inside?.dispose();
        this.inside = null;
      },
      show: (on) => {
        this.inside?.setEnabled(on);
        this.plugs.setEnabled(!on);
      },
    });
  }

  private made(name: string, data: VertexData): Mesh {
    const mesh = new Mesh(name, this.scene);
    data.applyToMesh(mesh);
    mesh.isPickable = false;
    mesh.material = this.material;
    mesh.freezeWorldMatrix();
    return mesh;
  }
}

// The dark across each way in: rock no daylight gets to.
function plugsOf(): VertexData {
  const data = new VertexData();
  const [positions, normals, uvs, indices] = [[], [], [], []] as number[][];
  for (const { corners, out } of YAML_MINES_INTERIORS.interiors.flatMap((interior) => interior.openings)) {
    const first = positions.length / 3;
    for (const { x, y, z } of corners as readonly Vec3[]) {
      positions.push(x - out.x * PLUG_BACK, y, z - out.z * PLUG_BACK);
      normals.push(out.x, out.y, out.z);
      uvs.push(1, 0);
    }
    indices.push(first, first + 1, first + 2, first, first + 2, first + 3);
  }
  return Object.assign(data, { positions, normals, uvs, indices });
}
