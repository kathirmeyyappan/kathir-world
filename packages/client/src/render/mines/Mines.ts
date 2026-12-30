// The YAML Mines drawn (the shared package's content/yamlMines.ts). From the rest of the world
// they're a coarse hill and the lights over its mouth; within `near` they're the hill and the
// cave's mouth as they stand; and the cave past the planes across its ways in is an interior
// (Interiors.ts), built from as far off, drawn only from inside or through one, and let go again.
// Where it isn't drawn each way in is a dark hole.
import {
  Color3,
  Mesh,
  MeshBuilder,
  Vector3,
  type Scene,
  type ShaderMaterial,
  type Texture,
  type VertexData,
} from '@babylonjs/core';
import { MINES_INSIDE, MINES_TELEVISION, MINES_WAYS_IN, YAML_MINES_INTERIORS, daylightIn } from '@world/shared';
import { LINE_GAP, type Captions } from '../captions';
import type { Engine } from '../Engine';
import type { Environment } from '../Environment';
import type { Interiors } from '../Interiors';
import type { Loader } from '../Loader';
import { SKYLINE_REACH } from '../Skyline';
import { minesArt } from './art';
import { crystals } from './furniture';
import { hangHaze, lights } from './lights';
import { farHill, lanterns, minesRock } from './rock';
import { Facets, OF } from './facets';

const PLUG_BACK = 0.6; // metres in past a way in's plane that the dark across it stands
const PLUG_SHADE = 0.4; // of the light on the rock round it, what's on it

const LIGHTS_GLOW = new Color3(0.2, 0.75, 0.16);
const LANTERN_GLOW = new Color3(0.8, 0.45, 0.12);
const CRYSTAL_GLOW = new Color3(0.09, 0.55, 0.33);

export class Mines {
  private readonly scene: Scene;
  private readonly material: ShaderMaterial;
  private far: Mesh | null = null;
  private lights: Mesh | null = null;
  private near: Mesh[] = [];
  private inside: Mesh[] = [];
  private art: Texture | null = null;

  constructor(engine: Engine, environment: Environment, loader: Loader, interiors: Interiors, captions: Captions) {
    this.scene = engine.scene;
    this.material = environment.hillGround();
    const lit = (name: string, data: VertexData, colour: Color3): Mesh => {
      const mesh = this.made(name, data);
      engine.glow(mesh, colour);
      return mesh;
    };
    // For the lights: from as far off as a scope sees them, depth can't tell them from what they stand
    // on. By its steps alone, since by slope their sides, edge on, would come through the haze.
    const raised = environment.hillGround();
    raised.zOffsetUnits = -4;
    // `near` is past FOGGED from the hill's middle, so it's fog where it's first drawn whole.
    const { x, z, r, near: reach } = YAML_MINES_INTERIORS;

    const far = function* (this: Mines) {
      this.far = this.made('mines-far', yield* farHill());
      this.far.setEnabled(this.near.length === 0);
      engine.keepFromGlow(this.far);
      this.lights = lit('mines-lights', lights(), LIGHTS_GLOW);
      this.lights.material = raised;
    };
    loader.add({
      ...{ x, z, r, reach: SKYLINE_REACH },
      load: () => far.call(this),
      unload: () => {
        this.far?.dispose();
        this.lights?.dispose();
        this.far = this.lights = null;
      },
    });

    const near = function* (this: Mines) {
      this.near = [
        this.made('mines-near', yield* minesRock('outside')),
        lit('mines-lanterns', lanterns('outside'), LANTERN_GLOW),
      ];
      this.far?.setEnabled(false);
    };
    loader.add({
      ...{ x, z, r, reach },
      load: () => near.call(this),
      unload: () => {
        this.near = gone(this.near);
        this.far?.setEnabled(true);
      },
    });

    hangHaze(engine);
    const plugs = this.made('mines-plugs', plugsOf());
    const cave = function* (this: Mines) {
      this.art = yield* minesArt(this.scene);
      this.material.setTexture('minesArt', this.art);
      // Each hidden until all of them are here and it's shown.
      const hold = (mesh: Mesh) => {
        mesh.setEnabled(false);
        this.inside.push(mesh);
      };
      const rock = this.made('mines-inside', yield* minesRock('inside'));
      engine.drawEarly(rock); // from in there it hides the rest of the world
      hold(rock);
      yield;
      hold(lit('mines-crystals', yield* crystals(), CRYSTAL_GLOW));
      yield;
      hold(lit('mines-lanterns-inside', lanterns('inside'), LANTERN_GLOW));
    };
    interiors.add(MINES_INSIDE, {
      load: () => loader.once({ x, z, r }, () => cave.call(this)),
      unload: () => {
        this.inside = gone(this.inside);
        this.material.removeTexture('minesArt');
        this.art?.dispose();
        this.art = null;
      },
      show: (on) => {
        for (const mesh of this.inside) mesh.setEnabled(on);
        plugs.setEnabled(!on);
      },
    });
    this.captionTelevision(captions);
  }

  // The television's front, never drawn, for a look to land on.
  private captionTelevision(captions: Captions): void {
    const { front, line } = MINES_TELEVISION;
    const size = { width: front.w, height: front.h, depth: front.d };
    const mesh = MeshBuilder.CreateBox('frame-television', size, this.scene);
    mesh.position.set(front.x, front.y + front.h / 2, front.z);
    mesh.rotation.y = front.yaw;
    mesh.isVisible = false;
    mesh.freezeWorldMatrix();
    captions.set(mesh.name, { line, above: new Vector3(front.x, front.y + front.h + LINE_GAP, front.z) });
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

function gone(meshes: Mesh[]): [] {
  for (const mesh of meshes) mesh.dispose();
  return [];
}

// The dark across each way in: rock in the shade, as lit by the day as what's round it, so from where
// it's seen it's the tunnel's own dim end.
function plugsOf(): VertexData {
  const facets = new Facets();
  for (const { corners, out } of MINES_WAYS_IN) {
    const set = corners.map(([u, y, v]) => [u - out[0] * PLUG_BACK, y, v - out[2] * PLUG_BACK] as const);
    facets.add({ corners: set, out, of: OF.rock, sky: ([u, , v]) => daylightIn(u, v), open: () => PLUG_SHADE });
  }
  return facets.data();
}
