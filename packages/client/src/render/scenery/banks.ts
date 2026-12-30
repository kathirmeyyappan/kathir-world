// Something a day leaves lying on its ground in low banks (tundra's snow, the desert's sand): the
// GLSL each such day shades its banks with (shaders.ts), and where it drifts over the roads.
import { ROAD_WIDTH, latticeNoise, type Shift } from '@world/shared';

// A step toward the light a bank is shaded by, in metres, as GLSL.
export const SUNWARD = 'vec2(0.24, -0.32)';

export const BANKS = `
// What lies a depth (0 none, 1 a bank's flat top, which is drawn as top) on something, and by rise
// deeper a step toward the light: a low bank by its shading, lit up the slope that faces the
// light, in shade down the one that doesn't, with a shadow on what's under it past its foot.
vec3 banked(vec3 under, vec3 top, vec3 lit, vec3 shade, float depth, float rise) {
  if (depth > 0.0) return rise < -0.1 ? lit : rise > 0.1 ? shade : top;
  return rise > 0.0 ? under * 0.55 : under;
}
`;

// Drifts blown over the roads from their sides, with a few out in the middle: metres to a cell of
// the lattice's noise, where in it they lie, how much more of them being at a road's side makes,
// and the power of the way out there it grows by.
export interface Drifts {
  apart: number;
  shift: Shift;
  side: number;
  power: number;
}
const DRIFTED = 0.8; // the noise a drift begins at in the middle of a road
const HALF = ROAD_WIDTH / 2;

// Whether there's a drift at a spot of a road, `across` metres from its middle.
export function driftedOver({ apart, shift, side, power }: Drifts, x: number, z: number, across: number): boolean {
  return latticeNoise(x / apart, z / apart, shift) + side * (across / HALF) ** power > DRIFTED;
}

// The same as GLSL, `float <name>(vec2 q, float across)`: how deep the drift is at q, from 0 where
// there's none to 1 on its flat top.
export function driftDepth(name: string, { apart, shift, side, power }: Drifts): string {
  const f = (v: number) => v.toFixed(3);
  return `
float ${name}(vec2 q, float across) {
  float side = clamp(across / ${f(HALF)}, 0.0, 1.0);
  float lying = latticeNoise(q / ${f(apart)}, vec2(${f(shift[0])}, ${f(shift[1])})).x + ${f(side)} * ${Array(power).fill('side').join(' * ')};
  return clamp((lying - ${f(DRIFTED)}) / 0.03, 0.0, 1.0);
}
`;
}
