// The standard avatar: a blocky figure in the player's colour with a glowing visor. No outline
// pass: thin lines shimmer at the reduced render resolution.
import { Color3, Mesh, StandardMaterial, TransformNode, Vector3, type Vector4, type VertexData } from '@babylonjs/core';
import { EYE_HEIGHT } from '@world/shared';
import type { Engine } from '../Engine';
import { box } from './common';
import type { Figure } from './Walker';

export function buildStandard(engine: Engine, id: string, base: TransformNode, color: string): Figure {
  const scene = engine.scene;
  const c = Color3.FromHexString(color);
  const suit = new StandardMaterial(`avatar-suit-${id}`, scene);
  suit.diffuseColor = c.scale(0.7);
  suit.emissiveColor = c.scale(0.22);
  suit.specularColor = Color3.Black();
  const skin = new StandardMaterial(`avatar-skin-${id}`, scene);
  skin.diffuseColor = c.scale(0.95);
  skin.emissiveColor = c.scale(0.3);
  skin.specularColor = Color3.Black();
  const visorMat = new StandardMaterial(`avatar-visor-${id}`, scene);
  visorMat.diffuseColor = Color3.Black();
  visorMat.emissiveColor = c;
  visorMat.disableLighting = true;

  return standardFigure(engine, id, base, { suit, skin, color, visorMat });
}

interface Paint {
  suit: StandardMaterial;
  skin: StandardMaterial;
  scale?: number;
  color?: string;
  visorMat?: StandardMaterial;
  portrait?: {
    head: VertexData;
    arm: Vector4[];
    armOffset: number;
    torso: Vector4[];
    leg: Vector4[];
  };
}

export function standardFigure(
  engine: Engine,
  id: string,
  base: TransformNode,
  { suit, skin, color, visorMat, portrait, scale = 1 }: Paint,
): Figure {
  const scene = engine.scene;
  if (scale !== 1) base.scaling.setAll(scale);
  const legL = box(scene, `avatar-legL-${id}`, 0.22, 0.7, 0.24, suit, base, portrait?.leg);
  const legR = box(scene, `avatar-legR-${id}`, 0.22, 0.7, 0.24, suit, base, portrait?.leg);
  legL.position.set(-0.14, 0.35, 0);
  legR.position.set(0.14, 0.35, 0);
  legL.setPivotPoint(new Vector3(0, 0.35, 0));
  legR.setPivotPoint(new Vector3(0, 0.35, 0));

  const torso = box(scene, `avatar-torso-${id}`, 0.58, 0.72, 0.34, suit, base, portrait?.torso);
  torso.position.y = 1.06;

  const armL = box(scene, `avatar-armL-${id}`, 0.17, 0.62, 0.2, skin, base, portrait?.arm);
  const armR = box(scene, `avatar-armR-${id}`, 0.17, 0.62, 0.2, skin, base, portrait?.arm);
  const armOffset = portrait?.armOffset ?? 0.41;
  armL.position.set(-armOffset, 1.08, 0);
  armR.position.set(armOffset, 1.08, 0);
  armL.setPivotPoint(new Vector3(0, 0.31, 0));
  armR.setPivotPoint(new Vector3(0, 0.31, 0));

  const head = new TransformNode(`avatar-head-${id}`, scene);
  head.parent = base;
  head.position.y = EYE_HEIGHT - 0.02;
  const name = `avatar-skull-${id}`;
  const size = 0.46;
  if (portrait) {
    const skull = new Mesh(name, scene);
    portrait.head.applyToMesh(skull);
    skull.scaling.setAll(size);
    skull.material = skin;
    skull.parent = head;
    skull.isPickable = false;
  } else box(scene, name, size, size, size, skin, head);
  if (visorMat) {
    const visor = box(scene, `avatar-visorMesh-${id}`, 0.4, 0.1, 0.06, visorMat, head);
    visor.position.set(0, 0.04, 0.23);
    engine.glow(visor);
  }

  // Items go in the right hand; the flamethrower's tank sits on the back of the torso.
  const grip = new TransformNode(`avatar-grip-${id}`, scene);
  grip.parent = armR;
  grip.position.set(0, -0.32, 0.04);

  return {
    color,
    tilt: { node: head, follow: 0.6 },
    head,
    legs: [
      { node: legL, side: 1 },
      { node: legR, side: -1 },
    ],
    armL: { node: armL, reach: Vector3.Down() },
    armR: { node: armR, grip, reach: Vector3.Down() },
    back: { node: base, at: new Vector3(0, 1.12, -0.28) },
    materials: [suit, skin],
    shadow: 1.1 * scale,
    legSwing: 0.7,
    airLegs: 0.35,
    armSwing: 0.56,
    bob: 0.04 * scale,
    lie: { onto: 'left', height: 0.3 * scale, shift: 0.3 * scale }, // tipped onto its side, limbs as they are
  };
}
