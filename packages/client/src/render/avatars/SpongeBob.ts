// SpongeBob SquarePants: a 1.9 m yellow sponge in square pants on thin legs, from Jamessmartguy's
// low-poly model (spongebobModel.ts, made by scripts/avatar-model.py), a Body (Body.ts): the
// sponge is head and body in one. Worn with /spongebob; its hit capsule is AVATARS.spongebob.hitbox.
import type { BodySpec } from './Body';
import { LIVELY } from './Walker';
import { SPONGEBOB_MODEL } from './spongebobModel';

export const SPONGEBOB: BodySpec = {
  kind: 'spongebob',
  model: SPONGEBOB_MODEL,
  shadow: 1.3,
  legSwing: 0.6,
  armSwing: 0.5,
  armsDown: 0.6,
  idle: LIVELY,
  bob: 0.03,
  follow: 0.3,
  // His hand is open, palm down as the model holds it: aiming, it's turned thumb up, and an item's
  // handle lies against the palm with its body beside the thumb.
  roll: -Math.PI / 2,
  hold: [-0.06, -0.04, 0.03],
};
