// Patrick Star: a 2.85 m pink starfish in flowered shorts, one and a half SpongeBobs as on the show,
// from NickBob's Fortnite model (patrickModel.ts, made by scripts/avatar-model.py), a Body
// (Body.ts): the cone is head and body in one. Worn with /patrick; its hit capsule is
// AVATARS.patrick.hitbox.
import type { BodySpec } from './Body';
import { LIVELY } from './Walker';
import { PATRICK_MODEL } from './patrickModel';

export const PATRICK: BodySpec = {
  kind: 'patrick',
  model: PATRICK_MODEL,
  shadow: 1.7,
  legSwing: 0.55,
  armSwing: 0.4,
  armsDown: 0.6,
  seat: 0.32,
  idle: LIVELY,
  bob: 0.04,
  follow: 0.35,
  // His arm ends in a point with no hand on it: the point is in the item's handle, its body on top.
  hold: [0.02, -0.16, 0.03],
};
