// Yoshi: 1.9 m of him, a little under Mario as Mario Kart 8's models stand (yoshiModel.ts, made by
// scripts/jointed-model.py), a jointed body (Jointed.ts) on Mario's rig from the hips to the fingers,
// moved by Mario's clips. Worn with /yoshi; his hit capsule is AVATARS.yoshi.hitbox.
// In a kart he drives as Mario Kart 8 Deluxe has him drive (yoshiKartClips.ts, made by
// scripts/kart-clips.py).
// His model has a tongue of two bones, bound stuck out its whole length, which is kept shrunk away
// into his head, as the game keeps it.
import type { JointedSpec } from './Jointed';
import { SM64_STYLE } from './sm64';
import { YOSHI_KART_CLIPS } from './yoshiKartClips';
import { YOSHI_MODEL } from './yoshiModel';

const TUCKED = 0.01; // the size the tongue's bones are shrunk to in his mouth, as Mario Kart 8 shrinks them

export const YOSHI: JointedSpec = {
  kind: 'yoshi',
  model: YOSHI_MODEL,
  style: SM64_STYLE,
  kart: YOSHI_KART_CLIPS,
  shadow: 1.2,
  parts: (bone) => {
    bone('tongue1').scaling.setAll(TUCKED);
    return () => {};
  },
};
