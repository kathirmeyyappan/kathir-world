// Yoshi: 1.9 m of him, a little under Mario as Mario Kart 8's models stand (yoshiModel.ts, made by
// scripts/jointed-model.py), a jointed body (Jointed.ts) on Mario's rig from the hips to the fingers.
// On foot he moves as Super Mario Odyssey moves him (yoshiClips.ts, made by scripts/yoshi-clips.py):
// bobbing where he stands, a rocking walk, a run leant into, a jump to his full height, and the
// kicking that carries him up through his flutter (his float); he dies as Mario does, that clip
// copied into his own. Worn with /yoshi; his hit capsule is AVATARS.yoshi.hitbox.
// In a kart he drives as Mario Kart 8 Deluxe has him drive (yoshiKartClips.ts, made by
// scripts/kart-clips.py).
// His model has a tongue of two bones, bound stuck out its whole length, which is kept shrunk away
// into his head, as the game keeps it, until he sticks it out (sim/avatars.ts `Tongue`).
// Ridden (sim/mounts.ts), he and whoever rides him move as Super Mario Galaxy 2 has him and Mario
// (yoshiRideClips.ts, made by scripts/ride-clips.py): sunk on his knees and leant forward under the
// weight, the rider bounced in the saddle by his run, lifted off it as he falls and thumped back
// into it as he lands.
import { Matrix, Quaternion, Vector3, type TransformNode } from '@babylonjs/core';
import { tongueOf, tongueOut } from '@world/shared';
import type { JointedSpec, Style } from './Jointed';
import { pose } from './motion';
import { YOSHI_CLIPS } from './yoshiClips';
import { YOSHI_KART_CLIPS } from './yoshiKartClips';
import { YOSHI_CARRYING_CLIPS, YOSHI_RIDER_CLIPS } from './yoshiRideClips';
import { YOSHI_MODEL } from './yoshiModel';

const TONGUE = tongueOf('yoshi')!;
const TUCKED = 0.01; // the size the tongue's bones are shrunk to in his mouth, as Mario Kart 8 shrinks them
const [LIPS, TIP] = YOSHI_MODEL.tongue;
const OUT = (LIPS + TONGUE.reach) / TIP; // the share of its bound length that takes its tip to its reach past his lips
const LIFT = 0.6; // radians his head comes round with his tongue out, to bring his mouth to where he looks
const SWING = 0.35; // radians his tongue turns from straight out of his mouth, the rest of the way there
const GAPE = 0.5; // radians his jaw drops with his tongue out
// Where on his hips Galaxy 2 stands his rider (its MarioPos joint; ride-clips.py prints it).
const SADDLE_ON = new Vector3(0, 0.246, 0.056);
const SADDLE_CROWN = new Vector3(0, 0.26, -0.36); // the top of his shell as he leans under a rider, from his spine's pivot
const AHEAD = Vector3.Forward();
const LOOK = new Vector3();
const ROUND = new Vector3();
const TURN = new Quaternion();
const INTO_HEAD = new Matrix();

const STYLE: Style = {
  clips: YOSHI_CLIPS,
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
  saddle: {
    at: SADDLE_ON,
    width: 0.6,
    neck: 0.4,
    crown: SADDLE_CROWN,
    carrying: YOSHI_CARRYING_CLIPS,
    rider: YOSHI_RIDER_CLIPS,
  },
  // His tongue shoots out of his mouth the way he looks, to its reach, and comes back, his jaw
  // dropped for it and his head brought round to it, so it leaves him under his nose however his
  // lunge has tipped him.
  parts: (bone) => {
    const tongue = bone('tongue1');
    const jaw = bone('jaw');
    const head = tongue.parent as TransformNode;
    tongue.scaling.setAll(TUCKED);
    tongue.rotationQuaternion = Quaternion.Identity();
    return (p) => {
      const out = tongueOut(TONGUE, p.tongue);
      const thick = Math.max(TUCKED, Math.min(1, out * 4));
      tongue.scaling.set(thick, thick, Math.max(TUCKED, out * OUT));
      jaw.rotation.x = GAPE * Math.min(1, out * 4);
      if (out <= 0) return;
      // The look in the head's frame: the head turns to it, and the tongue the rest of the way.
      LOOK.set(Math.sin(p.yaw) * Math.cos(p.pitch), -Math.sin(p.pitch), Math.cos(p.yaw) * Math.cos(p.pitch));
      head.computeWorldMatrix(true).invertToRef(INTO_HEAD);
      Vector3.TransformNormalToRef(LOOK, INTO_HEAD, LOOK);
      LOOK.normalize();
      const off = Math.acos(Math.min(1, Math.max(-1, LOOK.z)));
      tongue.rotationQuaternion!.set(0, 0, 0, 1);
      if (off < 1e-4) return;
      Vector3.CrossToRef(AHEAD, LOOK, ROUND).normalize();
      const lift = Math.min(off, LIFT) * Math.min(1, out * 4);
      head.rotationQuaternion!.multiplyInPlace(Quaternion.RotationAxisToRef(ROUND, lift, TURN));
      Quaternion.RotationAxisToRef(ROUND, Math.min(off - lift, SWING), tongue.rotationQuaternion!);
    };
  },
};
