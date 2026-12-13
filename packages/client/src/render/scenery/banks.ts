// Something a day leaves lying on its ground in low banks (tundra's snow, the desert's sand), as
// GLSL each such day shades its banks with (shaders.ts).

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
