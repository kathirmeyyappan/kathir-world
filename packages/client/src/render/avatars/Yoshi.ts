// Yoshi: 1.9 m of him, a little under Mario as Mario Kart 8's models stand (yoshiModel.ts, made by
// scripts/jointed-model.py), a jointed body (Jointed.ts) on Mario's rig from the hips to the fingers.
// On foot he moves as Super Mario Odyssey moves him (yoshiClips.ts, made by scripts/yoshi-clips.py):
// bobbing where he stands, a rocking walk, a run leant into, a jump to his full height, and the
// kicking that carries him up through his flutter (his float). Worn with /yoshi; his hit capsule is
// AVATARS.yoshi.hitbox.
// In a kart he drives as Mario Kart 8 Deluxe has him drive (yoshiKartClips.ts, made by
// scripts/kart-clips.py).
// His model has a tongue of two bones, bound stuck out its whole length, which is kept shrunk away
// into his head, as the game keeps it.
import type { JointedSpec, Style } from './Jointed';
import { pose } from './motion';
import { YOSHI_CLIPS } from './yoshiClips';
import { YOSHI_KART_CLIPS } from './yoshiKartClips';
import { YOSHI_MODEL } from './yoshiModel';

const TUCKED = 0.01; // the size the tongue's bones are shrunk to in his mouth, as Mario Kart 8 shrinks them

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
  parts: (bone) => {
    bone('tongue1').scaling.setAll(TUCKED);
    return () => {};
  },
};
