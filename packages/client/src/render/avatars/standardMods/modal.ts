// The shared Modal outfit atlas: logo tee on the left, plain shirt and denim on the right.
import { Vector4 } from '@babylonjs/core';
import { portraitHead } from './portraitHead';

const front = new Vector4(0.02, 0.97, 0.48, 0.03);
const shirt = new Vector4(0.53, 0.97, 0.72, 0.03);
const jeans = new Vector4(0.78, 0.97, 0.97, 0.03);
const hem = new Vector4(0.85, 0.9, 0.9, 0.95);

// The bottom right of each portrait holds the sleeve above the skin swatch.
const face = new Vector4(0.005, 0.99, 0.495, 0.01);
const back = new Vector4(0.76, 0.48, 0.99, 0.02);
const side = new Vector4(0.51, 0.48, 0.74, 0.02);
const hair = new Vector4(0.54, 0.94, 0.71, 0.56);
const skin = new Vector4(0.79, 0.94, 0.96, 0.92);
const arm = new Vector4(0.79, 0.97, 0.96, 0.525);
const shoulder = new Vector4(0.79, 0.61, 0.96, 0.54);

export const modal = {
  head: portraitHead(face, back, side, hair, skin),
  armOffset: 0.375,
  arm: [arm, arm, arm, arm, shoulder, skin],
  torso: [front, shirt, shirt, shirt, shirt, shirt],
  leg: [jeans, jeans, jeans, jeans, hem, hem],
};
