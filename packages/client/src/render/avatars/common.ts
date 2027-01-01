// Pieces every avatar type shares: the ground shadow, a box helper, the walk cycle, and the
// interface the Game drives them through. Names are drawn over avatars by the HUD (ui/NameTags.ts), not in the scene.
import {
  Color3,
  Constants,
  DynamicTexture,
  Mesh,
  MeshBuilder,
  StandardMaterial,
  Texture,
  TransformNode,
  Vector3,
  type Vector4,
} from '@babylonjs/core';
import { WORLD_STRUCTURES, type AvatarId, type ItemAction } from '@world/shared';
import type { RemotePlayer } from '../../net/Interpolation';
import type { Engine } from '../Engine';
import { environmentOf } from '../Environment';
import { perScene } from '../perScene';
import type { Seat } from '../vehicles/Seat';
import type { Saddle } from './Saddle';

export interface Avatar {
  readonly id: string;
  readonly kind: AvatarId;
  readonly color?: string; // the player's colour it is painted in, when it is: a change means a new body
  // Draws them as `p` is: `step` is where they are in their stride (Footsteps.phase), and `seat` the
  // seat of the kart they drive or the saddle of whoever they ride, as it's drawn this frame, while
  // they do.
  update(p: RemotePlayer, step: number, seat: Seat | Saddle | null): void;
  readonly saddle?: Saddle | null; // where a rider sits on it, as it was last drawn: a look with a saddle
  flash(): void; // took a hit: blink red
  fire(): void; // shot a tap weapon: muzzle flash
  scaleWeapons(factor: number): void; // its guns drawn this much bigger: the player's own body
  hide(): void;
  dispose(): void;
  corpse(): Vector3 | null; // where the body lies, while dead and drawn; null otherwise
  setHeadless?(on: boolean): void; // draw the body without the head, for its own wearer's view from its eyes
  act?(action: ItemAction): void; // did one of its class's own actions (a dragon's roar)
}

const BARE_FLOOR = 0.05; // metres over the floor, under which a surface is the floor
const GAIT_EASE = 0.1; // seconds the stride takes to follow a change of speed
const GHOST_VISIBILITY = 0.35; // how much of a ghost is there to see (sim/types.ts `ghost`)

// Draws every mesh under `root` seen through, as a ghost's body and whatever it carries are, or
// solid again. A ghost in the world is drawn after the rest of it, all its depth before any of its
// colour, so only its outer surface shows, never its insides.
export function seeThrough(root: TransformNode, ghost: boolean): void {
  const visibility = ghost ? GHOST_VISIBILITY : 1;
  for (const mesh of root.getChildMeshes()) {
    mesh.visibility = visibility;
    if (mesh.material) mesh.material.needDepthPrePass = ghost;
    if (ghost) ghostGroup(mesh.getScene());
    if (mesh.renderingGroupId === (ghost ? 0 : GHOST_GROUP)) mesh.renderingGroupId = ghost ? GHOST_GROUP : 0;
  }
}

export const GHOST_GROUP = 1; // the rendering group a ghost in the world is drawn in

const ghostGroup = perScene((scene) => {
  scene.setRenderingAutoClearDepthStencil(GHOST_GROUP, false);
  scene.renderingManager.getRenderingGroup(GHOST_GROUP).onBeforeTransparentRendering = () => {
    const engine = scene.getEngine();
    engine.setColorWrite(false);
    engine.setAlphaMode(Constants.ALPHA_DISABLE);
    const active = scene.getActiveMeshes();
    for (let i = 0; i < active.length; i++) {
      const mesh = active.data[i];
      // A mesh with no geometry (a jet's emitter) has no subMeshes at all.
      if (mesh.renderingGroupId === GHOST_GROUP && mesh.getTotalVertices() > 0)
        for (const subMesh of mesh.subMeshes) subMesh.render(false);
    }
    engine.setColorWrite(true);
  };
  return true;
});

