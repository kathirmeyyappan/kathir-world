// Yoshi: 1.9 m of him, a little under Mario as Mario Kart 8's models stand (yoshiModel.ts, made by
// scripts/jointed-model.py), a jointed body (Jointed.ts) on Mario's rig from the hips to the fingers.
// On foot he moves as Super Mario Odyssey moves him (yoshiClips.ts, made by scripts/yoshi-clips.py):
// bobbing where he stands, a rocking walk, a run leant into, a jump to his full height, and the
// kicking that carries him up through his flutter (his float); he dies as Mario does (sm64Clips.ts).
// Worn with /yoshi; his hit capsule is AVATARS.yoshi.hitbox.
// In a kart he drives as Mario Kart 8 Deluxe has him drive (yoshiKartClips.ts, made by
// scripts/kart-clips.py).
// His model has a tongue of two bones, bound stuck out its whole length, which is kept shrunk away
// into his head, as the game keeps it, until he sticks it out (sim/avatars.ts `Tongue`).
import { Matrix, Quaternion, Vector3, type TransformNode } from '@babylonjs/core';
import { tongueOf } from '@world/shared';
import type { JointedSpec, Style } from './Jointed';
import { pose } from './motion';
import { SM64_CLIPS } from './sm64Clips';
import { YOSHI_CLIPS } from './yoshiClips';
import { YOSHI_KART_CLIPS } from './yoshiKartClips';
import { YOSHI_MODEL } from './yoshiModel';

const TONGUE = tongueOf('yoshi')!;
const TUCKED = 0.01; // the size the tongue's bones are shrunk to in his mouth, as Mario Kart 8 shrinks them
const [LIPS, TIP] = YOSHI_MODEL.tongue;
const OUT = (LIPS + TONGUE.reach) / TIP; // the share of its bound length that takes its tip to its reach past his lips
const SWING = 0.35; // radians his tongue turns from straight out of his mouth, toward where he looks
const GAPE = 0.5; // radians his jaw drops with his tongue out
const AHEAD = Vector3.Forward();
const LOOK = new Vector3();
const INTO_HEAD = new Matrix();

const STYLE: Style = {
  clips: { ...YOSHI_CLIPS, die: SM64_CLIPS.die },
  landSpeed: 14,
  dead: pose({
    armL: { out: 1.2, elbow: 0.3 },
    armR: { out: 1.2, elbow: 0.3 },
    footL: { x: -0.1, yaw: -0.5 },
    footR: { x: 0.1, yaw: 0.5 },
  }),
  follow: 0.5,
  bank: 0.06,
  glance: 1, // his head bobs with the rest of him, every time through
};

export const YOSHI: JointedSpec = {
  kind: 'yoshi',
  model: YOSHI_MODEL,
  style: STYLE,
  kart: YOSHI_KART_CLIPS,
  shadow: 1.2,
  // His tongue shoots out of his mouth the way he looks, to its reach, and comes back, his jaw
  // dropped for it.
  parts: (bone) => {
    const tongue = bone('tongue1');
    const jaw = bone('jaw');
    const head = tongue.parent as TransformNode;
    tongue.scaling.setAll(TUCKED);
    tongue.rotationQuaternion = Quaternion.Identity();
    return (p) => {
      const t = p.tongue;
      const out = t === null ? 0 : t < TONGUE.out ? t / TONGUE.out : Math.max(0, 1 - (t - TONGUE.out) / TONGUE.back);
      const thick = Math.max(TUCKED, Math.min(1, out * 4));
      tongue.scaling.set(thick, thick, Math.max(TUCKED, out * OUT));
      jaw.rotation.x = GAPE * Math.min(1, out * 4);
      if (out <= 0) return;
      // The look in the head's frame, no further from straight ahead of it than the tongue swings.
      LOOK.set(Math.sin(p.yaw) * Math.cos(p.pitch), -Math.sin(p.pitch), Math.cos(p.yaw) * Math.cos(p.pitch));
      head.computeWorldMatrix(true).invertToRef(INTO_HEAD);
      Vector3.TransformNormalToRef(LOOK, INTO_HEAD, LOOK);
      LOOK.normalize();
      const off = Math.acos(Math.min(1, Math.max(-1, LOOK.z)));
      if (off < 1e-4) tongue.rotationQuaternion!.set(0, 0, 0, 1);
      else
        Quaternion.RotationAxisToRef(
          Vector3.Cross(AHEAD, LOOK).normalize(),
          Math.min(off, SWING),
          tongue.rotationQuaternion!,
        );
    };
  },
};
