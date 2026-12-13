// A road of asphalt, as GLSL every day that has one paints its roads with (shaders.ts): `asphalt`,
// its surface with the dashed line down its middle, and `roadSides`, the line along each side, in
// the colour a day gives it, laid over whatever the day has put on the road.
import { TEXEL, glslOf } from './colours';

export const ROAD = {
  asphalt: [0.2, 0.21, 0.23],
  asphaltLight: [0.27, 0.28, 0.3],
  asphaltDark: [0.15, 0.16, 0.18],
  dash: [0.93, 0.74, 0.16],
  line: [0.88, 0.88, 0.84],
  rumble: [0.78, 0.16, 0.13],
} as const;
const c = glslOf(ROAD);

export const ASPHALT = `
vec3 asphalt(Surface s) {
  vec2 p = s.at.xz;
  vec2 t = floor(p / ${TEXEL});
  float speck = hash21(t + 7.0);
  float worn = vnoise(p / 6.0 + 5.0);
  vec3 col = mix(${c.asphalt}, ${c.asphaltLight}, 0.35 * smoothstep(0.5, 0.8, worn));
  if (speck > 0.93) col = mix(col, ${c.asphaltLight}, 0.5 * s.detail);
  else if (speck < 0.1) col = mix(col, ${c.asphaltDark}, 0.5 * s.detail);
  float soft = fwidth(s.across);
  return mix(col, ${c.dash}, s.dash * (1.0 - smoothstep(0.2 - soft, 0.2 + soft, s.across)));
}

vec3 roadSides(vec3 col, Surface s, vec3 line) {
  col = mix(col, line, s.edge);
  // A track's side is a rumble strip, red and white by turns.
  float blocks = mod(floor(s.at.x / 1.5) + floor(s.at.z / 1.5), 2.0);
  return mix(col, blocks > 0.5 ? ${c.rumble} : ${c.line}, s.border);
}
`;