// A walk cycle from how fast a player's feet are walking, frame to frame: `pace`, PlayerState.walk
// as a share of the look's own full walk (walkSpeedOf). `phase` (radians) is the stride's, paced by
// the footsteps (`step`: 0 at one foot's fall, 1 at the other's, 2 back at the first's), a leg out
// at each footfall, so the legs land with the sounds; `effort` (0 to 1) is how big the steps are,
// the pace's square root (so a slow walk still visibly steps), eased so a jittery frame doesn't
// twitch the legs. 0 in the air.
export class Gait {
  phase = 0;
  effort = 0;
  private lastTime: number | null = null;

  update(pace: number, airborne: boolean, step: number): void {
    const time = performance.now() / 1000;
    const dt = this.lastTime === null ? 0 : time - this.lastTime;
    this.lastTime = time;
    this.phase = Math.PI / 2 + Math.PI * step;
    const target = airborne ? 0 : Math.sqrt(Math.min(1, pace));
    this.effort += (target - this.effort) * Math.min(1, dt / GAIT_EASE);
  }
}

// The middle of a node and everything under it, in world space: a fallen body's centre.
export function centreOf(node: TransformNode): Vector3 {
  const { min, max } = node.getHierarchyBoundingVectors();
  return min.add(max).scale(0.5);
}

// Soft radial shadow, shared by everything in a scene that casts one.
const shadowTexture = perScene((scene) => {
  const size = 64;
  const texture = new DynamicTexture('shadowTex', size, scene, false, Texture.NEAREST_SAMPLINGMODE);
  texture.hasAlpha = true;
  const ctx = texture.getContext() as CanvasRenderingContext2D;
  const g = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(0,0,0,0.75)');
  g.addColorStop(0.6, 'rgba(0,0,0,0.35)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.clearRect(0, 0, size, size);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  texture.update();
  return texture;
});

export function getShadowTexture(engine: Engine): DynamicTexture {
  return shadowTexture(engine.scene);
}

export function createShadowBlob(engine: Engine, name: string, diameter: number): Mesh {
  const scene = engine.scene;
  const disc = MeshBuilder.CreatePlane(name, { size: diameter }, scene);
  disc.rotation.x = Math.PI / 2;
  disc.isPickable = false;
  const mat = new StandardMaterial(`${name}-mat`, scene);
  mat.diffuseTexture = getShadowTexture(engine);
  mat.opacityTexture = mat.diffuseTexture;
  mat.diffuseColor = Color3.Black();
  mat.emissiveColor = Color3.Black();
  mat.disableLighting = true;
  disc.material = mat;
  return disc;
}

// Lays a child shadow blob on whatever is under the avatar whose feet are at `feetY`: at the feet
// while standing, else on the highest surface below them, fading smaller the higher they are; and
// on top of whatever the day has heaped on the bare floor there.
export function placeShadow(shadow: Mesh, p: RemotePlayer, feetY: number): void {
  const height = p.grounded ? 0 : feetY - WORLD_STRUCTURES.groundAt(p.x, p.z, feetY);
  const onFloor = feetY - height - WORLD_STRUCTURES.floor(p.x, p.z).y < BARE_FLOOR;
  const heaped = onFloor ? (environmentOf(shadow.getScene())?.heaped(p.x, p.z) ?? 0) : 0;
  shadow.position.y = 0.02 - height + heaped;
  shadow.scaling.setAll(Math.max(0.5, 1 - height * 0.15));
}

// A matte material of one colour, lit a little from within (`glow`) so it reads in the dark.
export function flat(scene: Engine['scene'], name: string, color: Color3, glow: number): StandardMaterial {
  const m = new StandardMaterial(name, scene);
  m.diffuseColor = color;
  m.emissiveColor = color.scale(glow);
  m.specularColor = Color3.Black();
  return m;
}

export function box(
  scene: Engine['scene'],
  name: string,
  w: number,
  h: number,
  d: number,
  mat: StandardMaterial,
  parent: TransformNode,
  faceUV?: Vector4[],
): Mesh {
  const m = MeshBuilder.CreateBox(name, { width: w, height: h, depth: d, faceUV, wrap: !!faceUV }, scene);
  m.material = mat;
  m.parent = parent;
  m.isPickable = false;
  return m;
}
