// The day's props as they're drawn (the shared package's sim/props.ts, which says where each is
// and how long): an icicle is a spike of ice hanging where the sim has it, every one of them an
// instance of one mesh, each as long that frame as the sim says, so one growing is seen to grow
// and one broken off is gone at once, in a burst of splinters.
import { Color3, Matrix, Mesh, Quaternion, StandardMaterial, Vector3, VertexData } from '@babylonjs/core';
import { girthOf, type Props } from '@world/shared';
import type { Engine } from './Engine';
import { splinters } from './Poof';

const SIDES = 5; // of a spike, round its length
const GROWS = 0.6; // metres a second one comes and goes by, where the sim has it change at once
const ICE = { colour: new Color3(0.8, 0.9, 1), glow: new Color3(0.22, 0.28, 0.36), glint: new Color3(0.9, 0.95, 1) };

// A spike a metre long and a metre in radius where it hangs, from the origin down.
function spike(): VertexData {
  const positions: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i < SIDES; i++) {
    const [a, b] = [(i / SIDES) * 2 * Math.PI, ((i + 1) / SIDES) * 2 * Math.PI];
    positions.push(Math.cos(a), 0, Math.sin(a), Math.cos(b), 0, Math.sin(b), 0, -1, 0);
    indices.push(3 * i, 3 * i + 1, 3 * i + 2);
  }
  const normals: number[] = [];
  VertexData.ComputeNormals(positions, indices, normals);
  const data = new VertexData();
  data.positions = positions;
  data.indices = indices;
  data.normals = normals;
  return data;
}

export class PropsView {
  private readonly mesh: Mesh;
  private matrices = new Float32Array(0);
  private shown: number[] = []; // metres long each is drawn
  private list: readonly unknown[] = [];

  constructor(
    private readonly engine: Engine,
    private readonly props: Props,
  ) {
    this.mesh = new Mesh('props', engine.scene);
    spike().applyToMesh(this.mesh);
    const material = new StandardMaterial('props', engine.scene);
    material.diffuseColor = ICE.colour;
    material.emissiveColor = ICE.glow;
    material.specularColor = ICE.glint;
    material.specularPower = 48;
    material.backFaceCulling = false;
    this.mesh.material = material;
    this.mesh.isPickable = false;
    this.mesh.alwaysSelectAsActiveMesh = true;
    this.mesh.setEnabled(false);
  }

  // Draws them as the sim has them at `tick`, or none while the day drawn isn't the room's.
  update(tick: number, dt: number, drawn: boolean): void {
    const { list } = this.props;
    if (list !== this.list) {
      this.list = list;
      this.matrices = new Float32Array(16 * list.length);
      this.shown = list.map(() => 0);
      this.mesh.thinInstanceSetBuffer('matrix', this.matrices, 16, false);
    }
    let changed = false;
    let any = false;
    for (let id = 0; id < list.length; id++) {
      const reach = drawn ? this.props.reach(id, tick) : 0;
      const was = this.shown[id];
      // Broken off, it's gone at once.
      const now = reach === 0 && drawn ? 0 : was + Math.max(-GROWS * dt, Math.min(GROWS * dt, reach - was));
      any ||= now > 0;
      if (now === was) continue;
      this.shown[id] = now;
      this.place(id, now);
      changed = true;
    }
    if (changed) this.mesh.thinInstanceBufferUpdated('matrix');
    this.mesh.setEnabled(any);
  }

  // Prop `id` breaking off: its splinters, where it hung. Returns its middle, for its sound.
  burst(id: number): Vector3 | null {
    const prop = this.props.list[id];
    const length = this.shown[id];
    if (!prop || !length) return null;
    const middle = new Vector3(prop.x, prop.y - length / 2, prop.z);
    splinters(this.engine, middle, length);
    return middle;
  }

  private place(id: number, length: number): void {
    const prop = this.props.list[id];
    const girth = (girthOf(prop.length) * length) / prop.length;
    // Each turned its own way, so no two catch the light alike.
    const turn = Quaternion.RotationAxis(Vector3.Up(), id * 2.4);
    Matrix.Compose(new Vector3(girth, length, girth), turn, new Vector3(prop.x, prop.y, prop.z)).copyToArray(
      this.matrices,
      16 * id,
    );
  }
}
